-- 0044 online card payments, built ready and switched off (ADR-074; roadmap M3.6; FR-C-21; Q-02 open)
--
-- Pay now: an online order is placed as usual and held with 'awaiting_payment'; it
-- reaches the Kitchen only when Stripe confirms the payment. One function applies
-- every provider event exactly once (api.apply_payment_event). A scheduled job asks
-- Stripe about expired payments and sends queued refunds (api.claim_payment_work).
-- Refunds are a ledger with their own retry state; chargebacks alert the Kitchen.
-- The web server makes every Stripe call and reaches these service functions only
-- through packages/database/src/admin.ts. Card payment is off at every outlet.
--
-- Sync-ready (L2, ADR-044): UUID keys, no counters; the refunded total is derived
-- from the ledger. Retry and lease state is cloud-only, in private tables.
--
-- Restated from earlier migrations with only the edits marked "ADR-074":
--   private.order_options, api.place_order (0030), private.refresh_payment_status
--   (0009), private.customer_order_view (0012), api.division_orders (0031),
--   private.kds_board (0025), api.record_counter_payment (0020),
--   api.outlet_settings (0041).

-- ---------------------------------------------------------------------------
-- The switch, per outlet
-- ---------------------------------------------------------------------------
alter table public.division_locations
  add column card_payments_enabled boolean not null default false,
  add column card_payment_minutes integer not null default 30 check (card_payment_minutes between 10 and 120);

comment on column public.division_locations.card_payments_enabled is
  'Checkout offers Pay now (card, Apple Pay, Google Pay) when on and the server has Stripe keys (ADR-074).';
comment on column public.division_locations.card_payment_minutes is
  'Time to pay: an unpaid Pay now order is cancelled after this many minutes (ADR-074).';

-- ---------------------------------------------------------------------------
-- Orders and payments
-- ---------------------------------------------------------------------------
alter table public.orders
  add column pay_online boolean not null default false,
  add column paid_online_at timestamptz;

comment on column public.orders.pay_online is
  'The customer chose Pay now. The order stays hidden from the Kitchen until paid_online_at (ADR-074).';

alter table public.payments
  add column livemode boolean,
  add column expires_at timestamptz,
  add column provider_state text check (provider_state in (
    'requires_payment_method', 'requires_confirmation', 'requires_action', 'processing', 'requires_capture',
    'succeeded', 'canceled')),
  add column provider_state_at timestamptz,
  add column failure_message text check (char_length(failure_message) <= 300),
  add column wallet text check (wallet ~ '^[a-z_]{1,30}$'),
  add constraint payments_card_online_check
    check (method <> 'card_online' or (provider = 'stripe' and expires_at is not null));

comment on column public.payments.provider_state is
  'The provider''s own state (Stripe PaymentIntent status) and, in provider_state_at, the event time it came from.';

insert into private.mutable_columns (table_name, column_name) values
  ('orders', 'paid_online_at'),
  ('payments', 'provider_reference'), ('payments', 'livemode'), ('payments', 'provider_state'),
  ('payments', 'provider_state_at'), ('payments', 'failure_message'), ('payments', 'card_brand'),
  ('payments', 'card_last4'), ('payments', 'wallet');

-- ---------------------------------------------------------------------------
-- Provider events: each applied once (defect A's lost retry is designed out by the
-- refund queue below, not by dropping events)
-- ---------------------------------------------------------------------------
create table public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('stripe')),
  provider_event_id text not null check (char_length(provider_event_id) between 1 and 255),
  event_type text not null check (char_length(event_type) between 1 and 100),
  livemode boolean not null,
  occurred_at timestamptz not null,
  payment_id uuid references public.payments (id),
  order_id uuid references public.orders (id),
  outcome text not null check (outcome in ('applied', 'ignored', 'rejected', 'refund_required')),
  detail text check (char_length(detail) <= 300),
  received_at timestamptz not null default now(),
  unique (provider, provider_event_id)
);
create index payment_events_payment_idx on public.payment_events (payment_id);
create index payment_events_order_idx on public.payment_events (order_id);
create trigger payment_events_immutable before update or delete on public.payment_events
  for each row execute function private.reject_change();

-- ---------------------------------------------------------------------------
-- Refunds: a ledger (defects A and C)
-- ---------------------------------------------------------------------------
create type public.refund_kind as enum ('late_payment', 'staff', 'provider');
create type public.refund_status as enum ('requested', 'sent', 'succeeded', 'failed', 'canceled');

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments (id),
  order_id uuid not null references public.orders (id),
  kind public.refund_kind not null,
  status public.refund_status not null,
  amount_cents bigint not null check (amount_cents > 0),
  currency char(3) not null default 'USD',
  reason text check (char_length(reason) <= 300),
  provider text not null default 'stripe' check (provider in ('stripe')),
  provider_reference text check (char_length(provider_reference) <= 255),
  -- Sent with every attempt, so a retried call can never refund twice.
  idempotency_key uuid not null default gen_random_uuid() unique,
  requested_by_staff_id uuid references public.staff_members (id),
  failure_message text check (char_length(failure_message) <= 300),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  settled_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (provider, provider_reference),
  check ((status = 'succeeded') <= (settled_at is not null)),
  check ((kind = 'staff') = (requested_by_staff_id is not null))
);
create index refunds_payment_idx on public.refunds (payment_id);
create index refunds_order_idx on public.refunds (order_id);
create index refunds_requested_by_idx on public.refunds (requested_by_staff_id);
create index refunds_open_idx on public.refunds (status) where status in ('requested', 'sent', 'failed');

insert into private.mutable_columns (table_name, column_name) values
  ('refunds', 'status'), ('refunds', 'provider_reference'), ('refunds', 'failure_message'),
  ('refunds', 'sent_at'), ('refunds', 'settled_at'), ('refunds', 'updated_at');

create trigger refunds_touch before update on public.refunds
  for each row execute function private.touch_updated_at();
create trigger refunds_mutable before update on public.refunds
  for each row execute function private.enforce_mutable_columns();
create trigger refunds_no_delete before delete on public.refunds
  for each row execute function private.reject_change();

-- Never more refunded than paid: succeeded refunds, at commit.
create function private.check_refund_total()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_amount bigint;
  v_refunded bigint;
begin
  select p.amount_cents into v_amount from public.payments p where p.id = new.payment_id;
  select coalesce(sum(r.amount_cents), 0) into v_refunded
  from public.refunds r where r.payment_id = new.payment_id and r.status = 'succeeded';
  if v_refunded > v_amount then
    raise exception 'MAKOLA_INVALID_INPUT: refunds (% cents) exceed the payment (% cents)', v_refunded, v_amount
      using errcode = 'P0001';
  end if;
  return null;
end;
$$;
create constraint trigger refunds_total after insert or update on public.refunds
  deferrable initially deferred for each row execute function private.check_refund_total();

-- Cloud-only retry state (not replicated to sites, L2).
create table private.refund_attempts (
  refund_id uuid primary key references public.refunds (id),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text check (char_length(last_error) <= 300),
  updated_at timestamptz not null default now()
);
create index refund_attempts_due_idx on private.refund_attempts (next_attempt_at);

create table private.card_payment_checks (
  payment_id uuid primary key references public.payments (id),
  next_check_at timestamptz not null,
  checks integer not null default 0
);
create index card_payment_checks_due_idx on private.card_payment_checks (next_check_at);

-- When the payments job last claimed work (Admin warns when it stops).
create table private.payments_sweep_state (
  id boolean primary key default true check (id),
  last_run_at timestamptz
);
insert into private.payments_sweep_state (id) values (true);

-- ---------------------------------------------------------------------------
-- Chargebacks
-- ---------------------------------------------------------------------------
create table public.payment_disputes (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments (id),
  order_id uuid not null references public.orders (id),
  provider text not null default 'stripe' check (provider in ('stripe')),
  provider_reference text not null check (char_length(provider_reference) <= 255),
  amount_cents bigint not null check (amount_cents >= 0),
  currency char(3) not null,
  reason text check (char_length(reason) <= 60),
  status text not null check (status ~ '^[a-z_]{1,40}$'),
  status_at timestamptz not null,
  opened_at timestamptz not null,
  updated_at timestamptz not null default now(),
  unique (provider, provider_reference)
);
create index payment_disputes_order_idx on public.payment_disputes (order_id);
create index payment_disputes_payment_idx on public.payment_disputes (payment_id);

insert into private.mutable_columns (table_name, column_name) values
  ('payment_disputes', 'status'), ('payment_disputes', 'status_at'), ('payment_disputes', 'amount_cents'),
  ('payment_disputes', 'updated_at');
create trigger payment_disputes_touch before update on public.payment_disputes
  for each row execute function private.touch_updated_at();
create trigger payment_disputes_mutable before update on public.payment_disputes
  for each row execute function private.enforce_mutable_columns();
create trigger payment_disputes_no_delete before delete on public.payment_disputes
  for each row execute function private.reject_change();

-- Read through the functions below only.
alter table public.payment_events enable row level security;
alter table public.refunds enable row level security;
alter table public.payment_disputes enable row level security;
revoke all on public.payment_events, public.refunds, public.payment_disputes from anon, authenticated;

-- A card payment cancelled in the database (customer, staff, expiry) is checked
-- against Stripe at once, so an intent still open there is cancelled too.
create function private.card_payment_closed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.method = 'card_online' and new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    update private.card_payment_checks set next_check_at = now() where payment_id = new.id;
  end if;
  return new;
end;
$$;
create trigger payments_card_closed after update of status on public.payments
  for each row execute function private.card_payment_closed();


-- ---------------------------------------------------------------------------
-- Restated functions (edits marked ADR-074)
-- ---------------------------------------------------------------------------

create or replace function private.order_options(p jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_tip integer := coalesce(private.jint(p, 'tip_bps'), 0);
  v_payment text := coalesce(private.jtext(p, 'payment', 20), 'pay_at_pickup');  -- ADR-074
begin
  perform private.assert_keys(p, array[
    'channel', 'origin_app', 'location_id', 'customer', 'groups', 'lines', 'coupon_code', 'tip_bps',
    'related_order_id', 'confirm_after_cutoff', 'expected_total_cents', 'idempotency_key', 'customer_note',
    'cutoff_approvals', 'payment'], 'an order');
  if v_payment not in ('pay_at_pickup', 'card') then  -- ADR-074
    raise exception 'MAKOLA_INVALID_INPUT: payment is pay_at_pickup or card' using errcode = 'P0001';
  end if;
  if private.jtext(p, 'coupon_code', 40) is not null then
    raise exception 'MAKOLA_INVALID_INPUT: coupons are not available yet' using errcode = 'P0001';
  end if;
  if v_tip not between 0 and 5000 then
    raise exception 'MAKOLA_INVALID_INPUT: tip_bps must be between 0 and 5000' using errcode = 'P0001';
  end if;
  return jsonb_build_object('tip_bps', v_tip, 'payment', v_payment);
end;
$$;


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
  -- ADR-074: refunds that succeeded, from the ledger.
  select coalesce(sum(amount_cents), 0) into v_refunded
  from public.refunds where order_id = p_order_id and status = 'succeeded';

  v_status := case
    when v_paid > 0 and v_refunded >= v_paid then 'refunded'
    when v_refunded > 0 then 'partially_refunded'
    when v_paid >= v_order.total_cents and (v_paid > 0 or not v_pending) then 'paid'
    when v_paid > 0 then 'partially_paid'
    when v_pending then 'pending'
    else 'unpaid'
  end::public.order_payment_status;
  update public.orders set payment_status = v_status where id = p_order_id and payment_status is distinct from v_status;
  return v_status;
end;
$$;

create or replace function api.place_order(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_options jsonb := private.order_options(p);
  v_key uuid := private.juuid(p, 'idempotency_key');
  v_expected bigint := private.jint(p, 'expected_total_cents');
  v_hash bytea := extensions.digest(p::text, 'sha256');
  v_ctx jsonb;
  v_cart jsonb;
  v_priced jsonb;
  v_existing private.order_requests;
  v_channel public.order_channel;
  v_online boolean;
  v_location public.locations;
  v_customer jsonb;
  v_customer_id uuid;
  v_guest boolean := false;
  v_staff_id uuid;
  v_contact_name text;
  v_contact_email text;
  v_contact_phone text;
  v_related uuid := private.juuid(p, 'related_order_id');
  v_order_id uuid := gen_random_uuid();
  v_token text;
  v_business_date date;
  v_number integer;
  v_group jsonb;
  v_line jsonb;
  v_mod jsonb;
  v_group_id uuid;
  v_group_ids uuid[] := '{}'::uuid[];
  v_item_id uuid;
  v_status public.fulfillment_status;
  v_hold public.hold_reason;
  v_release timestamptz;
  v_line_no integer;
  v_actor record;
  v_mov record;
  v_pay_card boolean := v_options ->> 'payment' = 'card';  -- ADR-074
  v_card_ok boolean;
  v_pay_minutes integer;
  v_payment_id uuid;
begin
  if v_key is null then
    raise exception 'MAKOLA_INVALID_INPUT: idempotency_key is required' using errcode = 'P0001';
  end if;

  v_ctx := private.order_context(p);

  -- Idempotency (step 2): one request per (actor, key); same payload → same order.
  perform pg_advisory_xact_lock(hashtextextended((v_ctx ->> 'actor_key') || ':' || v_key, 0));
  select * into v_existing from private.order_requests
  where actor_key = v_ctx ->> 'actor_key' and idempotency_key = v_key;
  if v_existing.order_id is not null then
    if v_existing.payload_hash <> v_hash then
      raise exception 'MAKOLA_IDEMPOTENCY_CONFLICT: this key was used for a different order' using errcode = 'P0001';
    end if;
    return private.order_result(v_existing.order_id,
      case when (select customer_id is null or c.created_via = 'guest_checkout' and c.auth_user_id is null
                 from public.orders o left join public.customers c on c.id = o.customer_id
                 where o.id = v_existing.order_id) and v_ctx ->> 'channel' = 'online'
           then private.order_token(v_existing.order_id, v_key) end);
  end if;

  -- Manager approvals for cutoff overrides are used here, once (ADR-062); a failed
  -- order rolls their use back, and a retried key returned above never reaches here.
  v_ctx := v_ctx || jsonb_build_object('approved_overrides', private.cutoff_approvals(p, v_key, true));
  v_cart := private.resolve_cart(p, v_ctx);
  v_priced := private.price_cart(v_cart, 0, (v_options ->> 'tip_bps')::integer);

  if v_expected is not null and v_expected <> (v_priced ->> 'total_cents')::bigint then
    raise exception 'MAKOLA_PRICE_CHANGED: the total is now % cents', v_priced ->> 'total_cents'
      using errcode = 'P0001',
            detail = jsonb_build_object('total_cents', (v_priced ->> 'total_cents')::bigint)::text;
  end if;

  v_channel := (v_ctx ->> 'channel')::public.order_channel;
  v_online := v_channel = 'online';
  -- ADR-074: Pay now is online only, at outlets that take cards, from Stripe's minimum.
  if v_pay_card then
    if not v_online then
      raise exception 'MAKOLA_INVALID_INPUT: card payment here is for online orders' using errcode = 'P0001';
    end if;
    if (v_priced ->> 'total_cents')::bigint < 50 then
      raise exception 'MAKOLA_INVALID_INPUT: card payment needs a total of at least 0.50' using errcode = 'P0001';
    end if;
    select bool_and(dl.card_payments_enabled), min(dl.card_payment_minutes) into v_card_ok, v_pay_minutes
    from jsonb_array_elements(v_priced -> 'groups') g
    join public.division_locations dl on dl.id = (g ->> 'division_location_id')::uuid;
    if not coalesce(v_card_ok, false) then
      raise exception 'MAKOLA_FORBIDDEN: card payment is not available here' using errcode = 'P0001';
    end if;
  end if;
  v_staff_id := (v_ctx ->> 'staff_id')::uuid;
  v_customer_id := (v_ctx ->> 'customer_id')::uuid;
  v_customer := v_ctx -> 'customer';
  select * into v_location from public.locations where id = (v_ctx ->> 'location_id')::uuid;

  -- Contact details
  v_contact_name := private.jtext(v_customer, 'name', 120);
  v_contact_email := lower(private.jtext(v_customer, 'email', 254));
  v_contact_phone := private.jtext(v_customer, 'phone', 16);
  if v_contact_email is not null and v_contact_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'MAKOLA_INVALID_INPUT: customer.email is not an email address' using errcode = 'P0001';
  end if;
  if v_contact_phone is not null and v_contact_phone !~ '^\+[1-9][0-9]{6,14}$' then
    raise exception 'MAKOLA_INVALID_INPUT: customer.phone must be in E.164 form' using errcode = 'P0001';
  end if;

  -- Customer (step 8)
  if v_customer_id is not null then
    select coalesce(v_contact_name, c.full_name), coalesce(v_contact_email, c.email::text),
           coalesce(v_contact_phone, c.phone_e164)
    into v_contact_name, v_contact_email, v_contact_phone
    from public.customers c where c.id = v_customer_id;
  elsif v_online then
    v_guest := true;
    if exists (select 1 from jsonb_array_elements(v_cart -> 'groups') g
               where not (g ->> 'allow_guest_checkout')::boolean) then
      raise exception 'MAKOLA_FORBIDDEN: sign in to order here' using errcode = 'P0001';
    end if;
    if v_contact_name is null or v_contact_email is null then
      raise exception 'MAKOLA_INVALID_INPUT: guests give a name and an email' using errcode = 'P0001';
    end if;
    -- Match an earlier guest record by email; accounts are never matched this way.
    select c.id into v_customer_id from public.customers c
    where c.email_normalized = v_contact_email and c.auth_user_id is null
      and c.created_via = 'guest_checkout' and c.merged_into_id is null
    order by c.created_at limit 1;
    if v_customer_id is null then
      insert into public.customers (full_name, email, phone_e164, created_via)
      values (v_contact_name, v_contact_email, v_contact_phone, 'guest_checkout')
      returning id into v_customer_id;
    elsif exists (select 1 from public.customers c where c.id = v_customer_id and c.blocked_at is not null) then
      raise exception 'MAKOLA_FORBIDDEN: this customer cannot place orders' using errcode = 'P0001';
    end if;
  elsif v_contact_email is not null or v_contact_phone is not null then
    -- A new customer record at the POS needs customers.create at the location.
    if not v_location.id = any ((select private.my_locations('customers.create'))::uuid[]) then
      raise exception 'MAKOLA_FORBIDDEN: you cannot create customers here' using errcode = 'P0001';
    end if;
    insert into public.customers (full_name, email, phone_e164, created_via)
    values (v_contact_name, v_contact_email, v_contact_phone, 'pos')
    returning id into v_customer_id;
  end if;

  -- Add-on orders point at an earlier order of the same location and customer.
  if v_related is not null and not exists (
    select 1 from public.orders o
    where o.id = v_related and o.location_id = v_location.id
      and (not v_online or o.customer_id is not distinct from v_customer_id) and o.status <> 'cancelled'
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: related_order_id is not an open order here' using errcode = 'P0001';
  end if;

  -- Number (ADR-025): per location and local business date.
  v_business_date := (now() at time zone v_location.timezone)::date;
  insert into private.order_counters as c (location_id, business_date, last_value)
  values (v_location.id, v_business_date, v_location.first_daily_number)
  on conflict (location_id, business_date) do update set last_value = c.last_value + 1
  returning last_value into v_number;

  v_token := private.order_token(v_order_id, v_key);

  insert into public.orders (
    id, order_ref, location_id, business_date, daily_number, display_number, public_token_hash, customer_id,
    channel, origin_app, assisted_by_staff_id, related_order_id, status, payment_status,
    contact_name, contact_email, contact_phone_e164,
    subtotal_cents, discount_cents, tax_cents, fee_cents, tip_cents, total_cents, customer_note, pay_online
  ) values (
    v_order_id,
    v_location.order_prefix || '-' || to_char(v_business_date, 'YYMMDD') || '-' || v_number,
    v_location.id, v_business_date, v_number, v_number::text, extensions.digest(v_token, 'sha256'), v_customer_id,
    v_channel, (v_ctx ->> 'origin_app')::public.origin_app, v_staff_id, v_related, 'placed', 'unpaid',
    v_contact_name, v_contact_email, v_contact_phone,
    (v_priced ->> 'subtotal_cents')::bigint, (v_priced ->> 'discount_cents')::bigint,
    (v_priced ->> 'tax_cents')::bigint, (v_priced ->> 'fee_cents')::bigint, (v_priced ->> 'tip_cents')::bigint,
    (v_priced ->> 'total_cents')::bigint, private.jtext(p, 'customer_note', 500), v_pay_card
  );

  select * into v_actor from private.event_actor();
  insert into public.order_events (order_id, event_type, to_status, actor_kind, actor_id, device_id)
  values (v_order_id, 'placed', 'placed', v_actor.actor_kind, v_actor.actor_id, v_actor.device_id);

  -- Groups, items, modifiers (step 9) and hold or release (step 10)
  for v_group in select value from jsonb_array_elements(v_priced -> 'groups') loop
    v_hold := null;
    v_release := now();
    if v_group ->> 'method' = 'counter_handover' then
      v_status := 'completed';
    elsif (v_group ->> 'scheduled_for') is not null
          and (v_group ->> 'scheduled_for')::timestamptz
              > now() + make_interval(mins => (v_group ->> 'prep_minutes_max')::integer) then
      v_status := 'held';
      v_hold := 'scheduled';
      v_release := (v_group ->> 'scheduled_for')::timestamptz
                   - make_interval(mins => (v_group ->> 'prep_minutes_max')::integer);
    elsif (v_group ->> 'auto_accept')::boolean then
      v_status := 'accepted';
    else
      v_status := 'pending';
    end if;
    -- ADR-074: held until paid; release_at keeps the scheduled release, if any.
    if v_pay_card and v_status <> 'completed' then
      v_status := 'held';
      v_hold := 'awaiting_payment';
    end if;

    insert into public.fulfillment_groups (
      order_id, division_location_id, division_id, label, method, status, hold_reason, scheduled_for, release_at,
      delivery_address, subtotal_cents, discount_cents, tax_cents, fee_cents, tip_cents, total_cents,
      prep_estimate_minutes, released_at, accepted_at, completed_at
    ) values (
      v_order_id, (v_group ->> 'division_location_id')::uuid, (v_group ->> 'division_id')::uuid,
      v_number || '-' || (v_group ->> 'short_label'), (v_group ->> 'method')::public.fulfillment_method,
      v_status, v_hold, (v_group ->> 'scheduled_for')::timestamptz, v_release,
      nullif(v_group -> 'delivery_address', 'null'::jsonb),
      (v_group ->> 'subtotal_cents')::bigint, (v_group ->> 'discount_cents')::bigint,
      (v_group ->> 'tax_cents')::bigint, (v_group ->> 'fee_cents')::bigint, (v_group ->> 'tip_cents')::bigint,
      (v_group ->> 'total_cents')::bigint,
      case when v_status <> 'completed' then (v_group ->> 'prep_minutes_max')::integer end,
      case when v_status <> 'held' then now() end,
      case when v_status in ('accepted', 'completed') then now() end,
      case when v_status = 'completed' then now() end
    )
    returning id into v_group_id;
    v_group_ids := v_group_ids || v_group_id;

    insert into public.order_events (order_id, fulfillment_group_id, event_type, to_status, actor_kind, actor_id,
                                     device_id, note)
    values (v_order_id, v_group_id, 'group_created', v_status::text, v_actor.actor_kind, v_actor.actor_id,
            v_actor.device_id, case when v_hold is not null then 'held: ' || v_hold end);

    if v_cart -> 'cutoff_overrides' @> to_jsonb(v_group ->> 'division_location_id') then
      insert into public.order_events (order_id, fulfillment_group_id, event_type, actor_kind, actor_id, device_id,
                                       note)
      values (v_order_id, v_group_id, 'cutoff_overridden', v_actor.actor_kind, v_actor.actor_id, v_actor.device_id,
              (select 'Approved by ' || sm.display_name
               from jsonb_array_elements(v_ctx -> 'approved_overrides') a
               join public.staff_members sm on sm.id = (a ->> 'approver')::uuid
               where a ->> 'division_location_id' = v_group ->> 'division_location_id'));
    end if;

    v_line_no := 0;
    for v_line in
      select value from jsonb_array_elements(v_priced -> 'lines')
      where (value ->> 'group_index')::integer = (v_group ->> 'index')::integer
      order by (value ->> 'index')::integer
    loop
      v_line_no := v_line_no + 1;
      insert into public.order_items (
        fulfillment_group_id, line_number, division_id, product_id, variant_id, offering_id, offering_price_id,
        product_name, variant_name, kitchen_name, sold_by, unit_of_measure, quantity, unit_price_cents,
        modifiers_unit_cents, line_subtotal_cents, line_discount_cents, order_discount_alloc_cents, taxable_cents,
        tax_category_code, tax_rate_bps, tax_cents, line_total_cents, requires_preparation, prep_station_id, notes,
        pricing_details
      ) values (
        v_group_id, v_line_no, (v_line ->> 'division_id')::uuid, (v_line ->> 'product_id')::uuid,
        (v_line ->> 'variant_id')::uuid, (v_line ->> 'offering_id')::uuid, (v_line ->> 'offering_price_id')::uuid,
        v_line ->> 'product_name', v_line ->> 'variant_name', v_line ->> 'kitchen_name',
        (v_line ->> 'sold_by')::public.sold_by, (v_line ->> 'unit_of_measure')::public.uom,
        (v_line ->> 'quantity')::numeric, (v_line ->> 'unit_price_cents')::bigint,
        (v_line ->> 'modifiers_unit_cents')::bigint, (v_line ->> 'line_subtotal_cents')::bigint,
        (v_line ->> 'line_discount_cents')::bigint, (v_line ->> 'order_discount_alloc_cents')::bigint,
        (v_line ->> 'taxable_cents')::bigint, v_line ->> 'tax_category_code', (v_line ->> 'tax_rate_bps')::integer,
        (v_line ->> 'tax_cents')::bigint, (v_line ->> 'line_total_cents')::bigint,
        (v_line ->> 'requires_preparation')::boolean, (v_line ->> 'prep_station_id')::uuid, v_line ->> 'notes',
        jsonb_strip_nulls(jsonb_build_object('compare_at_cents', v_line -> 'compare_at_cents')))
      returning id into v_item_id;

      for v_mod in select value from jsonb_array_elements(v_line -> 'modifiers') loop
        insert into public.order_item_modifiers (order_item_id, modifier_group_id, modifier_option_id, group_name,
                                                 option_name, kitchen_name, price_delta_cents)
        values (v_item_id, (v_mod ->> 'group_id')::uuid, (v_mod ->> 'option_id')::uuid, v_mod ->> 'group_name',
                v_mod ->> 'option_name', v_mod ->> 'kitchen_name', (v_mod ->> 'price_delta_cents')::bigint);
      end loop;
    end loop;
  end loop;

  -- Inventory (step 7): sale movements in a fixed order to avoid deadlocks.
  for v_mov in
    select i.id, i.variant_id, i.quantity, ol.inventory_location_id, o.inventory_mode
    from public.order_items i
    join public.fulfillment_groups g on g.id = i.fulfillment_group_id
    join public.division_offerings o on o.id = i.offering_id
    join public.offering_locations ol on ol.offering_id = o.id and ol.division_location_id = g.division_location_id
    where g.order_id = v_order_id and o.inventory_mode <> 'untracked'
    order by ol.inventory_location_id, i.variant_id, i.id
  loop
    perform private.apply_movement(v_mov.inventory_location_id, v_mov.variant_id, -v_mov.quantity, 'sale',
                                   v_mov.inventory_mode = 'tracked_allow_negative', v_mov.id);
  end loop;

  -- Payment (step 11): Pay now (ADR-074) or pay at pickup.
  if v_pay_card then
    insert into public.payments (order_id, method, status, amount_cents, provider, expires_at)
    values (v_order_id, 'card_online', 'pending', (v_priced ->> 'total_cents')::bigint, 'stripe',
            now() + make_interval(mins => v_pay_minutes))
    returning id into v_payment_id;
    insert into private.card_payment_checks (payment_id, next_check_at)
    values (v_payment_id, now() + make_interval(mins => v_pay_minutes));
  elsif v_online and (v_priced ->> 'total_cents')::bigint > 0 then
    insert into public.payments (order_id, method, status, amount_cents)
    values (v_order_id, 'pay_at_pickup', 'pending', (v_priced ->> 'total_cents')::bigint);
  end if;
  perform private.refresh_payment_status(v_order_id);
  perform private.refresh_order_status(v_order_id);

  insert into private.order_requests (actor_key, idempotency_key, payload_hash, order_id)
  values (v_ctx ->> 'actor_key', v_key, v_hash, v_order_id);

  -- Side effects in the same transaction (step 12). A Pay now order has none until it
  -- is paid (private.release_paid_order, ADR-074).
  if v_contact_email is not null and not v_pay_card then
    insert into public.notification_outbox (kind, recipient, payload, dedupe_key, order_id)
    values ('order_confirmation', v_contact_email, jsonb_build_object('order_id', v_order_id),
            'order_confirmation:' || v_order_id, v_order_id);
  end if;
  if not v_pay_card then
    perform private.route_print_jobs('on_submit', v_order_id);
  end if;
  for v_group_id in select unnest(v_group_ids) loop
    exit when v_pay_card;
    if exists (select 1 from public.fulfillment_groups where id = v_group_id and status = 'accepted') then
      perform private.route_print_jobs('on_accept', v_order_id, v_group_id);
    end if;
    perform private.signal_group(v_group_id);
  end loop;

  return private.order_result(v_order_id, case when v_guest then v_token end);
end;
$$;

create or replace function private.customer_order_view(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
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
                 'total_cents', g.total_cents,
                 'items', (select jsonb_agg(jsonb_build_object(
                             'name', i.product_name, 'variant_name', i.variant_name, 'quantity', i.quantity,
                             'line_subtotal_cents', i.line_subtotal_cents, 'line_total_cents', i.line_total_cents,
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

create or replace function api.division_orders(p jsonb default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_outlets uuid[] := private.my_outlets('orders.view');
  v_outlet uuid;
  v_statuses public.fulfillment_status[];
  v_since timestamptz;
  v_limit integer;
begin
  perform private.assert_keys(coalesce(p, '{}'), array['division_location_id', 'statuses', 'since', 'limit'], 'filters');
  v_outlet := private.juuid(p, 'division_location_id');
  v_since := coalesce(private.jtimestamp(p, 'since'), now() - interval '24 hours');
  v_limit := least(greatest(coalesce(private.jint(p, 'limit'), 100), 1), 200);
  if p ? 'statuses' then
    if exists (select 1 from jsonb_array_elements_text(private.jarray(p, 'statuses', 8)) s
               where not s = any (enum_range(null::public.fulfillment_status)::text[])) then
      raise exception 'MAKOLA_INVALID_INPUT: unknown status' using errcode = 'P0001';
    end if;
    select array_agg(s::public.fulfillment_status) into v_statuses
    from jsonb_array_elements_text(p -> 'statuses') s;
  end if;
  if v_outlet is not null then
    if not v_outlet = any (v_outlets) then
      raise exception 'MAKOLA_FORBIDDEN: you cannot see this outlet''s orders' using errcode = 'P0001';
    end if;
    v_outlets := array[v_outlet];
  end if;

  return coalesce((
    select jsonb_agg(x.j order by x.placed_at, x.label)
    from (
      select o.placed_at, g.label,
             private.group_json(g.id, true) || jsonb_build_object(
               'order_id', o.id, 'order_ref', o.order_ref, 'display_number', o.display_number,
               'channel', o.channel, 'placed_at', o.placed_at, 'contact_name', o.contact_name,
               'customer_note', o.customer_note, 'related_order_id', o.related_order_id,
               'other_groups', (select count(*) from public.fulfillment_groups x
                                where x.order_id = o.id and x.id <> g.id)) as j
      from public.fulfillment_groups g
      join public.orders o on o.id = g.order_id
      where g.division_location_id = any (v_outlets)
        and (v_statuses is null or g.status = any (v_statuses))
        and (o.placed_at >= v_since or g.status not in ('completed', 'cancelled'))
        and (not o.pay_online or o.paid_online_at is not null)  -- ADR-074
      -- Open groups first, then the newest: what is cut is the oldest finished work.
      order by (g.status in ('completed', 'cancelled')), o.placed_at desc, g.label desc
      limit v_limit
    ) x), '[]');
end;
$$;

create or replace function private.kds_board(p_division_location_id uuid, p_screen public.kds_screens, p_known text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ready_minutes integer := coalesce(p_screen.ready_visible_minutes, 10);
  v_upcoming boolean := coalesce(p_screen.show_held_scheduled, true);
  v_channels public.order_channel[] := p_screen.show_channels;
  v_stations uuid[] := coalesce(p_screen.station_ids, '{}');
  v_outlet public.division_locations;
  v_ids uuid[];
  v_recall uuid[];
  v_version text;
begin
  select * into v_outlet from public.division_locations where id = p_division_location_id;

  select coalesce(array_agg(g.id order by coalesce(g.released_at, o.placed_at), g.id), '{}') into v_ids
  from public.fulfillment_groups g join public.orders o on o.id = g.order_id
  where g.division_location_id = p_division_location_id
    and (g.status in ('pending', 'accepted', 'preparing')
         or (g.status = 'ready' and g.ready_at > now() - make_interval(mins => v_ready_minutes))
         or (g.status = 'held' and g.hold_reason = 'scheduled' and v_upcoming
             and g.release_at <= now() + make_interval(mins => coalesce(v_outlet.kds_scheduled_lead_minutes, 240)))
         or (g.status = 'cancelled' and g.cancelled_at > now() - interval '2 minutes'))
    and (v_channels is null or o.channel = any (v_channels))
    and (not o.pay_online or o.paid_online_at is not null)  -- ADR-074
    and not private.kds_hidden(g);

  select coalesce(array_agg(g.id order by coalesce(g.completed_at, g.cancelled_at) desc), '{}') into v_recall
  from public.fulfillment_groups g join public.orders o on o.id = g.order_id
  where g.division_location_id = p_division_location_id
    and ((g.status = 'completed' and g.completed_at > now() - interval '30 minutes')
         or (g.status = 'cancelled' and g.cancelled_at > now() - interval '30 minutes')
         or (g.status = 'ready' and g.ready_at <= now() - make_interval(mins => v_ready_minutes)))
    and (v_channels is null or o.channel = any (v_channels))
    and (not o.pay_online or o.paid_online_at is not null);  -- ADR-074

  -- Changes with any group's version, membership, the screen or Kitchen settings, or
  -- the minute (lanes age out: ready after N minutes, cancelled after 2).
  select md5(coalesce(string_agg(g.id::text || ':' || g.version, ',' order by g.id), '')
             || '|' || coalesce(array_to_string(v_ids, ','), '')
             || '|' || coalesce(array_to_string(v_recall, ','), '')
             || '|' || coalesce(p_screen.updated_at::text, '') || '|' || coalesce(v_outlet.updated_at::text, '')
             || '|' || to_char(now(), 'YYYYMMDDHH24MI'))
  into v_version
  from public.fulfillment_groups g where g.id = any (v_ids || v_recall);

  if p_known is not null and p_known = v_version then
    return jsonb_build_object('not_modified', true, 'board_version', v_version, 'server_now', now());
  end if;

  return jsonb_build_object(
    'board_version', v_version,
    'server_now', now(),
    'outlet', (select jsonb_build_object('id', dl.id, 'division', dv.name, 'location', l.name, 'timezone', l.timezone,
                                         'require_payment_before_handover', dl.require_payment_before_handover)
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
$$;

create or replace function api.record_counter_payment(
  p_order_id uuid,
  p_method public.payment_method,
  p_amount_cents bigint,
  p_received_cents bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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

  select v_order.total_cents - coalesce(sum(amount_cents) filter (where status = 'succeeded'), 0)
  into v_outstanding from public.payments where order_id = p_order_id;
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

CREATE OR REPLACE FUNCTION api.outlet_settings(p_division_location_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.division_locations;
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
  select l.timezone into v_tz from public.locations l where l.id = v.location_id;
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


-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Step-up for refunds (SECURITY §6): an authenticator code verified in this session
-- within the last p_seconds (the JWT's amr entry for totp).
create function private.recent_totp(p_seconds integer)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from jsonb_array_elements(
      case when jsonb_typeof((select auth.jwt()) -> 'amr') = 'array' then (select auth.jwt()) -> 'amr'
           else '[]'::jsonb end) a
    where a ->> 'method' = 'totp'
      and (a ->> 'timestamp') ~ '^[0-9]{1,12}$'
      and (a ->> 'timestamp')::bigint >= extract(epoch from now())::bigint - p_seconds);
$$;

-- Card states, in the order Stripe moves through them; succeeded and canceled are final.
create function private.card_state_rank(p_state text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_state is null then 0
    when p_state in ('requires_payment_method', 'requires_confirmation', 'requires_action') then 1
    when p_state in ('processing', 'requires_capture') then 2
    when p_state in ('succeeded', 'canceled') then 3
    else 0 end;
$$;

create function private.refund_status_from_provider(p_status text)
returns public.refund_status
language sql
immutable
set search_path = ''
as $$
  select case p_status
    when 'succeeded' then 'succeeded'
    when 'failed' then 'failed'
    when 'canceled' then 'canceled'
    else 'sent' end::public.refund_status;
$$;

-- Requested, sent or succeeded refunds of a payment: what is spoken for.
create function private.refund_committed(p_payment_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(amount_cents), 0)::bigint from public.refunds
  where payment_id = p_payment_id and status in ('requested', 'sent', 'succeeded');
$$;

-- A queued refund (late payment or staff) with its retry row; sent by the payments job.
create function private.queue_refund(
  p_payment public.payments, p_kind public.refund_kind, p_amount bigint, p_reason text, p_staff uuid)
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
  insert into public.refunds (payment_id, order_id, kind, status, amount_cents, currency, reason, requested_by_staff_id)
  values (p_payment.id, p_payment.order_id, p_kind, 'requested', p_amount, p_payment.currency, p_reason, p_staff)
  returning id into v_id;
  insert into private.refund_attempts (refund_id) values (v_id);
  insert into public.order_events (order_id, event_type, actor_kind, actor_id, note)
  values (p_payment.order_id, 'refund_requested', v_actor.actor_kind, v_actor.actor_id,
          to_char(p_amount / 100.0, 'FM999999990.00') || ' ' || p_payment.currency
            || coalesce(': ' || p_reason, ''));
  return v_id;
end;
$$;

create function private.signal_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group uuid;
begin
  for v_group in select id from public.fulfillment_groups where order_id = p_order_id loop
    perform private.signal_group(v_group);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Paid: the hold ends (to 'scheduled' while the pickup time is still ahead)
-- ---------------------------------------------------------------------------
create function private.release_paid_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
  perform private.signal_order(p_order_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Not paid: the order is cancelled, its stock returned, nothing owed
-- ---------------------------------------------------------------------------
create function private.cancel_unpaid_card_order(p_order_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.fulfillment_groups;
  v_mov record;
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
  end loop;
  update public.payments set status = 'cancelled' where order_id = p_order_id and status = 'pending';
  perform private.refresh_payment_status(p_order_id);
  perform private.refresh_order_status(p_order_id);
  perform private.audit('order.payment_not_completed', 'order', p_order_id,
                        jsonb_build_object('status', v_order.status),
                        jsonb_build_object('status', 'cancelled', 'reason', p_reason), null, v_order.location_id);
  perform private.signal_order(p_order_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Customer → server: the PaymentIntent the server made for a payment
-- ---------------------------------------------------------------------------

-- What the server needs to make or resume the PaymentIntent (after it has checked,
-- with the customer's own session or guest token, that the customer sees the order).
create function api.card_payment(p_payment_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'payment_id', p.id, 'order_id', p.order_id, 'order_ref', o.order_ref, 'status', p.status,
    'amount_cents', p.amount_cents, 'currency', p.currency, 'expires_at', p.expires_at,
    'intent_id', p.provider_reference, 'livemode', p.livemode, 'provider_state', p.provider_state,
    'contact_email', o.contact_email,
    'location_name', (select l.name from public.locations l where l.id = o.location_id))
  from public.payments p join public.orders o on o.id = p.order_id
  where p.id = p_payment_id and p.method = 'card_online';
$$;

create function api.attach_payment_intent(
  p_payment_id uuid, p_intent_id text, p_livemode boolean, p_amount_cents bigint, p_currency text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.payments;
begin
  if p_intent_id is null or p_intent_id !~ '^pi_[A-Za-z0-9]{8,250}$' or p_livemode is null then
    raise exception 'MAKOLA_INVALID_INPUT: a PaymentIntent id and its mode are required' using errcode = 'P0001';
  end if;
  select * into v from public.payments where id = p_payment_id and method = 'card_online' for update;
  if v.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no card payment %', p_payment_id using errcode = 'P0001';
  end if;
  if v.provider_reference is not null and v.provider_reference <> p_intent_id then
    raise exception 'MAKOLA_IDEMPOTENCY_CONFLICT: this payment already has another PaymentIntent' using errcode = 'P0001';
  end if;
  if p_amount_cents is distinct from v.amount_cents or lower(p_currency) is distinct from lower(v.currency) then
    raise exception 'MAKOLA_INVALID_INPUT: the PaymentIntent amount or currency differs from the order'
      using errcode = 'P0001';
  end if;
  if v.livemode is not null and v.livemode <> p_livemode then
    raise exception 'MAKOLA_INVALID_INPUT: test and live payments are never mixed' using errcode = 'P0001';
  end if;
  if v.provider_reference is null then
    update public.payments set provider_reference = p_intent_id, livemode = p_livemode,
      provider_state = coalesce(provider_state, 'requires_payment_method'),
      provider_state_at = coalesce(provider_state_at, now())
    where id = v.id;
  end if;
  -- Attached, but the time to pay is over or the order was cancelled: the server
  -- cancels the intent it holds (and the job would, too).
  if v.status <> 'pending' or v.expires_at <= now() then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this payment is closed' using errcode = 'P0001';
  end if;
  return api.card_payment(v.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- The one event function. Input: a translated provider event (stripe-events.ts) or
-- an observation the server made by asking Stripe ("sync:<intent>:<status>").
-- ---------------------------------------------------------------------------
create function api.apply_payment_event(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text := private.jtext(p, 'id', 255);
  v_type text := private.jtext(p, 'type', 100);
  v_object text := private.jtext(p, 'object', 20);
  v_live boolean := private.jbool(p, 'livemode');
  v_at timestamptz := coalesce(private.jtimestamp(p, 'created'), now());
  v_intent text := private.jtext(p, 'intent_id', 255);
  v_meta_payment text := private.jtext(p, 'payment_id', 36);
  v_meta_order text := private.jtext(p, 'order_id', 36);
  v_amount bigint := private.jint(p, 'amount');
  v_currency text := lower(private.jtext(p, 'currency', 3));
  v_status text := private.jtext(p, 'status', 40);
  v_pay public.payments;
  v_order public.orders;
  v_outcome text := 'applied';
  v_detail text;
  v_refund public.refunds;
  v_refund_id uuid;
  v_new_refund public.refund_status;
  v_refund_amount bigint;
  v_dispute public.payment_disputes;
  v_committed bigint;
  v_rank_old integer;
  v_rank_new integer;
begin
  if v_id is null or v_type is null or v_live is null
     or v_object not in ('payment_intent', 'charge', 'refund', 'dispute', 'other') then
    raise exception 'MAKOLA_INVALID_INPUT: an event needs id, type, object and livemode' using errcode = 'P0001';
  end if;

  -- Exactly once: a replay changes nothing.
  perform pg_advisory_xact_lock(hashtextextended('payment_event:' || v_id, 0));
  if exists (select 1 from public.payment_events where provider = 'stripe' and provider_event_id = v_id) then
    return jsonb_build_object('outcome', 'duplicate');
  end if;

  -- The payment: by its PaymentIntent, else by the payment id the intent carries.
  if v_intent is not null then
    select * into v_pay from public.payments
    where provider = 'stripe' and provider_reference = v_intent for update;
  end if;
  if v_pay.id is null and v_meta_payment ~ '^[0-9a-f-]{36}$' then
    select * into v_pay from public.payments
    where id = v_meta_payment::uuid and method = 'card_online' and provider_reference is null for update;
  end if;

  if v_object = 'other' then
    v_outcome := 'ignored';
    v_detail := 'not handled';
  elsif v_pay.id is null then
    v_outcome := 'ignored';
    v_detail := 'no payment for this event';
  elsif v_pay.livemode is not null and v_pay.livemode <> v_live then
    v_outcome := 'rejected';
    v_detail := 'test and live mixed';
  elsif (v_meta_payment is not null and v_meta_payment <> v_pay.id::text)
        or (v_meta_order is not null and v_meta_order <> v_pay.order_id::text) then
    v_outcome := 'rejected';
    v_detail := 'order or payment differs';
  elsif v_currency is distinct from lower(v_pay.currency)
        or (v_object in ('payment_intent', 'charge') and v_amount is distinct from v_pay.amount_cents) then
    v_outcome := 'rejected';
    v_detail := 'amount or currency differs';
  end if;

  if v_outcome = 'applied' then
    select * into v_order from public.orders where id = v_pay.order_id for update;
    if v_pay.provider_reference is null and v_intent is not null then
      update public.payments set provider_reference = v_intent, livemode = v_live where id = v_pay.id
      returning * into v_pay;
    end if;

    if v_object = 'payment_intent' then
      v_rank_old := private.card_state_rank(v_pay.provider_state);
      v_rank_new := private.card_state_rank(v_status);
      if v_rank_new = 0 then
        v_outcome := 'ignored';
        v_detail := 'state not handled';
      elsif v_rank_old = 3 then
        -- Final already (succeeded or canceled); nothing follows it.
        v_outcome := 'ignored';
        v_detail := 'payment already ' || v_pay.provider_state;
      elsif v_rank_new < 3 and v_pay.provider_state_at is not null
            and (v_at < v_pay.provider_state_at or (v_at = v_pay.provider_state_at and v_rank_new < v_rank_old)) then
        -- Out of order: an older "failed" never replaces "processing" (ADR-074).
        v_outcome := 'ignored';
        v_detail := 'stale';
      elsif v_status = 'succeeded' and private.jint(p, 'amount_received') is distinct from v_pay.amount_cents then
        v_outcome := 'rejected';
        v_detail := 'amount received differs';
      end if;

      if v_outcome = 'applied' then
        update public.payments set
          provider_state = v_status, provider_state_at = v_at,
          failure_message = case when v_status = 'succeeded' then null
                                 else coalesce(private.jtext(p, 'failure_message', 300), failure_message) end,
          card_brand = coalesce(private.jtext(p, 'card_brand', 20), card_brand),
          card_last4 = coalesce(private.jtext(p, 'card_last4', 4), card_last4),
          wallet = coalesce(private.jtext(p, 'wallet', 30), wallet)
        where id = v_pay.id returning * into v_pay;

        if v_status = 'succeeded' then
          if v_pay.status = 'pending' and v_order.status <> 'cancelled' then
            update public.payments set status = 'succeeded', succeeded_at = now() where id = v_pay.id;
            insert into public.order_events (order_id, event_type, to_status, actor_kind, note)
            values (v_pay.order_id, 'payment_recorded', 'paid', 'system', 'card_online');
            perform private.refresh_payment_status(v_pay.order_id);
            perform private.release_paid_order(v_pay.order_id);
          elsif v_pay.status in ('pending', 'cancelled') then
            -- Late: after expiry or cancellation. The money is refunded in full; the
            -- refund is queued in this transaction, so it cannot be lost.
            update public.payments set status = 'succeeded', succeeded_at = now() where id = v_pay.id;
            v_refund_id := private.queue_refund(v_pay, 'late_payment', v_pay.amount_cents,
                                                'Paid after the order was cancelled', null);
            v_outcome := 'refund_required';
            perform private.audit('payment.late_refund_queued', 'payment', v_pay.id, null,
                                  jsonb_build_object('order_id', v_pay.order_id, 'amount_cents', v_pay.amount_cents,
                                                     'refund_id', v_refund_id), null, v_order.location_id);
          else
            v_detail := 'already ' || v_pay.status;
          end if;
        elsif v_status = 'canceled' then
          if v_pay.status = 'pending' then
            perform private.cancel_unpaid_card_order(v_pay.order_id, 'Payment not completed');
          end if;
        end if;
      end if;

    elsif v_object = 'charge' then
      -- Card details arrive on the charge.
      update public.payments set
        card_brand = coalesce(private.jtext(p, 'card_brand', 20), card_brand),
        card_last4 = coalesce(private.jtext(p, 'card_last4', 4), card_last4),
        wallet = coalesce(private.jtext(p, 'wallet', 30), wallet)
      where id = v_pay.id;

    elsif v_object = 'refund' then
      v_refund_amount := private.jint(p, 'refund_amount');
      v_new_refund := private.refund_status_from_provider(private.jtext(p, 'refund_status', 40));
      if v_refund_amount is null or v_refund_amount <= 0 or private.jtext(p, 'refund_id', 255) is null then
        raise exception 'MAKOLA_INVALID_INPUT: a refund event needs refund_id and refund_amount' using errcode = 'P0001';
      end if;
      select * into v_refund from public.refunds
      where provider = 'stripe' and provider_reference = private.jtext(p, 'refund_id', 255) for update;
      if v_refund.id is null and private.jtext(p, 'makola_refund_id', 36) ~ '^[0-9a-f-]{36}$' then
        select * into v_refund from public.refunds
        where id = private.jtext(p, 'makola_refund_id', 36)::uuid and payment_id = v_pay.id for update;
      end if;

      if v_refund.id is null then
        -- Made at Stripe (its dashboard): recorded once, any number of times (defect C).
        -- Queued refunds that no longer fit are withdrawn; Stripe is the authority.
        v_committed := private.refund_committed(v_pay.id);
        if v_new_refund in ('sent', 'succeeded') and v_committed + v_refund_amount > v_pay.amount_cents then
          update public.refunds set status = 'canceled', failure_message = 'Covered by a refund made at Stripe'
          where payment_id = v_pay.id and status = 'requested';
        end if;
        if v_new_refund = 'succeeded'
           and (select coalesce(sum(amount_cents), 0) from public.refunds
                where payment_id = v_pay.id and status = 'succeeded') + v_refund_amount > v_pay.amount_cents then
          v_outcome := 'rejected';
          v_detail := 'refunds would exceed the payment';
        else
          insert into public.refunds (payment_id, order_id, kind, status, amount_cents, currency, reason,
                                      provider_reference, failure_message, sent_at, settled_at)
          values (v_pay.id, v_pay.order_id, 'provider', v_new_refund, v_refund_amount, upper(v_currency),
                  'Made at Stripe', private.jtext(p, 'refund_id', 255), private.jtext(p, 'refund_failure', 300),
                  v_at, case when v_new_refund = 'succeeded' then now() end)
          returning id into v_refund_id;
          insert into public.order_events (order_id, event_type, actor_kind, note)
          values (v_pay.order_id, 'refund_recorded', 'integration',
                  to_char(v_refund_amount / 100.0, 'FM999999990.00') || ' ' || upper(v_currency) || ' made at Stripe');
        end if;
      elsif v_refund.amount_cents <> v_refund_amount then
        v_outcome := 'rejected';
        v_detail := 'refund amount differs';
      elsif v_refund.status in ('succeeded', 'failed', 'canceled') and v_new_refund = 'sent' then
        v_outcome := 'ignored';
        v_detail := 'stale';
      else
        update public.refunds set
          status = v_new_refund,
          provider_reference = coalesce(provider_reference, private.jtext(p, 'refund_id', 255)),
          failure_message = case when v_new_refund in ('failed', 'canceled')
                                 then coalesce(private.jtext(p, 'refund_failure', 300), 'Refused by Stripe') end,
          sent_at = coalesce(sent_at, v_at),
          settled_at = case when v_new_refund = 'succeeded' then coalesce(settled_at, now()) end
        where id = v_refund.id;
        v_refund_id := v_refund.id;
        -- Settled: no more checks. Pending: check again later if no event comes.
        update private.refund_attempts set
          next_attempt_at = case when v_new_refund = 'sent' then now() + interval '1 hour' else 'infinity' end,
          updated_at = now()
        where refund_id = v_refund.id;
      end if;

    elsif v_object = 'dispute' then
      select * into v_dispute from public.payment_disputes
      where provider = 'stripe' and provider_reference = private.jtext(p, 'dispute_id', 255) for update;
      if private.jtext(p, 'dispute_id', 255) is null or private.jtext(p, 'dispute_status', 40) is null then
        raise exception 'MAKOLA_INVALID_INPUT: a dispute event needs dispute_id and dispute_status' using errcode = 'P0001';
      end if;
      if v_dispute.id is null then
        insert into public.payment_disputes (payment_id, order_id, provider_reference, amount_cents, currency, reason,
                                             status, status_at, opened_at)
        values (v_pay.id, v_pay.order_id, private.jtext(p, 'dispute_id', 255),
                coalesce(private.jint(p, 'dispute_amount'), v_pay.amount_cents), upper(v_currency),
                private.jtext(p, 'dispute_reason', 60), private.jtext(p, 'dispute_status', 40), v_at, v_at)
        returning * into v_dispute;
        insert into public.order_events (order_id, event_type, actor_kind, note)
        values (v_pay.order_id, 'dispute_opened', 'integration', coalesce(v_dispute.reason, 'chargeback'));
        perform private.audit('payment.dispute_opened', 'payment', v_pay.id, null,
                              jsonb_build_object('order_id', v_pay.order_id, 'amount_cents', v_dispute.amount_cents,
                                                 'reason', v_dispute.reason), null, v_order.location_id);
        -- Alert: the Kitchen's alert list for the order's outlets (ADR-061), by email.
        insert into public.notification_outbox (kind, recipient, dedupe_key, order_id, payload)
        select distinct on (sm.id) 'payment_dispute', sm.contact_email::text,
               'payment_dispute:' || v_dispute.id || ':' || sm.id, v_pay.order_id,
               jsonb_build_object('amount_cents', v_dispute.amount_cents, 'reason', v_dispute.reason)
        from public.fulfillment_groups g
        join public.kitchen_alert_recipients r on r.division_location_id = g.division_location_id
        join public.staff_members sm on sm.id = r.staff_member_id and sm.status = 'active'
                                     and sm.contact_email is not null
        where g.order_id = v_pay.order_id
        on conflict (dedupe_key) do nothing;
      elsif v_at >= v_dispute.status_at then
        update public.payment_disputes set status = private.jtext(p, 'dispute_status', 40), status_at = v_at,
          amount_cents = coalesce(private.jint(p, 'dispute_amount'), amount_cents)
        where id = v_dispute.id;
      else
        v_outcome := 'ignored';
        v_detail := 'stale';
      end if;
    end if;

    perform private.refresh_payment_status(v_pay.order_id);
    perform private.signal_order(v_pay.order_id);
  end if;

  if v_outcome = 'rejected' then
    perform private.audit('payment.event_rejected', 'payment', v_pay.id, null,
                          jsonb_build_object('event', v_id, 'type', v_type, 'detail', v_detail));
  end if;

  insert into public.payment_events (provider, provider_event_id, event_type, livemode, occurred_at, payment_id,
                                     order_id, outcome, detail)
  values ('stripe', v_id, v_type, v_live, v_at, v_pay.id, v_pay.order_id, v_outcome, v_detail);

  return jsonb_build_object('outcome', v_outcome, 'detail', v_detail, 'payment_id', v_pay.id,
                            'order_id', v_pay.order_id, 'refund_id', v_refund_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- The payments job (defect B): claimed work, Stripe first, then the outcome
-- ---------------------------------------------------------------------------
create function private.payment_work_due()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
      select 1 from private.card_payment_checks c join public.payments p on p.id = c.payment_id
      where c.next_check_at <= now()
        and ((p.status = 'pending' and p.expires_at <= now())
             or (p.status = 'cancelled' and p.provider_reference is not null
                 and coalesce(p.provider_state, '') not in ('canceled', 'succeeded'))))
    or exists (
      select 1 from private.refund_attempts a join public.refunds r on r.id = a.refund_id
      where a.next_attempt_at <= now() and r.status in ('requested', 'sent'));
$$;

create function api.claim_payment_work(p_limit integer default 20)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payments jsonb;
  v_refunds jsonb;
begin
  if p_limit is null or p_limit not between 1 and 100 then
    raise exception 'MAKOLA_INVALID_INPUT: limit must be 1–100' using errcode = 'P0001';
  end if;
  update private.payments_sweep_state set last_run_at = now();

  -- Each claim is a lease: two minutes before the same payment is offered again.
  with due as (
    select c.payment_id from private.card_payment_checks c join public.payments p on p.id = c.payment_id
    where c.next_check_at <= now()
      and ((p.status = 'pending' and p.expires_at <= now())
           or (p.status = 'cancelled' and p.provider_reference is not null
               and coalesce(p.provider_state, '') not in ('canceled', 'succeeded')))
    order by c.next_check_at limit p_limit for update of c skip locked
  ), leased as (
    update private.card_payment_checks c set next_check_at = now() + interval '2 minutes', checks = c.checks + 1
    from due where c.payment_id = due.payment_id returning c.payment_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'payment_id', p.id, 'order_id', p.order_id, 'intent_id', p.provider_reference, 'status', p.status,
           'amount_cents', p.amount_cents, 'currency', p.currency, 'livemode', p.livemode)), '[]')
  into v_payments
  from leased join public.payments p on p.id = leased.payment_id;

  with due as (
    select a.refund_id from private.refund_attempts a join public.refunds r on r.id = a.refund_id
    where a.next_attempt_at <= now() and r.status in ('requested', 'sent')
    order by a.next_attempt_at limit p_limit for update of a skip locked
  ), leased as (
    update private.refund_attempts a set next_attempt_at = now() + interval '5 minutes', updated_at = now()
    from due where a.refund_id = due.refund_id returning a.refund_id, a.attempts
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'refund_id', r.id, 'payment_id', r.payment_id, 'order_id', r.order_id, 'status', r.status,
           'intent_id', p.provider_reference, 'livemode', p.livemode, 'refund_reference', r.provider_reference,
           'amount_cents', r.amount_cents, 'currency', r.currency, 'idempotency_key', r.idempotency_key,
           'attempts', leased.attempts, 'created_at', r.created_at)), '[]')
  into v_refunds
  from leased join public.refunds r on r.id = leased.refund_id join public.payments p on p.id = r.payment_id;

  return jsonb_build_object('payments', v_payments, 'refunds', v_refunds);
end;
$$;

-- Expired before the server ever made a PaymentIntent: nothing to ask Stripe.
create function api.expire_card_payment(p_payment_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.payments;
begin
  select * into v from public.payments where id = p_payment_id and method = 'card_online' for update;
  if v.id is null or v.status <> 'pending' or v.expires_at > now() or v.provider_reference is not null then
    return jsonb_build_object('expired', false);
  end if;
  perform private.cancel_unpaid_card_order(v.order_id, 'Payment not completed');
  delete from private.card_payment_checks where payment_id = v.id;
  return jsonb_build_object('expired', true);
end;
$$;

-- The outcome of one refund call to Stripe.
create function api.record_refund_attempt(p_refund_id uuid, p jsonb)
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
    update public.refunds set
      status = v_status,
      provider_reference = coalesce(provider_reference, private.jtext(p, 'provider_reference', 255)),
      failure_message = case when v_status in ('failed', 'canceled')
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
      where id = v.id returning * into v;
    end if;
  end if;
  perform private.refresh_payment_status(v.order_id);
  perform private.signal_order(v.order_id);
  return jsonb_build_object('refund_id', v.id, 'status', v.status, 'attempts', v_attempts);
end;
$$;

create function private.kick_payments_sweep()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  v_host text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'payments_sweep_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'payments_sweep_secret';
  select decrypted_secret into v_host from vault.decrypted_secrets where name = 'payments_sweep_host';
  if v_url is null or v_secret is null or not private.payment_work_due() then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('content-type', 'application/json', 'x-makola-cron', v_secret)
               || case when v_host is not null then jsonb_build_object('host', v_host) else '{}'::jsonb end,
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff
-- ---------------------------------------------------------------------------

-- A full refund of what remains (owner: Kitchen managers and the admin). Needs
-- payments.refund at every outlet of the order (an MFA permission), an authenticator
-- code verified within five minutes, and a reason. Sent by the server at once and,
-- failing that, by the payments job.
create function api.request_refund(p_order_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_outlets uuid[];
  v_order public.orders;
  v_pay public.payments;
  v_remaining bigint;
  v_id uuid;
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  select array_agg(division_location_id) into v_outlets from public.fulfillment_groups where order_id = p_order_id;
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
  if v_remaining <= 0 then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this payment is already refunded' using errcode = 'P0001';
  end if;

  v_id := private.queue_refund(v_pay, 'staff', v_remaining, v_reason, private.my_staff_id());
  perform private.audit('payment.refund_requested', 'payment', v_pay.id, null,
                        jsonb_build_object('order_id', p_order_id, 'refund_id', v_id, 'amount_cents', v_remaining,
                                           'reason', v_reason), null, v_order.location_id);
  perform private.refresh_payment_status(p_order_id);
  perform private.signal_order(p_order_id);
  return jsonb_build_object('refund_id', v_id, 'amount_cents', v_remaining);
end;
$$;

-- The order's payments, refunds and chargebacks for its page in Admin.
create function api.order_payments(p_order_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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

-- What needs a person at an outlet: refunds that keep failing, open chargebacks, and
-- a payments job that stopped while card payment is on.
create function api.payments_attention(p_division_location_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.division_locations;
  v_last timestamptz;
begin
  select * into v from public.division_locations where id = p_division_location_id;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any (private.my_outlets('orders.view')) or v.id = any (private.my_outlets('payments.view'))) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot see this outlet''s payments' using errcode = 'P0001';
  end if;
  select last_run_at into v_last from private.payments_sweep_state;
  return jsonb_build_object(
    'card_payments_enabled', v.card_payments_enabled,
    'job_stalled', v.card_payments_enabled and (v_last is null or v_last < now() - interval '5 minutes'),
    'job_last_run_at', v_last,
    'items', (select coalesce(jsonb_agg(x.j order by x.at desc), '[]') from (
      select r.created_at as at, jsonb_build_object(
               'kind', 'refund', 'order_id', o.id, 'order_ref', o.order_ref, 'display_number', o.display_number,
               'group_id', (select g.id from public.fulfillment_groups g
                            where g.order_id = o.id and g.division_location_id = v.id limit 1),
               'amount_cents', r.amount_cents, 'status', r.status,
               'detail', coalesce(r.failure_message, a.last_error)) as j
      from public.refunds r
      join public.orders o on o.id = r.order_id
      left join private.refund_attempts a on a.refund_id = r.id
      where (r.status = 'failed' or (r.status in ('requested', 'sent') and coalesce(a.attempts, 0) >= 3))
        and exists (select 1 from public.fulfillment_groups g where g.order_id = o.id and g.division_location_id = v.id)
      union all
      select d.opened_at, jsonb_build_object(
               'kind', 'dispute', 'order_id', o.id, 'order_ref', o.order_ref, 'display_number', o.display_number,
               'group_id', (select g.id from public.fulfillment_groups g
                            where g.order_id = o.id and g.division_location_id = v.id limit 1),
               'amount_cents', d.amount_cents, 'status', d.status, 'detail', d.reason)
      from public.payment_disputes d
      join public.orders o on o.id = d.order_id
      where d.status not in ('won', 'lost', 'warning_closed', 'prevented')
        and exists (select 1 from public.fulfillment_groups g where g.order_id = o.id and g.division_location_id = v.id)
    ) x)
  );
end;
$$;

-- Admin → Ordering → Card payment. On needs the payments job's Vault secrets here,
-- and valid Stripe keys on the server (checked by the server action, ADR-074).
create function api.save_card_payments(p_division_location_id uuid, p_enabled boolean, p_minutes integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations := private.require_outlet_settings_editor(p_division_location_id);
begin
  if p_enabled is null or p_minutes is null or p_minutes not between 10 and 120 then
    raise exception 'MAKOLA_INVALID_INPUT: time to pay must be 10–120 minutes' using errcode = 'P0001';
  end if;
  if p_enabled and not exists (select 1 from vault.decrypted_secrets where name = 'payments_sweep_url')
                or p_enabled and not exists (select 1 from vault.decrypted_secrets where name = 'payments_sweep_secret') then
    raise exception 'MAKOLA_NOT_CONFIGURED: the payments job is not set up, so unpaid orders could not expire'
      using errcode = 'P0001';
  end if;
  update public.division_locations set card_payments_enabled = p_enabled, card_payment_minutes = p_minutes
  where id = v.id;
  perform private.audit('outlet.card_payments_saved', 'division_location', v.id,
                        jsonb_build_object('enabled', v.card_payments_enabled, 'minutes', v.card_payment_minutes),
                        jsonb_build_object('enabled', p_enabled, 'minutes', p_minutes), v.division_id, v.location_id);
  perform private.signal_outlet_screens(v.id);
  return api.outlet_settings(v.id);
end;
$$;

-- Checkout: whether this outlet offers Pay now (the server adds its own check).
create function api.card_payments_offered(p_division_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_build_object('enabled', bool_and(dl.card_payments_enabled),
                                     'minutes', min(dl.card_payment_minutes)),
                  jsonb_build_object('enabled', false))
  from public.division_locations dl join public.divisions d on d.id = dl.division_id
  where d.code = p_division_code and dl.is_active and dl.online_ordering_enabled;
$$;


-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function
  private.check_refund_total(), private.card_payment_closed(), private.recent_totp(integer),
  private.card_state_rank(text), private.refund_status_from_provider(text), private.refund_committed(uuid),
  private.queue_refund(public.payments, public.refund_kind, bigint, text, uuid), private.signal_order(uuid),
  private.release_paid_order(uuid), private.cancel_unpaid_card_order(uuid, text), private.payment_work_due(),
  private.kick_payments_sweep(),
  api.card_payment(uuid), api.attach_payment_intent(uuid, text, boolean, bigint, text),
  api.apply_payment_event(jsonb), api.claim_payment_work(integer), api.expire_card_payment(uuid),
  api.record_refund_attempt(uuid, jsonb), api.request_refund(uuid, text), api.order_payments(uuid),
  api.payments_attention(uuid), api.save_card_payments(uuid, boolean, integer), api.card_payments_offered(text)
from public, anon, authenticated;

-- The web server only (secret key, packages/database/src/admin.ts).
grant execute on function
  api.card_payment(uuid), api.attach_payment_intent(uuid, text, boolean, bigint, text),
  api.apply_payment_event(jsonb), api.claim_payment_work(integer), api.expire_card_payment(uuid),
  api.record_refund_attempt(uuid, jsonb)
to service_role;

-- Staff in Admin.
grant execute on function
  api.request_refund(uuid, text), api.order_payments(uuid), api.payments_attention(uuid),
  api.save_card_payments(uuid, boolean, integer)
to authenticated;

-- Checkout, for everyone.
grant execute on function api.card_payments_offered(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- The payments job, every minute (defect B: scheduled here, not left to set up).
-- It calls the web server only when work is due, and only once the Vault secrets
-- payments_sweep_url and payments_sweep_secret exist (scripts/payments-dev.mjs
-- locally; DOMAIN §7.7 hosted). Card payment cannot be turned on without them.
-- ---------------------------------------------------------------------------
select cron.schedule('payments_sweep', '* * * * *', 'select private.kick_payments_sweep()');
