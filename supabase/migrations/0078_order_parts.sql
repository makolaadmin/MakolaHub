-- One order, two parts (M5.4; ADR-083, ADR-090). A mixed order is collected once, so it is
-- also judged once:
--   * the collection deadline starts when the last part is ready, and one reminder goes out;
--   * the customer gets one "ready" email, when every part that is not cancelled is ready;
--   * a part can be cancelled and a missing item taken out, and the customer then owes only
--     for what is left: the till asks for that, and a card payment is refunded the difference
--     automatically (owner decision, 2026-12-22);
--   * the customer is emailed about the change.
-- Orders, groups and items stay as they were placed (their totals never change): what was
-- taken out is its own row, and what is owed is worked out from the rows.

-- ── What was taken out ─────────────────────────────────────────────────────────────────────
-- A missing item, or some of a line's units. The amounts are the line's own, pro rata by
-- quantity, worked out cumulatively so that taking out the whole line in steps adds up to
-- the line to the cent. The discount stays with the customer: the line's share of it leaves
-- with the line, and nothing is worked out again (owner decision, 2026-12-22).
create table public.order_item_removals (
  id uuid primary key default public.uuid_v7(),
  order_id uuid not null references public.orders (id),
  fulfillment_group_id uuid not null references public.fulfillment_groups (id),
  order_item_id uuid not null references public.order_items (id),
  quantity numeric(12, 3) not null check (quantity > 0),
  subtotal_cents bigint not null check (subtotal_cents >= 0),
  discount_cents bigint not null check (discount_cents >= 0),
  tax_cents bigint not null check (tax_cents >= 0),
  total_cents bigint not null check (total_cents >= 0),
  reason text not null check (char_length(reason) between 3 and 300),
  staff_id uuid not null references public.staff_members (id),
  created_at timestamptz not null default now(),
  owner_site_id uuid references public.sites (id) default private.deployment_site_id(),
  origin public.record_origin not null default private.deployment_origin(),
  check (total_cents = subtotal_cents - discount_cents + tax_cents)
);
comment on table public.order_item_removals is
  'Items taken out of an order before it was handed over (M5.4, ADR-090). Append-only; the line itself never changes.';
create index order_item_removals_order_idx on public.order_item_removals (order_id);
create index order_item_removals_group_idx on public.order_item_removals (fulfillment_group_id);
create index order_item_removals_item_idx on public.order_item_removals (order_item_id);
create index order_item_removals_staff_idx on public.order_item_removals (staff_id);
create index order_item_removals_owner_site_idx on public.order_item_removals (owner_site_id);
create trigger order_item_removals_append_only before update or delete on public.order_item_removals
  for each row execute function private.reject_change();
alter table public.order_item_removals enable row level security;
insert into sync.ownership_rules (table_name, rule, note) values
  ('order_item_removals', 'site', 'Written with its order by the staff who pack it (ADR-090)');
create trigger order_item_removals_owner before insert or update or delete on public.order_item_removals
  for each row execute function private.assert_owner();

-- A refund can belong to one part, or to one removal.
alter table public.refunds
  add column fulfillment_group_id uuid references public.fulfillment_groups (id),
  add column order_item_removal_id uuid unique references public.order_item_removals (id);
create index refunds_group_idx on public.refunds (fulfillment_group_id);
comment on column public.refunds.fulfillment_group_id is
  'The part this refund is for (a part cancelled or an item taken out, or a staff refund of one part). Null: the order.';

-- A part cancelled as not collected keeps its charge: the food was made (ADR-052).
alter table public.fulfillment_groups add column charge_kept boolean not null default false;
comment on column public.fulfillment_groups.charge_kept is
  'Cancelled as not collected: the customer still owes for it and nothing is refunded (ADR-052, ADR-090).';

-- ── What is owed ───────────────────────────────────────────────────────────────────────────
-- What was taken out of one group, by component.
create function private.group_removed(p_group_id uuid)
returns table (quantity numeric, subtotal_cents bigint, discount_cents bigint, tax_cents bigint, total_cents bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(r.quantity), 0), coalesce(sum(r.subtotal_cents), 0)::bigint,
         coalesce(sum(r.discount_cents), 0)::bigint, coalesce(sum(r.tax_cents), 0)::bigint,
         coalesce(sum(r.total_cents), 0)::bigint
  from public.order_item_removals r where r.fulfillment_group_id = p_group_id;
$$;

-- What one part costs the customer now: nothing once cancelled (unless not collected), else
-- its total less what was taken out.
create function private.group_owed_cents(p_group public.fulfillment_groups)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_group.status = 'cancelled' and not p_group.charge_kept then 0::bigint
              else p_group.total_cents - (select r.total_cents from private.group_removed(p_group.id) r) end;
$$;

create function private.order_owed_cents(p_order_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(private.group_owed_cents(g)), 0)::bigint
  from public.fulfillment_groups g where g.order_id = p_order_id;
$$;

-- Paid against what is owed now, not what was ordered (0044's rules otherwise).
create or replace function private.refresh_payment_status(p_order_id uuid)
returns public.order_payment_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_paid bigint;
  v_pending boolean;
  v_refunded bigint;
  v_owed bigint;
  v_live boolean;
  v_status public.order_payment_status;
begin
  select * into v_order from public.orders where id = p_order_id;
  if v_order.payment_status = 'voided' then
    return 'voided'::public.order_payment_status;
  end if;
  select coalesce(sum(amount_cents) filter (where status = 'succeeded'), 0),
         coalesce(bool_or(status in ('pending', 'authorized')), false)
  into v_paid, v_pending
  from public.payments where order_id = p_order_id;
  select coalesce(sum(amount_cents), 0) into v_refunded
  from public.refunds where order_id = p_order_id and status = 'succeeded';
  v_owed := private.order_owed_cents(p_order_id);
  -- A part still to be handed over, or kept as not collected.
  v_live := exists (select 1 from public.fulfillment_groups g
                    where g.order_id = p_order_id and (g.status <> 'cancelled' or g.charge_kept));

  v_status := case
    when v_paid > 0 and v_refunded >= v_paid then 'refunded'
    when v_refunded > 0 then 'partially_refunded'
    when v_paid >= v_owed and (v_paid > 0 or not v_pending) and (v_live or v_paid > 0 or v_order.total_cents = 0)
      then 'paid'
    when v_paid > 0 then 'partially_paid'
    when v_pending then 'pending'
    else 'unpaid'
  end::public.order_payment_status;
  update public.orders set payment_status = v_status where id = p_order_id and payment_status is distinct from v_status;
  return v_status;
end;
$$;

-- ── Refunds that follow a change ──────────────────────────────────────────────────────────
-- A refund with its part or removal, its retry row and its order event (as queue_refund).
create function private.queue_part_refund(
  p_payment public.payments, p_kind public.refund_kind, p_amount bigint, p_reason text, p_staff uuid,
  p_group_id uuid, p_removal_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_actor record;
begin
  select * into v_actor from private.event_actor();
  insert into public.refunds (payment_id, order_id, kind, status, amount_cents, currency, reason, requested_by_staff_id,
                              fulfillment_group_id, order_item_removal_id)
  values (p_payment.id, p_payment.order_id, p_kind, 'requested', p_amount, p_payment.currency, left(p_reason, 300),
          p_staff, p_group_id, p_removal_id)
  returning id into v_id;
  insert into private.refund_attempts (refund_id) values (v_id);
  insert into public.order_events (order_id, fulfillment_group_id, event_type, actor_kind, actor_id, device_id, note)
  values (p_payment.order_id, p_group_id, 'refund_requested', v_actor.actor_kind, v_actor.actor_id, v_actor.device_id,
          left(to_char(p_amount / 100.0, 'FM999999990.00') || ' ' || p_payment.currency
               || coalesce(': ' || p_reason, ''), 300));
  return v_id;
end;
$$;

-- The card payment holds more than the order now costs: refund the difference, at once
-- (owner decision, 2026-12-22). Idempotent: what is already being refunded counts. Only an
-- online card payment is refunded here; money taken at the counter is handed back there.
create function private.refund_excess(p_order_id uuid, p_group_id uuid, p_removal_id uuid, p_reason text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay public.payments;
  v_excess bigint;
begin
  select * into v_pay from public.payments
  where order_id = p_order_id and method = 'card_online' and status = 'succeeded'
  order by succeeded_at desc limit 1 for update;
  if v_pay.id is null then
    return 0;
  end if;
  select coalesce(sum(p.amount_cents), 0) - private.order_owed_cents(p_order_id)
         - (select coalesce(sum(r.amount_cents), 0) from public.refunds r
            where r.order_id = p_order_id and r.status in ('requested', 'sent', 'succeeded'))
  into v_excess
  from public.payments p where p.order_id = p_order_id and p.status = 'succeeded';
  v_excess := least(v_excess, v_pay.amount_cents - private.refund_committed(v_pay.id));
  if v_excess <= 0 then
    return 0;
  end if;
  perform private.queue_part_refund(v_pay, 'order_change', v_excess, p_reason, null, p_group_id, p_removal_id);
  perform private.audit('payment.refund_requested', 'payment', v_pay.id, null,
                        jsonb_build_object('order_id', p_order_id, 'amount_cents', v_excess, 'reason', p_reason,
                                           'automatic', true, 'fulfillment_group_id', p_group_id,
                                           'order_item_removal_id', p_removal_id),
                        null, (select o.location_id from public.orders o where o.id = p_order_id));
  return v_excess;
end;
$$;

-- ── Telling the customer ─────────────────────────────────────────────────────────────────
-- Every part that is not cancelled is ready (or already handed over), and one is waiting:
-- when it waits from, how long, and until when. No row otherwise.
create function private.order_collection(p_order_id uuid)
returns table (starts_at timestamptz, minutes integer, collect_by timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select x.s, x.m, x.s + make_interval(mins => x.m)
  from (
    select max(greatest(g.ready_at, coalesce(g.scheduled_for, g.ready_at))) as s,
           max(dl.collection_deadline_minutes) as m
    from public.fulfillment_groups g
    join public.division_locations dl on dl.id = g.division_location_id
    where g.order_id = p_order_id and g.status = 'ready' and g.method = 'pickup' and g.ready_at is not null
  ) x
  where x.s is not null
    and not exists (select 1 from public.fulfillment_groups g
                    where g.order_id = p_order_id and g.status not in ('ready', 'completed', 'cancelled'));
$$;

-- A ready pickup group is collected with its order: by the order's deadline (ADR-083).
create or replace function private.collect_by(p_group public.fulfillment_groups)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select c.collect_by from private.order_collection(p_group.order_id) c
  where p_group.status = 'ready' and p_group.method = 'pickup' and p_group.ready_at is not null;
$$;

-- One "ready" email per order, once every part that is not cancelled is ready. After an undo
-- the next "ready" may send again.
create function private.queue_order_ready(p_order_id uuid, p_trigger text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
          'order_ready:' || p_order_id || ':' || p_trigger, p_order_id, now() + interval '60 seconds')
  on conflict (dedupe_key) do nothing;
end;
$$;

-- "Your order has changed": one email for the changes of the next few minutes, so a packer
-- taking out three items sends one (owner decision, 2026-12-22). The email lists what changed
-- since `since`, read when it is sent.
create function private.queue_order_adjusted(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id;
  if v_order.contact_email is null or exists (
    select 1 from public.notification_outbox n
    where n.order_id = p_order_id and n.kind = 'order_adjusted' and n.status = 'queued') then
    return;
  end if;
  insert into public.notification_outbox (kind, recipient, payload, dedupe_key, order_id, send_after)
  values ('order_adjusted', v_order.contact_email, jsonb_build_object('order_id', p_order_id, 'since', now()),
          'order_adjusted:' || p_order_id || ':' || gen_random_uuid(), p_order_id, now() + interval '3 minutes');
end;
$$;

-- ── Taking out a missing item ──────────────────────────────────────────────────────────────
-- Packing staff (orders.fulfill) take out what is missing, with a reason (owner decision,
-- 2026-12-22). Some of a line's units, or a weighed line whole; never the last thing in a
-- part (cancel the part instead). Stock is not put back: the item was not there.
create function api.remove_order_item(p_item_id uuid, p_quantity numeric, p_reason text, p_expected_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid := private.my_staff_id();
  v_item public.order_items;
  v_group public.fulfillment_groups;
  v_order public.orders;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_done numeric;
  v_left numeric;
  v_after numeric;
  v_disc bigint := 0;
  v_sub bigint;
  v_off bigint;
  v_tax bigint;
  v_id uuid;
  v_actor record;
  v_refund bigint;
  v_label text;
begin
  if v_staff is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  select * into v_item from public.order_items where id = p_item_id;
  select * into v_group from public.fulfillment_groups where id = v_item.fulfillment_group_id for update;
  if v_group.id is null or not private.has_permission('orders.view', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: no such item' using errcode = 'P0001';
  end if;
  if not private.has_permission('orders.fulfill', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot change this order' using errcode = 'P0001';
  end if;
  if p_expected_version is distinct from v_group.version then
    raise exception 'MAKOLA_STALE: group % is % at version %', v_group.label, v_group.status, v_group.version
      using errcode = 'P0001',
            detail = jsonb_build_object('status', v_group.status, 'version', v_group.version)::text;
  end if;
  if v_group.status not in ('held', 'pending', 'accepted', 'preparing', 'ready') then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this part is already handed over or cancelled' using errcode = 'P0001';
  end if;
  if v_group.hold_reason = 'awaiting_payment' then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this order is waiting for its online payment' using errcode = 'P0001';
  end if;
  if char_length(v_reason) not between 3 and 300 then
    raise exception 'MAKOLA_INVALID_INPUT: give a reason (3–300 characters)' using errcode = 'P0001';
  end if;

  select * into v_order from public.orders where id = v_group.order_id for update;
  if exists (select 1 from public.payments p
             where p.order_id = v_order.id and p.status = 'succeeded' and p.method <> 'card_online') then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this order is already paid at the counter, so nothing can be taken out'
      using errcode = 'P0001';
  end if;

  select coalesce(sum(r.quantity), 0) into v_done from public.order_item_removals r where r.order_item_id = v_item.id;
  v_left := v_item.quantity - v_done;
  if v_left <= 0 then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this item is already taken out' using errcode = 'P0001';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > v_left then
    raise exception 'MAKOLA_INVALID_INPUT: take out between 1 and % of this item', v_left using errcode = 'P0001';
  end if;
  if v_item.unit_of_measure = 'each' and p_quantity <> trunc(p_quantity) then
    raise exception 'MAKOLA_INVALID_INPUT: take out whole items' using errcode = 'P0001';
  end if;
  if v_item.unit_of_measure <> 'each' and p_quantity <> v_left then
    raise exception 'MAKOLA_INVALID_INPUT: an item sold by weight is taken out whole' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.order_items i
    where i.fulfillment_group_id = v_group.id
      and i.quantity - coalesce((select sum(r.quantity) from public.order_item_removals r where r.order_item_id = i.id), 0)
          - case when i.id = v_item.id then p_quantity else 0 end > 0) then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: nothing would be left in this part: cancel it instead'
      using errcode = 'P0001';
  end if;

  -- The line's amounts for the units taken out so far, less those already taken out.
  v_after := v_done + p_quantity;
  v_disc := v_item.line_discount_cents + v_item.order_discount_alloc_cents;
  v_sub := round(v_item.line_subtotal_cents * v_after / v_item.quantity)
           - round(v_item.line_subtotal_cents * v_done / v_item.quantity);
  v_off := round(v_disc * v_after / v_item.quantity) - round(v_disc * v_done / v_item.quantity);
  v_tax := round(v_item.tax_cents * v_after / v_item.quantity) - round(v_item.tax_cents * v_done / v_item.quantity);

  insert into public.order_item_removals (order_id, fulfillment_group_id, order_item_id, quantity, subtotal_cents,
                                          discount_cents, tax_cents, total_cents, reason, staff_id)
  values (v_order.id, v_group.id, v_item.id, p_quantity, v_sub, v_off, v_tax, v_sub - v_off + v_tax, v_reason, v_staff)
  returning id into v_id;

  update public.fulfillment_groups set version = version + 1 where id = v_group.id returning * into v_group;

  v_label := case when v_item.unit_of_measure = 'each' then trim(to_char(p_quantity, 'FM999990')) || ' × '
                  else '' end || v_item.product_name
             || case when v_item.variant_name <> 'Regular' then ' (' || v_item.variant_name || ')' else '' end;
  select * into v_actor from private.event_actor();
  insert into public.order_events (order_id, fulfillment_group_id, event_type, actor_kind, actor_id, device_id, note)
  values (v_order.id, v_group.id, 'item_removed', v_actor.actor_kind, v_actor.actor_id, v_actor.device_id,
          left(v_label || ': ' || v_reason, 300));
  perform private.audit('order.item_removed', 'order_item', v_item.id,
                        jsonb_build_object('quantity', v_left),
                        jsonb_build_object('removed', p_quantity, 'total_cents', v_sub - v_off + v_tax,
                                           'reason', v_reason, 'order_id', v_order.id),
                        v_group.division_id, v_order.location_id);

  v_refund := private.refund_excess(v_order.id, v_group.id, v_id, 'Taken out: ' || v_label);
  perform private.refresh_payment_status(v_order.id);
  perform private.queue_order_adjusted(v_order.id);
  perform private.signal_group(v_group.id);
  return jsonb_build_object('removal_id', v_id, 'group_id', v_group.id, 'version', v_group.version,
                            'total_cents', v_sub - v_off + v_tax, 'refund_cents', v_refund);
end;
$$;
revoke all on function api.remove_order_item(uuid, numeric, text, integer) from public, anon;
grant execute on function api.remove_order_item(uuid, numeric, text, integer) to authenticated;

-- ── The order core, per order ───────────────────────────────────────────────────────────────
-- As 0009, with three changes: "ready" emails once per order; a cancelled part is refunded
-- (card) and the customer told; an undo withdraws the order's queued "ready" email.
create or replace function private.transition_fulfillment(
  p_group_id uuid,
  p_to public.fulfillment_status,
  p_expected_version integer,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.fulfillment_groups;
  v_rule private.fulfillment_transitions;
  v_dl public.division_locations;
  v_order public.orders;
  v_actor record;
  v_mov record;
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
    for v_mov in
      select m.inventory_location_id, m.variant_id, m.quantity, m.order_item_id
      from public.inventory_movements m
      join public.order_items i on i.id = m.order_item_id
      where i.fulfillment_group_id = v_group.id and m.reason = 'sale'
      order by m.inventory_location_id, m.variant_id, m.order_item_id
    loop
      perform private.apply_movement(v_mov.inventory_location_id, v_mov.variant_id, -v_mov.quantity, 'return',
                                     true, v_mov.order_item_id, 'cancelled');
    end loop;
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
$$;

-- Every minute: one reminder per order halfway to its deadline, then cancel every waiting
-- part of an order past it. A part not collected keeps its charge (ADR-052).
create or replace function private.expire_uncollected()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

-- A card payment that arrives after a part was cancelled is refunded the difference (0044's
-- release_paid_order otherwise). A payment that arrives after the whole order was cancelled
-- is refunded in full by the webhook, as before, and never reaches this function.
CREATE OR REPLACE FUNCTION "private"."release_paid_order"("p_order_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v record;
  v_to public.fulfillment_status;
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  for v in
    select g.*, dl.auto_accept_online
    from public.fulfillment_groups g join public.division_locations dl on dl.id = g.division_location_id
    where g.order_id = p_order_id and g.status = 'held' and g.hold_reason = 'awaiting_payment'
    order by g.label
  loop
    if v.release_at > now() then
      update public.fulfillment_groups set hold_reason = 'scheduled', version = version + 1 where id = v.id;
      insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                       note)
      values (p_order_id, v.id, 'payment_received', 'held', 'held', 'system', 'held: scheduled');
    else
      v_to := case when v.auto_accept_online then 'accepted' else 'pending' end::public.fulfillment_status;
      update public.fulfillment_groups set
        status = v_to, hold_reason = null, released_at = now(), version = version + 1,
        accepted_at = case when v_to = 'accepted' then now() end
      where id = v.id;
      insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind)
      values (p_order_id, v.id, 'released', 'held', v_to::text, 'system');
      perform private.route_print_jobs('on_release', p_order_id, v.id);
      if v_to = 'accepted' then
        perform private.route_print_jobs('on_accept', p_order_id, v.id);
      end if;
    end if;
  end loop;

  update public.orders set paid_online_at = now() where id = p_order_id;
  perform private.refresh_order_status(p_order_id);
  perform private.route_print_jobs('on_submit', p_order_id);
  perform private.route_print_jobs('on_payment', p_order_id);
  -- The confirmation waits for the payment (it was not sent when the order was placed).
  if v_order.contact_email is not null then
    insert into public.notification_outbox (kind, recipient, payload, dedupe_key, order_id)
    values ('order_confirmation', v_order.contact_email, jsonb_build_object('order_id', p_order_id),
            'order_confirmation:' || p_order_id, p_order_id)
    on conflict (dedupe_key) do nothing;
  end if;
  -- A part cancelled while the payment was on its way is refunded the difference (ADR-090).
  perform private.refund_excess(p_order_id, null, null, 'Part of the order was cancelled before it was paid');
  perform private.refresh_payment_status(p_order_id);
  perform private.signal_order(p_order_id);
end;
$$;

-- ── Points ─────────────────────────────────────────────────────────────────────────────────
-- Earned on what was handed over: less what was taken out.
create or replace function private.earn_reward_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rp public.reward_programs;
  v_account uuid;
  v_points bigint;
  v_removed record;
begin
  if private.sync_applying() then
    return null;
  end if;
  select * into v_rp from public.reward_programs where division_id = new.division_id and is_active;
  if v_rp.id is null then
    return null;
  end if;
  v_account := private.reward_account((select o.customer_id from public.orders o where o.id = new.order_id));
  if v_account is null then
    return null;
  end if;
  select * into v_removed from private.group_removed(new.id);
  v_points := floor(greatest(new.subtotal_cents - new.discount_cents
                             - (v_removed.subtotal_cents - v_removed.discount_cents), 0)::numeric
                    * v_rp.points_per_dollar / 100);
  if v_points > 0 then
    insert into public.reward_ledger (customer_id, division_id, kind, points, order_id, fulfillment_group_id)
    values (v_account, new.division_id, 'earn', v_points, new.order_id, new.id)
    on conflict (fulfillment_group_id) where kind = 'earn' do nothing;
  end if;
  return null;
end;
$$;

-- A refund that follows a change takes no points back: a cancelled part earns none, and an
-- item taken out is already left out of what is earned.
create or replace function private.reverse_reward_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total bigint;
  v_row record;
  v_take bigint;
begin
  if private.sync_applying() or new.kind::text = 'order_change' then
    return null;
  end if;
  select o.total_cents into v_total from public.orders o where o.id = new.order_id;
  if coalesce(v_total, 0) <= 0 then
    return null;
  end if;
  for v_row in
    select l.customer_id, l.division_id, sum(l.points) filter (where l.kind = 'earn') as earned,
           coalesce(-sum(l.points) filter (where l.kind = 'reverse'), 0) as reversed
    from public.reward_ledger l
    where l.order_id = new.order_id and l.kind in ('earn', 'reverse')
    group by l.customer_id, l.division_id
  loop
    v_take := least(round(coalesce(v_row.earned, 0)::numeric * least(new.amount_cents, v_total) / v_total)::bigint,
                    coalesce(v_row.earned, 0) - v_row.reversed,
                    private.reward_balance(v_row.customer_id, v_row.division_id));
    if v_take > 0 then
      insert into public.reward_ledger (customer_id, division_id, kind, points, order_id, refund_id)
      values (v_row.customer_id, v_row.division_id, 'reverse', -v_take, new.order_id, new.id)
      on conflict (refund_id, division_id) where kind = 'reverse' do nothing;
    end if;
  end loop;
  return null;
end;
$$;

revoke all on function private.group_removed(uuid), private.group_owed_cents(public.fulfillment_groups),
  private.order_owed_cents(uuid),
  private.queue_part_refund(public.payments, public.refund_kind, bigint, text, uuid, uuid, uuid),
  private.refund_excess(uuid, uuid, uuid, text), private.order_collection(uuid),
  private.queue_order_ready(uuid, text), private.queue_order_adjusted(uuid)
from public, anon, authenticated;
