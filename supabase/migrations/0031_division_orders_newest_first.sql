-- api.division_orders kept the OLDEST rows when more groups matched than its limit
-- (200 at most): on a busy day the newest orders, the ones staff most need, fell off
-- the Admin order list. It now keeps every open group first, then the most recently
-- placed finished ones; the result is still returned oldest first, as before.
-- Everything else (filters, permissions, the shape of each row) is unchanged.
create or replace function api.division_orders(p jsonb default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_outlets uuid[] := private.my_outlets('orders.view');
  v_outlet uuid;
  v_statuses public.fulfillment_status[];
  v_since timestamptz;
  v_limit integer;
begin
  perform private.assert_keys(coalesce(p, '{}'), array['division_location_id', 'statuses', 'since', 'limit'], 'filters');
  v_outlet := private.juuid(p, 'division_location_id');
  v_since := coalesce(private.jtimestamp(p, 'since'), now() - interval '24 hours');
  v_limit := least(greatest(coalesce(private.jint(p, 'limit'), 100), 1), 200);
  if p ? 'statuses' then
    if exists (select 1 from jsonb_array_elements_text(private.jarray(p, 'statuses', 8)) s
               where not s = any (enum_range(null::public.fulfillment_status)::text[])) then
      raise exception 'MAKOLA_INVALID_INPUT: unknown status' using errcode = 'P0001';
    end if;
    select array_agg(s::public.fulfillment_status) into v_statuses
    from jsonb_array_elements_text(p -> 'statuses') s;
  end if;
  if v_outlet is not null then
    if not v_outlet = any (v_outlets) then
      raise exception 'MAKOLA_FORBIDDEN: you cannot see this outlet''s orders' using errcode = 'P0001';
    end if;
    v_outlets := array[v_outlet];
  end if;

  return coalesce((
    select jsonb_agg(x.j order by x.placed_at, x.label)
    from (
      select o.placed_at, g.label,
             private.group_json(g.id, true) || jsonb_build_object(
               'order_id', o.id, 'order_ref', o.order_ref, 'display_number', o.display_number,
               'channel', o.channel, 'placed_at', o.placed_at, 'contact_name', o.contact_name,
               'customer_note', o.customer_note, 'related_order_id', o.related_order_id,
               'other_groups', (select count(*) from public.fulfillment_groups x
                                where x.order_id = o.id and x.id <> g.id)) as j
      from public.fulfillment_groups g
      join public.orders o on o.id = g.order_id
      where g.division_location_id = any (v_outlets)
        and (v_statuses is null or g.status = any (v_statuses))
        and (o.placed_at >= v_since or g.status not in ('completed', 'cancelled'))
      -- Open groups first, then the newest: what is cut is the oldest finished work.
      order by (g.status in ('completed', 'cancelled')), o.placed_at desc, g.label desc
      limit v_limit
    ) x), '[]');
end;
$$;
