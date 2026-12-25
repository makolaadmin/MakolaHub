-- Deliveries also list what is not tracked stock (ADR-112): ingredients and supplies, by name.
-- They are on the record and on the invoice to pay; no stock moves for them.

create table public.stock_delivery_extras (
  id uuid primary key default public.uuid_v7(),
  delivery_id uuid not null references public.stock_deliveries (id),
  position integer not null check (position > 0),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 120),
  quantity numeric(12, 3) not null check (quantity > 0),
  unit_cost_cents bigint check (unit_cost_cents between 0 and 10000000),
  unique (delivery_id, position)
);
alter table public.stock_delivery_extras enable row level security;
revoke all on public.stock_delivery_extras from anon, authenticated;
create trigger stock_delivery_extras_fixed before update or delete on public.stock_delivery_extras
  for each row execute function private.reject_change();
insert into sync.ownership_rules (table_name, rule, note) values
  ('stock_delivery_extras', 'site', 'Written with its delivery');

-- As in 0111; an item is a tracked one by its id, or anything else by its name.
create or replace function api.receive_delivery(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
  v_words text[] := '{}';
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
$$;

-- As in 0111, counting both kinds.
create or replace function api.deliveries(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_supplier uuid := private.juuid(p, 'supplier_id');
  v_to_pay boolean := coalesce(private.jbool(p, 'to_pay'), false);
  v_page integer := coalesce(private.page_of(p), 1);
  v_outlets uuid[] := private.my_outlets('inventory.view');
  v_pays uuid[] := private.my_outlets('inventory.pay');
begin
  perform private.assert_keys(p, array['supplier_id', 'to_pay', 'page'], 'deliveries');
  if cardinality(v_outlets) = 0 then
    raise exception 'MAKOLA_FORBIDDEN: stock is for managers' using errcode = 'P0001';
  end if;
  return (
    with found as (
      select d as row, private.delivery_status(d) as status, d.division_location_id = any (v_pays) as pays
      from public.stock_deliveries d
      where d.supplier_id = v_supplier and d.division_location_id = any (v_outlets)
        and (not v_to_pay or (d.division_location_id = any (v_pays)
                              and private.delivery_status(d) in ('unpaid', 'part_paid')))),
    shown as (
      select * from found order by (row).received_at desc, (row).id desc offset (v_page - 1) * 50 limit 50)
    select jsonb_build_object(
      'total', (select count(*) from found),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', (s.row).id, 'received_at', (s.row).received_at, 'invoice_number', (s.row).invoice_number,
          'division', (select dv.code from public.division_locations dl join public.divisions dv on dv.id = dl.division_id
                       where dl.id = (s.row).division_location_id),
          'items', (select count(*) from public.stock_delivery_lines l where l.delivery_id = (s.row).id)
                   + (select count(*) from public.stock_delivery_extras x where x.delivery_id = (s.row).id),
          'who', (select m.display_name from public.staff_members m where m.id = (s.row).received_by),
          'status', case when s.pays or s.status = 'cancelled' then s.status end,
          'total_cents', case when s.pays then (s.row).total_cents end,
          'paid_cents', case when s.pays then private.delivery_paid((s.row).id) end)
          order by (s.row).received_at desc, (s.row).id desc)
        from shown s), '[]'::jsonb)));
end;
$$;

-- As in 0111, with both kinds in the order they were entered.
create or replace function api.delivery(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.stock_deliveries;
  v_pays boolean;
begin
  select * into v from public.stock_deliveries where id = p_id;
  if not found or not (v.division_location_id = any (private.my_outlets('inventory.view'))) then
    raise exception 'MAKOLA_NOT_FOUND: there is no such delivery' using errcode = 'P0001';
  end if;
  v_pays := v.division_location_id = any (private.my_outlets('inventory.pay'));
  return jsonb_build_object(
    'id', v.id, 'received_at', v.received_at, 'invoice_number', v.invoice_number, 'note', v.note,
    'supplier', (select s.name from public.suppliers s where s.id = v.supplier_id),
    'division', (select dv.code from public.division_locations dl join public.divisions dv on dv.id = dl.division_id
                 where dl.id = v.division_location_id),
    'who', (select m.display_name from public.staff_members m where m.id = v.received_by),
    'cancelled_reason', v.cancelled_reason,
    'can_pay', v_pays, 'can_cancel', v.division_location_id = any (private.my_outlets('inventory.adjust')),
    'status', case when v_pays or v.cancelled_at is not null then private.delivery_status(v) end,
    'total_cents', case when v_pays then v.total_cents end,
    'paid_cents', case when v_pays then private.delivery_paid(v.id) end,
    'files', coalesce((select jsonb_agg(f.storage_path order by f.position)
                       from public.stock_delivery_files f where f.delivery_id = v.id), '[]'::jsonb),
    'lines', coalesce((
      select jsonb_agg(x.line order by x.position)
      from (
        select l.position, jsonb_build_object(
          'id', m.id, 'in_stock', true,
          'name', coalesce((select coalesce(o.display_name, pr.name) from public.division_offerings o
                            join public.division_locations dl on dl.division_id = o.division_id
                            where o.product_id = pr.id and dl.id = v.division_location_id limit 1), pr.name),
          'size', case when (select count(*) from public.product_variants x
                             where x.product_id = pr.id and x.archived_at is null) > 1 then pv.name end,
          'quantity', m.quantity, 'unit', pv.unit_of_measure, 'unit_cost_cents', m.unit_cost_cents) as line
        from public.stock_delivery_lines l
        join public.inventory_movements m on m.id = l.movement_id
        join public.product_variants pv on pv.id = m.variant_id
        join public.products pr on pr.id = pv.product_id
        where l.delivery_id = v.id
        union all
        select e.position, jsonb_build_object('id', e.id, 'in_stock', false, 'name', e.name, 'size', null,
                                              'quantity', e.quantity, 'unit', 'each', 'unit_cost_cents', e.unit_cost_cents)
        from public.stock_delivery_extras e where e.delivery_id = v.id) x), '[]'::jsonb),
    'payments', case when v_pays then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', y.id, 'amount_cents', y.amount_cents, 'method', y.method, 'paid_on', y.paid_on, 'reference', y.reference,
        'who', (select m.display_name from public.staff_members m where m.id = y.recorded_by))
        order by y.paid_on, y.created_at)
      from public.stock_delivery_payments y where y.delivery_id = v.id and y.removed_at is null), '[]'::jsonb)
      else '[]'::jsonb end);
end;
$$;
