-- 0096: Admin's order page at an outlet whose orders move by themselves (ADR-103). It said
-- "Collect by … After that it is cancelled as not collected", which is not so there: nothing
-- is cancelled by itself, and an order nobody marks collected waits for a manager. api.outlet_order
-- now gives no collect_by there, and says whether the outlet moves orders by itself.

CREATE OR REPLACE FUNCTION api.outlet_order(p_group_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_group public.fulfillment_groups;
  v_order public.orders;
  v_outlets uuid[];
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  select * into v_group from public.fulfillment_groups where id = p_group_id;
  if v_group.id is null or not private.has_permission('orders.view', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: no such order group' using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where id = v_group.order_id;
  select array_agg(division_location_id) into v_outlets from public.fulfillment_groups where order_id = v_order.id;

  return private.group_json(v_group.id, true) || jsonb_build_object(
    'order_id', v_order.id,
    'order_ref', v_order.order_ref,
    'display_number', v_order.display_number,
    'channel', v_order.channel,
    'origin_app', v_order.origin_app,
    'placed_at', v_order.placed_at,
    'released_at', v_group.released_at,
    'started_at', v_group.started_at,
    'cancel_reason', v_group.cancel_reason,
    -- 0096: no deadline where orders move by themselves; a manager settles one nobody collected.
    'collect_by', case when (select dl.auto_progress from public.division_locations dl
                             where dl.id = v_group.division_location_id) then null
                        else private.collect_by(v_group) end,
    'paid_at_counter', exists (select 1 from public.payments p where p.order_id = v_order.id
                               and p.status = 'succeeded' and p.method <> 'card_online'),
    'contact_name', v_order.contact_name,
    'contact_phone', v_order.contact_phone_e164,
    'customer_note', v_order.customer_note,
    'payment_status', v_order.payment_status,
    'related_order_id', v_order.related_order_id,
    'addon_to', (select r.display_number from public.orders r where r.id = v_order.related_order_id),
    'timezone', (select l.timezone from public.locations l where l.id = v_order.location_id),
    'other_groups', (select count(*) from public.fulfillment_groups x where x.order_id = v_order.id and x.id <> v_group.id),
    'other_items', (select coalesce(sum(1), 0) from public.order_items i
                    join public.fulfillment_groups x on x.id = i.fulfillment_group_id
                    where x.order_id = v_order.id and x.id <> v_group.id),
    -- The whole order is paid at once (FR-S-07); only someone who may take payment
    -- for every outlet in it sees the amount due.
    'can_take_payment', v_order.status <> 'cancelled'
                        and v_order.payment_status in ('unpaid', 'pending', 'partially_paid')
                        and v_outlets <@ private.my_outlets('orders.fulfill'),
    'amount_due_cents', case when v_outlets <@ private.my_outlets('orders.fulfill') then
                          private.order_due_cents(v_order.id) end,
    'require_payment_before_handover', (select dl.require_payment_before_handover from public.division_locations dl
                                        where dl.id = v_group.division_location_id),
    'auto_progress', (select dl.auto_progress from public.division_locations dl
                      where dl.id = v_group.division_location_id),  -- 0096
    'can', jsonb_build_object(
      'fulfill', private.has_permission('orders.fulfill', v_group.division_location_id),
      'cancel', private.has_permission('orders.cancel', v_group.division_location_id),
      'cancel_after_accept', private.has_permission('orders.cancel.after_accept', v_group.division_location_id)),
    'events', (select coalesce(jsonb_agg(jsonb_build_object(
                 'at', e.created_at, 'type', e.event_type, 'from', e.from_status, 'to', e.to_status, 'note', e.note,
                 'actor', case e.actor_kind
                            when 'staff' then coalesce((select s.display_name from public.staff_members s
                                                        where s.id = e.actor_id), 'Staff')
                            when 'customer' then 'Customer'
                            when 'device' then 'Kitchen display'
                            else 'System' end)
                 -- Events of one transaction share created_at: placement comes first.
                 order by e.created_at, case e.event_type when 'placed' then 0 when 'group_created' then 1 else 2 end,
                          e.id), '[]')
               from public.order_events e
               where e.order_id = v_order.id and (e.fulfillment_group_id is null or e.fulfillment_group_id = v_group.id))
  );
end;
$function$;

revoke all on function api.outlet_order(uuid) from public, anon;
grant execute on function api.outlet_order(uuid) to authenticated;
