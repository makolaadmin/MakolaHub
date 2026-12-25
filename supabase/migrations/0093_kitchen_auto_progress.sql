-- 0093: Kitchen orders that move along by themselves (ADR-103, owner request 2026-12-23).
-- With division_locations.auto_progress on (Kitchen only), an order is accepted at once, moves to
-- Preparing 5 minutes later and to Ready 30 minutes before the chosen pickup time (an ASAP order
-- at its quoted time). Customers are told it is ready only at the pickup time (announce_at).
-- Paying at the till marks it collected: at once when it is ready, else at the pickup time. One
-- hour after the pickup time an order nobody collected is Unknown (unknown_at) until a manager
-- marks it Collected or Did not show up. A staff Undo stops the automation for that part.

alter table public.division_locations add column auto_progress boolean not null default false;
comment on column public.division_locations.auto_progress is
  'Kitchen only: orders move to Accepted, Preparing and Ready by themselves (ADR-103).';

alter table public.fulfillment_groups
  add column announce_at timestamptz,
  add column unknown_at timestamptz;
comment on column public.fulfillment_groups.announce_at is
  'An automatic Ready is shown to the customer only from this time (ADR-103).';
comment on column public.fulfillment_groups.unknown_at is
  'Ready, but nobody marked it collected within an hour of its pickup time (ADR-103).';
insert into private.mutable_columns (table_name, column_name)
values ('fulfillment_groups', 'announce_at'), ('fulfillment_groups', 'unknown_at')
on conflict do nothing;

-- A change of status ends both marks, unless the change sets announce_at itself.
create function private.reset_auto_marks() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    if new.announce_at is not distinct from old.announce_at then
      new.announce_at := null;
    end if;
    new.unknown_at := null;
  end if;
  return new;
end;
$$;
revoke all on function private.reset_auto_marks() from public, anon, authenticated;
create trigger fulfillment_groups_auto_marks before update of status on public.fulfillment_groups
  for each row execute function private.reset_auto_marks();

-- When a part is due: the time the customer chose, or for ASAP its release plus the prep time.
-- The same rule as the display's card (lib/kds/ticket.ts, dueAt).
create function private.group_pickup_at(p_group public.fulfillment_groups) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select coalesce(p_group.scheduled_for,
                  coalesce(p_group.released_at, o.placed_at)
                  + make_interval(mins => coalesce(p_group.prep_estimate_minutes, dl.prep_minutes_max, 0)))
  from public.orders o, public.division_locations dl
  where o.id = p_group.order_id and dl.id = p_group.division_location_id;
$$;
revoke all on function private.group_pickup_at(public.fulfillment_groups) from public, anon, authenticated;

-- The order's status as a customer sees it: a part ready before its announce time is still Preparing.
create function private.customer_order_status(p_order_id uuid) returns public.order_status
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.fulfillment_groups g where g.order_id = p_order_id and g.status = 'ready' and g.announce_at > now()) then
      (select private.derive_order_status(
                array_agg(case when g.status = 'ready' and g.announce_at > now() then 'preparing'::public.fulfillment_status else g.status end),
                array_agg(g.hold_reason))
       from public.fulfillment_groups g where g.order_id = p_order_id)
    else (select o.status from public.orders o where o.id = p_order_id) end;
$$;
revoke all on function private.customer_order_status(uuid) from public, anon, authenticated;

-- One automatic step, with the same effects as a staff move (print jobs, the ready email,
-- the order's status, the screens' signal). Refused quietly when the part changed meanwhile.
create function private.auto_step(p_group public.fulfillment_groups, p_to public.fulfillment_status,
                                  p_announce_at timestamptz default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v public.fulfillment_groups;
begin
  update public.fulfillment_groups set
    status = p_to,
    hold_reason = null,
    version = version + 1,
    accepted_at = case when p_to = 'accepted' then now() else accepted_at end,
    started_at = case when p_to = 'preparing' then coalesce(started_at, now()) else started_at end,
    ready_at = case when p_to = 'ready' then now() else ready_at end,
    announce_at = case when p_to = 'ready' then p_announce_at else announce_at end,
    completed_at = case when p_to = 'completed' then now() else completed_at end
  where id = p_group.id and version = p_group.version and status = p_group.status
  returning * into v;
  if v.id is null then
    return false;
  end if;
  insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                   note)
  values (v.order_id, v.id, 'status_changed', p_group.status::text, p_to::text, 'system', 'Automatic');
  if p_to = 'accepted' then
    perform private.route_print_jobs('on_accept', v.order_id, v.id);
  elsif p_to = 'ready' then
    perform private.route_print_jobs('on_ready', v.order_id, v.id);
    if v.method = 'pickup' then
      perform private.queue_order_ready(v.order_id, v.id || ':' || v.version);
    end if;
  end if;
  perform private.refresh_payment_status(v.order_id);
  perform private.refresh_order_status(v.order_id);
  perform private.signal_group(v.id);
  return true;
end;
$$;
revoke all on function private.auto_step(public.fulfillment_groups, public.fulfillment_status, timestamptz)
  from public, anon, authenticated;

-- Every minute: one step for each open part at an outlet with auto_progress on.
create function private.auto_progress() returns integer
language plpgsql security definer set search_path = '' as $$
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
      and g.unknown_at is null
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
      elsif now() >= v_pickup + interval '1 hour' then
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
$$;
revoke all on function private.auto_progress() from public, anon, authenticated;
select cron.schedule('auto_progress', '* * * * *', 'select private.auto_progress()');

-- The Kitchen's toggle (Admin → Location → Ordering).
create function api.save_auto_progress(p_division_location_id uuid, p_enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.division_locations;
begin
  select * into v from public.division_locations where id = p_division_location_id for update;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any ((select private.my_outlets('settings.edit'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: changing automatic status needs settings.edit at this outlet'
      using errcode = 'P0001';
  end if;
  if p_enabled is null then
    raise exception 'MAKOLA_INVALID_INPUT: choose whether orders move along by themselves' using errcode = 'P0001';
  end if;
  if p_enabled and (select d.code from public.divisions d where d.id = v.division_id) <> 'kitchen' then
    raise exception 'MAKOLA_INVALID_INPUT: automatic status is for the Kitchen only' using errcode = 'P0001';
  end if;
  if v.auto_progress = p_enabled then
    return;
  end if;
  update public.division_locations set auto_progress = p_enabled where id = v.id;
  perform private.audit('outlet.auto_progress_saved', 'division_location', v.id,
    jsonb_build_object('auto_progress', v.auto_progress), jsonb_build_object('auto_progress', p_enabled),
    v.division_id, v.location_id);
end;
$$;
revoke all on function api.save_auto_progress(uuid, boolean) from public, anon;
grant execute on function api.save_auto_progress(uuid, boolean) to authenticated;

-- A manager settles an Unknown order: the customer collected it, or never came.
create function api.resolve_unknown_order(p_group_id uuid, p_outcome text, p_expected_version integer)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_group public.fulfillment_groups;
  v_order public.orders;
  v_actor record;
  v_to public.fulfillment_status;
begin
  select * into v_group from public.fulfillment_groups where id = p_group_id for update;
  if v_group.id is null or private.my_staff_id() is null
     or not private.has_permission('orders.view', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: no such order group' using errcode = 'P0001';
  end if;
  if not private.has_permission('orders.cancel.after_accept', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: a manager settles orders nobody marked collected' using errcode = 'P0001';
  end if;
  if p_outcome is null or p_outcome not in ('collected', 'no_show') then
    raise exception 'MAKOLA_INVALID_INPUT: choose collected or no_show' using errcode = 'P0001';
  end if;
  if p_expected_version is distinct from v_group.version then
    raise exception 'MAKOLA_STALE: group % is % at version %', v_group.label, v_group.status, v_group.version
      using errcode = 'P0001',
            detail = jsonb_build_object('status', v_group.status, 'version', v_group.version)::text;
  end if;
  if v_group.status <> 'ready' or v_group.unknown_at is null then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: % is not waiting for a decision', v_group.label
      using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where id = v_group.order_id for update;
  select * into v_actor from private.event_actor();
  v_to := case when p_outcome = 'collected' then 'completed' else 'cancelled' end;

  update public.fulfillment_groups set
    status = v_to,
    version = version + 1,
    completed_at = case when v_to = 'completed' then now() else completed_at end,
    cancelled_at = case when v_to = 'cancelled' then now() else cancelled_at end,
    cancel_reason = case when v_to = 'cancelled' then 'Not collected' else cancel_reason end,
    -- Food that was made is not refunded by itself, as for an order past its deadline (0014).
    charge_kept = case when v_to = 'cancelled' then true else charge_kept end
  where id = v_group.id
  returning * into v_group;

  insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                   actor_id, device_id, note)
  values (v_group.order_id, v_group.id, 'status_changed', 'ready', v_to::text, v_actor.actor_kind, v_actor.actor_id,
          v_actor.device_id, case when v_to = 'completed' then 'Collected' else 'Not collected' end);
  perform private.audit(case when v_to = 'completed' then 'order.collected_later' else 'order.not_collected' end,
                        'fulfillment_group', v_group.id, jsonb_build_object('status', 'ready'),
                        jsonb_build_object('status', v_to), v_group.division_id, v_order.location_id);

  if v_to = 'cancelled' then
    update public.notification_outbox set status = 'withdrawn'
    where order_id = v_order.id and status = 'queued' and kind in ('order_ready', 'pickup_reminder');
    -- Unpaid: the pending payment is void once nothing is left to collect. Paid stays paid.
    if not exists (select 1 from public.fulfillment_groups
                   where order_id = v_order.id and status not in ('cancelled', 'completed')) then
      update public.payments set status = 'cancelled', updated_at = now()
      where order_id = v_order.id and status = 'pending';
    end if;
  end if;
  -- Collected but unpaid stays owed, in the till's Unpaid list.

  perform private.refresh_payment_status(v_order.id);
  perform private.refresh_order_status(v_order.id);
  perform private.signal_group(v_group.id);
  return jsonb_build_object('id', v_group.id, 'status', v_group.status, 'version', v_group.version);
end;
$$;
revoke all on function api.resolve_unknown_order(uuid, text, integer) from public, anon;
grant execute on function api.resolve_unknown_order(uuid, text, integer) to authenticated;

-- ── Restated functions ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION private.release_due_groups()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v record;
  v_to public.fulfillment_status;
  v_count integer := 0;
begin
  for v in
    select g.id, g.order_id, o.channel, dl.auto_accept_online, dl.auto_accept_pos, dl.auto_progress
    from public.fulfillment_groups g
    join public.orders o on o.id = g.order_id
    join public.division_locations dl on dl.id = g.division_location_id
    where g.status = 'held' and g.hold_reason = 'scheduled' and g.release_at <= now()
    order by g.release_at, g.id
    for update of g skip locked
  loop
    v_to := case when v.auto_progress or (v.channel = 'online' and v.auto_accept_online) or (v.channel <> 'online' and v.auto_accept_pos)
                 then 'accepted' else 'pending' end::public.fulfillment_status;
    update public.fulfillment_groups set
      status = v_to, hold_reason = null, released_at = now(), version = version + 1,
      accepted_at = case when v_to = 'accepted' then now() end
    where id = v.id;
    insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind)
    values (v.order_id, v.id, 'released', 'held', v_to::text, 'system');
    perform private.route_print_jobs('on_release', v.order_id, v.id);
    if v_to = 'accepted' then
      perform private.route_print_jobs('on_accept', v.order_id, v.id);
    end if;
    perform private.refresh_order_status(v.order_id);
    perform private.signal_group(v.id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

CREATE OR REPLACE FUNCTION private.expire_uncollected()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_order_id uuid;
  v_order public.orders;
  v_group public.fulfillment_groups;
  v_due timestamptz;
  v_count integer := 0;
begin
  insert into public.notification_outbox (kind, recipient, payload, dedupe_key, order_id)
  select 'pickup_reminder', o.contact_email, jsonb_build_object('order_id', o.id, 'collect_by', c.collect_by),
         'pickup_reminder:' || o.id, o.id
  from (select distinct g.order_id from public.fulfillment_groups g
        where g.status = 'ready' and g.method = 'pickup' and g.ready_at is not null) w
  join public.orders o on o.id = w.order_id
  cross join lateral private.order_collection(o.id) c
  where o.contact_email is not null and now() >= c.starts_at + make_interval(mins => c.minutes) / 2
  on conflict (dedupe_key) do nothing;

  for v_order_id in
    select distinct g.order_id from public.fulfillment_groups g
    where g.status = 'ready' and g.method = 'pickup' and now() > private.collect_by(g)
      and g.division_location_id not in (select dl.id from public.division_locations dl where dl.auto_progress)
  loop
    select * into v_order from public.orders where id = v_order_id for update skip locked;
    if v_order.id is null then
      continue;
    end if;
    select c.collect_by into v_due from private.order_collection(v_order_id) c;
    if v_due is null or now() <= v_due then
      continue;
    end if;

    for v_group in
      select * from public.fulfillment_groups
      where order_id = v_order_id and status = 'ready' and method = 'pickup'
        and division_location_id not in (select dl.id from public.division_locations dl where dl.auto_progress)
      order by label
      for update
    loop
      update public.fulfillment_groups set
        status = 'cancelled', version = version + 1, cancelled_at = now(), cancel_reason = 'Not collected',
        charge_kept = true
      where id = v_group.id;

      insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                       note)
      values (v_order_id, v_group.id, 'status_changed', 'ready', 'cancelled', 'system', 'Not collected');

      perform private.audit('order.not_collected', 'fulfillment_group', v_group.id,
                            jsonb_build_object('status', 'ready'),
                            jsonb_build_object('status', 'cancelled', 'collect_by', v_due),
                            v_group.division_id, v_order.location_id);
      perform private.signal_group(v_group.id);
      v_count := v_count + 1;
    end loop;

    -- Nothing more to tell the customer about this order.
    update public.notification_outbox set status = 'withdrawn'
    where order_id = v_order_id and status = 'queued' and kind in ('order_ready', 'pickup_reminder');

    -- Unpaid: the pending payment is void once nothing is left to collect. Paid stays paid.
    if not exists (select 1 from public.fulfillment_groups
                   where order_id = v_order_id and status not in ('cancelled', 'completed')) then
      update public.payments set status = 'cancelled', updated_at = now()
      where order_id = v_order_id and status = 'pending';
    end if;
    perform private.refresh_payment_status(v_order_id);
    perform private.refresh_order_status(v_order_id);
  end loop;
  return v_count;
end;
$function$;

CREATE OR REPLACE FUNCTION private.queue_order_ready(p_order_id uuid, p_trigger text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id;
  if v_order.contact_email is null or not exists (select 1 from private.order_collection(p_order_id)) then
    return;
  end if;
  if exists (
    select 1 from public.notification_outbox n
    where n.order_id = p_order_id and n.kind = 'order_ready' and n.status in ('queued', 'sending', 'sent')
      and n.created_at >= coalesce((select max(e.created_at) from public.order_events e
                                    where e.order_id = p_order_id and e.event_type = 'undone'), '-infinity')) then
    return;
  end if;
  insert into public.notification_outbox (kind, recipient, payload, dedupe_key, order_id, send_after)
  values ('order_ready', v_order.contact_email, jsonb_build_object('order_id', p_order_id),
          'order_ready:' || p_order_id || ':' || p_trigger, p_order_id,
          greatest(now() + interval '60 seconds',
                   (select max(g.announce_at) from public.fulfillment_groups g
                    where g.order_id = p_order_id and g.status = 'ready')))
  on conflict (dedupe_key) do nothing;
end;
$function$;

CREATE OR REPLACE FUNCTION private.customer_order_view(p_order_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'order_ref', o.order_ref,
    'display_number', o.display_number,
    'status', private.customer_order_status(o.id),
    'payment_status', o.payment_status,
    'placed_at', o.placed_at,
    'contact_name', o.contact_name,
    'customer_note', o.customer_note,
    'subtotal_cents', o.subtotal_cents,
    'discount_cents', o.discount_cents,
    'tax_cents', o.tax_cents,
    'fee_cents', o.fee_cents,
    'tip_cents', o.tip_cents,
    'total_cents', o.total_cents,
    'owed_cents', private.order_owed_cents(o.id),
    'due_cents', private.order_due_cents(o.id),
    'can_cancel', private.customer_can_cancel(o.id),
    -- ADR-074: Pay now, its card payment, and refunds.
    'pay_online', o.pay_online,
    'payment', (select jsonb_build_object(
                  'id', p.id, 'status', p.status, 'amount_cents', p.amount_cents, 'expires_at', p.expires_at,
                  'provider_state', p.provider_state, 'failure_message', p.failure_message,
                  'card_brand', p.card_brand, 'card_last4', p.card_last4, 'wallet', p.wallet)
                from public.payments p where p.order_id = o.id and p.method = 'card_online'
                order by p.created_at desc limit 1),
    'refunded_cents', (select coalesce(sum(r.amount_cents), 0) from public.refunds r
                       where r.order_id = o.id and r.status = 'succeeded'),
    'cancel_until', (select min(o.placed_at + make_interval(mins => dl.customer_cancel_window_minutes))
                     from public.fulfillment_groups g
                     join public.division_locations dl on dl.id = g.division_location_id
                     where g.order_id = o.id and g.status in ('pending', 'held')),
    'location', (select jsonb_build_object('name', l.name, 'address_line1', l.address_line1, 'city', l.city,
                                           'region', l.region, 'postal_code', l.postal_code, 'timezone', l.timezone)
                 from public.locations l where l.id = o.location_id),
    'groups', (select jsonb_agg(jsonb_build_object(
                 'label', g.label, 'division', d.name, 'division_code', d.code, 'method', g.method,
                 'status', case when g.status = 'ready' and g.announce_at > now() then 'preparing' else g.status::text end, 'scheduled_for', g.scheduled_for,
                 'ready_estimate', case
                   when g.status = 'ready' and g.announce_at > now() then g.announce_at
                   when g.status in ('ready', 'completed', 'cancelled') then null
                   when g.scheduled_for is not null then g.scheduled_for
                   else coalesce(g.accepted_at, g.released_at, o.placed_at)
                        + make_interval(mins => coalesce(g.prep_estimate_minutes, 0)) end,
                 'ready_at', case when g.announce_at > now() then null else g.ready_at end, 'completed_at', g.completed_at, 'cancelled_at', g.cancelled_at,
                 'total_cents', g.total_cents, 'owed_cents', private.group_owed_cents(g),
                 'cancel_reason', case when g.status = 'cancelled' then g.cancel_reason end,
                 'items', (select jsonb_agg(jsonb_build_object(
                             'name', i.product_name, 'variant_name', i.variant_name, 'quantity', i.quantity,
                             'line_subtotal_cents', i.line_subtotal_cents, 'line_total_cents', i.line_total_cents,
                             'removed', private.item_removed(i.id),
                             'modifiers', (select coalesce(jsonb_agg(m.option_name order by m.option_name), '[]')
                                           from public.order_item_modifiers m where m.order_item_id = i.id))
                           order by i.line_number)
                           from public.order_items i where i.fulfillment_group_id = g.id))
               order by g.label)
               from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
               where g.order_id = o.id)
  )
  from public.orders o where o.id = p_order_id;
$function$;

CREATE OR REPLACE FUNCTION api.my_orders(p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_customer uuid := private.my_customer_id();
begin
  if v_customer is null then
    raise exception 'MAKOLA_FORBIDDEN: sign in to see your orders' using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(x.row order by x.placed_at desc)
    from (
      select o.placed_at, jsonb_build_object(
        'order_ref', o.order_ref, 'display_number', o.display_number, 'status', private.customer_order_status(o.id),
        'payment_status', o.payment_status, 'placed_at', o.placed_at,
        -- What it costs now; a cancelled order keeps the total it had.
        'total_cents', case when exists (select 1 from public.fulfillment_groups g
                                         where g.order_id = o.id and (g.status <> 'cancelled' or g.charge_kept))
                            then private.order_owed_cents(o.id) else o.total_cents end,
        'item_count', (select coalesce(sum(i.quantity), 0) from public.order_items i
                       join public.fulfillment_groups g on g.id = i.fulfillment_group_id where g.order_id = o.id),
        'summary', (select string_agg(i.product_name, ', ' order by g.label, i.line_number)
                    from public.order_items i
                    join public.fulfillment_groups g on g.id = i.fulfillment_group_id where g.order_id = o.id),
        'divisions', (select jsonb_agg(distinct d.name) from public.fulfillment_groups g
                      join public.divisions d on d.id = g.division_id where g.order_id = o.id)) as row
      from public.orders o
      where o.customer_id = any (private.my_customer_ids()) and o.channel = 'online'
      order by o.placed_at desc
      limit least(greatest(coalesce(p_limit, 20), 1), 100)
    ) x
  ), '[]'::jsonb);
end;
$function$;

CREATE OR REPLACE FUNCTION private.group_json(p_group_id uuid, p_staff boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'id', g.id, 'label', g.label, 'division_id', g.division_id, 'division_code', d.code,
    'division_location_id', g.division_location_id, 'method', g.method,
    'status', case when not p_staff and g.status = 'ready' and g.announce_at > now() then 'preparing' else g.status::text end,
    'hold_reason', g.hold_reason, 'scheduled_for', g.scheduled_for, 'release_at', g.release_at,
    'version', g.version, 'unknown_at', g.unknown_at, 'announce_at', g.announce_at, 'subtotal_cents', g.subtotal_cents, 'discount_cents', g.discount_cents,
    'tax_cents', g.tax_cents, 'fee_cents', g.fee_cents, 'tip_cents', g.tip_cents, 'total_cents', g.total_cents,
    'owed_cents', private.group_owed_cents(g), 'charge_kept', g.charge_kept,
    'prep_estimate_minutes', g.prep_estimate_minutes, 'accepted_at', g.accepted_at, 'ready_at', g.ready_at,
    'completed_at', g.completed_at, 'cancelled_at', g.cancelled_at,
    'delivery_address', g.delivery_address,
    'items', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', i.id, 'line_number', i.line_number, 'name', i.product_name, 'variant_name', i.variant_name,
        'kitchen_name', case when p_staff then i.kitchen_name end, 'quantity', i.quantity,
        'unit_of_measure', i.unit_of_measure, 'unit_price_cents', i.unit_price_cents,
        'modifiers_unit_cents', i.modifiers_unit_cents, 'line_subtotal_cents', i.line_subtotal_cents,
        'discount_cents', i.line_discount_cents + i.order_discount_alloc_cents, 'tax_cents', i.tax_cents,
        'line_total_cents', i.line_total_cents, 'notes', i.notes,
        'removed', private.item_removed(i.id),
        'requires_preparation', case when p_staff then i.requires_preparation end,
        'prep_station_id', case when p_staff then i.prep_station_id end,
        'modifiers', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                         'group', m.group_name, 'option', m.option_name,
                         'kitchen_name', case when p_staff then m.kitchen_name end,
                         'price_delta_cents', m.price_delta_cents)) order by m.group_name, m.option_name), '[]')
                      from public.order_item_modifiers m where m.order_item_id = i.id)
      )) order by i.line_number)
      from public.order_items i where i.fulfillment_group_id = g.id), '[]')
  )
  from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
  where g.id = p_group_id;
$function$;

CREATE OR REPLACE FUNCTION api.outlet_settings(p_division_location_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.division_locations;
  v_location public.locations;
  v_tz text;
  v_today date;
begin
  select * into v from public.division_locations where id = p_division_location_id;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any ((select private.my_outlets('settings.view'))::uuid[])
             or v.id = any ((select private.my_outlets('orders.view'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: viewing outlet settings needs settings.view or orders.view at this outlet'
      using errcode = 'P0001';
  end if;
  select * into v_location from public.locations l where l.id = v.location_id;
  v_tz := v_location.timezone;
  v_today := (now() at time zone v_tz)::date;

  return jsonb_build_object(
    'division_location_id', v.id,
    'timezone', v_tz,
    'today', v_today,
    'can_edit', v.id = any ((select private.my_outlets('settings.edit'))::uuid[]),
    'can_pause', v.id = any ((select private.my_outlets('settings.edit'))::uuid[])
                 or v.id = any ((select private.my_outlets('orders.pause_online'))::uuid[]),
    'online_ordering_enabled', v.online_ordering_enabled,
    'pos_enabled', v.pos_enabled,
    'allow_guest_checkout', v.allow_guest_checkout,
    'prep_minutes_min', v.prep_minutes_min,
    'prep_minutes_max', v.prep_minutes_max,
    'last_order_cutoff_minutes', v.last_order_cutoff_minutes,
    'customer_cancel_window_minutes', v.customer_cancel_window_minutes,
    'collection_deadline_minutes', v.collection_deadline_minutes,
    'require_payment_before_handover', v.require_payment_before_handover,
    'allowed_pos_methods', to_jsonb(v.allowed_pos_methods),
    'auto_accept_online', v.auto_accept_online,  -- 0049
    'auto_accept_pos', v.auto_accept_pos,
    'auto_progress', v.auto_progress,  -- 0093
    'location_id', v_location.id,
    'require_registered_pos_terminal', v_location.require_registered_pos_terminal,
    'can_edit_location', private.can_edit_location(v_location.id),
    'delivery_enabled', v.delivery_enabled,
    'card_payments_enabled', v.card_payments_enabled,  -- ADR-074
    'card_payment_minutes', v.card_payment_minutes,
    'delivery', jsonb_build_object(
      'origin_latitude', v.delivery_origin_latitude,
      'origin_longitude', v.delivery_origin_longitude,
      'minimum_cents', v.delivery_minimum_cents,
      'free_from_cents', v.free_delivery_threshold_cents,
      'tiers', (select coalesce(jsonb_agg(jsonb_build_object('up_to_miles', t.up_to_miles, 'fee_cents', t.fee_cents)
                                          order by t.up_to_miles), '[]'::jsonb)
                from public.delivery_fee_tiers t where t.division_location_id = v.id)),
    'paused', coalesce(v.ordering_paused_until > now(), false),
    'paused_until', case when v.ordering_paused_until > now() and v.ordering_paused_until <> 'infinity'
                         then v.ordering_paused_until end,
    'open_now', private.outlet_is_open(v.id, now()),
    'taking_orders_now', private.outlet_is_open(v.id, now())
                         and private.outlet_is_open(v.id, now() + make_interval(mins => v.last_order_cutoff_minutes)),
    'hours', (select coalesce(jsonb_agg(jsonb_build_object(
                'weekday', h.weekday, 'opens_at', private.hhmm(h.opens_at), 'closes_at', private.hhmm(h.closes_at))
                order by h.weekday, h.opens_at), '[]'::jsonb)
              from public.division_location_hours h where h.division_location_id = v.id),
    'special_days', (select coalesce(jsonb_agg(jsonb_build_object(
                       'date', d.date, 'is_closed', d.is_closed, 'note', d.note,
                       'hours', d.hours) order by d.date), '[]'::jsonb)
                     from (select s.date, bool_or(s.is_closed) as is_closed, max(s.note) as note,
                                  coalesce(jsonb_agg(jsonb_build_object(
                                    'opens_at', private.hhmm(s.opens_at), 'closes_at', private.hhmm(s.closes_at))
                                    order by s.opens_at) filter (where not s.is_closed), '[]'::jsonb) as hours
                           from public.division_location_special_hours s
                           where s.division_location_id = v.id and s.date >= v_today
                           group by s.date) d)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION private.kds_board(p_division_location_id uuid, p_screen kds_screens, p_known text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_ready_minutes integer := coalesce(p_screen.ready_visible_minutes, 10);
  v_upcoming boolean := coalesce(p_screen.show_held_scheduled, true);
  v_channels public.order_channel[] := p_screen.show_channels;
  v_stations uuid[] := coalesce(p_screen.station_ids, '{}');
  v_outlet public.division_locations;
  v_ids uuid[];
  v_recall uuid[];
  v_version text;
  v_until timestamptz;
begin
  select * into v_outlet from public.division_locations where id = p_division_location_id;
  -- Today and the next three days, in the outlet's time zone (the screen's day tabs, ADR-103).
  select (date_trunc('day', now() at time zone l.timezone) + interval '4 days') at time zone l.timezone
  into v_until from public.locations l where l.id = v_outlet.location_id;

  select coalesce(array_agg(g.id order by coalesce(g.released_at, o.placed_at), g.id), '{}') into v_ids
  from public.fulfillment_groups g join public.orders o on o.id = g.order_id
  where g.division_location_id = p_division_location_id
    and (g.status in ('pending', 'accepted', 'preparing')
         or (g.status = 'ready' and case when v_outlet.auto_progress then g.unknown_at is null
                                         else g.ready_at > now() - make_interval(mins => v_ready_minutes) end)
         or (g.status = 'held' and g.hold_reason = 'scheduled' and v_upcoming
             and coalesce(g.scheduled_for, g.release_at) < v_until)
         or (g.status = 'cancelled' and g.cancelled_at > now() - interval '2 minutes'))
    and (v_channels is null or o.channel = any (v_channels))
    and (not o.pay_online or o.paid_online_at is not null)  -- ADR-074
    and not private.kds_hidden(g);

  select coalesce(array_agg(g.id order by coalesce(g.completed_at, g.cancelled_at) desc), '{}') into v_recall
  from public.fulfillment_groups g join public.orders o on o.id = g.order_id
  where g.division_location_id = p_division_location_id
    and ((g.status = 'completed' and g.completed_at > now() - interval '30 minutes')
         or (g.status = 'cancelled' and g.cancelled_at > now() - interval '30 minutes')
         or (g.status = 'ready' and case when v_outlet.auto_progress then g.unknown_at > now() - interval '30 minutes'
                                         else g.ready_at <= now() - make_interval(mins => v_ready_minutes) end))
    and (v_channels is null or o.channel = any (v_channels))
    and (not o.pay_online or o.paid_online_at is not null);  -- ADR-074

  -- Changes with any group's version, membership, the screen or Kitchen settings, or
  -- the minute (lanes age out: ready after N minutes, cancelled after 2).
  select md5(coalesce(string_agg(g.id::text || ':' || g.version, ',' order by g.id), '')
             || '|' || coalesce(array_to_string(v_ids, ','), '')
             || '|' || coalesce(array_to_string(v_recall, ','), '')
             || '|' || coalesce(p_screen.updated_at::text, '') || '|' || coalesce(v_outlet.updated_at::text, '')
             -- The other part of a mixed order, and the ticks (ADR-095).
             || '|' || coalesce((select string_agg(s.id::text || ':' || s.version, ',' order by s.id)
                                 from public.fulfillment_groups s
                                 where s.order_id in (select g2.order_id from public.fulfillment_groups g2
                                                      where g2.id = any (v_ids))
                                   and not (s.id = any (v_ids))), '')
             || '|' || coalesce((select string_agg(p.order_item_id::text, ',' order by p.order_item_id)
                                 from public.kds_item_picks p where p.fulfillment_group_id = any (v_ids)), '')
             -- Paid, refunded or voided: the ticket shows it, and paying may move no part (0085).
             || '|' || coalesce((select string_agg(o.id::text || ':' || o.payment_status, ',' order by o.id)
                                 from public.orders o
                                 where o.id in (select g3.order_id from public.fulfillment_groups g3
                                                where g3.id = any (v_ids))), '')
             || '|' || to_char(now(), 'YYYYMMDDHH24MI'))
  into v_version
  from public.fulfillment_groups g where g.id = any (v_ids || v_recall);

  if p_known is not null and p_known = v_version then
    return jsonb_build_object('not_modified', true, 'board_version', v_version, 'server_now', now());
  end if;

  return jsonb_build_object(
    'board_version', v_version,
    'server_now', now(),
    'outlet', (select jsonb_build_object('id', dl.id, 'division', dv.name, 'division_code', dv.code,
                                         'location', l.name, 'timezone', l.timezone,
                                         'require_payment_before_handover', dl.require_payment_before_handover,
                                         'auto_progress', dl.auto_progress)
               from public.division_locations dl
               join public.divisions dv on dv.id = dl.division_id
               join public.locations l on l.id = dl.location_id
               where dl.id = p_division_location_id),
    'screen', jsonb_build_object(
      'name', coalesce(p_screen.name, 'Kitchen display'), 'allow_complete', coalesce(p_screen.allow_complete, true),
      'show_held_scheduled', v_upcoming, 'sound_on_new', coalesce(p_screen.sound_on_new, true),
      'ready_visible_minutes', v_ready_minutes, 'late_warn_percent', coalesce(p_screen.late_warn_percent, 80),
      'late_alert_percent', coalesce(p_screen.late_alert_percent, 100), 'stations', cardinality(v_stations) > 0,
      'warning_minutes', coalesce(v_outlet.kds_warning_minutes, 10),
      'late_minutes', coalesce(v_outlet.kds_late_minutes, 20),
      'scheduled_lead_minutes', coalesce(v_outlet.kds_scheduled_lead_minutes, 240)),
    'groups', coalesce((select jsonb_agg(private.kds_ticket(g, v_stations) order by x.ord)
                        from unnest(v_ids) with ordinality x(id, ord)
                        join public.fulfillment_groups g on g.id = x.id), '[]'::jsonb),
    'recall', coalesce((select jsonb_agg(jsonb_build_object(
                          'id', g.id, 'version', g.version, 'label', g.label, 'number', o.display_number,
                          'status', g.status, 'customer', private.short_name(o.contact_name),
                          'ready_at', g.ready_at,
                          'at', coalesce(g.completed_at, g.cancelled_at, g.ready_at), 'cancel_reason', g.cancel_reason)
                          order by x.ord)
                        from unnest(v_recall) with ordinality x(id, ord)
                        join public.fulfillment_groups g on g.id = x.id
                        join public.orders o on o.id = g.order_id), '[]'::jsonb));
end;
$function$;
