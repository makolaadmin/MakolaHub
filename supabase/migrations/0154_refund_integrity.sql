-- Refund integrity: MAK-006 and MAK-018 of the 2026-12-26 audit (ADR-138).
--
-- MAK-006. A card refund Stripe refused (status failed) freed its amount
-- (private.refund_committed counted requested, sent and succeeded only), so the
-- next order change queued that amount again inside a new refund, while staff
-- could still give the refused one back at the counter (api.settle_refund, ADR-114
-- point 4). The customer was paid twice, and Stripe's success for the new refund
-- then broke check_refund_total, so the webhook failed on every retry.
--
-- Now a refused refund keeps its amount until it is given back another way, which
-- is the only way ADR-114 resolves it (api.retry_refund takes only refunds still on
-- their way):
--   * private.refund_committed counts failed refunds too, so every "how much more
--     may be given back" (request_refund, record_counter_refund, order_payments,
--     counter_refund_order, apply_payment_event, refund_excess) leaves it out;
--   * api.settle_refund locks the payment and refuses a settlement that would take
--     the refunds past it;
--   * api.record_refund_attempt never turns a cancelled or succeeded refund into a
--     failed one (a refund cancelled by one made at Stripe while the sweep was
--     sending it stays cancelled).
--
-- MAK-018. private.refund_excess subtracted staff refunds as money already given
-- back, so a goodwill refund of one part swallowed the automatic refund of a part
-- cancelled later (the customer paid for a part they never got), and the result
-- depended on which came first. ADR-114 point 5: a refund staff choose to give
-- lowers what the order costs (private.order_due_cents leaves it out). Now a staff
-- refund counts against the automatic refund only for what it gave beyond what
-- its own part still costs (a goodwill refund of a part that is then cancelled, or
-- has an item taken out, is not paid again). The cap of what the payment still
-- holds is unchanged.

create or replace function private.refund_committed(p_payment_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(amount_cents), 0)::bigint from public.refunds
  where payment_id = p_payment_id and status in ('requested', 'sent', 'succeeded', 'failed');
$$;

create or replace function private.refund_excess(p_order_id uuid, p_group_id uuid, p_removal_id uuid, p_reason text)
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
         -- Refunds that follow a change, and every refund not given up.
         - (select coalesce(sum(r.amount_cents), 0) from public.refunds r
            where r.order_id = p_order_id and r.kind <> 'staff'
              and r.status in ('requested', 'sent', 'succeeded', 'failed'))
         -- A staff refund of a part, only for what it gave beyond what that part still costs.
         - (select coalesce(sum(greatest(s.amount_cents - private.group_owed_cents(g), 0)), 0)
            from (select r.fulfillment_group_id, sum(r.amount_cents) as amount_cents from public.refunds r
                  where r.order_id = p_order_id and r.kind = 'staff' and r.fulfillment_group_id is not null
                    and r.status in ('requested', 'sent', 'succeeded', 'failed')
                  group by r.fulfillment_group_id) s
            join public.fulfillment_groups g on g.id = s.fulfillment_group_id)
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

-- As in 0119, with the payment locked and its capacity checked.
create or replace function api.settle_refund(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid;
  v_method text := private.jtext(p, 'method', 20);
  v_old public.refunds;
  v_pay public.payments;
  v_location uuid;
  v public.refunds;
begin
  perform private.assert_keys(p, array['id', 'method'], 'a refund');
  v_staff := private.require_refund_step_up();
  -- The payment first, as every other refund path locks it, then the refund.
  select pm.* into v_pay from public.payments pm
  where pm.id = (select r.payment_id from public.refunds r where r.id = private.juuid(p, 'id')) for update;
  select * into v_old from public.refunds where id = private.juuid(p, 'id') for update;
  if v_old.id is null then
    raise exception 'MAKOLA_NOT_FOUND: there is no such refund' using errcode = 'P0001';
  end if;
  if v_old.provider <> 'stripe' or v_old.status <> 'failed' then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: only a refund Stripe refused is given back another way'
      using errcode = 'P0001';
  end if;
  if v_method is null or v_method not in ('cash', 'direct_pay', 'check') then
    raise exception 'MAKOLA_INVALID_INPUT: method: choose cash, direct pay or a check' using errcode = 'P0001';
  end if;
  -- The refused refund is replaced, not added (refund_committed already counts it): the
  -- refunds must still fit the payment, and so must what has been paid out plus this one.
  if private.refund_committed(v_pay.id) > v_pay.amount_cents
     or (select coalesce(sum(r.amount_cents), 0) from public.refunds r
         where r.payment_id = v_pay.id and r.status = 'succeeded') + v_old.amount_cents > v_pay.amount_cents then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this payment is already given back' using errcode = 'P0001';
  end if;
  select o.location_id into v_location from public.orders o where o.id = v_old.order_id for update;

  update public.refunds set status = 'canceled',
    failure_message = left(coalesce(failure_message, 'Refused by Stripe') || ' · given back at the counter', 300)
  where id = v_old.id;
  insert into public.refunds (payment_id, order_id, kind, status, amount_cents, currency, reason, provider, method,
                              requested_by_staff_id, fulfillment_group_id, order_item_removal_id, replaces_refund_id,
                              sent_at, settled_at)
  values (v_old.payment_id, v_old.order_id, v_old.kind, 'succeeded', v_old.amount_cents, v_old.currency,
          v_old.reason, 'counter', v_method::public.payment_method, v_staff, v_old.fulfillment_group_id,
          v_old.order_item_removal_id, v_old.id, now(), now())
  returning * into v;
  perform private.after_counter_refund(v, 'finance.refund_settled', v_location);
  return private.refund_row(v.id);
end;
$$;

-- As before, except that a refund already cancelled or succeeded is never made failed.
create or replace function api.record_refund_attempt(p_refund_id uuid, p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.refunds;
  v_attempts integer;
  v_status public.refund_status;
begin
  select * into v from public.refunds where id = p_refund_id for update;
  if v.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no refund %', p_refund_id using errcode = 'P0001';
  end if;
  update private.refund_attempts set attempts = attempts + 1, updated_at = now()
  where refund_id = v.id returning attempts into v_attempts;

  if private.jbool(p, 'ok') then
    if private.jint(p, 'amount') is distinct from v.amount_cents then
      raise exception 'MAKOLA_INVALID_INPUT: Stripe refunded a different amount' using errcode = 'P0001';
    end if;
    v_status := private.refund_status_from_provider(private.jtext(p, 'status', 40));
    if v.status in ('succeeded', 'failed', 'canceled') and v_status = 'sent' then
      v_status := v.status;
    end if;
    -- Cancelled here (replaced by a refund made at Stripe, or given back at the counter) stays cancelled.
    if v.status = 'canceled' and v_status in ('failed', 'canceled') then
      v_status := v.status;
    end if;
    update public.refunds set
      status = v_status,
      provider_reference = coalesce(provider_reference, private.jtext(p, 'provider_reference', 255)),
      failure_message = case when v_status in ('failed', 'canceled') and v.status = 'canceled' then v.failure_message
                             when v_status in ('failed', 'canceled')
                             then coalesce(private.jtext(p, 'failure', 300), 'Refused by Stripe') end,
      sent_at = coalesce(sent_at, now()),
      settled_at = case when v_status = 'succeeded' then coalesce(settled_at, now()) end
    where id = v.id returning * into v;
    update private.refund_attempts set last_error = null,
      next_attempt_at = case when v_status = 'sent' then now() + interval '1 hour' else 'infinity' end
    where refund_id = v.id;
  else
    -- Retried with the same idempotency key, backing off to six hours. A refusal
    -- Stripe calls final stops the retries and shows the refund to staff.
    update private.refund_attempts set
      last_error = coalesce(private.jtext(p, 'error', 300), 'Stripe could not be reached'),
      next_attempt_at = case when private.jbool(p, 'final') then 'infinity'
                             else now() + least(interval '6 hours', make_interval(mins => power(2, least(v_attempts, 9))::integer)) end
    where refund_id = v.id;
    if private.jbool(p, 'final') then
      update public.refunds set status = 'failed',
        failure_message = coalesce(private.jtext(p, 'error', 300), 'Refused by Stripe')
      where id = v.id and status in ('requested', 'sent') returning * into v;
      if not found then
        select * into v from public.refunds where id = p_refund_id;
      end if;
    end if;
  end if;
  perform private.refresh_payment_status(v.order_id);
  perform private.signal_order(v.order_id);
  return jsonb_build_object('refund_id', v.id, 'status', v.status, 'attempts', v_attempts);
end;
$$;
