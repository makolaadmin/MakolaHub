-- 0095: orders nobody marked collected (ADR-103), as the owner decided.
-- 1. Only a manager settles one: once a part is marked Unknown, a change of its status needs
--    orders.cancel.after_accept at its outlet. Kitchen staff, a display and a customer are
--    refused; the system jobs are not. The guard is in the trigger that clears the mark, so
--    every path (transition_fulfillment, a display, resolve_unknown_order) is covered.
-- 2. Paying at the till still marks it collected: private.auto_progress also looks at Unknown
--    parts, and completes one once a till payment is in. It never marks a part Unknown twice.

create or replace function private.reset_auto_marks() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_kind public.event_actor_kind;
begin
  if new.status is distinct from old.status then
    if old.unknown_at is not null then
      select a.actor_kind into v_kind from private.event_actor() a;
      if v_kind in ('device', 'customer')
         or (v_kind = 'staff' and not private.has_permission('orders.cancel.after_accept', old.division_location_id)) then
        raise exception 'MAKOLA_FORBIDDEN: a manager settles orders nobody marked collected' using errcode = 'P0001';
      end if;
    end if;
    if new.announce_at is not distinct from old.announce_at then
      new.announce_at := null;
    end if;
    new.unknown_at := null;
  end if;
  return new;
end;
$$;
revoke all on function private.reset_auto_marks() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.auto_progress()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.fulfillment_groups;
  v_pickup timestamptz;
  v_paid timestamptz;
  v_ready_due timestamptz;
  v_count integer := 0;
begin
  for v in
    select g.* from public.fulfillment_groups g
    join public.division_locations dl on dl.id = g.division_location_id
    join public.orders o on o.id = g.order_id
    where dl.auto_progress
      and g.status in ('pending', 'accepted', 'preparing', 'ready')
      -- A part nobody marked collected is still watched for a till payment (0095).
      and (g.unknown_at is null or g.status = 'ready')
      and (not o.pay_online or o.paid_online_at is not null)  -- ADR-074: not before the card is paid
      -- A staff Undo means someone is watching this part: leave it to them.
      and not exists (select 1 from public.order_events e
                      where e.fulfillment_group_id = g.id and e.event_type = 'undone')
    order by g.id
    for update of g skip locked
  loop
    v_pickup := private.group_pickup_at(v);
    if v.status = 'pending' then
      v_count := v_count + private.auto_step(v, 'accepted')::integer;
    elsif v.status = 'accepted' then
      if coalesce(v.accepted_at, v.released_at, now()) <= now() - interval '5 minutes' then
        v_count := v_count + private.auto_step(v, 'preparing')::integer;
      end if;
    elsif v.status = 'preparing' then
      -- 30 minutes before the chosen time; an ASAP order at the time it was quoted.
      v_ready_due := case when v.scheduled_for is not null then v.scheduled_for - interval '30 minutes'
                          else v_pickup end;
      if now() >= v_ready_due then
        v_count := v_count + private.auto_step(v, 'ready', v.scheduled_for)::integer;
      end if;
    elsif v.method = 'pickup' then  -- ready
      -- Paid at the till (any payment but the online card): the customer was there.
      select max(coalesce(p.succeeded_at, p.created_at)) into v_paid from public.payments p
      where p.order_id = v.order_id and p.status = 'succeeded' and p.method <> 'card_online'
        and (select o.payment_status from public.orders o where o.id = v.order_id)
            in ('paid', 'partially_refunded');
      if v_paid is not null and (now() >= v_pickup or v_paid >= v.ready_at) then
        v_count := v_count + private.auto_step(v, 'completed')::integer;
      elsif v.unknown_at is null and now() >= v_pickup + interval '1 hour' then
        update public.fulfillment_groups set unknown_at = now(), version = version + 1
        where id = v.id and version = v.version;
        insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status,
                                         actor_kind, note)
        values (v.order_id, v.id, 'collection_unknown', 'ready', 'ready', 'system',
                'Not marked collected an hour after pickup');
        perform private.signal_group(v.id);
        v_count := v_count + 1;
      end if;
    end if;
  end loop;

  -- The customer's page learns at the announce time that the order is ready.
  perform private.signal_group(g.id) from public.fulfillment_groups g
  where g.status = 'ready' and g.announce_at > now() - interval '70 seconds' and g.announce_at <= now();
  return v_count;
end;
$function$;
revoke all on function private.auto_progress() from public, anon, authenticated;
