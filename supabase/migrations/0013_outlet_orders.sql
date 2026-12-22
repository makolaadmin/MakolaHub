-- 0013 outlet orders (roadmap M2.5; FR-S-02, FR-S-03, FR-S-08; ADR-036)
-- What division staff need to run their outlet's orders from Admin: one group's
-- detail as their outlet sees it, "Start now" for a scheduled group, and changing
-- a group's pickup time or the contact phone before it is ready (audited).
-- Every api.* function is SECURITY DEFINER and checks its caller itself.

-- ---------------------------------------------------------------------------
-- One group, as its outlet's staff see it (ADR-036, SECURITY §5.1)
-- ---------------------------------------------------------------------------
-- Their group's items with allocated amounts; the order header (number, channel,
-- customer name, contact phone, payment status); for mixed orders only the count
-- of other divisions' items, never their names or amounts. No email or address
-- beyond this group's own delivery address.
create function api.outlet_order(p_group_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
    'contact_name', v_order.contact_name,
    'contact_phone', v_order.contact_phone_e164,
    'customer_note', v_order.customer_note,
    'payment_status', v_order.payment_status,
    'related_order_id', v_order.related_order_id,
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
                          v_order.total_cents - (select coalesce(sum(p.amount_cents), 0) from public.payments p
                                                 where p.order_id = v_order.id and p.status = 'succeeded') end,
    'require_payment_before_handover', (select dl.require_payment_before_handover from public.division_locations dl
                                        where dl.id = v_group.division_location_id),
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
$$;

-- ---------------------------------------------------------------------------
-- "Start now" for a scheduled group (FR-S-03)
-- ---------------------------------------------------------------------------
-- The same release as private.release_due_groups, early and for one group.
create function api.release_group_now(p_group_id uuid, p_expected_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.fulfillment_groups;
  v_order public.orders;
  v_dl public.division_locations;
  v_to public.fulfillment_status;
  v_actor record;
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  select * into v_group from public.fulfillment_groups where id = p_group_id for update;
  if v_group.id is null or not private.has_permission('orders.view', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: no such order group' using errcode = 'P0001';
  end if;
  if not private.has_permission('orders.fulfill', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot start orders here' using errcode = 'P0001';
  end if;
  if p_expected_version is distinct from v_group.version then
    raise exception 'MAKOLA_STALE: group % is % at version %', v_group.label, v_group.status, v_group.version
      using errcode = 'P0001',
            detail = jsonb_build_object('status', v_group.status, 'version', v_group.version)::text;
  end if;
  if v_group.status <> 'held' or v_group.hold_reason is distinct from 'scheduled' then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: % is not scheduled', v_group.label using errcode = 'P0001';
  end if;

  select * into v_order from public.orders where id = v_group.order_id;
  select * into v_dl from public.division_locations where id = v_group.division_location_id;
  v_to := case when (v_order.channel = 'online' and v_dl.auto_accept_online)
                    or (v_order.channel <> 'online' and v_dl.auto_accept_pos)
               then 'accepted' else 'pending' end::public.fulfillment_status;

  update public.fulfillment_groups set
    status = v_to, hold_reason = null, released_at = now(), release_at = now(), version = version + 1,
    accepted_at = case when v_to = 'accepted' then now() end
  where id = v_group.id
  returning * into v_group;

  select * into v_actor from private.event_actor();
  insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                   actor_id, device_id, note)
  values (v_group.order_id, v_group.id, 'released', 'held', v_to::text, v_actor.actor_kind, v_actor.actor_id,
          v_actor.device_id, 'Started early');
  perform private.route_print_jobs('on_release', v_group.order_id, v_group.id);
  if v_to = 'accepted' then
    perform private.route_print_jobs('on_accept', v_group.order_id, v_group.id);
  end if;
  perform private.refresh_order_status(v_group.order_id);
  perform private.signal_group(v_group.id);
  return jsonb_build_object('id', v_group.id, 'status', v_group.status, 'version', v_group.version);
end;
$$;

-- ---------------------------------------------------------------------------
-- Change the pickup time or the contact phone before Ready (FR-S-08)
-- ---------------------------------------------------------------------------
-- A new time must be in the future, within 14 days and inside opening hours; a
-- held group's release moves with it. Both changes are order events and audited.
create function api.update_group_pickup(
  p_group_id uuid,
  p_expected_version integer,
  p_scheduled_for timestamptz default null,
  p_phone text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.fulfillment_groups;
  v_dl public.division_locations;
  v_order public.orders;
  v_phone text := nullif(btrim(p_phone), '');
  v_actor record;
  v_notes text[] := '{}'::text[];
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  select * into v_group from public.fulfillment_groups where id = p_group_id for update;
  if v_group.id is null or not private.has_permission('orders.view', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: no such order group' using errcode = 'P0001';
  end if;
  if not private.has_permission('orders.fulfill', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot change orders here' using errcode = 'P0001';
  end if;
  if p_expected_version is distinct from v_group.version then
    raise exception 'MAKOLA_STALE: group % is % at version %', v_group.label, v_group.status, v_group.version
      using errcode = 'P0001',
            detail = jsonb_build_object('status', v_group.status, 'version', v_group.version)::text;
  end if;
  if v_group.status not in ('held', 'pending', 'accepted', 'preparing') then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: % can no longer be changed', v_group.label using errcode = 'P0001';
  end if;
  if p_scheduled_for is null and v_phone is null then
    raise exception 'MAKOLA_INVALID_INPUT: nothing to change' using errcode = 'P0001';
  end if;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{6,14}$' then
    raise exception 'MAKOLA_INVALID_INPUT: the phone must be in E.164 form' using errcode = 'P0001';
  end if;

  select * into v_dl from public.division_locations where id = v_group.division_location_id;
  select * into v_order from public.orders where id = v_group.order_id for update;

  if p_scheduled_for is not null and p_scheduled_for is distinct from v_group.scheduled_for then
    if p_scheduled_for < now() or p_scheduled_for > now() + interval '14 days' then
      raise exception 'MAKOLA_INVALID_INPUT: the pickup time must be within the next 14 days' using errcode = 'P0001';
    end if;
    if not private.outlet_is_open(v_dl.id, p_scheduled_for) then
      raise exception 'MAKOLA_OUTLET_CLOSED: the outlet is closed at that time' using errcode = 'P0001';
    end if;
    perform private.audit('order.pickup_time_changed', 'fulfillment_group', v_group.id,
                          jsonb_build_object('scheduled_for', v_group.scheduled_for),
                          jsonb_build_object('scheduled_for', p_scheduled_for), v_group.division_id, v_order.location_id);
    v_notes := v_notes || ('Pickup time changed to ' ||
                           to_char(p_scheduled_for at time zone (select timezone from public.locations
                                                                 where id = v_order.location_id),
                                   'Dy DD Mon, HH12:MI AM'));
    update public.fulfillment_groups set
      scheduled_for = p_scheduled_for,
      -- A held group is released its prep time before the new pickup time.
      release_at = case when status = 'held'
                        then greatest(now(), p_scheduled_for - make_interval(mins => v_dl.prep_minutes_max))
                        else release_at end,
      version = version + 1
    where id = v_group.id
    returning * into v_group;
  end if;

  if v_phone is not null and v_phone is distinct from v_order.contact_phone_e164 then
    perform private.audit('order.contact_phone_changed', 'order', v_order.id,
                          jsonb_build_object('contact_phone', v_order.contact_phone_e164),
                          jsonb_build_object('contact_phone', v_phone), v_group.division_id, v_order.location_id);
    update public.orders set contact_phone_e164 = v_phone where id = v_order.id;
    v_notes := v_notes || 'Contact phone changed'::text;
    if v_group.version = p_expected_version then
      update public.fulfillment_groups set version = version + 1 where id = v_group.id returning * into v_group;
    end if;
  end if;

  if cardinality(v_notes) > 0 then
    select * into v_actor from private.event_actor();
    insert into public.order_events (order_id, fulfillment_group_id, event_type, actor_kind, actor_id, device_id, note)
    values (v_group.order_id, v_group.id, 'details_changed', v_actor.actor_kind, v_actor.actor_id, v_actor.device_id,
            array_to_string(v_notes, '; '));
    perform private.signal_group(v_group.id);
  end if;
  return jsonb_build_object('id', v_group.id, 'status', v_group.status, 'version', v_group.version);
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function
  api.outlet_order(uuid),
  api.release_group_now(uuid, integer),
  api.update_group_pickup(uuid, integer, timestamptz, text)
from public;

grant execute on function
  api.outlet_order(uuid),
  api.release_group_now(uuid, integer),
  api.update_group_pickup(uuid, integer, timestamptz, text)
to authenticated;
