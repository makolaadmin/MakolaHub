-- Stock of items sold by weight (ADR-089). The stock pages left them out while the till could
-- not sell them; now Admin creates them and the till sells them (ADR-088), so they are
-- received and counted like the rest, and each change says what it is counted in.
CREATE OR REPLACE FUNCTION api.stock_levels(p_outlet_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if p_outlet_id is null or not (p_outlet_id = any (private.my_outlets('inventory.view'))) then
    raise exception 'MAKOLA_FORBIDDEN: stock is for managers' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'outlet_id', p_outlet_id,
    'can_receive', p_outlet_id = any (private.my_outlets('inventory.receive')),
    'can_adjust', p_outlet_id = any (private.my_outlets('inventory.adjust')),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'offering_id', o.id, 'variant_id', v.id, 'name', coalesce(o.display_name, p.name),
        'size', case when (select count(*) from public.product_variants x
                           where x.product_id = p.id and x.archived_at is null) > 1 then v.name end,
        'mode', o.inventory_mode, 'status', o.status, 'unit', v.unit_of_measure,
        'on_hand', coalesce(l.on_hand, 0), 'low_stock_at', l.low_stock_at, 'updated_at', l.updated_at)
        order by coalesce(o.display_name, p.name), v.sort_order)
      from public.division_offerings o
      join public.products p on p.id = o.product_id and p.archived_at is null
      join public.product_variants v on v.product_id = p.id and v.archived_at is null
      join public.offering_locations ol on ol.offering_id = o.id and ol.division_location_id = p_outlet_id
      left join public.inventory_levels l on l.inventory_location_id = ol.inventory_location_id
                                         and l.variant_id = v.id
      where o.inventory_mode <> 'untracked' and o.status <> 'archived'), '[]'::jsonb));
end;
$function$;

CREATE OR REPLACE FUNCTION api.stock_activity(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_outlet uuid := private.juuid(p, 'outlet_id');
  v_variant uuid := private.juuid(p, 'variant_id');
  v_kind text := private.jtext(p, 'kind', 20);
  v_before timestamptz := private.jtimestamp(p, 'before');
  v_rows jsonb;
begin
  perform private.assert_keys(p, array['outlet_id', 'variant_id', 'kind', 'before'], 'stock activity');
  if v_outlet is null or not (v_outlet = any (private.my_outlets('inventory.view'))) then
    raise exception 'MAKOLA_FORBIDDEN: stock is for managers' using errcode = 'P0001';
  end if;
  if v_kind is not null and v_kind not in ('receipt', 'adjustment', 'count', 'sale') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown kind of stock change' using errcode = 'P0001';
  end if;
  select coalesce(jsonb_agg(r order by (r ->> 'at') desc), '[]'::jsonb) into v_rows
  from (
    select jsonb_build_object(
      'id', m.id, 'at', m.created_at, 'variant_id', m.variant_id,
      'name', coalesce((select coalesce(o.display_name, pr.name) from public.division_offerings o
                        join public.offering_locations ol on ol.offering_id = o.id
                        where o.product_id = pr.id and ol.inventory_location_id = m.inventory_location_id
                        limit 1), pr.name),
      'size', case when (select count(*) from public.product_variants x
                         where x.product_id = pr.id and x.archived_at is null) > 1 then v.name end,
      'quantity', m.quantity, 'unit', v.unit_of_measure, 'reason', m.reason, 'note', m.note, 'unit_cost_cents', m.unit_cost_cents,
      'who', case m.actor_kind
               when 'staff' then (select s.display_name from public.staff_members s where s.auth_user_id = m.actor_id)
               when 'device' then (select d.name from public.devices d where d.id = m.actor_id)
               when 'customer' then 'Customer'
               else 'System' end,
      'order_number', (select o.display_number from public.order_items i
                       join public.fulfillment_groups g on g.id = i.fulfillment_group_id
                       join public.orders o on o.id = g.order_id where i.id = m.order_item_id)) as r
    from public.inventory_movements m
    join public.inventory_locations il on il.id = m.inventory_location_id and il.division_location_id = v_outlet
    join public.product_variants v on v.id = m.variant_id
    join public.products pr on pr.id = v.product_id
    where (v_variant is null or m.variant_id = v_variant)
      and (v_kind is null
           or (v_kind = 'adjustment' and m.reason in ('adjustment', 'waste'))
           or (v_kind = 'sale' and m.reason in ('sale', 'return'))
           or m.reason::text = v_kind)
      and (v_before is null or m.created_at < v_before)
    order by m.created_at desc
    limit 50) x;
  return jsonb_build_object('rows', v_rows, 'more', jsonb_array_length(v_rows) = 50);
end;
$function$;
