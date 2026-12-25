-- Finance → Refunds (ADR-114): every refund in one list, online and at the counter.
--
-- Owner decisions (2026-12-24, with ADR-113): counter refunds are recorded by the admin, on an
-- order, with the way the money went back, the amount, a reason and the authenticator code;
-- they count in Reports, Transactions and Payouts. Finance is for the admin only.
--
-- A counter refund is a refund row like any other (provider 'counter', settled at once), so
-- the sales report, the order's payment status, the points reversal and the payment's refund
-- ceiling all see it with no change. It is set against one payment the counter took; the
-- money goes back the same way, or as cash (never for EBT SNAP, which only goes back to the
-- card). `method` says how it went back, so Payouts lowers the right takings.
--
-- A Stripe refund Stripe refused for good is settled the same way: the admin gives the money
-- back at the counter, the refused refund is cancelled and the new one replaces it, keeping
-- its kind, its part and the item it was for. A refund Stripe has not answered yet is only
-- tried again: settling it by hand could pay twice.
--
-- A refund staff choose to give (kind 'staff') no longer counts as due again: the order costs
-- that much less. Before, a goodwill refund on a collected order made the till offer to take
-- the money a second time.

-- ---------------------------------------------------------------------------
-- 1. Counter refunds on the refunds table
-- ---------------------------------------------------------------------------
alter table public.refunds
  add column method public.payment_method,
  add column replaces_refund_id uuid references public.refunds (id);

alter table public.refunds drop constraint refunds_provider_check;
alter table public.refunds add constraint refunds_provider_check check (provider in ('stripe', 'counter'));

-- Counter refunds say how the money went back, are settled when recorded, and name who did it.
alter table public.refunds add constraint refunds_counter_method_check check (
  (provider = 'counter') = (method is not null)
  and (method is null or method in ('cash', 'card_present', 'check', 'direct_pay', 'ebt_snap')));
alter table public.refunds add constraint refunds_counter_settled_check check (
  provider <> 'counter' or status in ('succeeded', 'canceled'));
alter table public.refunds drop constraint refunds_check1;
alter table public.refunds add constraint refunds_check1 check (
  (kind = 'staff' or provider = 'counter') = (requested_by_staff_id is not null));
alter table public.refunds add constraint refunds_replaces_check check (
  replaces_refund_id is null or provider = 'counter');

-- An item taken out has one live refund; a refused one hands its item to the one replacing it.
alter table public.refunds drop constraint refunds_order_item_removal_id_key;
create unique index refunds_order_item_removal_id_key on public.refunds (order_item_removal_id)
  where status <> 'canceled';
create unique index refunds_replaces_idx on public.refunds (replaces_refund_id);
create index refunds_created_idx on public.refunds (created_at desc);

-- ---------------------------------------------------------------------------
-- 2. What is due, and what the till took
-- ---------------------------------------------------------------------------
-- What the customer still has to pay: what is owed, less what was paid and not given back.
-- A refund staff chose to give lowers what is owed as well, so it is not due again.
create or replace function private.order_due_cents(p_order_id uuid)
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
                              where r.order_id = p_order_id and r.kind <> 'staff'
                                and r.status in ('requested', 'sent', 'succeeded')), 0),
                  0)::bigint;
$$;

-- As in 0114, with a refund counted against the way it went back (a counter refund's own
-- method), so cash handed back for a refused card refund lowers the cash.
create or replace function private.daily_takings(p_location uuid, p_from date, p_to date)
returns table (day date, method public.payment_method, cents bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with tz as (select l.timezone from public.locations l where l.id = p_location),
  moves as (
    select (p.succeeded_at at time zone tz.timezone)::date as day, p.method, p.amount_cents as cents
    from public.payments p
    join public.orders o on o.id = p.order_id
    cross join tz
    where o.location_id = p_location and p.status = 'succeeded'
      and p.method in ('cash', 'card_present', 'check', 'direct_pay', 'ebt_snap')
    union all
    select (r.settled_at at time zone tz.timezone)::date, coalesce(r.method, p.method), -r.amount_cents
    from public.refunds r
    join public.payments p on p.id = r.payment_id
    join public.orders o on o.id = r.order_id
    cross join tz
    where o.location_id = p_location and r.status = 'succeeded'
      and coalesce(r.method, p.method) in ('cash', 'card_present', 'check', 'direct_pay', 'ebt_snap')
  )
  select m.day, m.method, sum(m.cents)::bigint
  from moves m
  where (p_from is null or m.day >= p_from) and (p_to is null or m.day <= p_to)
  group by m.day, m.method;
$$;

-- ---------------------------------------------------------------------------
-- 3. Reading
-- ---------------------------------------------------------------------------
-- Where a refund stands, as the list sorts it: attention (refused, or not answered after three
-- tries), open (on its way to Stripe), done, canceled.
create function private.refund_state(p_status public.refund_status, p_attempts integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_status = 'failed' or (p_status in ('requested', 'sent') and coalesce(p_attempts, 0) >= 3) then 'attention'
    when p_status in ('requested', 'sent') then 'open'
    when p_status = 'succeeded' then 'done'
    else 'canceled' end;
$$;
revoke all on function private.refund_state(public.refund_status, integer) from public, anon, authenticated;

-- One refund for the list and its panel.
create function private.refund_row(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', r.id, 'order_id', r.order_id, 'order_ref', o.order_ref, 'display_number', o.display_number,
    'group_id', coalesce(r.fulfillment_group_id,
                         (select g.id from public.fulfillment_groups g where g.order_id = o.id order by g.label, g.id limit 1)),
    'part', (select d.name from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
             where g.id = r.fulfillment_group_id),
    'provider', r.provider, 'method', coalesce(r.method, p.method), 'paid_with', p.method,
    'kind', r.kind, 'status', r.status, 'state', private.refund_state(r.status, a.attempts),
    'amount_cents', r.amount_cents, 'reason', r.reason,
    'failure', coalesce(r.failure_message, a.last_error), 'attempts', coalesce(a.attempts, 0),
    'by', (select s.display_name from public.staff_members s where s.id = r.requested_by_staff_id),
    'created_at', r.created_at, 'settled_at', r.settled_at,
    'replaces', r.replaces_refund_id,
    'replaced_by', (select x.id from public.refunds x where x.replaces_refund_id = r.id))
  from public.refunds r
  join public.orders o on o.id = r.order_id
  join public.payments p on p.id = r.payment_id
  left join private.refund_attempts a on a.refund_id = r.id
  where r.id = p_id;
$$;
revoke all on function private.refund_row(uuid) from public, anon, authenticated;

-- The Refunds page: what needs the admin, what is on its way, this month's refunds online and
-- at the counter; then the refunds, newest first, filtered by state and by way.
create function api.finance_refunds(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_loc public.locations;
  v_state text := private.jtext(p, 'state', 20);
  v_way text := private.jtext(p, 'way', 20);
  v_page integer := greatest(coalesce(private.jint(p, 'page'), 1), 1)::integer;
  v_per integer := least(greatest(coalesce(private.jint(p, 'per_page'), 25), 1), 100)::integer;
  v_today date;
  v_month timestamptz;
  v_overview jsonb;
  v_rows jsonb;
  v_total integer;
begin
  perform private.assert_keys(p, array['location_id', 'state', 'way', 'page', 'per_page'], 'refunds');
  perform private.require_finance();
  v_loc := private.finance_location(private.juuid(p, 'location_id'));
  v_today := private.location_today(v_loc.id);
  v_month := date_trunc('month', v_today::timestamp) at time zone v_loc.timezone;
  if v_state is not null and v_state not in ('attention', 'open', 'done', 'canceled') then
    raise exception 'MAKOLA_INVALID_INPUT: state: choose a state' using errcode = 'P0001';
  end if;
  if v_way is not null and v_way not in ('online', 'counter') then
    raise exception 'MAKOLA_INVALID_INPUT: way: choose online or at the counter' using errcode = 'P0001';
  end if;

  select jsonb_build_object(
           'attention', count(*) filter (where x.state = 'attention'),
           'attention_cents', coalesce(sum(x.amount_cents) filter (where x.state = 'attention'), 0),
           'open', count(*) filter (where x.state = 'open'),
           'open_cents', coalesce(sum(x.amount_cents) filter (where x.state = 'open'), 0),
           'online_month_cents', coalesce(sum(x.amount_cents) filter (
             where x.state = 'done' and x.provider = 'stripe' and x.settled_at >= v_month), 0),
           'counter_month_cents', coalesce(sum(x.amount_cents) filter (
             where x.state = 'done' and x.provider = 'counter' and x.settled_at >= v_month), 0),
           'month', date_trunc('month', v_today::timestamp)::date)
  into v_overview
  from (select r.amount_cents, r.provider, r.settled_at, private.refund_state(r.status, a.attempts) as state
        from public.refunds r
        join public.orders o on o.id = r.order_id
        left join private.refund_attempts a on a.refund_id = r.id
        where o.location_id = v_loc.id) x;

  with mine as (
    select r.id, r.created_at
    from public.refunds r
    join public.orders o on o.id = r.order_id
    left join private.refund_attempts a on a.refund_id = r.id
    where o.location_id = v_loc.id
      and (v_state is null or private.refund_state(r.status, a.attempts) = v_state)
      and (v_way is null or r.provider = case v_way when 'online' then 'stripe' else 'counter' end)
  )
  select (select count(*) from mine),
         (select coalesce(jsonb_agg(private.refund_row(m.id) order by m.created_at desc, m.id desc), '[]'::jsonb)
          from (select * from mine order by created_at desc, id desc limit v_per offset (v_page - 1) * v_per) m)
  into v_total, v_rows;

  return jsonb_build_object(
    'location', jsonb_build_object('id', v_loc.id, 'name', v_loc.name, 'today', v_today),
    'overview', v_overview,
    'refunds', v_rows,
    'total', v_total);
end;
$$;
revoke all on function api.finance_refunds(jsonb) from public, anon;
grant execute on function api.finance_refunds(jsonb) to authenticated;

-- For the Record refund panel: the order by its number (MK-261224-5217, or 5217 for the
-- latest with that number), the payments the counter took on it with what each still holds,
-- and its parts.
create function api.counter_refund_order(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_loc public.locations;
  v_ref text := upper(btrim(coalesce(private.jtext(p, 'order', 40), '')));
  v public.orders;
begin
  perform private.assert_keys(p, array['location_id', 'order'], 'an order');
  perform private.require_finance();
  v_loc := private.finance_location(private.juuid(p, 'location_id'));
  if v_ref = '' then
    raise exception 'MAKOLA_INVALID_INPUT: order: enter the order number' using errcode = 'P0001';
  end if;
  v_ref := regexp_replace(v_ref, '^#', '');
  select * into v from public.orders o
  where o.location_id = v_loc.id and (o.order_ref = v_ref or o.display_number = v_ref)
  order by o.order_ref = v_ref desc, o.placed_at desc nulls last, o.created_at desc
  limit 1;
  if v.id is null then
    raise exception 'MAKOLA_NOT_FOUND: order: there is no order %', v_ref using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'id', v.id, 'order_ref', v.order_ref, 'display_number', v.display_number,
    'placed_at', coalesce(v.placed_at, v.created_at), 'total_cents', v.total_cents,
    'status', v.status, 'payment_status', v.payment_status,
    'customer', coalesce(v.contact_name, (select c.full_name from public.customers c where c.id = v.customer_id)),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', pm.id, 'method', pm.method, 'amount_cents', pm.amount_cents,
                   'refundable_cents', greatest(pm.amount_cents - private.refund_committed(pm.id), 0),
                   'succeeded_at', pm.succeeded_at) order by pm.succeeded_at, pm.id), '[]'::jsonb)
                 from public.payments pm
                 where pm.order_id = v.id and pm.status = 'succeeded'
                   and pm.method in ('cash', 'card_present', 'check', 'direct_pay', 'ebt_snap')),
    'online_cents', (select coalesce(sum(pm.amount_cents), 0) from public.payments pm
                     where pm.order_id = v.id and pm.status = 'succeeded' and pm.method = 'card_online'),
    'parts', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'division', d.name) order by g.label), '[]'::jsonb)
              from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
              where g.order_id = v.id));
end;
$$;
revoke all on function api.counter_refund_order(jsonb) from public, anon;
grant execute on function api.counter_refund_order(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Writing
-- ---------------------------------------------------------------------------
-- The step-up every refund the admin records needs: a code from the authenticator app in the
-- last five minutes, as for a Stripe refund.
create function private.require_refund_step_up()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_staff uuid := private.require_finance();
begin
  if not private.recent_totp(300) then
    raise exception 'MAKOLA_STEP_UP_REQUIRED: code: enter a code from your authenticator app' using errcode = 'P0001';
  end if;
  return v_staff;
end;
$$;
revoke all on function private.require_refund_step_up() from public, anon, authenticated;

-- What a counter refund leaves on the order: its event, its audit, the payment status and the
-- signal to the screens showing it.
create function private.after_counter_refund(p public.refunds, p_action text, p_location uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor record;
begin
  select * into v_actor from private.event_actor();
  insert into public.order_events (order_id, fulfillment_group_id, event_type, actor_kind, actor_id, note)
  values (p.order_id, p.fulfillment_group_id, 'refund_recorded', v_actor.actor_kind, v_actor.actor_id,
          left(to_char(p.amount_cents / 100.0, 'FM999999990.00') || ' ' || p.currency || ' given back at the counter'
               || coalesce(': ' || p.reason, ''), 300));
  perform private.audit(p_action, 'refund', p.id, null,
                        jsonb_strip_nulls(jsonb_build_object(
                          'order_id', p.order_id, 'payment_id', p.payment_id, 'method', p.method,
                          'amount_cents', p.amount_cents, 'reason', p.reason, 'kind', p.kind,
                          'fulfillment_group_id', p.fulfillment_group_id, 'replaces', p.replaces_refund_id)),
                        (select g.division_id from public.fulfillment_groups g where g.id = p.fulfillment_group_id),
                        p_location);
  perform private.refresh_payment_status(p.order_id);
  perform private.signal_order(p.order_id);
end;
$$;
revoke all on function private.after_counter_refund(public.refunds, text, uuid) from public, anon, authenticated;

-- Money handed back at the counter against one payment the counter took: the same way it came,
-- or as cash (EBT SNAP only back to the card), up to what the payment still holds.
create function api.record_counter_refund(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid;
  v_method text := private.jtext(p, 'method', 20);
  v_amount bigint := private.jint(p, 'amount_cents');
  v_reason text := btrim(coalesce(private.jtext(p, 'reason', 300), ''));
  v_group_id uuid := private.juuid(p, 'group_id');
  v_pay public.payments;
  v_order public.orders;
  v_left bigint;
  v public.refunds;
begin
  perform private.assert_keys(p, array['payment_id', 'method', 'amount_cents', 'reason', 'group_id'], 'a refund');
  v_staff := private.require_refund_step_up();

  select * into v_pay from public.payments where id = private.juuid(p, 'payment_id') for update;
  if v_pay.id is null or v_pay.status <> 'succeeded'
     or v_pay.method not in ('cash', 'card_present', 'check', 'direct_pay', 'ebt_snap') then
    raise exception 'MAKOLA_NOT_FOUND: payment: choose a payment taken at the counter' using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where id = v_pay.order_id for update;
  if v_method is null or not (v_method = v_pay.method::text or (v_method = 'cash' and v_pay.method <> 'ebt_snap')) then
    raise exception 'MAKOLA_INVALID_INPUT: method: %',
      case when v_pay.method = 'ebt_snap' then 'EBT SNAP goes back to the card only'
           else 'give it back the way it was paid, or as cash' end
      using errcode = 'P0001';
  end if;
  if v_group_id is not null
     and not exists (select 1 from public.fulfillment_groups g where g.id = v_group_id and g.order_id = v_order.id) then
    raise exception 'MAKOLA_INVALID_INPUT: group_id: choose a part of this order' using errcode = 'P0001';
  end if;
  v_left := v_pay.amount_cents - private.refund_committed(v_pay.id);
  if v_left <= 0 then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: amount_cents: this payment is already given back' using errcode = 'P0001';
  end if;
  if v_amount is null or v_amount < 1 then
    raise exception 'MAKOLA_INVALID_INPUT: amount_cents: enter the amount given back' using errcode = 'P0001';
  end if;
  if v_amount > v_left then
    raise exception 'MAKOLA_INVALID_INPUT: amount_cents: at most %',
      '$' || to_char(v_left / 100.0, 'FM999,999,990.00') using errcode = 'P0001';
  end if;
  if char_length(v_reason) not between 3 and 300 then
    raise exception 'MAKOLA_INVALID_INPUT: reason: say why it is given back' using errcode = 'P0001';
  end if;

  insert into public.refunds (payment_id, order_id, kind, status, amount_cents, currency, reason, provider,
                              method, requested_by_staff_id, fulfillment_group_id, sent_at, settled_at)
  values (v_pay.id, v_order.id, 'staff', 'succeeded', v_amount, v_pay.currency, v_reason, 'counter',
          v_method::public.payment_method, v_staff, v_group_id, now(), now())
  returning * into v;
  perform private.after_counter_refund(v, 'finance.refund_recorded', v_order.location_id);
  return private.refund_row(v.id);
end;
$$;
revoke all on function api.record_counter_refund(jsonb) from public, anon;
grant execute on function api.record_counter_refund(jsonb) to authenticated;

-- A Stripe refund Stripe refused for good, given back at the counter instead: in cash, by
-- direct pay or by check. The refused one is cancelled and the new one takes its place.
create function api.settle_refund(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid;
  v_method text := private.jtext(p, 'method', 20);
  v_old public.refunds;
  v_location uuid;
  v public.refunds;
begin
  perform private.assert_keys(p, array['id', 'method'], 'a refund');
  v_staff := private.require_refund_step_up();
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
revoke all on function api.settle_refund(jsonb) from public, anon;
grant execute on function api.settle_refund(jsonb) to authenticated;

-- A refund Stripe has not answered after three tries, sent again now with the same
-- idempotency key (so it is never paid twice).
create function api.retry_refund(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.refunds;
  v_location uuid;
begin
  perform private.assert_keys(p, array['id'], 'a refund');
  perform private.require_finance();
  select * into v from public.refunds where id = private.juuid(p, 'id') for update;
  if v.id is null then
    raise exception 'MAKOLA_NOT_FOUND: there is no such refund' using errcode = 'P0001';
  end if;
  if v.provider <> 'stripe' or v.status not in ('requested', 'sent')
     or not exists (select 1 from private.refund_attempts a where a.refund_id = v.id) then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: only a refund still on its way is tried again' using errcode = 'P0001';
  end if;
  update private.refund_attempts set attempts = 0, next_attempt_at = now(), last_error = null, updated_at = now()
  where refund_id = v.id;
  select o.location_id into v_location from public.orders o where o.id = v.order_id;
  perform private.audit('finance.refund_retried', 'refund', v.id, null,
                        jsonb_build_object('order_id', v.order_id, 'amount_cents', v.amount_cents),
                        null, v_location);
  return private.refund_row(v.id);
end;
$$;
revoke all on function api.retry_refund(jsonb) from public, anon;
grant execute on function api.retry_refund(jsonb) to authenticated;
