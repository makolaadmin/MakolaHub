-- One order, two parts (M5.4, ADR-090): what each screen, email and report reads.
-- Items show how many were taken out; orders and parts show what is owed now; the amount
-- due at the till is what is owed less what was paid and not refunded. Function bodies are
-- the current ones (the snapshot after 0075) with these changes only.

-- What the customer still has to pay: never below zero. Money taken at the counter for a
-- part cancelled afterwards is handed back there.
create function private.order_due_cents(p_order_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(private.order_owed_cents(p_order_id)
                  - coalesce((select sum(p.amount_cents) from public.payments p
                              where p.order_id = p_order_id and p.status = 'succeeded'), 0)
                  + coalesce((select sum(r.amount_cents) from public.refunds r
                              where r.order_id = p_order_id and r.status in ('requested', 'sent', 'succeeded')), 0),
                  0)::bigint;
$$;

-- What was taken out of one line, for the views.
create function private.item_removed(p_item_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'quantity', coalesce(sum(r.quantity), 0),
    'total_cents', coalesce(sum(r.total_cents), 0),
    'reason', (array_agg(r.reason order by r.created_at desc, r.id))[1])
  from public.order_item_removals r where r.order_item_id = p_item_id;
$$;

revoke all on function private.order_due_cents(uuid), private.item_removed(uuid) from public, anon, authenticated;

-- ── Refund one part ────────────────────────────────────────────────────────────────────────
-- With a part, payments.refund is needed for that part's outlet only, and the refund is at
-- most what the part still holds (ADR-083). Without one, the whole order as before.
drop function api.request_refund(uuid, text);
create function api.request_refund(p_order_id uuid, p_reason text, p_group_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_outlets uuid[];
  v_group public.fulfillment_groups;
  v_order public.orders;
  v_pay public.payments;
  v_remaining bigint;
  v_id uuid;
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  if p_group_id is null then
    select array_agg(division_location_id) into v_outlets from public.fulfillment_groups where order_id = p_order_id;
  else
    select * into v_group from public.fulfillment_groups where id = p_group_id and order_id = p_order_id;
    v_outlets := case when v_group.id is null then null else array[v_group.division_location_id] end;
  end if;
  if v_outlets is null or not v_outlets <@ private.my_outlets('payments.refund') then
    raise exception 'MAKOLA_FORBIDDEN: refunds need payments.refund for this order' using errcode = 'P0001';
  end if;
  if not private.recent_totp(300) then
    raise exception 'MAKOLA_STEP_UP_REQUIRED: enter a code from your authenticator app' using errcode = 'P0001';
  end if;
  if char_length(v_reason) not between 3 and 300 then
    raise exception 'MAKOLA_INVALID_INPUT: give a reason (3–300 characters)' using errcode = 'P0001';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  select * into v_pay from public.payments
  where order_id = p_order_id and method = 'card_online' and status = 'succeeded'
  order by succeeded_at desc limit 1 for update;
  if v_pay.id is null then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this order has no card payment to refund' using errcode = 'P0001';
  end if;
  v_remaining := v_pay.amount_cents - private.refund_committed(v_pay.id);
  if v_group.id is not null then
    -- The part's own total, less what was taken out of it and what was refunded for it.
    v_remaining := least(v_remaining,
                         v_group.total_cents - (select r.total_cents from private.group_removed(v_group.id) r)
                         - coalesce((select sum(f.amount_cents) from public.refunds f
                                     where f.fulfillment_group_id = v_group.id
                                       and f.order_item_removal_id is null
                                       and f.status in ('requested', 'sent', 'succeeded')), 0));
  end if;
  if v_remaining <= 0 then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this payment is already refunded' using errcode = 'P0001';
  end if;

  v_id := private.queue_part_refund(v_pay, 'staff', v_remaining, v_reason, private.my_staff_id(), v_group.id, null);
  perform private.audit('payment.refund_requested', 'payment', v_pay.id, null,
                        jsonb_build_object('order_id', p_order_id, 'refund_id', v_id, 'amount_cents', v_remaining,
                                           'reason', v_reason, 'fulfillment_group_id', v_group.id),
                        v_group.division_id, v_order.location_id);
  perform private.refresh_payment_status(p_order_id);
  perform private.signal_order(p_order_id);
  return jsonb_build_object('refund_id', v_id, 'amount_cents', v_remaining);
end;
$$;
revoke all on function api.request_refund(uuid, text, uuid) from public, anon;
grant execute on function api.request_refund(uuid, text, uuid) to authenticated;

-- A queued ready email or reminder is withdrawn once its order is no longer all ready.
CREATE OR REPLACE FUNCTION "api"."claim_notifications"("p_limit" integer DEFAULT 20) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_ids uuid[];
begin
  if p_limit is null or p_limit not between 1 and 100 then
    raise exception 'MAKOLA_INVALID_INPUT: limit must be 1–100' using errcode = 'P0001';
  end if;
  -- A row whose order or group is gone from the waiting state is withdrawn, not sent.
  -- Since ADR-090 these are per order (no group): withdrawn once the order is no longer all ready.
  update public.notification_outbox n set status = 'withdrawn'
  where n.status = 'queued' and n.kind in ('order_ready', 'pickup_reminder')
    and ((n.fulfillment_group_id is not null
          and exists (select 1 from public.fulfillment_groups g
                      where g.id = n.fulfillment_group_id and g.status <> 'ready'))
         or (n.fulfillment_group_id is null and n.order_id is not null
             and not exists (select 1 from private.order_collection(n.order_id))));
  update public.notification_outbox n set status = 'withdrawn'
  where n.status = 'queued' and n.kind = 'kitchen_missed_order'
    and exists (select 1 from public.fulfillment_groups g
                where g.id = n.fulfillment_group_id and g.status <> 'pending');

  select array_agg(id) into v_ids from (
    select id from public.notification_outbox
    where send_after <= now()
      and ((status = 'queued' and (next_attempt_at is null or next_attempt_at <= now()))
           or (status = 'sending' and next_attempt_at <= now()))
    order by send_after
    limit p_limit
    for update skip locked
  ) due;

  if v_ids is null then
    return '[]'::jsonb;
  end if;
  update public.notification_outbox
  set status = 'sending', attempts = attempts + 1, next_attempt_at = now() + interval '10 minutes'
  where id = any (v_ids);

  return (select coalesce(jsonb_agg(private.notification_view(n) order by n.send_after), '[]'::jsonb)
          from public.notification_outbox n where n.id = any (v_ids));
end;
$$;

-- The till takes what is owed now, not what was ordered.
CREATE OR REPLACE FUNCTION "api"."record_counter_payment"("p_order_id" "uuid", "p_method" "public"."payment_method", "p_amount_cents" bigint, "p_received_cents" bigint DEFAULT NULL::bigint) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_order public.orders;
  v_outlets uuid[];
  v_outstanding bigint;
  v_payment_id uuid;
  v_staff_id uuid := private.my_staff_id();
  v_status public.order_payment_status;
  v_actor record;
  v_group uuid;
begin
  if v_staff_id is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  if p_method not in ('cash', 'card_present') then
    raise exception 'MAKOLA_INVALID_INPUT: counter payments are cash or card_present' using errcode = 'P0001';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  select array_agg(division_location_id) into v_outlets from public.fulfillment_groups where order_id = p_order_id;
  if v_order.id is null or not coalesce(
       v_outlets <@ private.my_outlets('orders.fulfill') or v_outlets <@ private.my_outlets('pos.payment.record'), false)
  then
    raise exception 'MAKOLA_FORBIDDEN: you cannot take payment for this order' using errcode = 'P0001';
  end if;
  -- Counter staff take payment on a registered terminal; fulfilment staff may also
  -- take it in Admin (M2.5). A terminal in the request is recorded either way.
  perform private.pos_terminal(v_order.location_id, not v_outlets <@ private.my_outlets('orders.fulfill'));
  perform private.require_pos_unlocked();
  if v_order.status = 'cancelled' or v_order.payment_status = 'voided' then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: the order is cancelled' using errcode = 'P0001';
  end if;
  if v_order.pay_online and v_order.paid_online_at is null then  -- ADR-074
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this order is waiting for its online payment' using errcode = 'P0001';
  end if;

  -- What is owed now: cancelled parts and items taken out are not paid for (ADR-090).
  v_outstanding := private.order_due_cents(p_order_id);
  if v_outstanding <= 0 then
    raise exception 'MAKOLA_INVALID_INPUT: the order is already paid' using errcode = 'P0001';
  end if;
  if p_amount_cents is distinct from v_outstanding then
    raise exception 'MAKOLA_INVALID_INPUT: the payment must be the full % cents', v_outstanding using errcode = 'P0001';
  end if;
  if p_method = 'cash' and (p_received_cents is null or p_received_cents < p_amount_cents) then
    raise exception 'MAKOLA_INVALID_INPUT: cash received must cover the amount' using errcode = 'P0001';
  end if;
  if p_method <> 'cash' and p_received_cents is not null then
    raise exception 'MAKOLA_INVALID_INPUT: only cash has an amount received' using errcode = 'P0001';
  end if;

  insert into public.payments (order_id, method, status, amount_cents, collected_by_staff_id, received_cents,
                               change_cents, succeeded_at)
  values (p_order_id, p_method, 'succeeded', p_amount_cents, v_staff_id, p_received_cents,
          p_received_cents - p_amount_cents, now())
  returning id into v_payment_id;
  update public.payments set status = 'cancelled'
  where order_id = p_order_id and method = 'pay_at_pickup' and status = 'pending';

  v_status := private.refresh_payment_status(p_order_id);
  select * into v_actor from private.event_actor();
  insert into public.order_events (order_id, event_type, to_status, actor_kind, actor_id, device_id, note)
  values (p_order_id, 'payment_recorded', v_status::text, v_actor.actor_kind, v_actor.actor_id, v_actor.device_id,
          p_method::text);
  perform private.audit('payment.record', 'payment', v_payment_id, null,
                        jsonb_build_object('order_id', p_order_id, 'method', p_method, 'amount_cents', p_amount_cents),
                        null, v_order.location_id);
  perform private.route_print_jobs('on_payment', p_order_id);
  for v_group in select id from public.fulfillment_groups where order_id = p_order_id loop
    perform private.signal_group(v_group);
  end loop;

  return jsonb_build_object('payment_id', v_payment_id, 'payment_status', v_status,
                            'change_cents', p_received_cents - p_amount_cents);
end;
$$;

-- Items say what was taken out of them; a part says what it costs now.
CREATE OR REPLACE FUNCTION "private"."group_json"("p_group_id" "uuid", "p_staff" boolean) RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'id', g.id, 'label', g.label, 'division_id', g.division_id, 'division_code', d.code,
    'division_location_id', g.division_location_id, 'method', g.method, 'status', g.status,
    'hold_reason', g.hold_reason, 'scheduled_for', g.scheduled_for, 'release_at', g.release_at,
    'version', g.version, 'subtotal_cents', g.subtotal_cents, 'discount_cents', g.discount_cents,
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
$$;

-- The amount due is what is owed now; the page also gets the order's deadline.
CREATE OR REPLACE FUNCTION "api"."outlet_order"("p_group_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
    'collect_by', private.collect_by(v_group),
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

-- The till sees what is owed and due now, and what was taken out (0074's units kept).
CREATE OR REPLACE FUNCTION "private"."pos_order_json"("p_order_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'id', o.id,
    'number', o.display_number,
    'order_ref', o.order_ref,
    'channel', o.channel,
    'status', o.status,
    'payment_status', o.payment_status,
    'placed_at', o.placed_at,
    'customer', o.contact_name,
    'phone', o.contact_phone_e164,
    'note', o.customer_note,
    'addon_to', (select r.display_number from public.orders r where r.id = o.related_order_id),
    'addons', (select coalesce(jsonb_agg(a.display_number order by a.placed_at), '[]'::jsonb)
               from public.orders a where a.related_order_id = o.id and a.status <> 'cancelled'),
    'placed_by', (select s.display_name from public.staff_members s where s.id = o.assisted_by_staff_id),
    'placed_by_me', o.assisted_by_staff_id = private.my_staff_id(),
    'terminal', (select d.name from public.devices d where d.id = o.pos_device_id),
    'subtotal_cents', o.subtotal_cents,
    'discount_cents', o.discount_cents,
    'tax_cents', o.tax_cents,
    'total_cents', o.total_cents,
    'owed_cents', private.order_owed_cents(o.id),
    'due_cents', private.order_due_cents(o.id),
    'paid_cents', (select coalesce(sum(p.amount_cents), 0) from public.payments p
                   where p.order_id = o.id and p.status = 'succeeded'),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('method', p.method, 'amount_cents', p.amount_cents,
                                                              'change_cents', p.change_cents, 'at', p.succeeded_at)
                                           order by p.succeeded_at), '[]'::jsonb)
                 from public.payments p where p.order_id = o.id and p.status = 'succeeded'),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object(
                 'id', g.id, 'label', g.label, 'division', d.name, 'division_code', d.code, 'method', g.method,
                 'status', g.status, 'hold_reason', g.hold_reason, 'scheduled_for', g.scheduled_for,
                 'ready_at', g.ready_at, 'cancel_reason', g.cancel_reason, 'division_location_id', g.division_location_id,
                 'items', (select coalesce(jsonb_agg(jsonb_build_object(
                             'name', i.product_name, 'variant', i.variant_name, 'quantity', i.quantity,
                             'unit', i.unit_of_measure,
                             'removed_quantity', (private.item_removed(i.id) ->> 'quantity')::numeric,
                             'line_total_cents', i.line_total_cents, 'note', i.notes,
                             'modifiers', (select coalesce(jsonb_agg(m.option_name order by m.id), '[]'::jsonb)
                                           from public.order_item_modifiers m where m.order_item_id = i.id))
                             order by i.line_number), '[]'::jsonb)
                           from public.order_items i where i.fulfillment_group_id = g.id))
               order by g.label), '[]'::jsonb)
               from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
               where g.order_id = o.id))
  from public.orders o where o.id = p_order_id;
$$;

-- The customer's order page: what was taken out and why, and what is owed now.
CREATE OR REPLACE FUNCTION "private"."customer_order_view"("p_order_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'order_ref', o.order_ref,
    'display_number', o.display_number,
    'status', o.status,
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
                 'status', g.status, 'scheduled_for', g.scheduled_for,
                 'ready_estimate', case
                   when g.status in ('ready', 'completed', 'cancelled') then null
                   when g.scheduled_for is not null then g.scheduled_for
                   else coalesce(g.accepted_at, g.released_at, o.placed_at)
                        + make_interval(mins => coalesce(g.prep_estimate_minutes, 0)) end,
                 'ready_at', g.ready_at, 'completed_at', g.completed_at, 'cancelled_at', g.cancelled_at,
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
$$;

-- Emails: what is owed now, what was taken out, and what changed.
CREATE OR REPLACE FUNCTION "private"."notification_view"("p_row" "public"."notification_outbox") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'id', p_row.id,
    'kind', p_row.kind,
    'recipient', p_row.recipient,
    'order', jsonb_build_object(
      'order_ref', o.order_ref, 'display_number', o.display_number, 'contact_name', o.contact_name,
      'placed_at', o.placed_at, 'total_cents', o.total_cents, 'payment_status', o.payment_status,
      'owed_cents', private.order_owed_cents(o.id), 'due_cents', private.order_due_cents(o.id),
      'paid_by_card', exists (select 1 from public.payments p where p.order_id = o.id
                              and p.method = 'card_online' and p.status = 'succeeded'),
      'channel', o.channel),
    'location', jsonb_build_object(
      'name', l.name, 'address', l.address_line1 || ', ' || l.city || ', ' || l.region || ' ' || l.postal_code,
      'phone', l.phone_e164, 'timezone', l.timezone),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object(
                 'label', g.label, 'division', d.name, 'division_code', d.code, 'method', g.method,
                 'status', g.status, 'scheduled_for', g.scheduled_for, 'ready_at', g.ready_at,
                 'released_at', coalesce(g.released_at, g.created_at),
                 'collect_by', private.collect_by(g),
                 'prep_minutes_max', dl.prep_minutes_max,
                 'collection_deadline_minutes', dl.collection_deadline_minutes,
                 'alert_minutes', dl.kds_alert_minutes,
                 'items', (select coalesce(jsonb_agg(jsonb_build_object(
                             'name', i.product_name, 'variant_name', i.variant_name, 'quantity', i.quantity,
                             'line_subtotal_cents', i.line_subtotal_cents,
                             'removed_quantity', (private.item_removed(i.id) ->> 'quantity')::numeric)
                             order by i.line_number), '[]'::jsonb)
                           from public.order_items i where i.fulfillment_group_id = g.id))
                 order by g.label), '[]'::jsonb)
               from public.fulfillment_groups g
               join public.divisions d on d.id = g.division_id
               join public.division_locations dl on dl.id = g.division_location_id
               where g.order_id = o.id
                 and (p_row.fulfillment_group_id is null or g.id = p_row.fulfillment_group_id)),
    -- "Your order has changed" (ADR-090): what changed since the email was queued.
    'changes', case when p_row.kind = 'order_adjusted' then jsonb_build_object(
      'removed', (select coalesce(jsonb_agg(jsonb_build_object(
                    'name', i.product_name, 'variant_name', i.variant_name, 'quantity', r.quantity,
                    'unit', i.unit_of_measure, 'total_cents', r.total_cents, 'reason', r.reason)
                    order by r.created_at, r.id), '[]'::jsonb)
                  from public.order_item_removals r join public.order_items i on i.id = r.order_item_id
                  where r.order_id = o.id and r.created_at >= (p_row.payload ->> 'since')::timestamptz),
      'cancelled', (select coalesce(jsonb_agg(jsonb_build_object(
                      'division', d.name, 'reason', g.cancel_reason, 'total_cents', g.total_cents)
                      order by g.label), '[]'::jsonb)
                    from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
                    where g.order_id = o.id and g.status = 'cancelled' and not g.charge_kept
                      and g.cancelled_at >= (p_row.payload ->> 'since')::timestamptz),
      'all_cancelled', not exists (select 1 from public.fulfillment_groups g
                                   where g.order_id = o.id and g.status <> 'cancelled'),
      'refund_cents', (select coalesce(sum(f.amount_cents), 0) from public.refunds f
                       where f.order_id = o.id and f.kind::text = 'order_change'
                         and f.status in ('requested', 'sent', 'succeeded')
                         and f.created_at >= (p_row.payload ->> 'since')::timestamptz)) end)
  from public.orders o
  join public.locations l on l.id = o.location_id
  where o.id = p_row.order_id;
$$;

-- Display tickets show what is left to make, and what was taken out.
CREATE OR REPLACE FUNCTION "private"."kds_ticket"("p_group" "public"."fulfillment_groups", "p_station_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'id', p_group.id, 'version', p_group.version, 'label', p_group.label, 'number', o.display_number,
    'status', p_group.status, 'hold_reason', p_group.hold_reason, 'method', p_group.method,
    'channel', o.channel, 'origin_app', o.origin_app, 'external_source', o.external_source,
    'customer', private.short_name(o.contact_name), 'order_note', o.customer_note,
    'addon_to', (select r.display_number from public.orders r where r.id = o.related_order_id),
    'placed_at', o.placed_at, 'released_at', p_group.released_at, 'release_at', p_group.release_at,
    'scheduled_for', p_group.scheduled_for, 'accepted_at', p_group.accepted_at, 'started_at', p_group.started_at,
    'ready_at', p_group.ready_at, 'completed_at', p_group.completed_at, 'cancelled_at', p_group.cancelled_at,
    'cancel_reason', p_group.cancel_reason,
    'prep_minutes', coalesce(p_group.prep_estimate_minutes, dl.prep_minutes_max),
    'payment', jsonb_build_object(
      'status', o.payment_status,
      'methods', coalesce((select jsonb_agg(distinct p.method) from public.payments p
                           where p.order_id = o.id and p.status = 'succeeded'), '[]'::jsonb),
      'due_method', (select p.method from public.payments p
                     where p.order_id = o.id and p.status = 'pending' order by p.created_at limit 1)),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'quantity', i.quantity - (private.item_removed(i.id) ->> 'quantity')::numeric,
        'name', coalesce(i.kitchen_name, i.product_name),
        'variant', i.variant_name, 'notes', i.notes, 'requires_preparation', i.requires_preparation,
        'modifiers', coalesce((select jsonb_agg(coalesce(m.kitchen_name, m.option_name) order by m.created_at, m.id)
                               from public.order_item_modifiers m where m.order_item_id = i.id), '[]'::jsonb))
        order by i.line_number)
      from public.order_items i
      where i.fulfillment_group_id = p_group.id
        and (cardinality(p_station_ids) = 0 or i.prep_station_id = any (p_station_ids))
        and i.quantity > (private.item_removed(i.id) ->> 'quantity')::numeric), '[]'::jsonb),
    -- Taken out while packing or cooking (ADR-090): shown so nobody makes or packs it.
    'removed', coalesce((
      select jsonb_agg(jsonb_build_object('name', coalesce(i.kitchen_name, i.product_name), 'variant', i.variant_name,
                                          'quantity', r.quantity) order by r.created_at, r.id)
      from public.order_item_removals r join public.order_items i on i.id = r.order_item_id
      where r.fulfillment_group_id = p_group.id
        and (cardinality(p_station_ids) = 0 or i.prep_station_id = any (p_station_ids))), '[]'::jsonb),
    'other_station_items', (select count(*) from public.order_items i
                            where i.fulfillment_group_id = p_group.id and cardinality(p_station_ids) > 0
                              and (i.prep_station_id is null or not (i.prep_station_id = any (p_station_ids)))),
    'requires_preparation', exists (select 1 from public.order_items i
                                    where i.fulfillment_group_id = p_group.id and i.requires_preparation),
    'other_groups', coalesce((
      select jsonb_agg(jsonb_build_object('division', dv.name,
                                          'items', (select count(*) from public.order_items x
                                                    where x.fulfillment_group_id = og.id))
                       order by og.label)
      from public.fulfillment_groups og join public.divisions dv on dv.id = og.division_id
      where og.order_id = p_group.order_id and og.id <> p_group.id and og.status <> 'cancelled'), '[]'::jsonb)
  )
  from public.orders o
  join public.division_locations dl on dl.id = p_group.division_location_id
  where o.id = p_group.order_id;
$$;

-- Payments on the order page: what is owed now, and which part a refund was for.
CREATE OR REPLACE FUNCTION "api"."order_payments"("p_order_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_outlets uuid[];
  v_order public.orders;
  v_card public.payments;
begin
  select array_agg(division_location_id) into v_outlets from public.fulfillment_groups where order_id = p_order_id;
  if private.my_staff_id() is null or v_outlets is null
     or not (v_outlets && private.my_outlets('orders.view') or v_outlets && private.my_outlets('payments.view')) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot see this order''s payments' using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where id = p_order_id;
  select * into v_card from public.payments
  where order_id = p_order_id and method = 'card_online' and status = 'succeeded'
  order by succeeded_at desc limit 1;

  return jsonb_build_object(
    'order_id', v_order.id,
    'pay_online', v_order.pay_online,
    'payment_status', v_order.payment_status,
    'total_cents', v_order.total_cents,
    'owed_cents', private.order_owed_cents(v_order.id),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', p.id, 'method', p.method, 'status', p.status, 'amount_cents', p.amount_cents,
                   'currency', p.currency, 'card_brand', p.card_brand, 'card_last4', p.card_last4, 'wallet', p.wallet,
                   'provider_state', p.provider_state, 'livemode', p.livemode, 'expires_at', p.expires_at,
                   'failure_message', p.failure_message, 'created_at', p.created_at, 'succeeded_at', p.succeeded_at,
                   'collected_by', (select s.display_name from public.staff_members s where s.id = p.collected_by_staff_id))
                   order by p.created_at), '[]')
                 from public.payments p where p.order_id = p_order_id),
    'refunds', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', r.id, 'kind', r.kind, 'status', r.status, 'amount_cents', r.amount_cents,
                  'currency', r.currency, 'reason', r.reason, 'failure_message', r.failure_message,
                  'part', (select d.name from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
                           where g.id = r.fulfillment_group_id),
                  'requested_by', (select s.display_name from public.staff_members s where s.id = r.requested_by_staff_id),
                  'created_at', r.created_at, 'settled_at', r.settled_at,
                  'attempts', a.attempts, 'last_error', a.last_error,
                  'stuck', r.status = 'failed' or (r.status in ('requested', 'sent') and coalesce(a.attempts, 0) >= 3))
                  order by r.created_at), '[]')
                from public.refunds r left join private.refund_attempts a on a.refund_id = r.id
                where r.order_id = p_order_id),
    'disputes', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', d.id, 'status', d.status, 'reason', d.reason, 'amount_cents', d.amount_cents,
                   'opened_at', d.opened_at) order by d.opened_at), '[]')
                 from public.payment_disputes d where d.order_id = p_order_id),
    'refundable_cents', case when v_card.id is null then 0
                             else greatest(v_card.amount_cents - private.refund_committed(v_card.id), 0) end,
    'can_refund', v_card.id is not null and v_outlets <@ private.my_outlets('payments.refund')
  );
end;
$$;

-- The account's order list shows what each order costs now.
CREATE OR REPLACE FUNCTION "api"."my_orders"("p_limit" integer DEFAULT 20) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
        'order_ref', o.order_ref, 'display_number', o.display_number, 'status', o.status,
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
$$;

-- Sales and items net of what was taken out (ADR-090): a part's figures are its own, as handed over.
create view private.groups_net as
select g.id, g.order_id, g.division_location_id, g.division_id, g.label, g.method, g.status, g.hold_reason,
       g.scheduled_for, g.release_at, g.prep_estimate_minutes, g.released_at, g.accepted_at, g.started_at,
       g.ready_at, g.completed_at, g.cancelled_at, g.cancel_reason, g.version, g.charge_kept, g.created_at,
       g.subtotal_cents - r.subtotal_cents as subtotal_cents,
       g.discount_cents - r.discount_cents as discount_cents,
       g.tax_cents - r.tax_cents as tax_cents,
       g.fee_cents, g.tip_cents,
       g.total_cents - r.total_cents as total_cents
from public.fulfillment_groups g
cross join lateral private.group_removed(g.id) r;

create view private.items_net as
select i.id, i.fulfillment_group_id, i.line_number, i.division_id, i.product_id, i.variant_id, i.offering_id,
       i.product_name, i.variant_name, i.unit_of_measure, i.created_at,
       i.quantity - r.quantity as quantity,
       i.line_subtotal_cents - r.subtotal_cents as line_subtotal_cents,
       i.line_discount_cents + i.order_discount_alloc_cents - r.discount_cents as line_discount_cents,
       0::bigint as order_discount_alloc_cents,
       i.tax_cents - r.tax_cents as tax_cents
from public.order_items i
cross join lateral (
  select coalesce(sum(x.quantity), 0) as quantity, coalesce(sum(x.subtotal_cents), 0) as subtotal_cents,
         coalesce(sum(x.discount_cents), 0) as discount_cents, coalesce(sum(x.tax_cents), 0) as tax_cents
  from public.order_item_removals x where x.order_item_id = i.id
) r
where i.quantity > r.quantity;

revoke all on private.groups_net, private.items_net from public, anon, authenticated;

CREATE OR REPLACE FUNCTION "api"."sales_report"("p_division_location_id" "uuid", "p_from" "date", "p_to" "date") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_outlet record;
  v_from timestamptz;
  v_to timestamptz;
  v_summary jsonb;
  v_days jsonb;
  v_items jsonb;
  v_channels jsonb;
  v_payments jsonb;
  v_refunds jsonb;
  v_cashiers jsonb;
  v_prep jsonb;
  v_cancellations jsonb;
begin
  if p_division_location_id is null or private.my_staff_id() is null
     or not (p_division_location_id = any ((select private.my_outlets('reports.view'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: reports need reports.view at this outlet' using errcode = 'P0001';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'MAKOLA_INVALID_INPUT: choose a start day on or before the end day' using errcode = 'P0001';
  end if;
  if p_to - p_from > 366 then
    raise exception 'MAKOLA_INVALID_INPUT: a report covers at most 367 days' using errcode = 'P0001';
  end if;

  select dl.id, dl.currency, l.timezone, l.name as location_name, d.name as division_name
  into v_outlet
  from public.division_locations dl
  join public.locations l on l.id = dl.location_id
  join public.divisions d on d.id = dl.division_id
  where dl.id = p_division_location_id;

  -- Local days: from the start of p_from to the start of the day after p_to, in the outlet's zone.
  v_from := p_from::timestamp at time zone v_outlet.timezone;
  v_to := (p_to + 1)::timestamp at time zone v_outlet.timezone;

  -- Summary.
  select jsonb_build_object(
           'orders', count(*),
           'gross_cents', coalesce(sum(g.subtotal_cents), 0),
           'discount_cents', coalesce(sum(g.discount_cents), 0),
           'net_cents', coalesce(sum(g.subtotal_cents - g.discount_cents), 0),
           'tax_cents', coalesce(sum(g.tax_cents), 0),
           'fee_cents', coalesce(sum(g.fee_cents), 0),
           'tip_cents', coalesce(sum(g.tip_cents), 0),
           'total_cents', coalesce(sum(g.total_cents), 0),
           'avg_order_cents', case when count(*) = 0 then 0
                                   else round(sum(g.subtotal_cents - g.discount_cents)::numeric / count(*))::bigint end,
           'prep_avg_seconds', round(avg(extract(epoch from g.ready_at - g.accepted_at))
                                       filter (where g.accepted_at is not null and g.ready_at >= g.accepted_at))::bigint)
  into v_summary
  from private.groups_net g
  where g.division_location_id = p_division_location_id and g.status = 'completed'
    and g.completed_at >= v_from and g.completed_at < v_to;

  -- By day, every day in the range, zeros included.
  select coalesce(jsonb_agg(jsonb_build_object(
           'date', d.day,
           'orders', coalesce(s.orders, 0),
           'net_cents', coalesce(s.net, 0),
           'tax_cents', coalesce(s.tax, 0),
           'total_cents', coalesce(s.total, 0),
           'prep_avg_seconds', s.prep) order by d.day), '[]'::jsonb)
  into v_days
  from generate_series(p_from, p_to, interval '1 day') d0(ts)
  cross join lateral (select d0.ts::date as day) d
  left join (
    select (g.completed_at at time zone v_outlet.timezone)::date as day,
           count(*) as orders,
           sum(g.subtotal_cents - g.discount_cents) as net,
           sum(g.tax_cents) as tax,
           sum(g.total_cents) as total,
           round(avg(extract(epoch from g.ready_at - g.accepted_at))
                   filter (where g.accepted_at is not null and g.ready_at >= g.accepted_at))::bigint as prep
    from private.groups_net g
    where g.division_location_id = p_division_location_id and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
    group by 1
  ) s on s.day = d.day;

  -- By item: one row per product and variant, named by its latest sale.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.net_cents desc, x.name, x.variant_name), '[]'::jsonb)
  into v_items
  from (
    select i.product_id, i.variant_id,
           (array_agg(i.product_name order by i.created_at desc, i.id))[1] as name,
           (array_agg(i.variant_name order by i.created_at desc, i.id))[1] as variant_name,
           sum(i.quantity) as quantity,
           sum(i.line_subtotal_cents) as gross_cents,
           sum(i.line_discount_cents + i.order_discount_alloc_cents) as discount_cents,
           sum(i.line_subtotal_cents - i.line_discount_cents - i.order_discount_alloc_cents) as net_cents,
           sum(i.tax_cents) as tax_cents
    from private.groups_net g
    join private.items_net i on i.fulfillment_group_id = g.id
    where g.division_location_id = p_division_location_id and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
    group by i.product_id, i.variant_id
  ) x;

  -- By channel.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.net_cents desc, x.channel), '[]'::jsonb)
  into v_channels
  from (
    select o.channel::text as channel, count(*) as orders,
           sum(g.subtotal_cents - g.discount_cents) as net_cents,
           sum(g.total_cents) as total_cents
    from private.groups_net g
    join public.orders o on o.id = g.order_id
    where g.division_location_id = p_division_location_id and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
    group by o.channel
  ) x;

  -- Payments: how the completed sales were paid. Each group gets its share of what was paid on its
  -- order (by group total), and that share is split across the order's payments by amount.
  -- Whatever no payment covers is 'unpaid'.
  with grp as (
    select g.id, g.order_id, g.total_cents
    from private.groups_net g
    where g.division_location_id = p_division_location_id and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
  ),
  pays as (
    select grp.id as group_id, grp.total_cents,
           pay.methods, pay.amounts, coalesce(pay.paid, 0)::bigint as paid,
           sib.ids, sib.totals, o.total_cents as order_total
    from grp
    join public.orders o on o.id = grp.order_id
    cross join lateral (
      select array_agg(p.method::text order by p.created_at, p.id) as methods,
             array_agg(p.amount_cents order by p.created_at, p.id) as amounts,
             sum(p.amount_cents) as paid
      from public.payments p
      where p.order_id = grp.order_id and p.method <> 'pay_at_pickup'
        and p.status in ('succeeded', 'refunded', 'partially_refunded')
    ) pay
    cross join lateral (
      select array_agg(s.id order by s.id) as ids, array_agg(s.total_cents order by s.id) as totals
      from private.groups_net s where s.order_id = grp.order_id
    ) sib
  ),
  shares as (
    select p.group_id, p.total_cents, p.methods, p.amounts,
           least(p.total_cents,
                 (private.split_cents(least(p.paid, p.order_total), p.totals))[array_position(p.ids, p.group_id)])
             as group_paid
    from pays p
  ),
  lines as (
    select s.group_id, m.method, m.cents
    from shares s
    cross join lateral (
      select u.method, u.cents
      from unnest(s.methods, private.split_cents(s.group_paid, coalesce(s.amounts, '{}'::bigint[])))
             as u(method, cents)
    ) m
    union all
    select s.group_id, 'unpaid', s.total_cents - s.group_paid from shares s
  )
  select coalesce(jsonb_agg(jsonb_build_object('method', x.method, 'orders', x.orders, 'amount_cents', x.cents)
                            order by x.method = 'unpaid', x.cents desc, x.method), '[]'::jsonb)
  into v_payments
  from (
    select l.method, count(distinct l.group_id) as orders, sum(l.cents) as cents
    from lines l where l.cents > 0
    group by l.method
  ) x;

  -- Refunds settled in the range, on orders with a group at this outlet; each refund is split
  -- across the order's groups by group total and this outlet keeps its share.
  with r as (
    select f.id, f.amount_cents, f.reason, f.kind::text as kind, f.settled_at, o.order_ref, o.display_number,
           f.order_item_removal_id is not null as taken_out,
           sib.ids, sib.totals, sib.outlet_ids, sib.statuses
    from public.refunds f
    join public.orders o on o.id = f.order_id
    cross join lateral (
      select array_agg(s.id order by s.id) as ids, array_agg(s.total_cents order by s.id) as totals,
             array_agg(s.division_location_id order by s.id) as outlet_ids,
             array_agg(s.status::text order by s.id) as statuses
      from public.fulfillment_groups s
      where s.order_id = f.order_id and (f.fulfillment_group_id is null or s.id = f.fulfillment_group_id)
    ) sib
    where f.status = 'succeeded' and f.settled_at >= v_from and f.settled_at < v_to
      and p_division_location_id = any (sib.outlet_ids)
  ),
  mine as (
    select r.id, r.reason, r.kind, r.settled_at, r.order_ref, r.display_number, r.taken_out,
           sum(part.cents)::bigint as cents,
           bool_or(part.status = 'completed') as on_completed
    from r
    cross join lateral (
      select u.cents, u.outlet_id, u.status
      from unnest(private.split_cents(r.amount_cents, r.totals), r.outlet_ids, r.statuses) as u(cents, outlet_id, status)
    ) part
    where part.outlet_id = p_division_location_id
    group by r.id, r.reason, r.kind, r.settled_at, r.order_ref, r.display_number, r.taken_out
  )
  select jsonb_build_object(
           -- Items taken out are already left out of the sales above (ADR-090).
           'completed_cents', coalesce(sum(m.cents) filter (where m.on_completed and not m.taken_out), 0),
           'other_cents', coalesce(sum(m.cents) filter (where not m.on_completed and not m.taken_out), 0),
           'taken_out_cents', coalesce(sum(m.cents) filter (where m.taken_out), 0),
           'count', count(*),
           'list', coalesce((select jsonb_agg(jsonb_build_object(
                                'refund_id', l.id, 'order_ref', l.order_ref, 'display_number', l.display_number,
                                'settled_at', l.settled_at, 'kind', l.kind, 'reason', l.reason,
                                'amount_cents', l.cents, 'on_completed_sale', l.on_completed,
                                'taken_out', l.taken_out)
                              order by l.settled_at desc, l.id)
                             from (select * from mine order by settled_at desc, id limit 200) l), '[]'::jsonb),
           'truncated', count(*) > 200)
  into v_refunds
  from mine m;

  -- Cashiers: till sales by the staff member who rang them up.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.net_cents desc, x.name), '[]'::jsonb)
  into v_cashiers
  from (
    select o.assisted_by_staff_id as staff_id,
           coalesce(sm.display_name, 'Unknown') as name,
           count(*) as orders,
           sum(g.subtotal_cents - g.discount_cents) as net_cents,
           sum(g.total_cents) as total_cents,
           round(sum(g.subtotal_cents - g.discount_cents)::numeric / count(*))::bigint as avg_order_cents
    from private.groups_net g
    join public.orders o on o.id = g.order_id
    left join public.staff_members sm on sm.id = o.assisted_by_staff_id
    where g.division_location_id = p_division_location_id and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
      and o.channel = 'pos'
    group by o.assisted_by_staff_id, sm.display_name
  ) x;

  -- Prep time: accepted to ready, for completed groups that have both.
  select jsonb_build_object(
           'count', count(*),
           'avg_seconds', round(avg(x.s))::bigint,
           'median_seconds', round(percentile_cont(0.5) within group (order by x.s))::bigint,
           'p90_seconds', round(percentile_cont(0.9) within group (order by x.s))::bigint,
           'max_seconds', round(max(x.s))::bigint)
  into v_prep
  from (
    select extract(epoch from g.ready_at - g.accepted_at) as s
    from private.groups_net g
    where g.division_location_id = p_division_location_id and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
      and g.accepted_at is not null and g.ready_at >= g.accepted_at
  ) x;

  -- Cancellations: groups cancelled in the range, who cancelled them and why.
  with c as (
    select g.id, g.total_cents, g.cancelled_at, coalesce(nullif(btrim(g.cancel_reason), ''), 'No reason given') as reason,
           o.order_ref, o.display_number, o.channel::text as channel,
           coalesce(e.actor_kind::text, 'system') as who,
           case e.actor_kind when 'staff' then sm.display_name when 'device' then dv.name end as who_name
    from private.groups_net g
    join public.orders o on o.id = g.order_id
    left join lateral (
      select ev.actor_kind, ev.actor_id, ev.device_id
      from public.order_events ev
      where ev.fulfillment_group_id = g.id and ev.to_status = 'cancelled'
      order by ev.created_at desc, ev.id
      limit 1
    ) e on true
    left join public.staff_members sm on e.actor_kind = 'staff' and sm.id = e.actor_id
    left join public.devices dv on e.actor_kind = 'device' and dv.id = e.device_id
    where g.division_location_id = p_division_location_id and g.status = 'cancelled'
      and g.cancelled_at >= v_from and g.cancelled_at < v_to
  )
  select jsonb_build_object(
           'count', (select count(*) from c),
           'total_cents', (select coalesce(sum(total_cents), 0) from c),
           'by_who', (select coalesce(jsonb_agg(jsonb_build_object('who', w.who, 'count', w.n, 'total_cents', w.t)
                                                order by w.n desc, w.who), '[]'::jsonb)
                      from (select who, count(*) n, sum(total_cents) t from c group by who) w),
           'by_reason', (select coalesce(jsonb_agg(jsonb_build_object('reason', w.reason, 'count', w.n, 'total_cents', w.t)
                                                   order by w.n desc, w.reason), '[]'::jsonb)
                         from (select reason, count(*) n, sum(total_cents) t from c group by reason) w),
           'list', (select coalesce(jsonb_agg(jsonb_build_object(
                                      'group_id', l.id, 'order_ref', l.order_ref, 'display_number', l.display_number,
                                      'channel', l.channel, 'cancelled_at', l.cancelled_at, 'who', l.who,
                                      'who_name', l.who_name, 'reason', l.reason, 'total_cents', l.total_cents)
                                    order by l.cancelled_at desc, l.id), '[]'::jsonb)
                    from (select * from c order by cancelled_at desc, id limit 200) l),
           'truncated', (select count(*) > 200 from c))
  into v_cancellations;

  return jsonb_build_object(
    'outlet', jsonb_build_object('id', v_outlet.id, 'division', v_outlet.division_name,
                                 'location', v_outlet.location_name, 'currency', v_outlet.currency,
                                 'timezone', v_outlet.timezone),
    'from', p_from,
    'to', p_to,
    'generated_at', now(),
    'summary', v_summary || jsonb_build_object(
                 'refund_cents', (v_refunds ->> 'completed_cents')::bigint,
                 'total_after_refunds_cents', (v_summary ->> 'total_cents')::bigint
                                              - (v_refunds ->> 'completed_cents')::bigint,
                 'cancelled_count', (v_cancellations ->> 'count')::bigint),
    'days', v_days,
    'items', v_items,
    'channels', v_channels,
    'payments', v_payments,
    'refunds', v_refunds,
    'cashiers', v_cashiers,
    'prep', v_prep,
    'cancellations', v_cancellations);
end;
$$;
