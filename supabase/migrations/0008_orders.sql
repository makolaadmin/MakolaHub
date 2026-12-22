-- 0008 orders (DATABASE_DESIGN §7, §8, §12; ADR-007, ADR-025, ADR-026, ADR-032, ADR-036)
-- Tables only: orders, fulfillment groups, item snapshots, events, payments, the
-- notification outbox and the order core's internal tables. Functions are in 0009.
-- Only api.place_order creates orders; no API role can write any of these tables.

-- ---------------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------------
create type public.order_channel as enum ('online', 'pos', 'phone', 'integration');
create type public.origin_app as enum ('kitchen', 'store', 'pos', 'integration');
create type public.order_status as enum
  ('placed', 'scheduled', 'awaiting_payment', 'in_progress', 'ready', 'completed', 'cancelled');
create type public.order_payment_status as enum
  ('unpaid', 'pending', 'partially_paid', 'paid', 'partially_refunded', 'refunded', 'voided');
create type public.fulfillment_status as enum
  ('held', 'pending', 'accepted', 'preparing', 'ready', 'out_for_delivery', 'completed', 'cancelled');
create type public.hold_reason as enum ('awaiting_payment', 'scheduled');
create type public.event_actor_kind as enum ('customer', 'staff', 'device', 'system', 'integration');
create type public.payment_method as enum ('pay_at_pickup', 'cash', 'card_present', 'card_online', 'other');
create type public.payment_status as enum
  ('pending', 'authorized', 'succeeded', 'failed', 'cancelled', 'refunded', 'partially_refunded');
create type public.notification_status as enum ('queued', 'sending', 'sent', 'failed', 'withdrawn');

-- ---------------------------------------------------------------------------
-- Allowlist of mutable columns for partly mutable tables (§7.3). Any column not
-- listed here, including columns added later, is immutable for every role.
-- ---------------------------------------------------------------------------
create table private.mutable_columns (
  table_name text not null,
  column_name text not null,
  primary key (table_name, column_name)
);

insert into private.mutable_columns (table_name, column_name) values
  ('orders', 'status'), ('orders', 'payment_status'), ('orders', 'contact_phone_e164'),
  ('orders', 'cancelled_at'), ('orders', 'cancelled_by'), ('orders', 'cancel_reason'), ('orders', 'updated_at'),
  ('fulfillment_groups', 'status'), ('fulfillment_groups', 'hold_reason'), ('fulfillment_groups', 'scheduled_for'),
  ('fulfillment_groups', 'release_at'), ('fulfillment_groups', 'prep_estimate_minutes'),
  ('fulfillment_groups', 'released_at'), ('fulfillment_groups', 'accepted_at'), ('fulfillment_groups', 'started_at'),
  ('fulfillment_groups', 'ready_at'), ('fulfillment_groups', 'completed_at'), ('fulfillment_groups', 'cancelled_at'),
  ('fulfillment_groups', 'cancel_reason'), ('fulfillment_groups', 'version'), ('fulfillment_groups', 'updated_at'),
  ('payments', 'status'), ('payments', 'succeeded_at'), ('payments', 'updated_at'),
  ('notification_outbox', 'status'), ('notification_outbox', 'attempts'),
  ('notification_outbox', 'next_attempt_at'), ('notification_outbox', 'last_error'),
  ('notification_outbox', 'sent_at');

create function private.enforce_mutable_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_allowed text[];
  v_changed text;
begin
  select coalesce(array_agg(column_name), '{}') into v_allowed
  from private.mutable_columns where table_name = tg_table_name;

  select key into v_changed
  from jsonb_each(to_jsonb(new)) n
  where key <> all (v_allowed) and n.value is distinct from to_jsonb(old) -> key
  limit 1;

  if v_changed is not null then
    raise exception 'MAKOLA_IMMUTABLE: %.% cannot be changed', tg_table_name, v_changed using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Internal tables of the order core
-- ---------------------------------------------------------------------------

-- Daily order numbers per location and business date (ADR-025).
create table private.order_counters (
  location_id uuid not null references public.locations (id),
  business_date date not null,
  last_value integer not null,
  primary key (location_id, business_date)
);

-- Idempotency keys (§7.7 step 2). Purged after 7 days.
create table private.order_requests (
  actor_key text not null,
  idempotency_key uuid not null,
  payload_hash bytea not null,
  order_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (actor_key, idempotency_key)
);

create index order_requests_created_idx on private.order_requests (created_at);

-- Server-side secrets that never leave the database (guest order tokens).
create table private.secrets (
  name text primary key,
  value bytea not null
);

insert into private.secrets (name, value) values ('order_token_key', extensions.gen_random_bytes(32));

-- ---------------------------------------------------------------------------
-- orders: one customer transaction
-- ---------------------------------------------------------------------------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_ref text not null unique check (order_ref ~ '^[A-Z]{2,4}-[0-9]{6}-[0-9]{1,6}$'),
  location_id uuid not null references public.locations (id),
  business_date date not null,
  daily_number integer not null check (daily_number > 0),
  display_number text not null,
  public_token_hash bytea not null unique,
  customer_id uuid references public.customers (id),
  channel public.order_channel not null,
  origin_app public.origin_app not null,
  external_source text check (char_length(external_source) <= 40),
  external_reference text check (char_length(external_reference) <= 120),
  assisted_by_staff_id uuid references public.staff_members (id),
  pos_device_id uuid,  -- foreign key added with devices (ADR-031)
  related_order_id uuid references public.orders (id),
  status public.order_status not null,
  payment_status public.order_payment_status not null default 'unpaid',
  contact_name text check (char_length(contact_name) <= 120),
  contact_email text check (char_length(contact_email) <= 254),
  contact_phone_e164 text check (contact_phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  subtotal_cents bigint not null check (subtotal_cents >= 0),
  discount_cents bigint not null default 0 check (discount_cents >= 0),
  tax_cents bigint not null default 0 check (tax_cents >= 0),
  fee_cents bigint not null default 0 check (fee_cents >= 0),
  tip_cents bigint not null default 0 check (tip_cents >= 0),
  total_cents bigint not null check (total_cents >= 0),
  currency char(3) not null default 'USD',
  customer_note text check (char_length(customer_note) <= 500),
  placed_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text check (char_length(cancel_reason) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (location_id, business_date, daily_number),
  unique (external_source, external_reference),
  check (total_cents = subtotal_cents - discount_cents + tax_cents + fee_cents + tip_cents),
  check ((channel in ('pos', 'phone')) = (assisted_by_staff_id is not null)),
  check ((channel = 'integration') = (external_source is not null)),
  check (channel <> 'online' or origin_app in ('kitchen', 'store')),
  check (channel not in ('pos', 'phone') or origin_app = 'pos'),
  check (related_order_id is distinct from id)
);

create index orders_customer_idx on public.orders (customer_id, placed_at desc);
create index orders_location_placed_idx on public.orders (location_id, placed_at desc);
create index orders_unpaid_idx on public.orders (location_id, payment_status)
  where payment_status in ('unpaid', 'pending');
create index orders_assisted_by_idx on public.orders (assisted_by_staff_id);
create index orders_related_idx on public.orders (related_order_id);

create trigger orders_touch before update on public.orders
  for each row execute function private.touch_updated_at();
create trigger orders_mutable before update on public.orders
  for each row execute function private.enforce_mutable_columns();
create trigger orders_no_delete before delete on public.orders
  for each row execute function private.reject_change();

-- ---------------------------------------------------------------------------
-- fulfillment_groups: one per (order, outlet); the only unit a division works on
-- ---------------------------------------------------------------------------
create table public.fulfillment_groups (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  division_location_id uuid not null references public.division_locations (id),
  division_id uuid not null references public.divisions (id),
  label text not null check (char_length(label) <= 20),
  method public.fulfillment_method not null,
  status public.fulfillment_status not null,
  hold_reason public.hold_reason,
  scheduled_for timestamptz,
  release_at timestamptz not null,
  delivery_address jsonb check (
    delivery_address is null
    or (jsonb_typeof(delivery_address) = 'object'
        and delivery_address ?& array['line1', 'city', 'region', 'postal_code'])),
  subtotal_cents bigint not null check (subtotal_cents >= 0),
  discount_cents bigint not null default 0 check (discount_cents >= 0),
  tax_cents bigint not null default 0 check (tax_cents >= 0),
  fee_cents bigint not null default 0 check (fee_cents >= 0),
  tip_cents bigint not null default 0 check (tip_cents >= 0),
  total_cents bigint not null check (total_cents >= 0),
  prep_estimate_minutes integer check (prep_estimate_minutes between 0 and 1440),
  released_at timestamptz,
  accepted_at timestamptz,
  started_at timestamptz,
  ready_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text check (char_length(cancel_reason) <= 300),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, division_location_id),
  check (total_cents = subtotal_cents - discount_cents + tax_cents + fee_cents + tip_cents),
  check ((status = 'held') = (hold_reason is not null)),
  check ((method = 'delivery') = (delivery_address is not null)),
  check (status <> 'cancelled' or cancelled_at is not null)
);

create index fulfillment_groups_queue_idx on public.fulfillment_groups (division_location_id, status, release_at);
create index fulfillment_groups_release_idx on public.fulfillment_groups (release_at) where status = 'held';
create index fulfillment_groups_division_idx on public.fulfillment_groups (division_id);

create trigger fulfillment_groups_touch before update on public.fulfillment_groups
  for each row execute function private.touch_updated_at();
create trigger fulfillment_groups_mutable before update on public.fulfillment_groups
  for each row execute function private.enforce_mutable_columns();
create trigger fulfillment_groups_no_delete before delete on public.fulfillment_groups
  for each row execute function private.reject_change();

create function private.check_group_outlet()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.division_locations dl join public.orders o on o.location_id = dl.location_id
    where dl.id = new.division_location_id and dl.division_id = new.division_id and o.id = new.order_id
  ) then
    raise exception 'MAKOLA_INVALID_SCOPE: a group''s outlet must match its division and the order''s location'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger fulfillment_groups_check_outlet before insert on public.fulfillment_groups
  for each row execute function private.check_group_outlet();

-- ---------------------------------------------------------------------------
-- order_items and order_item_modifiers: immutable snapshots (ADR-007)
-- ---------------------------------------------------------------------------
create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  fulfillment_group_id uuid not null references public.fulfillment_groups (id),
  line_number integer not null check (line_number > 0),
  division_id uuid not null references public.divisions (id),
  product_id uuid not null references public.products (id),
  variant_id uuid not null references public.product_variants (id),
  offering_id uuid not null references public.division_offerings (id),
  offering_price_id uuid not null references public.offering_prices (id),
  product_name text not null,
  variant_name text not null,
  kitchen_name text,
  sold_by public.sold_by not null,
  unit_of_measure public.uom not null,
  quantity numeric(12, 3) not null check (quantity > 0),
  unit_price_cents bigint not null check (unit_price_cents >= 0),
  modifiers_unit_cents bigint not null default 0,
  line_subtotal_cents bigint not null check (line_subtotal_cents >= 0),
  line_discount_cents bigint not null default 0 check (line_discount_cents >= 0),
  order_discount_alloc_cents bigint not null default 0 check (order_discount_alloc_cents >= 0),
  taxable_cents bigint not null check (taxable_cents >= 0),
  tax_category_code text not null,
  tax_rate_bps integer not null check (tax_rate_bps between 0 and 10000),
  tax_cents bigint not null check (tax_cents >= 0),
  line_total_cents bigint not null,
  requires_preparation boolean not null,
  prep_station_id uuid references public.prep_stations (id),
  notes text check (char_length(notes) <= 240),
  pricing_details jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (fulfillment_group_id, line_number),
  check (unit_of_measure <> 'each' or (quantity = trunc(quantity) and quantity between 1 and 99)),
  check (unit_price_cents + modifiers_unit_cents >= 0),
  check (taxable_cents = line_subtotal_cents - line_discount_cents - order_discount_alloc_cents),
  check (line_total_cents = taxable_cents + tax_cents)
);

create index order_items_product_idx on public.order_items (product_id);
create index order_items_variant_idx on public.order_items (variant_id);
create index order_items_offering_idx on public.order_items (offering_id);
create index order_items_offering_price_idx on public.order_items (offering_price_id);
create index order_items_prep_station_idx on public.order_items (prep_station_id);
create index order_items_division_idx on public.order_items (division_id);

create trigger order_items_immutable before update or delete on public.order_items
  for each row execute function private.reject_change();

create function private.check_item_division()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.fulfillment_groups g where g.id = new.fulfillment_group_id and g.division_id = new.division_id
  ) then
    raise exception 'MAKOLA_INVALID_SCOPE: an item''s division must equal its group''s' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger order_items_check_division before insert on public.order_items
  for each row execute function private.check_item_division();

alter table public.inventory_movements
  add constraint inventory_movements_order_item_fkey foreign key (order_item_id) references public.order_items (id);
-- A foreign key needs a full (not partial) index for join and delete checks.
drop index public.inventory_movements_order_item_idx;
create index inventory_movements_order_item_idx on public.inventory_movements (order_item_id);

create table public.order_item_modifiers (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.order_items (id),
  modifier_group_id uuid not null references public.modifier_groups (id),
  modifier_option_id uuid not null references public.modifier_options (id),
  group_name text not null,
  option_name text not null,
  kitchen_name text,
  price_delta_cents bigint not null,
  created_at timestamptz not null default now(),
  unique (order_item_id, modifier_option_id)
);

create index order_item_modifiers_group_idx on public.order_item_modifiers (modifier_group_id);
create index order_item_modifiers_option_idx on public.order_item_modifiers (modifier_option_id);

create trigger order_item_modifiers_immutable before update or delete on public.order_item_modifiers
  for each row execute function private.reject_change();

-- ---------------------------------------------------------------------------
-- order_events: append-only history
-- ---------------------------------------------------------------------------
create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  fulfillment_group_id uuid references public.fulfillment_groups (id),
  event_type text not null check (event_type ~ '^[a-z_]+$' and char_length(event_type) <= 40),
  from_status text,
  to_status text,
  actor_kind public.event_actor_kind not null,
  actor_id uuid,
  device_id uuid,
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now()
);

create index order_events_order_idx on public.order_events (order_id, created_at);
create index order_events_group_idx on public.order_events (fulfillment_group_id, created_at);

create trigger order_events_immutable before update or delete on public.order_events
  for each row execute function private.reject_change();

-- ---------------------------------------------------------------------------
-- Commit-time totals: order = sum of groups; group = sum of items
-- ---------------------------------------------------------------------------
create function private.check_order_totals()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bad text;
begin
  if tg_table_name = 'orders' then
    select 'order ' || o.order_ref into v_bad
    from public.orders o
    left join lateral (
      select coalesce(sum(subtotal_cents), 0) s, coalesce(sum(discount_cents), 0) d, coalesce(sum(tax_cents), 0) t,
             coalesce(sum(fee_cents), 0) f, coalesce(sum(tip_cents), 0) p, coalesce(sum(total_cents), 0) tot
      from public.fulfillment_groups g where g.order_id = o.id
    ) g on true
    where o.id = new.id
      and (o.subtotal_cents, o.discount_cents, o.tax_cents, o.fee_cents, o.tip_cents, o.total_cents)
          is distinct from (g.s, g.d, g.t, g.f, g.p, g.tot);
  else
    select 'group ' || g.label into v_bad
    from public.fulfillment_groups g
    left join lateral (
      select coalesce(sum(line_subtotal_cents), 0) s,
             coalesce(sum(line_discount_cents + order_discount_alloc_cents), 0) d,
             coalesce(sum(tax_cents), 0) t, count(*) n
      from public.order_items i where i.fulfillment_group_id = g.id
    ) i on true
    where g.id = new.id
      and (i.n = 0 or (g.subtotal_cents, g.discount_cents, g.tax_cents) is distinct from (i.s, i.d, i.t));
  end if;
  if v_bad is not null then
    raise exception 'MAKOLA_INVALID_INPUT: % does not reconcile with its parts', v_bad using errcode = 'P0001';
  end if;
  return null;
end;
$$;

create constraint trigger orders_totals after insert on public.orders
  deferrable initially deferred for each row execute function private.check_order_totals();
create constraint trigger fulfillment_groups_totals after insert on public.fulfillment_groups
  deferrable initially deferred for each row execute function private.check_order_totals();

-- ---------------------------------------------------------------------------
-- payments (P1 subset: pay at pickup, cash, card present)
-- ---------------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  method public.payment_method not null,
  status public.payment_status not null,
  amount_cents bigint not null check (amount_cents >= 0),
  currency char(3) not null default 'USD',
  provider text check (provider in ('stripe')),
  provider_reference text,
  collected_by_staff_id uuid references public.staff_members (id),
  collected_on_device_id uuid,  -- foreign key added with devices (ADR-031)
  received_cents bigint check (received_cents >= 0),
  change_cents bigint check (change_cents >= 0),
  card_brand text check (char_length(card_brand) <= 20),
  card_last4 text check (card_last4 ~ '^[0-9]{4}$'),
  created_at timestamptz not null default now(),
  succeeded_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (provider, provider_reference),
  check ((status = 'succeeded') <= (succeeded_at is not null)),
  check (method not in ('cash', 'card_present') or collected_by_staff_id is not null)
);

create index payments_order_idx on public.payments (order_id);
create index payments_collected_by_idx on public.payments (collected_by_staff_id);
create unique index payments_one_pending_online_idx on public.payments (order_id)
  where status = 'pending' and method = 'card_online';

create trigger payments_touch before update on public.payments
  for each row execute function private.touch_updated_at();
create trigger payments_mutable before update on public.payments
  for each row execute function private.enforce_mutable_columns();
create trigger payments_no_delete before delete on public.payments
  for each row execute function private.reject_change();

-- ---------------------------------------------------------------------------
-- notification_outbox: written in the order transaction, drained by an Edge Function
-- ---------------------------------------------------------------------------
create table public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind ~ '^[a-z_]+$'),
  recipient text not null check (char_length(recipient) <= 254),
  payload jsonb not null default '{}',
  dedupe_key text not null unique check (char_length(dedupe_key) <= 200),
  order_id uuid references public.orders (id),
  fulfillment_group_id uuid references public.fulfillment_groups (id),
  send_after timestamptz not null default now(),
  status public.notification_status not null default 'queued',
  attempts integer not null default 0,
  next_attempt_at timestamptz,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create index notification_outbox_due_idx on public.notification_outbox (send_after) where status = 'queued';
create index notification_outbox_order_idx on public.notification_outbox (order_id);
create index notification_outbox_group_idx on public.notification_outbox (fulfillment_group_id);

create trigger notification_outbox_mutable before update on public.notification_outbox
  for each row execute function private.enforce_mutable_columns();

-- ---------------------------------------------------------------------------
-- RLS (§14): customers see their own orders; whole transactions need
-- orders.view.all; division staff see only their outlets' groups and items.
-- ---------------------------------------------------------------------------
revoke all on function private.enforce_mutable_columns(), private.check_group_outlet(),
  private.check_item_division(), private.check_order_totals() from public;

alter table public.orders enable row level security;
alter table public.fulfillment_groups enable row level security;
alter table public.order_items enable row level security;
alter table public.order_item_modifiers enable row level security;
alter table public.order_events enable row level security;
alter table public.payments enable row level security;
alter table public.notification_outbox enable row level security;

grant select on public.orders, public.fulfillment_groups, public.order_items, public.order_item_modifiers,
  public.order_events, public.payments to authenticated;

create policy orders_read on public.orders for select to authenticated
  using (
    (customer_id is not null and customer_id = (select private.my_customer_id()))
    or location_id = any ((select private.my_locations('orders.view.all'))::uuid[])
  );

create policy fulfillment_groups_read on public.fulfillment_groups for select to authenticated
  using (
    division_location_id = any ((select private.my_outlets('orders.view'))::uuid[])
    or exists (select 1 from public.orders o where o.id = fulfillment_groups.order_id)
  );

create policy order_items_read on public.order_items for select to authenticated
  using (exists (select 1 from public.fulfillment_groups g where g.id = order_items.fulfillment_group_id));

create policy order_item_modifiers_read on public.order_item_modifiers for select to authenticated
  using (exists (select 1 from public.order_items i where i.id = order_item_modifiers.order_item_id));

create policy order_events_read on public.order_events for select to authenticated
  using (
    case when fulfillment_group_id is not null
      then exists (select 1 from public.fulfillment_groups g where g.id = order_events.fulfillment_group_id)
      else exists (select 1 from public.orders o where o.id = order_events.order_id)
    end
  );

create policy payments_read on public.payments for select to authenticated
  using (
    exists (select 1 from public.orders o where o.id = payments.order_id)
    or exists (
      select 1 from public.fulfillment_groups g
      where g.order_id = payments.order_id
        and g.division_location_id = any ((select private.my_outlets('payments.view'))::uuid[])
    )
  );
