-- Cancelling after an item was taken out (MAK-011 of the 2026-12-26 audit, ADR-141).
--
-- ADR-090: an item taken out as missing is not put back into stock, because it was
-- not there (api.remove_order_item writes no movement). But the four ways a part is
-- cancelled gave back the whole sale: a part of 3 with 2 taken out returned 3 when
-- cancelled, so the ledger showed 2 that are not on the shelf (42 -> 39 -> 42, where
-- it should end at 40), and those phantom units could be sold online.
--
-- private.return_sold_stock(group, note) gives back what each line sold less what was
-- taken out of it, and the four paths use it: private.transition_fulfillment (staff
-- cancel), private.customer_cancel, api.pos_void_unpaid and
-- private.cancel_unpaid_card_order. Their bodies are otherwise unchanged (restated
-- from the live definitions, with only that loop replaced).

create function private.return_sold_stock(p_group_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mov record;
  v_item uuid;
  v_left numeric;
  v_back numeric;
begin
  for v_mov in
    select m.inventory_location_id, m.variant_id, -m.quantity as sold, m.order_item_id
    from public.inventory_movements m
    join public.order_items i on i.id = m.order_item_id
    where i.fulfillment_group_id = p_group_id and m.reason = 'sale'
    order by m.order_item_id, m.inventory_location_id, m.variant_id, m.id
  loop
    -- Per line: what it sold, less what was taken out of it, given back once.
    if v_item is distinct from v_mov.order_item_id then
      v_item := v_mov.order_item_id;
      select coalesce(sum(i.sold), 0) - coalesce((select sum(r.quantity) from public.order_item_removals r
                                                  where r.order_item_id = v_item), 0)
      into v_left
      from (select -m.quantity as sold from public.inventory_movements m
            where m.order_item_id = v_item and m.reason = 'sale') i;
    end if;
    v_back := least(v_mov.sold, greatest(v_left, 0));
    if v_back > 0 then
      perform private.apply_movement(v_mov.inventory_location_id, v_mov.variant_id, v_back, 'return',
                                     true, v_mov.order_item_id, p_note);
      v_left := v_left - v_back;
    end if;
  end loop;
end;
$$;
revoke all on function private.return_sold_stock(uuid, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.transition_fulfillment(p_group_id uuid, p_to fulfillment_status, p_expected_version integer, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_group public.fulfillment_groups;
  v_rule private.fulfillment_transitions;
  v_dl public.division_locations;
  v_order public.orders;
  v_actor record;
  v_reason text := nullif(btrim(p_reason), '');
begin
  select * into v_group from public.fulfillment_groups where id = p_group_id for update;
  if v_group.id is null or not private.has_permission('orders.view', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: no such order group' using errcode = 'P0001';
  end if;
  if p_expected_version is distinct from v_group.version then
    raise exception 'MAKOLA_STALE: group % is % at version %', v_group.label, v_group.status, v_group.version
      using errcode = 'P0001',
            detail = jsonb_build_object('status', v_group.status, 'version', v_group.version)::text;
  end if;

  select * into v_rule from private.fulfillment_transitions t
  where t.from_status = v_group.status and t.to_status = p_to and (t.method is null or t.method = v_group.method);
  if v_rule.permission is null then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: % cannot go from % to %', v_group.label, v_group.status, p_to
      using errcode = 'P0001';
  end if;
  if not private.has_permission(v_rule.permission, v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot move this group to %', p_to using errcode = 'P0001';
  end if;
  if v_rule.requires_reason and v_reason is null then
    raise exception 'MAKOLA_INVALID_INPUT: a reason is required' using errcode = 'P0001';
  end if;
  if char_length(v_reason) > 300 then
    raise exception 'MAKOLA_INVALID_INPUT: the reason is longer than 300 characters' using errcode = 'P0001';
  end if;

  select * into v_dl from public.division_locations where id = v_group.division_location_id;
  select * into v_order from public.orders where id = v_group.order_id for update;

  if v_group.status = 'accepted' and p_to = 'ready' and exists (
    select 1 from public.order_items i where i.fulfillment_group_id = v_group.id and i.requires_preparation
  ) then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: start preparing first' using errcode = 'P0001';
  end if;
  if v_rule.max_age_seconds is not null
     and now() > v_group.ready_at + make_interval(secs => v_rule.max_age_seconds) then
    raise exception 'MAKOLA_UNDO_WINDOW_PASSED: % has been ready for too long to undo', v_group.label
      using errcode = 'P0001';
  end if;
  if p_to = 'completed' and v_group.method = 'pickup' and v_dl.require_payment_before_handover
     and v_order.payment_status in ('unpaid', 'pending', 'partially_paid') then
    raise exception 'MAKOLA_PAYMENT_REQUIRED: record the payment before handing over' using errcode = 'P0001';
  end if;

  update public.fulfillment_groups set
    status = p_to,
    hold_reason = null,
    version = version + 1,
    accepted_at = case when p_to = 'accepted' then now() else accepted_at end,
    started_at = case when p_to = 'preparing' then coalesce(started_at, now()) else started_at end,
    ready_at = case when p_to = 'ready' then now() when p_to = 'preparing' then null else ready_at end,
    completed_at = case when p_to = 'completed' then now() else completed_at end,
    cancelled_at = case when p_to = 'cancelled' then now() else cancelled_at end,
    cancel_reason = case when p_to = 'cancelled' then v_reason else cancel_reason end
  where id = v_group.id
  returning * into v_group;

  select * into v_actor from private.event_actor();
  insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                   actor_id, device_id, note)
  values (v_group.order_id, v_group.id,
          case when v_rule.max_age_seconds is not null then 'undone' else 'status_changed' end,
          v_rule.from_status::text, p_to::text, v_actor.actor_kind, v_actor.actor_id, v_actor.device_id, v_reason);

  if p_to = 'cancelled' then
    -- Compensating movements put tracked stock back (§7.4).
    -- What was sold, less what was taken out as missing (MAK-011).
    perform private.return_sold_stock(v_group.id, 'cancelled');
    perform private.route_print_jobs('on_cancel', v_group.order_id, v_group.id);
    -- The customer pays only for the rest (ADR-090): a card payment gets the part back.
    perform private.refund_excess(v_group.order_id, v_group.id, null,
                                  'Cancelled: ' || coalesce(v_reason, 'no reason given'));
    perform private.queue_order_adjusted(v_group.order_id);
    -- What is left may now all be ready.
    perform private.queue_order_ready(v_group.order_id, v_group.id || ':' || v_group.version);
  elsif p_to = 'accepted' then
    perform private.route_print_jobs('on_accept', v_group.order_id, v_group.id);
  elsif p_to = 'ready' then
    perform private.route_print_jobs('on_ready', v_group.order_id, v_group.id);
    if v_group.method = 'pickup' then
      perform private.queue_order_ready(v_group.order_id, v_group.id || ':' || v_group.version);
    end if;
  end if;
  if v_rule.max_age_seconds is not null then
    -- An undo withdraws a "ready" email that has not gone out yet.
    update public.notification_outbox set status = 'withdrawn'
    where order_id = v_group.order_id and kind = 'order_ready' and status = 'queued';
  end if;

  perform private.refresh_payment_status(v_group.order_id);
  perform private.refresh_order_status(v_group.order_id);
  perform private.signal_group(v_group.id);
  return jsonb_build_object('id', v_group.id, 'status', v_group.status, 'version', v_group.version);
end;
$function$;

CREATE OR REPLACE FUNCTION private.customer_cancel(p_order_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_group public.fulfillment_groups;
  v_actor record;
begin
  perform 1 from public.orders where id = p_order_id for update;
  perform 1 from public.fulfillment_groups where order_id = p_order_id order by id for update;
  if not private.customer_can_cancel(p_order_id) then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this order can no longer be cancelled online' using errcode = 'P0001';
  end if;

  -- Only customers reach this function: a guest has no auth user, but is still the customer.
  select 'customer'::public.event_actor_kind as actor_kind, auth.uid() as actor_id, null::uuid as device_id
  into v_actor;
  for v_group in
    select * from public.fulfillment_groups where order_id = p_order_id and status <> 'cancelled' order by label
  loop
    update public.fulfillment_groups set
      status = 'cancelled', hold_reason = null, version = version + 1,
      cancelled_at = now(), cancel_reason = 'Cancelled by the customer'
    where id = v_group.id;

    insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                     actor_id, device_id, note)
    values (p_order_id, v_group.id, 'status_changed', v_group.status::text, 'cancelled', v_actor.actor_kind,
            v_actor.actor_id, v_actor.device_id, 'Cancelled by the customer');

    -- What was sold, less what was taken out as missing (MAK-011).
    perform private.return_sold_stock(v_group.id, 'cancelled');
    perform private.route_print_jobs('on_cancel', p_order_id, v_group.id);
  end loop;

  update public.payments set status = 'cancelled', updated_at = now()
  where order_id = p_order_id and status = 'pending';
  perform private.refresh_payment_status(p_order_id);
  perform private.refresh_order_status(p_order_id);
  for v_group in select * from public.fulfillment_groups where order_id = p_order_id loop
    perform private.signal_group(v_group.id);
  end loop;
  return private.customer_order_view(p_order_id);
end;
$function$;

CREATE OR REPLACE FUNCTION api.pos_void_unpaid(p_order_id uuid, p_reason text, p_approval_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_order public.orders;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_group public.fulfillment_groups;
  v_actor record;
  v_missing uuid[];
  v_approval_outlet uuid;
  v_approver uuid;
  v_approver_name text;
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null or v_order.channel not in ('pos', 'phone') then
    raise exception 'MAKOLA_FORBIDDEN: only POS and phone orders are voided here' using errcode = 'P0001';
  end if;
  -- The outlets where the cashier cannot void alone: a manager approves those (ADR-062).
  select array_agg(distinct g.division_location_id) into v_missing
  from public.fulfillment_groups g
  where g.order_id = p_order_id and not private.has_permission('pos.order.void_unpaid', g.division_location_id);
  perform private.pos_terminal(v_order.location_id);
  perform private.require_pos_unlocked();
  if v_reason is null or char_length(v_reason) > 300 then
    raise exception 'MAKOLA_INVALID_INPUT: give a reason of up to 300 characters' using errcode = 'P0001';
  end if;
  if v_order.status = 'cancelled' or v_order.payment_status = 'voided' then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: the order is already cancelled' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.payments where order_id = p_order_id and status = 'succeeded') then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: the order has a payment; it cannot be voided'
      using errcode = 'P0001';
  end if;

  if v_missing is not null then
    if p_approval_id is null then
      raise exception 'MAKOLA_APPROVAL_REQUIRED: voiding this order needs a manager''s approval' using errcode = 'P0001';
    end if;
    select a.division_location_id into v_approval_outlet from public.approvals a
    where a.id = p_approval_id
      and a.division_location_id in (select division_location_id from public.fulfillment_groups where order_id = p_order_id);
    v_approver := private.consume_approval(p_approval_id, 'pos.order.void_unpaid', 'order', p_order_id,
                                           coalesce(v_approval_outlet, '00000000-0000-0000-0000-000000000000'::uuid));
    if exists (select 1 from unnest(v_missing) m(dl)
               where not exists (select 1 from private.staff_member_grants(v_approver) g
                                 where g.permission_key = 'pos.order.void_unpaid' and g.division_location_id = m.dl)) then
      raise exception 'MAKOLA_FORBIDDEN: the approver cannot void every part of this order' using errcode = 'P0001';
    end if;
    select display_name into v_approver_name from public.staff_members where id = v_approver;
  end if;

  select * into v_actor from private.event_actor();
  for v_group in
    select * from public.fulfillment_groups
    where order_id = p_order_id and status not in ('cancelled', 'completed') order by label for update
  loop
    update public.fulfillment_groups set
      status = 'cancelled', hold_reason = null, version = version + 1,
      cancelled_at = now(), cancel_reason = 'Voided: ' || v_reason
    where id = v_group.id;
    insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                     actor_id, device_id, note)
    values (p_order_id, v_group.id, 'status_changed', v_group.status::text, 'cancelled', v_actor.actor_kind,
            v_actor.actor_id, v_actor.device_id, 'Voided: ' || v_reason);
    -- What was sold, less what was taken out as missing (MAK-011).
    perform private.return_sold_stock(v_group.id, 'voided');
    perform private.route_print_jobs('on_cancel', p_order_id, v_group.id);
  end loop;

  update public.payments set status = 'cancelled', updated_at = now()
  where order_id = p_order_id and status = 'pending';
  update public.orders set payment_status = 'voided' where id = p_order_id;
  insert into public.order_events (order_id, event_type, to_status, actor_kind, actor_id, device_id, note)
  values (p_order_id, 'voided', 'voided', v_actor.actor_kind, v_actor.actor_id, v_actor.device_id,
          v_reason || coalesce(' (approved by ' || v_approver_name || ')', ''));
  perform private.refresh_order_status(p_order_id);
  perform private.audit('order.voided', 'order', p_order_id, jsonb_build_object('payment_status', v_order.payment_status),
                        jsonb_build_object('payment_status', 'voided', 'reason', v_reason, 'approved_by', v_approver),
                        null, v_order.location_id);
  for v_group in select * from public.fulfillment_groups where order_id = p_order_id loop
    perform private.signal_group(v_group.id);
  end loop;
  return private.pos_order_json(p_order_id);
end;
$function$;

CREATE OR REPLACE FUNCTION private.cancel_unpaid_card_order(p_order_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_group public.fulfillment_groups;
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  for v_group in
    select * from public.fulfillment_groups
    where order_id = p_order_id and status not in ('cancelled', 'completed') order by label for update
  loop
    update public.fulfillment_groups set
      status = 'cancelled', hold_reason = null, version = version + 1, cancelled_at = now(), cancel_reason = p_reason
    where id = v_group.id;
    insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                     note)
    values (p_order_id, v_group.id, 'status_changed', v_group.status::text, 'cancelled', 'system', p_reason);
    -- What was sold, less what was taken out as missing (MAK-011).
    perform private.return_sold_stock(v_group.id, 'cancelled');
  end loop;
  update public.payments set status = 'cancelled' where order_id = p_order_id and status = 'pending';
  perform private.refresh_payment_status(p_order_id);
  perform private.refresh_order_status(p_order_id);
  perform private.audit('order.payment_not_completed', 'order', p_order_id,
                        jsonb_build_object('status', v_order.status),
                        jsonb_build_object('status', 'cancelled', 'reason', p_reason), null, v_order.location_id);
  perform private.signal_order(p_order_id);
end;
$function$;
