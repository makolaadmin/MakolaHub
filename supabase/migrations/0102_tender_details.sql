-- 0102: What the cashier writes down about a check and a direct payment (ADR-109; owner, 2026-12-24).
-- A check: its number and the phone number of who wrote it. A direct payment: the app it came
-- through, its reference number and its receipt number. Each has its own column; `reference` held
-- the app until now, so that moves.

alter table public.payments
  add column sent_with text,
  add column receipt_number text,
  add column payer_phone_e164 text;
comment on column public.payments.sent_with is 'The app a direct payment came through: Zelle, Cash App … (ADR-109).';
comment on column public.payments.receipt_number is 'A direct payment''s receipt number, as the cashier wrote it down (ADR-109).';
comment on column public.payments.payer_phone_e164 is
  'The phone number of who wrote a check, for when it does not clear (ADR-109). Not in the audit log.';
comment on column public.payments.reference is
  'A check''s number, or a direct payment''s reference number (ADR-109). Never a card number.';

-- Once, by this migration: payments do not change otherwise.
alter table public.payments disable trigger payments_mutable;
update public.payments set sent_with = left(reference, 20), reference = null
where method = 'direct_pay' and reference is not null;
alter table public.payments enable trigger payments_mutable;

alter table public.payments
  add constraint payments_sent_with_check
    check (sent_with is null or (method = 'direct_pay' and char_length(sent_with) between 1 and 20)),
  add constraint payments_receipt_number_check
    check (receipt_number is null or (method = 'direct_pay' and char_length(receipt_number) between 1 and 40)),
  add constraint payments_payer_phone_check
    check (payer_phone_e164 is null or (method = 'check' and payer_phone_e164 ~ '^\+[1-9][0-9]{6,14}$'));

-- ── Taking them ─────────────────────────────────────────────────────────────
-- api.place_order goes on calling it with the first five.
drop function private.insert_tender(public.orders, public.payment_method, bigint, bigint, text);
create function private.insert_tender(p_order public.orders, p_method public.payment_method, p_amount_cents bigint,
                                      p_received_cents bigint, p_reference text,
                                      p_sent_with text default null, p_receipt_number text default null,
                                      p_payer_phone text default null) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_actor record;
  v_status public.order_payment_status;
begin
  insert into public.payments (order_id, method, status, amount_cents, collected_by_staff_id, received_cents,
                               change_cents, reference, sent_with, receipt_number, payer_phone_e164, succeeded_at)
  values (p_order.id, p_method, 'succeeded', p_amount_cents, private.my_staff_id(), p_received_cents,
          p_received_cents - p_amount_cents, p_reference, p_sent_with, p_receipt_number, p_payer_phone, now())
  returning id into v_id;
  v_status := private.refresh_payment_status(p_order.id);
  select * into v_actor from private.event_actor();
  insert into public.order_events (order_id, event_type, to_status, actor_kind, actor_id, device_id, note)
  values (p_order.id, 'payment_recorded', v_status::text, v_actor.actor_kind, v_actor.actor_id, v_actor.device_id,
          p_method::text);
  perform private.audit('payment.record', 'payment', v_id, null,
                        jsonb_strip_nulls(jsonb_build_object('order_id', p_order.id, 'method', p_method,
                                                             'amount_cents', p_amount_cents, 'reference', p_reference,
                                                             'sent_with', p_sent_with, 'receipt_number', p_receipt_number)),
                        null, p_order.location_id);
  return v_id;
end;
$$;
revoke all on function private.insert_tender(public.orders, public.payment_method, bigint, bigint, text, text, text, text)
  from public, anon, authenticated;

create or replace function private.check_tenders(p_tenders jsonb) returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  t jsonb;
  v_method text;
  v_amount bigint;
  v_received bigint;
  v_change integer := 0;
  v_phone text;
begin
  if jsonb_typeof(p_tenders) is distinct from 'array' or jsonb_array_length(p_tenders) > 10 then
    raise exception 'MAKOLA_INVALID_INPUT: a payment has at most 10 tenders' using errcode = 'P0001';
  end if;
  for t in select value from jsonb_array_elements(p_tenders) loop
    perform private.assert_keys(t, array['method', 'amount_cents', 'received_cents', 'reference', 'sent_with',
                                         'receipt_number', 'payer_phone'], 'a tender');
    v_method := private.jtext(t, 'method', 20);
    v_amount := private.jint(t, 'amount_cents');
    v_received := private.jint(t, 'received_cents');
    if v_method is null or v_method not in ('cash', 'card_present', 'check', 'direct_pay', 'ebt_snap') then
      raise exception 'MAKOLA_INVALID_INPUT: that is not a payment taken at the counter' using errcode = 'P0001';
    end if;
    if v_amount is null or v_amount <= 0 then
      raise exception 'MAKOLA_INVALID_INPUT: every tender needs an amount' using errcode = 'P0001';
    end if;
    if v_method = 'cash' and (v_received is null or v_received < v_amount) then
      raise exception 'MAKOLA_INVALID_INPUT: cash received must cover the amount' using errcode = 'P0001';
    end if;
    if v_method <> 'cash' and v_received is not null then
      raise exception 'MAKOLA_INVALID_INPUT: only cash has an amount received' using errcode = 'P0001';
    end if;
    if v_received > v_amount then
      v_change := v_change + 1;
    end if;
    if private.jtext(t, 'reference', 40) is not null and v_method not in ('check', 'direct_pay') then
      raise exception 'MAKOLA_INVALID_INPUT: only a check or a direct payment has a reference' using errcode = 'P0001';
    end if;
    if (private.jtext(t, 'sent_with', 20) is not null or private.jtext(t, 'receipt_number', 40) is not null)
       and v_method <> 'direct_pay' then
      raise exception 'MAKOLA_INVALID_INPUT: only a direct payment has an app and a receipt number' using errcode = 'P0001';
    end if;
    v_phone := private.jtext(t, 'payer_phone', 20);
    if v_phone is not null and v_method <> 'check' then
      raise exception 'MAKOLA_INVALID_INPUT: only a check has a phone number' using errcode = 'P0001';
    end if;
    if v_phone !~ '^\+[1-9][0-9]{6,14}$' then
      raise exception 'MAKOLA_INVALID_INPUT: that is not a phone number' using errcode = 'P0001';
    end if;
  end loop;
  if v_change > 1 then
    raise exception 'MAKOLA_INVALID_INPUT: change is given once' using errcode = 'P0001';
  end if;
  if (select count(*) from jsonb_array_elements(p_tenders) e where e ->> 'method' = 'ebt_snap') > 1 then
    raise exception 'MAKOLA_INVALID_INPUT: EBT SNAP pays once in a sale' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function private.record_tenders(p_order_id uuid, p_tenders jsonb) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders := private.require_counter_payment(p_order_id);
  v_due bigint;
  t jsonb;
  v_ids uuid[] := '{}';
  v_group uuid;
begin
  if exists (select 1 from jsonb_array_elements(p_tenders) e where e ->> 'method' = 'ebt_snap') then
    raise exception 'MAKOLA_INVALID_INPUT: EBT SNAP pays for a new sale, not for an earlier order' using errcode = 'P0001';
  end if;
  -- What is owed now: cancelled parts and items taken out are not paid for (ADR-090).
  v_due := private.order_due_cents(p_order_id);
  if v_due <= 0 then
    raise exception 'MAKOLA_INVALID_INPUT: the order is already paid' using errcode = 'P0001';
  end if;
  if (select sum((e ->> 'amount_cents')::bigint) from jsonb_array_elements(p_tenders) e) is distinct from v_due then
    raise exception 'MAKOLA_INVALID_INPUT: the payment must be the full % cents', v_due using errcode = 'P0001';
  end if;

  update public.payments set status = 'cancelled'
  where order_id = p_order_id and method = 'pay_at_pickup' and status = 'pending';
  for t in select value from jsonb_array_elements(p_tenders) loop
    v_ids := v_ids || private.insert_tender(v_order, (t ->> 'method')::public.payment_method,
                                            (t ->> 'amount_cents')::bigint, (t ->> 'received_cents')::bigint,
                                            private.jtext(t, 'reference', 40), private.jtext(t, 'sent_with', 20),
                                            private.jtext(t, 'receipt_number', 40), private.jtext(t, 'payer_phone', 20));
  end loop;

  perform private.route_print_jobs('on_payment', p_order_id);
  for v_group in select id from public.fulfillment_groups where order_id = p_order_id loop
    perform private.signal_group(v_group);
  end loop;
  return jsonb_build_object(
    'payment_id', v_ids[1],
    'payment_status', (select o.payment_status from public.orders o where o.id = p_order_id),
    'change_cents', (select sum(p.change_cents) from public.payments p where p.id = any (v_ids)));
end;
$$;

-- ── What the screens read ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION private.pos_order_json(p_order_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
                                                              'change_cents', p.change_cents,
                                                              'reference', p.reference, 'sent_with', p.sent_with,
                                                              'receipt_number', p.receipt_number,
                                                              'payer_phone', p.payer_phone_e164, 'at', p.succeeded_at)
                                           order by p.succeeded_at, p.id), '[]'::jsonb)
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
$function$;

CREATE OR REPLACE FUNCTION api.order_payments(p_order_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
                   'failure_message', p.failure_message, 'reference', p.reference, 'sent_with', p.sent_with,
                   'receipt_number', p.receipt_number, 'payer_phone', p.payer_phone_e164, 'created_at', p.created_at, 'succeeded_at', p.succeeded_at,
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
    'can_refund', v_card.id is not null and v_outlets <@ private.my_outlets('payments.refund'),
    -- The parts this person may refund on their own (ADR-090): each up to what it still holds.
    'refundable_parts', case when v_card.id is null then '[]'::jsonb else (
      select coalesce(jsonb_agg(jsonb_build_object(
               'group_id', g.id, 'division', d.name,
               'refundable_cents', greatest(least(
                 v_card.amount_cents - private.refund_committed(v_card.id),
                 g.total_cents - (select r.total_cents from private.group_removed(g.id) r)
                 - coalesce((select sum(f.amount_cents) from public.refunds f
                             where f.fulfillment_group_id = g.id and f.order_item_removal_id is null
                               and f.status in ('requested', 'sent', 'succeeded')), 0)), 0))
             order by g.label), '[]'::jsonb)
      from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
      where g.order_id = p_order_id and g.division_location_id = any (private.my_outlets('payments.refund'))) end
  );
end;
$function$;
