-- Whoever takes a delivery in scans its invoice and says what arrived; the invoice's number,
-- its total and the costs are read off the scan later by those who pay (ADR-112).

-- A stock movement never changes, so a cost learned later is kept on the delivery's line.
alter table public.stock_delivery_lines add column unit_cost_cents bigint
  check (unit_cost_cents between 0 and 10000000);
drop trigger stock_delivery_lines_fixed on public.stock_delivery_lines;
create trigger stock_delivery_lines_fixed before delete on public.stock_delivery_lines
  for each row execute function private.reject_change();
create trigger stock_delivery_lines_protect before update on public.stock_delivery_lines
  for each row execute function private.protect_columns('movement_id', 'delivery_id', 'position');
drop trigger stock_delivery_extras_fixed on public.stock_delivery_extras;
create trigger stock_delivery_extras_fixed before delete on public.stock_delivery_extras
  for each row execute function private.reject_change();
create trigger stock_delivery_extras_protect before update on public.stock_delivery_extras
  for each row execute function private.protect_columns('id', 'delivery_id', 'position', 'name', 'quantity');

-- What one of a receipt's items cost: as learned later, or as entered when it came.
create function private.receipt_cost(p_movement_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(l.unit_cost_cents, m.unit_cost_cents)
  from public.inventory_movements m left join public.stock_delivery_lines l on l.movement_id = m.id
  where m.id = p_movement_id;
$$;
revoke all on function private.receipt_cost(uuid) from public, anon, authenticated;

-- The invoice read off its scan: number, total and the cost of each item listed.
create function api.check_delivery(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.stock_deliveries := private.delivery_for(private.juuid(p, 'id'), 'inventory.pay');
  v_number text := private.jtext(p, 'invoice_number', 60);
  v_total bigint := private.jint(p, 'total_cents');
  v_paid bigint := private.delivery_paid(v.id);
  v_cost record;
begin
  perform private.assert_keys(p, array['id', 'invoice_number', 'total_cents', 'costs'], 'an invoice');
  if v.cancelled_at is not null then
    raise exception 'MAKOLA_INVALID_INPUT: this delivery was taken back' using errcode = 'P0001';
  end if;
  if v_total is not null and (v_total < 0 or v_total > 99999999999) then
    raise exception 'MAKOLA_INVALID_INPUT: total: this is not an amount' using errcode = 'P0001';
  end if;
  if v_paid > 0 and coalesce(v_total, 0) < v_paid then
    raise exception 'MAKOLA_INVALID_INPUT: total: more than this was paid already' using errcode = 'P0001';
  end if;
  if coalesce(jsonb_typeof(p -> 'costs'), 'null') not in ('null', 'array') then
    raise exception 'MAKOLA_INVALID_INPUT: costs are a list' using errcode = 'P0001';
  end if;
  begin
    update public.stock_deliveries set invoice_number = v_number, total_cents = v_total where id = v.id;
  exception when unique_violation then
    raise exception 'MAKOLA_INVALID_INPUT: invoice: this invoice was received already' using errcode = 'P0001';
  end;
  for v_cost in
    select private.juuid(c, 'id') as id, private.jint(c, 'unit_cost_cents') as cents
    from jsonb_array_elements(case when jsonb_typeof(p -> 'costs') = 'array' then p -> 'costs' else '[]'::jsonb end) c
  loop
    if v_cost.cents is not null and (v_cost.cents < 0 or v_cost.cents > 10000000) then
      raise exception 'MAKOLA_INVALID_INPUT: a cost is between $0 and $100,000' using errcode = 'P0001';
    end if;
    update public.stock_delivery_lines set unit_cost_cents = v_cost.cents
    where delivery_id = v.id and movement_id = v_cost.id;
    if not found then
      update public.stock_delivery_extras set unit_cost_cents = v_cost.cents
      where delivery_id = v.id and id = v_cost.id;
      if not found then
        raise exception 'MAKOLA_INVALID_INPUT: that item is not in this delivery' using errcode = 'P0001';
      end if;
    end if;
  end loop;
  perform private.audit_delivery('inventory.delivery_checked', v,
                                 jsonb_build_object('invoice', v_number, 'total_cents', v_total));
end;
$$;
revoke all on function api.check_delivery(jsonb) from public, anon;
grant execute on function api.check_delivery(jsonb) to authenticated;

-- As before, with costs learned later.
CREATE OR REPLACE FUNCTION api.supplier(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.suppliers;
  v_outlets uuid[] := private.my_outlets('inventory.view');
  v_places uuid[] := private.my_locations('assets.view');
begin
  perform private.require_suppliers();
  select * into v from public.suppliers where id = p_id;
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: there is no such supplier' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'id', v.id, 'name', v.name, 'contact_name', v.contact_name, 'phone', v.phone, 'email', v.email,
    'account_number', v.account_number, 'notes', v.notes, 'is_active', v.is_active,
    'can_edit', private.can_edit_suppliers(),
    'sees_stock', cardinality(v_outlets) > 0,
    'can_pay', cardinality(private.my_outlets('inventory.pay')) > 0,
    'assets', (select count(*) from public.assets a
               where a.supplier_id = v.id and a.status <> 'retired' and a.location_id = any (v_places)),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'variant_id', x.variant_id, 'division', d.code,
        'name', coalesce((select coalesce(o.display_name, pr.name) from public.division_offerings o
                          where o.product_id = pr.id and o.division_id = d.id limit 1), pr.name),
        'size', case when (select count(*) from public.product_variants y
                           where y.product_id = pr.id and y.archived_at is null) > 1 then pv.name end,
        'unit', pv.unit_of_measure, 'last_quantity', x.last_quantity, 'last_received_at', x.last_at,
        'last_cost_cents', x.last_cost)
        order by x.last_at desc, x.variant_id)
      from (
        select m.variant_id, il.division_location_id, max(m.created_at) as last_at,
               (array_agg(m.quantity order by m.created_at desc))[1] as last_quantity,
               (array_agg(private.receipt_cost(m.id) order by m.created_at desc)
                  filter (where private.receipt_cost(m.id) is not null))[1] as last_cost
        from public.inventory_movements m
        join public.inventory_locations il on il.id = m.inventory_location_id
        where m.supplier_id = v.id and il.division_location_id = any (v_outlets) and private.receipt_stands(m.id)
        group by m.variant_id, il.division_location_id) x
      join public.product_variants pv on pv.id = x.variant_id
      join public.products pr on pr.id = pv.product_id
      join public.division_locations dl on dl.id = x.division_location_id
      join public.divisions d on d.id = dl.division_id), '[]'::jsonb));
end;
$function$;

CREATE OR REPLACE FUNCTION api.stock_activity(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_outlets uuid[];
  v_variant uuid := private.juuid(p, 'variant_id');
  v_supplier uuid := private.juuid(p, 'supplier_id');
  v_kind text := private.jtext(p, 'kind', 20);
  v_before timestamptz := private.jtimestamp(p, 'before');
  v_page integer := private.page_of(p);
  v_total integer;
  v_rows jsonb;
begin
  perform private.assert_keys(p, array['outlet_id', 'outlet_ids', 'variant_id', 'supplier_id', 'kind', 'before', 'page'], 'stock activity');
  -- One outlet, or several as one list (the Kitchen's and the Store's together).
  if jsonb_typeof(p -> 'outlet_ids') = 'array' then
    begin
      select array_agg(distinct x::uuid) into v_outlets from jsonb_array_elements_text(p -> 'outlet_ids') x;
    exception when invalid_text_representation then
      raise exception 'MAKOLA_INVALID_INPUT: outlet_ids are ids' using errcode = 'P0001';
    end;
  else
    v_outlets := array_remove(array[private.juuid(p, 'outlet_id')], null);
  end if;
  if coalesce(cardinality(v_outlets), 0) = 0 or array_position(v_outlets, null) is not null
     or not (v_outlets <@ coalesce(private.my_outlets('inventory.view'), '{}')) then
    raise exception 'MAKOLA_FORBIDDEN: stock is for managers' using errcode = 'P0001';
  end if;
  if v_kind is not null and v_kind not in ('receipt', 'adjustment', 'count', 'sale') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown kind of stock change' using errcode = 'P0001';
  end if;
  if v_page is not null then
    select count(*) into v_total
    from public.inventory_movements m
    join public.inventory_locations il on il.id = m.inventory_location_id and il.division_location_id = any (v_outlets)
    where (v_variant is null or m.variant_id = v_variant)
      and (v_supplier is null or m.supplier_id = v_supplier)
      and (v_kind is null
           or (v_kind = 'adjustment' and m.reason in ('adjustment', 'waste'))
           or (v_kind = 'sale' and m.reason in ('sale', 'return'))
           or m.reason::text = v_kind);
  end if;
  select coalesce(jsonb_agg(x.r order by x.at desc, x.id desc), '[]'::jsonb) into v_rows
  from (
    select m.created_at as at, m.id, jsonb_build_object(
      'id', m.id, 'at', m.created_at, 'outlet_id', il.division_location_id, 'variant_id', m.variant_id,
      'name', coalesce((select coalesce(o.display_name, pr.name) from public.division_offerings o
                        join public.offering_locations ol on ol.offering_id = o.id
                        where o.product_id = pr.id and ol.inventory_location_id = m.inventory_location_id
                        limit 1), pr.name),
      'size', case when (select count(*) from public.product_variants x
                         where x.product_id = pr.id and x.archived_at is null) > 1 then v.name end,
      'quantity', m.quantity, 'unit', v.unit_of_measure, 'reason', m.reason, 'note', m.note, 'unit_cost_cents', case when m.reason = 'receipt' then private.receipt_cost(m.id) else m.unit_cost_cents end,
      'supplier', (select s.name from public.suppliers s where s.id = m.supplier_id),
      'who', case m.actor_kind
               when 'staff' then (select s.display_name from public.staff_members s where s.auth_user_id = m.actor_id)
               when 'device' then (select d.name from public.devices d where d.id = m.actor_id)
               when 'customer' then 'Customer'
               else 'System' end,
      'order_number', (select o.display_number from public.order_items i
                       join public.fulfillment_groups g on g.id = i.fulfillment_group_id
                       join public.orders o on o.id = g.order_id where i.id = m.order_item_id)) as r
    from public.inventory_movements m
    join public.inventory_locations il on il.id = m.inventory_location_id and il.division_location_id = any (v_outlets)
    join public.product_variants v on v.id = m.variant_id
    join public.products pr on pr.id = v.product_id
    where (v_variant is null or m.variant_id = v_variant)
      and (v_supplier is null or m.supplier_id = v_supplier)
      and (v_kind is null
           or (v_kind = 'adjustment' and m.reason in ('adjustment', 'waste'))
           or (v_kind = 'sale' and m.reason in ('sale', 'return'))
           or m.reason::text = v_kind)
      and (v_before is null or m.created_at < v_before)
    order by m.created_at desc, m.id desc
    offset (coalesce(v_page, 1) - 1) * 50
    limit 50) x;
  return jsonb_build_object('rows', v_rows, 'more', jsonb_array_length(v_rows) = 50, 'total', v_total);
end;
$function$;

CREATE OR REPLACE FUNCTION api.delivery(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
          'quantity', m.quantity, 'unit', pv.unit_of_measure, 'unit_cost_cents', private.receipt_cost(m.id)) as line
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
$function$;
