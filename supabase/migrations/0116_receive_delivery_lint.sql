-- As before; the list starts as a list, which pnpm db:lint asks for (CI stops on its warnings).
CREATE OR REPLACE FUNCTION api.receive_delivery(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid := private.juuid(p, 'id');
  v_outlet uuid := private.juuid(p, 'outlet_id');
  v_supplier_id uuid := private.juuid(p, 'supplier_id');
  v_new_supplier text := private.jtext(p, 'supplier_name', 120);
  v_invoice text := private.jtext(p, 'invoice_number', 60);
  v_total bigint := private.jint(p, 'total_cents');
  v_note text := private.jtext(p, 'note', 500);
  v public.stock_deliveries;
  v_item record;
  v_line record;
  v_qty numeric;
  v_cost bigint;
  v_movement uuid;
  v_words text[] := array[]::text[];
  v_path text;
  v_at integer := 0;
begin
  perform private.assert_keys(p, array['id', 'outlet_id', 'supplier_id', 'supplier_name', 'invoice_number',
                                       'total_cents', 'note', 'files', 'items'], 'a delivery');
  if v_outlet is null or not (v_outlet = any (private.my_outlets('inventory.receive'))) then
    raise exception 'MAKOLA_FORBIDDEN: a delivery needs inventory.receive at this outlet' using errcode = 'P0001';
  end if;
  if v_id is null then
    raise exception 'MAKOLA_INVALID_INPUT: a delivery needs its id' using errcode = 'P0001';
  end if;
  -- Submitted twice: the first one stands.
  perform pg_advisory_xact_lock(hashtextextended(v_id::text, 0));
  select * into v from public.stock_deliveries where id = v_id;
  if found then
    if v.division_location_id <> v_outlet or v.received_by is distinct from private.my_staff_id() then
      raise exception 'MAKOLA_INVALID_INPUT: this delivery was recorded already' using errcode = 'P0001';
    end if;
    return jsonb_build_object('id', v.id, 'supplier_id', v.supplier_id);
  end if;

  if (v_supplier_id is null) = (v_new_supplier is null) then
    raise exception 'MAKOLA_INVALID_INPUT: supplier: choose a supplier' using errcode = 'P0001';
  end if;
  if v_total is not null and (v_total < 0 or v_total > 99999999999) then
    raise exception 'MAKOLA_INVALID_INPUT: total: this is not an amount' using errcode = 'P0001';
  end if;
  if coalesce(jsonb_typeof(p -> 'items'), 'null') <> 'array'
     or jsonb_array_length(p -> 'items') not between 1 and 200 then
    raise exception 'MAKOLA_INVALID_INPUT: items: add what arrived (up to 200 items)' using errcode = 'P0001';
  end if;
  if coalesce(jsonb_typeof(p -> 'files'), 'null') not in ('null', 'array')
     or (jsonb_typeof(p -> 'files') = 'array' and jsonb_array_length(p -> 'files') > 10) then
    raise exception 'MAKOLA_INVALID_INPUT: files: an invoice has up to 10 pages' using errcode = 'P0001';
  end if;
  if (select count(i ->> 'variant_id') <> count(distinct i ->> 'variant_id') from jsonb_array_elements(p -> 'items') i) then
    raise exception 'MAKOLA_INVALID_INPUT: items: an item is listed twice' using errcode = 'P0001';
  end if;

  if v_new_supplier is not null then
    begin
      v_supplier_id := (api.save_supplier(jsonb_build_object('name', v_new_supplier)) ->> 'id')::uuid;
    exception when raise_exception then
      raise exception '%', replace(sqlerrm, 'INPUT: name:', 'INPUT: supplier:') using errcode = 'P0001';
    end;
  elsif not exists (select 1 from public.suppliers s where s.id = v_supplier_id and s.is_active) then
    raise exception 'MAKOLA_INVALID_INPUT: supplier: choose a supplier in use' using errcode = 'P0001';
  end if;

  begin
    insert into public.stock_deliveries (id, division_location_id, supplier_id, invoice_number, total_cents, note,
                                         received_by)
    values (v_id, v_outlet, v_supplier_id, v_invoice, v_total, v_note, private.my_staff_id())
    returning * into v;
  exception when unique_violation then
    raise exception 'MAKOLA_INVALID_INPUT: invoice: this invoice was received already' using errcode = 'P0001';
  end;

  -- In the items' own order, so two deliveries at once never wait for each other.
  for v_line in
    select i.value as item, i.ordinality as place, private.juuid(i.value, 'variant_id') as variant_id
    from jsonb_array_elements(p -> 'items') with ordinality i
    order by 3
  loop
    perform private.assert_keys(v_line.item, array['variant_id', 'name', 'quantity', 'unit_cost_cents'], 'an item');
    if v_line.variant_id is null then
      -- Something that is not sold or not tracked, such as tomatoes for the Kitchen.
      select private.jtext(v_line.item, 'name', 120) as name, null::uuid as inventory_location_id into v_item;
      if v_item.name is null then
        raise exception 'MAKOLA_INVALID_INPUT: items: say what arrived' using errcode = 'P0001';
      end if;
    else
      select i.name, i.inventory_location_id into v_item
      from private.stock_item(v_outlet, v_line.variant_id, 'inventory.receive') i;
    end if;
    v_qty := private.stock_quantity(v_line.item, 'quantity', 'the quantity of ' || v_item.name);
    v_cost := private.jint(v_line.item, 'unit_cost_cents');
    if v_qty <= 0 then
      raise exception 'MAKOLA_INVALID_INPUT: items: the quantity of % is more than 0', v_item.name using errcode = 'P0001';
    end if;
    if v_cost is not null and (v_cost < 0 or v_cost > 10000000) then
      raise exception 'MAKOLA_INVALID_INPUT: items: the cost of % is between $0 and $100,000', v_item.name
        using errcode = 'P0001';
    end if;
    if v_line.variant_id is null then
      insert into public.stock_delivery_extras (delivery_id, position, name, quantity, unit_cost_cents)
      values (v_id, v_line.place, v_item.name, v_qty, v_cost);
    else
      perform private.lock_level(v_item.inventory_location_id, v_line.variant_id);
      v_movement := private.apply_movement(v_item.inventory_location_id, v_line.variant_id, v_qty, 'receipt', true, null,
                                           'Invoice ' || v_invoice, v_cost, v_supplier_id);
      insert into public.stock_delivery_lines (movement_id, delivery_id, position)
      values (v_movement, v_id, v_line.place);
    end if;
    v_words := v_words || (trim_scale(v_qty) || ' ' || v_item.name);
  end loop;

  for v_path in select jsonb_array_elements_text(case when jsonb_typeof(p -> 'files') = 'array' then p -> 'files'
                                                      else '[]'::jsonb end)
  loop
    v_at := v_at + 1;
    if private.outlet_of_invoice(v_path) is distinct from v_outlet
       or not exists (select 1 from storage.objects o where o.bucket_id = 'stock-invoices' and o.name = v_path)
       or exists (select 1 from public.stock_delivery_files f where f.storage_path = v_path) then
      raise exception 'MAKOLA_INVALID_INPUT: files: the invoice was not uploaded' using errcode = 'P0001';
    end if;
    insert into public.stock_delivery_files (delivery_id, position, storage_path, content_type)
    values (v_id, v_at, v_path, case when v_path like '%.pdf' then 'application/pdf' else 'image/webp' end);
  end loop;

  perform private.audit_delivery('inventory.delivery_received', v,
                                 jsonb_build_object('items', left(array_to_string(v_words, ', '), 500),
                                                    'total_cents', v_total, 'note', v_note));
  return jsonb_build_object('id', v.id, 'supplier_id', v.supplier_id);
end;
$function$;
