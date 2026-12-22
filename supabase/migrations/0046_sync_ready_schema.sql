-- 0046: the sync-ready schema (Phase L milestone L2; ADR-044 to ADR-046, ADR-076).
-- Lands before production data exists, so nothing has to be migrated later. It
-- builds no synchronization: it gives every row an owner, every id a time-ordered
-- origin-made UUID, every order number a range of its own per origin, and creates
-- the sync tables empty. Behaviour in the cloud is unchanged, except that order
-- numbers now start at 5001 (cloud range) and the 86 switch lives in its own table.
-- OFFLINE_FIRST §5, §8, §9 and §14; DATABASE_DESIGN §18.

-- ---------------------------------------------------------------------------
-- 1. Time-ordered UUIDs made where the record is made (OFFLINE_FIRST §5.4)
-- ---------------------------------------------------------------------------

-- RFC 9562 version 7: 48 bits of Unix milliseconds, then random bits (from a v4).
-- Invoker rights and granted to the API roles, because it is a column default and
-- customers insert their own addresses directly (§14 rule 3). PostgreSQL 18's
-- built-in uuidv7() can replace it later.
create function public.uuid_v7()
returns uuid
language sql
volatile
parallel safe
set search_path = ''
as $$
  -- pg_catalog is always searched; overlay and substring take SQL syntax, so they stay unqualified.
  select encode(
    set_bit(set_bit(
      overlay(uuid_send(gen_random_uuid())
        placing substring(int8send((extract(epoch from clock_timestamp()) * 1000)::bigint) from 3)
        from 1 for 6),
      52, 1), 53, 1),
    'hex')::uuid;
$$;

comment on function public.uuid_v7() is
  'A version 7 UUID (time-ordered). The default for every uuid primary key (ADR-076).';

revoke all on function public.uuid_v7() from public;
grant execute on function public.uuid_v7() to anon, authenticated, service_role;

-- Every uuid primary key that defaulted to a random v4 now defaults to v7.
do $$
declare
  r record;
begin
  for r in
    select n.nspname as schema_name, c.relname as table_name, a.attname as column_name
    from pg_index i
    join pg_class c on c.oid = i.indrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attnum = i.indkey[0]
    join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
    where i.indisprimary and i.indnatts = 1
      and n.nspname in ('public', 'private')
      and a.atttypid = 'uuid'::regtype
      and pg_get_expr(d.adbin, d.adrelid) = 'gen_random_uuid()'
  loop
    execute format('alter table %I.%I alter column %I set default public.uuid_v7()',
                   r.schema_name, r.table_name, r.column_name);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Sites, and which deployment this database is
-- ---------------------------------------------------------------------------

-- One Local Operations Server per location (ADR-044). Nothing creates one yet (L4).
create table public.sites (
  id uuid primary key default public.uuid_v7(),
  location_id uuid not null unique references public.locations (id),
  code text not null unique check (code ~ '^[a-z][a-z0-9-]{1,30}$'),
  status text not null default 'provisioning'
    check (status in ('provisioning', 'active', 'suspended', 'retired')),
  -- The oldest site software the cloud still accepts events from (expand/contract).
  min_version text check (char_length(min_version) <= 40),
  last_contact_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.sites is
  'A location''s Local Operations Server (ADR-044). Its server authenticates as a site_server device (ADR-045).';

create trigger sites_touch before update on public.sites
  for each row execute function private.touch_updated_at();

alter table public.sites enable row level security;
revoke all on public.sites from anon, authenticated;

-- The LOS authenticates as a device of its own kind (ADR-045, amends ADR-027).
alter type public.device_kind add value if not exists 'site_server';

-- Which deployment this database is: no site in the cloud, the location's site on
-- its LOS. Set once at provisioning (L4), never replicated.
create table private.deployment (
  singleton boolean primary key default true check (singleton),
  site_id uuid references public.sites (id),
  updated_at timestamptz not null default now()
);
insert into private.deployment default values;

create function private.deployment_site_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select site_id from private.deployment where singleton;
$$;

create type public.record_origin as enum ('cloud', 'site');

create function private.deployment_origin()
returns public.record_origin
language sql
stable
security definer
set search_path = ''
as $$
  select case when private.deployment_site_id() is null then 'cloud' else 'site' end::public.record_origin;
$$;

-- The sync agent's apply step (L3) writes rows it does not own: replicated facts,
-- a handover. It sets this for its own transaction only; API callers cannot set it.
create function private.sync_applying()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('makola.sync_apply', true), '') = 'on';
$$;

-- ---------------------------------------------------------------------------
-- 3. Ownership rules and guards (single writer, ADR-045)
-- ---------------------------------------------------------------------------

create schema sync;
revoke all on schema sync from public, anon, authenticated;
alter default privileges for role postgres in schema sync revoke all on tables from anon, authenticated;
comment on schema sync is 'The synchronization engine''s tables (OFFLINE_FIRST §8). Built empty in L2; L3 writes them.';

-- Every table in public is classified once:
--   cloud       changed only in the cloud; read-only copies at sites
--   site        owned per row: owner_site_id null = the cloud, otherwise that site
--               (POS orders, counter payments, movements, devices, 86 switches;
--                online order groups are handed over to the site)
--   cloud_only  never leaves the cloud (webhooks, outbox)
--   local       never replicated; each side computes its own (stock levels)
create table sync.ownership_rules (
  table_name text primary key,
  rule text not null check (rule in ('cloud', 'site', 'cloud_only', 'local')),
  note text
);

insert into sync.ownership_rules (table_name, rule, note) values
  -- Site-owned per row
  ('orders', 'site', 'POS orders: the site. Online orders: the cloud for life'),
  ('fulfillment_groups', 'site', 'Online groups are handed over to the site when it acknowledges them'),
  ('order_items', 'site', 'Immutable snapshot, owned with its order'),
  ('order_item_modifiers', 'site', 'Immutable snapshot, owned with its order'),
  ('order_events', 'site', 'Owned by the deployment that wrote the event'),
  ('payments', 'site', 'Counter payments: the site. Online card payments: the cloud'),
  ('refunds', 'site', 'Online refunds: the cloud. Counter refunds (Phase 6): the site'),
  ('inventory_movements', 'site', 'The stock location''s site owns its ledger (ADR-046)'),
  ('devices', 'site', 'Paired at the site; the cloud requests revocation'),
  ('kds_screens', 'site', 'A display''s settings, with its device'),
  ('kds_hidden_groups', 'site', 'Hidden from the kitchen screens at the site'),
  ('approvals', 'site', 'Manager approvals given at the till'),
  ('audit_logs', 'site', 'Owned by the deployment that recorded it'),
  ('outlet_availability', 'site', 'The 86 switch: staff at the site change it, even offline'),
  ('stock_allocations', 'site', 'Online allocations the site grants to the cloud (ADR-046)'),
  -- Cloud-owned
  ('allocation_reservations', 'cloud', 'The cloud''s reservations against a site''s allocations (ADR-046)'),
  ('categories', 'cloud', null),
  ('category_assignments', 'cloud', null),
  ('customer_addresses', 'cloud', null),
  ('customer_notes', 'cloud', null),
  ('customers', 'cloud', 'Provisional customers made offline arrive as requests (L5)'),
  ('delivery_fee_tiers', 'cloud', null),
  ('division_location_hours', 'cloud', null),
  ('division_location_special_hours', 'cloud', null),
  ('division_locations', 'cloud', 'An emergency pause made offline is a site-owned override (L5)'),
  ('division_offerings', 'cloud', null),
  ('divisions', 'cloud', null),
  ('inventory_locations', 'cloud', null),
  ('kitchen_alert_recipients', 'cloud', null),
  ('kitchen_offering_settings', 'cloud', null),
  ('locations', 'cloud', null),
  ('modifier_groups', 'cloud', null),
  ('modifier_options', 'cloud', null),
  ('offering_locations', 'cloud', 'Listing and stock location; the 86 switch moved to outlet_availability'),
  ('offering_modifier_groups', 'cloud', null),
  ('offering_prices', 'cloud', null),
  ('payment_disputes', 'cloud', null),
  ('permissions', 'cloud', null),
  ('platform_settings', 'cloud', null),
  ('prep_stations', 'cloud', null),
  ('product_images', 'cloud', null),
  ('product_variants', 'cloud', null),
  ('products', 'cloud', null),
  ('profiles', 'cloud', null),
  ('review_flags', 'cloud', 'Raised by the cloud''s ingest'),
  ('role_permissions', 'cloud', null),
  ('roles', 'cloud', null),
  ('sites', 'cloud', null),
  ('staff_members', 'cloud', 'A local suspension is a site-owned fact (L5)'),
  ('staff_permission_grants', 'cloud', null),
  ('staff_role_assignments', 'cloud', null),
  ('tax_categories', 'cloud', null),
  ('tax_rates', 'cloud', null),
  ('workspaces', 'cloud', null),
  -- Never replicated
  ('notification_outbox', 'cloud_only', 'Emails are sent from the cloud'),
  ('payment_events', 'cloud_only', 'Stripe talks only to the cloud (ADR-074)'),
  ('inventory_levels', 'local', 'Computed on each side from its own copy of the ledger (ADR-046)');

-- Row guard for site-owned tables. A deployment changes only rows it owns, creates
-- rows only as itself, and never moves a row to another owner; the sync agent's
-- apply step is the one exception (OFFLINE_FIRST §5.1).
create function private.assert_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_site uuid;
begin
  if private.sync_applying() then
    return coalesce(new, old);
  end if;
  v_site := private.deployment_site_id();
  if tg_op in ('UPDATE', 'DELETE') and old.owner_site_id is distinct from v_site then
    raise exception 'MAKOLA_NOT_OWNER: this % row belongs to %; send a request to its owner', tg_table_name,
      coalesce(old.owner_site_id::text, 'the cloud') using errcode = 'P0001';
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    if new.owner_site_id is distinct from v_site then
      raise exception 'MAKOLA_NOT_OWNER: a % row can only be created or kept by its own deployment', tg_table_name
        using errcode = 'P0001';
    end if;
    if new.origin is distinct from (case when tg_op = 'INSERT' then private.deployment_origin() else old.origin end) then
      raise exception 'MAKOLA_IMMUTABLE: %.origin is where the row was made', tg_table_name using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

-- Statement guard for cloud-owned tables: a site never changes them (it sends requests).
create function private.assert_cloud_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.deployment_site_id() is not null and not private.sync_applying() then
    raise exception 'MAKOLA_NOT_OWNER: % is owned by the cloud; send a request instead', tg_table_name
      using errcode = 'P0001';
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. The 86 switch, site-owned (OFFLINE_FIRST §5.2)
-- ---------------------------------------------------------------------------

-- One row per outlet and offering (variant null) or per size. A row that says
-- unavailable, with no restore time or one still ahead, takes the item off sale.
create table public.outlet_availability (
  id uuid primary key default public.uuid_v7(),
  division_location_id uuid not null references public.division_locations (id) on delete cascade,
  offering_id uuid not null references public.division_offerings (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete cascade,
  is_available boolean not null default true,
  unavailable_until timestamptz,
  reason text check (char_length(reason) <= 200),
  updated_at timestamptz not null default now(),
  constraint outlet_availability_key unique nulls not distinct (division_location_id, offering_id, variant_id),
  check (not is_available or unavailable_until is null)
);

create index outlet_availability_offering_idx on public.outlet_availability (offering_id);
create index outlet_availability_variant_idx on public.outlet_availability (variant_id);

comment on table public.outlet_availability is
  'The 86 switch per outlet (and optionally per size), site-owned so staff can change it offline (ADR-076). Moved from offering_locations.';

create trigger outlet_availability_touch before update on public.outlet_availability
  for each row execute function private.touch_updated_at();

alter table public.outlet_availability enable row level security;
revoke all on public.outlet_availability from anon, authenticated;
grant select on public.outlet_availability to anon, authenticated;

-- Readable wherever the listing is (the same rule as offering_locations): the
-- storefront and the till read availability through sellable_items.
create policy outlet_availability_read on public.outlet_availability for select to anon, authenticated using (
  (offering_id = any ((select private.public_offerings())::uuid[])
   and division_location_id = any ((select private.online_outlets())::uuid[]))
  or (offering_id = any ((select private.my_pos_offerings())::uuid[])
      and division_location_id = any ((select private.my_pos_outlets())::uuid[]))
  or division_location_id = any ((select private.my_outlets('catalogue.view'))::uuid[])
);

-- Today's switches move over; the old columns go once nothing reads them (below).
insert into public.outlet_availability (division_location_id, offering_id, is_available, unavailable_until)
select division_location_id, offering_id, is_available, case when is_available then null else unavailable_until end
from public.offering_locations
where not is_available;

-- Whether an offering (and size) can be sold at an outlet now.
create function private.offering_available(p_offering_id uuid, p_division_location_id uuid, p_variant_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select not exists (
    select 1 from public.outlet_availability a
    where a.division_location_id = p_division_location_id and a.offering_id = p_offering_id
      and (a.variant_id is null or a.variant_id = p_variant_id)
      and not a.is_available and (a.unavailable_until is null or a.unavailable_until > now()));
$$;

-- sellable_items: as in 0034, except that availability comes from outlet_availability.
create or replace view public.sellable_items with (security_invoker = true) as
select
  dl.id as division_location_id,
  dl.location_id,
  o.division_id,
  d.code as division_code,
  o.id as offering_id,
  p.id as product_id,
  v.id as variant_id,
  coalesce(o.display_name, p.name) as name,
  v.name as variant_name,
  v.is_default as is_default_variant,
  v.sold_by,
  v.unit_of_measure,
  v.quantity_step,
  pr.id as offering_price_id,
  pr.price_cents,
  pr.compare_at_cents,
  pr.currency,
  not exists (
    select 1 from public.outlet_availability a
    where a.division_location_id = dl.id and a.offering_id = o.id
      and (a.variant_id is null or a.variant_id = v.id)
      and not a.is_available and (a.unavailable_until is null or a.unavailable_until > now())
  ) as is_available,
  o.available_online,
  o.available_pos,
  o.tax_category_id,
  coalesce(oi.storage_path, pi.storage_path) as image_path,
  coalesce(
    (select array_agg(ca.category_id order by ca.sort_order) from public.category_assignments ca
     where ca.offering_id = o.id),
    '{}') as category_ids,
  o.is_featured,
  o.sort_order,
  v.sort_order as variant_sort_order,
  vi.storage_path as variant_image_path
from public.division_offerings o
join public.divisions d on d.id = o.division_id and d.is_active
join public.products p on p.id = o.product_id and p.archived_at is null
join public.product_variants v on v.product_id = p.id and v.archived_at is null
join public.offering_locations ol on ol.offering_id = o.id and ol.is_listed
join public.division_locations dl on dl.id = ol.division_location_id and dl.is_active
cross join lateral (
  select x.id, x.price_cents, x.compare_at_cents, x.currency
  from public.offering_prices x
  where x.offering_id = o.id and x.variant_id = v.id
    and (x.location_id = dl.location_id or x.location_id is null)
    and x.effective @> now()
  order by x.location_id nulls last
  limit 1
) pr
left join public.product_images oi on oi.id = o.image_id
left join lateral (
  select i.storage_path from public.product_images i
  where i.product_id = p.id and i.variant_id is null
  order by i.sort_order, i.created_at limit 1
) pi on true
left join lateral (
  select i.storage_path from public.product_images i
  where i.variant_id = v.id
  order by i.created_at desc, i.sort_order desc limit 1
) vi on true
where o.status = 'active';

-- 86 an offering at an outlet, or bring it back (catalogue.availability, audited).
create or replace function api.set_offering_availability(
  p_offering_id uuid, p_division_location_id uuid, p_available boolean, p_until timestamptz default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.outlet_availability;
begin
  if not private.has_permission('catalogue.availability', p_division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.availability is required at this outlet' using errcode = 'P0001';
  end if;
  if p_available is null then
    raise exception 'MAKOLA_INVALID_INPUT: available must be true or false' using errcode = 'P0001';
  end if;
  if not p_available and p_until is not null and p_until <= now() then
    raise exception 'MAKOLA_INVALID_INPUT: the restore time must be in the future' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.offering_locations
                 where offering_id = p_offering_id and division_location_id = p_division_location_id) then
    raise exception 'MAKOLA_INVALID_INPUT: the offering is not set up at this outlet' using errcode = 'P0001';
  end if;

  select * into v_old from public.outlet_availability
  where division_location_id = p_division_location_id and offering_id = p_offering_id and variant_id is null
  for update;

  insert into public.outlet_availability (division_location_id, offering_id, is_available, unavailable_until)
  values (p_division_location_id, p_offering_id, p_available, case when p_available then null else p_until end)
  on conflict on constraint outlet_availability_key do update
    set is_available = excluded.is_available, unavailable_until = excluded.unavailable_until;

  perform private.audit('catalogue.availability_changed', 'division_offering', p_offering_id,
    jsonb_build_object('is_available', coalesce(v_old.is_available, true),
                       'unavailable_until', v_old.unavailable_until),
    jsonb_build_object('is_available', p_available, 'unavailable_until', p_until,
                       'division_location_id', p_division_location_id),
    (select division_id from public.division_locations where id = p_division_location_id),
    (select location_id from public.division_locations where id = p_division_location_id));
end;
$$;

-- pg_cron (every 5 minutes): switches whose restore time has passed come back on.
create or replace function private.restore_availability()
returns integer
language sql
security definer
set search_path = ''
as $$
  with restored as (
    update public.outlet_availability
    set is_available = true, unavailable_until = null
    where not is_available and unavailable_until <= now()
    returning 1
  )
  select count(*)::integer from restored;
$$;

-- ---------------------------------------------------------------------------
-- 5. Order numbers partitioned by origin (amends ADR-025; OFFLINE_FIRST §5.4)
-- ---------------------------------------------------------------------------

-- The k-th order of a business day: site 1001–4999, cloud 5001–8999. On the
-- improbable day past 3,999 orders, site 10001–49999 and cloud 50001–89999. The
-- ranges never meet, so two disconnected writers never issue the same number.
create function private.daily_number(p_origin public.record_origin, p_k integer)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_k is null or p_k < 1 then
    raise exception 'MAKOLA_INVALID_INPUT: the counter starts at 1' using errcode = 'P0001';
  end if;
  if p_k <= 3999 then
    return (case p_origin when 'site' then 1000 else 5000 end) + p_k;
  end if;
  if p_k <= 3999 + 39999 then
    return (case p_origin when 'site' then 10000 else 50000 end) + (p_k - 3999);
  end if;
  raise exception 'MAKOLA_RATE_LIMITED: today''s order numbers are used up' using errcode = 'P0001';
end;
$$;

-- The counter now counts orders per origin, not numbers; the old rows held numbers.
delete from private.order_counters;
alter table private.order_counters drop constraint order_counters_pkey;
alter table private.order_counters add column origin public.record_origin not null default 'cloud';
alter table private.order_counters alter column origin drop default;
alter table private.order_counters rename column last_value to issued;
alter table private.order_counters add primary key (location_id, business_date, origin);
comment on table private.order_counters is
  'Orders issued per location, business date and origin; private.daily_number maps the count into the origin''s range (ADR-076).';

create function private.next_daily_number(p_location_id uuid, p_business_date date)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_origin public.record_origin := private.deployment_origin();
  v_k integer;
begin
  insert into private.order_counters as c (location_id, business_date, origin, issued)
  values (p_location_id, p_business_date, v_origin, 1)
  on conflict (location_id, business_date, origin) do update set issued = c.issued + 1
  returning issued into v_k;
  return private.daily_number(v_origin, v_k);
end;
$$;

-- The ranges replace the per-location first number.
alter table public.locations drop column first_daily_number;

-- ---------------------------------------------------------------------------
-- 6. Owner and origin on every site-owned table
-- ---------------------------------------------------------------------------

-- The catalogue version an order was priced with, so the cloud can check a site's
-- prices (OFFLINE_FIRST §8.6). Filled from L3, when the change log gives versions.
alter table public.orders add column catalogue_version bigint;
comment on column public.orders.catalogue_version is
  'The catalogue version the order was priced with (ADR-045). Null until the change log exists (L3).';

do $$
declare
  r record;
begin
  for r in select table_name from sync.ownership_rules where rule = 'site' order by table_name loop
    if to_regclass('public.' || r.table_name) is null then
      continue;  -- stock_allocations is created below with its columns
    end if;
    execute format(
      'alter table public.%I
         add column owner_site_id uuid references public.sites (id) default private.deployment_site_id(),
         add column origin public.record_origin not null default private.deployment_origin()',
      r.table_name);
    execute format('create index %I on public.%I (owner_site_id)', r.table_name || '_owner_site_idx', r.table_name);
    execute format('comment on column public.%I.owner_site_id is %L', r.table_name,
                   'Who may change this row: null = the cloud, otherwise that site (ADR-045, ADR-076)');
    execute format('comment on column public.%I.origin is %L', r.table_name,
                   'Where the row was made; never changes');
  end loop;
end;
$$;

-- Handover of an online group changes its owner (through the sync agent only).
insert into private.mutable_columns (table_name, column_name) values ('fulfillment_groups', 'owner_site_id');

-- ---------------------------------------------------------------------------
-- 7. Online allocations and review flags (ADR-046, OFFLINE_FIRST §8.6, §9.3). Built for L5.
-- ---------------------------------------------------------------------------

create table public.stock_allocations (
  id uuid primary key default public.uuid_v7(),
  site_id uuid not null references public.sites (id),
  offering_id uuid not null references public.division_offerings (id),
  variant_id uuid not null references public.product_variants (id),
  quantity numeric(12, 3) not null check (quantity >= 0),
  valid_until timestamptz not null,
  created_at timestamptz not null default now(),
  owner_site_id uuid references public.sites (id) default private.deployment_site_id(),
  origin public.record_origin not null default private.deployment_origin()
);
create index stock_allocations_site_idx on public.stock_allocations (site_id);
create index stock_allocations_offering_idx on public.stock_allocations (offering_id);
create index stock_allocations_variant_idx on public.stock_allocations (variant_id);
create index stock_allocations_owner_site_idx on public.stock_allocations (owner_site_id);
comment on table public.stock_allocations is
  'Append-only grants of tracked stock a site makes to online sales (ADR-046). Unused until L5.';

create table public.allocation_reservations (
  id uuid primary key default public.uuid_v7(),
  allocation_id uuid not null references public.stock_allocations (id),
  order_item_id uuid not null references public.order_items (id),
  quantity numeric(12, 3) not null check (quantity > 0),
  created_at timestamptz not null default now()
);
create index allocation_reservations_allocation_idx on public.allocation_reservations (allocation_id);
create index allocation_reservations_item_idx on public.allocation_reservations (order_item_id);
comment on table public.allocation_reservations is
  'Append-only reservations the cloud makes against a site''s allocations (ADR-046). Unused until L5.';

create table public.review_flags (
  id uuid primary key default public.uuid_v7(),
  site_id uuid references public.sites (id),
  entity text not null check (char_length(entity) between 1 and 60),
  entity_id uuid not null,
  kind text not null
    check (kind in ('stale_price', 'unavailable_item', 'permission_revoked', 'oversell', 'customer_merge', 'other')),
  detail jsonb not null default '{}',
  created_at timestamptz not null default now(),
  resolved_by_staff_id uuid references public.staff_members (id),
  resolved_at timestamptz,
  resolution text check (char_length(resolution) <= 300)
);
create index review_flags_site_idx on public.review_flags (site_id);
create index review_flags_open_idx on public.review_flags (created_at) where resolved_at is null;
create index review_flags_resolved_by_idx on public.review_flags (resolved_by_staff_id);
create index review_flags_entity_idx on public.review_flags (entity, entity_id);
comment on table public.review_flags is
  'Facts accepted at ingest that a person should look at (OFFLINE_FIRST §8.6). Unused until L3.';

alter table public.stock_allocations enable row level security;
alter table public.allocation_reservations enable row level security;
alter table public.review_flags enable row level security;
revoke all on public.stock_allocations, public.allocation_reservations, public.review_flags from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8. The sync schema (OFFLINE_FIRST §8). Created empty; L3 writes it.
-- ---------------------------------------------------------------------------

-- Site → cloud: one event per aggregate change, in the change's own transaction.
create table sync.outbox (
  event_id uuid primary key default public.uuid_v7(),
  site_id uuid not null references public.sites (id),
  seq bigint not null,
  aggregate_type text not null,
  aggregate_id uuid not null,
  aggregate_version integer not null check (aggregate_version >= 1),
  event_type text not null,
  schema_version integer not null default 1,
  occurred_at timestamptz not null default now(),
  actor jsonb not null default '{}',
  payload jsonb not null,
  payload_hash bytea not null,
  unique (site_id, seq)
);

-- Gap-free per site: one locked row per site (each site is the only writer of its row).
create table sync.site_sequences (
  site_id uuid primary key references public.sites (id),
  last_seq bigint not null default 0
);

-- Delivery state, kept apart so the outbox stays append-only.
create table sync.outbox_delivery (
  event_id uuid primary key references sync.outbox (event_id),
  attempts integer not null default 0,
  last_attempt_at timestamptz,
  acked_at timestamptz,
  result text check (result in ('applied', 'duplicate', 'deferred', 'rejected')),
  error text
);

-- Cloud: each site event applied once (the event id is the key).
create table sync.inbox (
  event_id uuid primary key,
  site_id uuid not null references public.sites (id),
  seq bigint not null,
  aggregate_type text not null,
  aggregate_id uuid not null,
  aggregate_version integer not null,
  event_type text not null,
  received_at timestamptz not null default now(),
  applied_at timestamptz,
  result text not null check (result in ('applied', 'duplicate', 'deferred', 'rejected')),
  flags text[] not null default '{}'
);
create index inbox_site_seq_idx on sync.inbox (site_id, seq);

-- Cloud → site: cloud-owned changes a site needs, numbered per site.
create table sync.change_log (
  site_id uuid not null references public.sites (id),
  seq bigint not null,
  entity text not null,
  entity_id uuid not null,
  version bigint not null,
  op text not null check (op in ('upsert', 'delete')),
  payload jsonb,
  created_at timestamptz not null default now(),
  primary key (site_id, seq)
);

-- Site: how far it has applied the cloud's change log (stored with what it applied).
create table sync.cursor (
  source text primary key default 'cloud',
  last_seq bigint not null default 0,
  updated_at timestamptz not null default now()
);

-- A non-owner never writes another owner's row; it asks (OFFLINE_FIRST §5.5).
create table sync.requests (
  id uuid primary key default public.uuid_v7(),
  target_site_id uuid references public.sites (id),  -- null = the cloud
  aggregate_type text not null,
  aggregate_id uuid not null,
  kind text not null,
  payload jsonb not null default '{}',
  requested_by jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'applied', 'refused')),
  outcome jsonb,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  owner_site_id uuid references public.sites (id) default private.deployment_site_id(),
  origin public.record_origin not null default private.deployment_origin()
);
create index requests_target_idx on sync.requests (target_site_id, status);

-- Rejected or long-deferred events: visible, never discarded (OFFLINE_FIRST §8.6).
create table sync.failures (
  id uuid primary key default public.uuid_v7(),
  event_id uuid not null,
  site_id uuid references public.sites (id),
  direction text not null check (direction in ('upload', 'download')),
  reason text not null,
  payload jsonb,
  attempts integer not null default 1,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolution text check (resolution in ('replayed', 'voided')),
  resolved_by_staff_id uuid references public.staff_members (id),
  note text
);
create index failures_open_idx on sync.failures (first_seen_at) where resolved_at is null;

-- One row per ingest or apply (OFFLINE_FIRST §8.8).
create table sync.audit (
  id uuid primary key default public.uuid_v7(),
  event_id uuid not null,
  site_id uuid references public.sites (id),
  direction text not null check (direction in ('upload', 'download')),
  result text not null,
  flags text[] not null default '{}',
  duration_ms integer,
  at timestamptz not null default now()
);

do $$
declare
  t text;
begin
  foreach t in array array['outbox', 'site_sequences', 'outbox_delivery', 'inbox', 'change_log', 'cursor',
                           'requests', 'failures', 'audit', 'ownership_rules'] loop
    execute format('alter table sync.%I enable row level security', t);
    execute format('revoke all on sync.%I from public, anon, authenticated', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Restated: the order core reads the new numbering and the new 86 switch
-- ---------------------------------------------------------------------------

-- api.place_order: as in 0044, except the id (UUIDv7) and the number (next_daily_number).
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
  v_order_id uuid := public.uuid_v7();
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

  -- Number (ADR-025, ADR-076): per location and local business date, in this
  -- deployment's range (cloud 5001–8999, site 1001–4999).
  v_business_date := (now() at time zone v_location.timezone)::date;
  v_number := private.next_daily_number(v_location.id, v_business_date);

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

-- private.resolve_cart: as in 0041, except availability (private.offering_available).
CREATE OR REPLACE FUNCTION private.resolve_cart(p jsonb, p_ctx jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_channel text := p_ctx ->> 'channel';
  v_online boolean := (p_ctx ->> 'channel') = 'online';
  v_location_id uuid := (p_ctx ->> 'location_id')::uuid;
  v_customer_id uuid := (p_ctx ->> 'customer_id')::uuid;
  v_confirm boolean := coalesce(private.jbool(p, 'confirm_after_cutoff'), false);
  v_groups jsonb := private.jarray(p, 'groups', 10);
  v_lines jsonb := private.jarray(p, 'lines', 100);
  v_out_groups jsonb := '[]'::jsonb;
  v_out_lines jsonb := '[]'::jsonb;
  v_overrides jsonb := '[]'::jsonb;
  v_group jsonb;
  v_line jsonb;
  v_index integer := 0;
  v_division_id uuid;
  v_method text;
  v_scheduled timestamptz;
  v_address jsonb;
  v_address_id uuid;
  v_delivery_fee bigint;
  v_dl public.division_locations;
  v_short char(1);
  v_open boolean;
  v_offering public.division_offerings;
  v_ol public.offering_locations;
  v_variant public.product_variants;
  v_product public.products;
  v_price public.offering_prices;
  v_kos public.kitchen_offering_settings;
  v_tax_code text;
  v_rate integer;
  v_station uuid;
  v_qty numeric;
  v_options jsonb;
  v_option_id uuid;
  v_mods jsonb;
  v_mod record;
  v_mod_total bigint;
  v_group_index integer;
  v_group_dl uuid;
begin
  if jsonb_array_length(v_groups) = 0 or jsonb_array_length(v_lines) = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: an order needs at least one group and one line' using errcode = 'P0001';
  end if;

  -- Groups: one per division, each at that division's outlet at the order's location.
  for v_group in select value from jsonb_array_elements(v_groups) loop
    v_index := v_index + 1;
    perform private.assert_keys(v_group, array['division_id', 'method', 'scheduled_for', 'delivery_address_id'],
                                'a group');
    v_division_id := private.juuid(v_group, 'division_id');
    v_method := private.jtext(v_group, 'method', 30);
    v_scheduled := private.jtimestamp(v_group, 'scheduled_for');
    v_address_id := private.juuid(v_group, 'delivery_address_id');

    if v_division_id is null then
      raise exception 'MAKOLA_INVALID_INPUT: every group needs a division_id' using errcode = 'P0001';
    end if;
    if v_out_groups @> jsonb_build_array(jsonb_build_object('division_id', v_division_id)) then
      raise exception 'MAKOLA_INVALID_INPUT: one group per division' using errcode = 'P0001';
    end if;
    if v_method is null or not v_method = any (enum_range(null::public.fulfillment_method)::text[]) then
      raise exception 'MAKOLA_INVALID_INPUT: unknown fulfillment method' using errcode = 'P0001';
    end if;

    select dl.* into v_dl
    from public.division_locations dl
    join public.divisions d on d.id = dl.division_id and d.is_active
    where dl.division_id = v_division_id and dl.location_id = v_location_id and dl.is_active
      and ((v_online and dl.online_ordering_enabled) or (not v_online and dl.pos_enabled));
    if v_dl.id is null then
      raise exception 'MAKOLA_ITEM_UNAVAILABLE: this division does not take % orders here', v_channel
        using errcode = 'P0001';
    end if;
    select short_label into v_short from public.divisions where id = v_division_id;

    if not v_online and not private.has_permission('pos.order.create', v_dl.id) then
      raise exception 'MAKOLA_FORBIDDEN: you cannot take orders for this outlet' using errcode = 'P0001';
    end if;

    -- Method
    if v_online then
      if not ((v_method = 'pickup' and v_dl.pickup_enabled) or (v_method = 'delivery' and v_dl.delivery_enabled)) then
        raise exception 'MAKOLA_INVALID_INPUT: % is not offered here', v_method using errcode = 'P0001';
      end if;
    elsif not v_method::public.fulfillment_method = any (v_dl.allowed_pos_methods)
          or (v_channel = 'phone' and v_method = 'counter_handover') then
      raise exception 'MAKOLA_INVALID_INPUT: % is not offered here', v_method using errcode = 'P0001';
    end if;

    -- Delivery address: one of the order's customer's own saved addresses.
    v_address := null;
    if v_method = 'delivery' then
      select jsonb_strip_nulls(jsonb_build_object(
               'line1', a.line1, 'line2', a.line2, 'city', a.city, 'region', a.region,
               'postal_code', a.postal_code, 'country', a.country, 'instructions', a.delivery_instructions))
      into v_address
      from public.customer_addresses a
      where a.id = v_address_id and a.customer_id = v_customer_id and a.archived_at is null;
      if v_address is null then
        raise exception 'MAKOLA_INVALID_INPUT: delivery needs one of the customer''s saved addresses'
          using errcode = 'P0001';
      end if;
      -- The fee by straight-line distance (ADR-070); outside the last tier, no delivery.
      select (private.delivery_quote(v_dl.id, a.latitude, a.longitude) ->> 'fee_cents')::bigint
      into v_delivery_fee
      from public.customer_addresses a where a.id = v_address_id;
    elsif v_address_id is not null then
      raise exception 'MAKOLA_INVALID_INPUT: only delivery groups take an address' using errcode = 'P0001';
    end if;

    -- Hours, pause and cutoff
    if v_scheduled is not null then
      if v_method = 'counter_handover' then
        raise exception 'MAKOLA_INVALID_INPUT: a counter handover cannot be scheduled' using errcode = 'P0001';
      end if;
      if v_scheduled < now() or v_scheduled > now() + interval '14 days' then
        raise exception 'MAKOLA_INVALID_INPUT: scheduled_for must be within the next 14 days' using errcode = 'P0001';
      end if;
      if not private.outlet_is_open(v_dl.id, v_scheduled) then
        raise exception 'MAKOLA_OUTLET_CLOSED: the outlet is closed at the scheduled time' using errcode = 'P0001';
      end if;
    end if;
    if v_online and v_dl.ordering_paused_until > now() then
      raise exception 'MAKOLA_OUTLET_CLOSED: ordering is paused' using errcode = 'P0001';
    end if;
    if v_scheduled is null then
      v_open := private.outlet_is_open(v_dl.id, now())
                and private.outlet_is_open(v_dl.id, now() + make_interval(mins => v_dl.last_order_cutoff_minutes));
      if not v_open then
        if v_online then
          raise exception 'MAKOLA_OUTLET_CLOSED: the outlet is not taking orders now' using errcode = 'P0001';
        elsif v_confirm and (private.has_permission('pos.order.override_cutoff', v_dl.id)
                             or coalesce(p_ctx -> 'approved_overrides', '[]'::jsonb)
                                @> jsonb_build_array(jsonb_build_object('division_location_id', v_dl.id))) then
          v_overrides := v_overrides || to_jsonb(v_dl.id);
        else
          raise exception 'MAKOLA_OUTLET_CLOSED: the outlet is past its cutoff; a manager can approve an override'
            using errcode = 'P0001';
        end if;
      end if;
    end if;

    v_out_groups := v_out_groups || jsonb_build_array(jsonb_build_object(
      'index', v_index,
      'division_id', v_division_id,
      'division_location_id', v_dl.id,
      'short_label', v_short,
      'method', v_method,
      'scheduled_for', v_scheduled,
      'delivery_address', v_address,
      'prep_minutes_max', v_dl.prep_minutes_max,
      'auto_accept', case when v_online then v_dl.auto_accept_online else v_dl.auto_accept_pos end,
      'allow_guest_checkout', v_dl.allow_guest_checkout,
      'delivery_fee_cents', case when v_method = 'delivery' then v_delivery_fee else v_dl.delivery_fee_cents end,
      'delivery_fee_taxable', v_dl.delivery_fee_taxable,
      'delivery_minimum_cents', v_dl.delivery_minimum_cents,
      'free_delivery_threshold_cents', v_dl.free_delivery_threshold_cents
    ));
  end loop;

  -- Lines
  v_index := 0;
  for v_line in select value from jsonb_array_elements(v_lines) loop
    v_index := v_index + 1;
    perform private.assert_keys(v_line,
      array['division_id', 'offering_id', 'variant_id', 'quantity', 'modifier_option_ids', 'notes'], 'a line');
    v_division_id := private.juuid(v_line, 'division_id');

    select (g ->> 'index')::integer, (g ->> 'division_location_id')::uuid into v_group_index, v_group_dl
    from jsonb_array_elements(v_out_groups) g where (g ->> 'division_id')::uuid = v_division_id;
    if v_group_index is null then
      raise exception 'MAKOLA_INVALID_INPUT: line % has no group for its division', v_index using errcode = 'P0001';
    end if;

    select * into v_offering from public.division_offerings
    where id = private.juuid(v_line, 'offering_id') and division_id = v_division_id;
    select * into v_variant from public.product_variants
    where id = private.juuid(v_line, 'variant_id') and product_id = v_offering.product_id and archived_at is null;
    select * into v_product from public.products where id = v_offering.product_id and archived_at is null;
    select * into v_ol from public.offering_locations
    where offering_id = v_offering.id and division_location_id = v_group_dl and is_listed;

    if v_offering.id is null or v_variant.id is null or v_product.id is null or v_ol.offering_id is null
       or v_offering.status <> 'active'
       or (v_online and not v_offering.available_online) or (not v_online and not v_offering.available_pos) then
      raise exception 'MAKOLA_ITEM_UNAVAILABLE: line % is not sold here', v_index using errcode = 'P0001';
    end if;
    if not private.offering_available(v_offering.id, v_group_dl, v_variant.id) then
      raise exception 'MAKOLA_ITEM_UNAVAILABLE: line % is unavailable', v_index using errcode = 'P0001';
    end if;

    v_price := private.current_price(v_offering.id, v_variant.id, v_location_id);
    if v_price.id is null then
      raise exception 'MAKOLA_PRICE_MISSING: line % has no current price', v_index using errcode = 'P0001';
    end if;

    v_qty := private.jquantity(v_line, 'quantity');
    perform private.check_quantity(v_variant.id, v_qty);
    if v_variant.unit_of_measure = 'each' and v_qty > 99 then
      raise exception 'MAKOLA_INVALID_INPUT: line % allows at most 99', v_index using errcode = 'P0001';
    end if;
    if v_variant.sold_by <> 'unit' and v_online then
      raise exception 'MAKOLA_ITEM_UNAVAILABLE: weighed items are sold at the counter only' using errcode = 'P0001';
    end if;

    -- Modifiers: options of groups attached to the offering, available, within min/max.
    v_options := coalesce(v_line -> 'modifier_option_ids', '[]');
    if jsonb_typeof(v_options) <> 'array' or jsonb_array_length(v_options) > 20 then
      raise exception 'MAKOLA_INVALID_INPUT: modifier_option_ids must be a list' using errcode = 'P0001';
    end if;
    v_mods := '[]'::jsonb;
    v_mod_total := 0;
    for v_n in 0 .. jsonb_array_length(v_options) - 1 loop
      v_option_id := private.juuid(jsonb_build_object('id', v_options -> v_n), 'id');
      if v_mods @> jsonb_build_array(jsonb_build_object('option_id', v_option_id)) then
        raise exception 'MAKOLA_INVALID_INPUT: a modifier option is repeated' using errcode = 'P0001';
      end if;
      select mo.id, mo.name, mo.kitchen_name, mo.price_delta_cents, mo.is_available, mg.id as group_id,
             mg.name as group_name
      into v_mod
      from public.modifier_options mo
      join public.modifier_groups mg on mg.id = mo.group_id and mg.archived_at is null
      join public.offering_modifier_groups omg on omg.group_id = mg.id and omg.offering_id = v_offering.id
      where mo.id = v_option_id and mo.archived_at is null;
      if v_mod.id is null then
        raise exception 'MAKOLA_INVALID_INPUT: line % has a modifier that is not offered', v_index
          using errcode = 'P0001';
      end if;
      if not v_mod.is_available then
        raise exception 'MAKOLA_ITEM_UNAVAILABLE: line % has an unavailable modifier', v_index using errcode = 'P0001';
      end if;
      v_mod_total := v_mod_total + v_mod.price_delta_cents;
      v_mods := v_mods || jsonb_build_array(jsonb_build_object(
        'option_id', v_mod.id, 'group_id', v_mod.group_id, 'group_name', v_mod.group_name,
        'option_name', v_mod.name, 'kitchen_name', v_mod.kitchen_name, 'price_delta_cents', v_mod.price_delta_cents));
    end loop;
    if exists (
      select 1
      from public.offering_modifier_groups omg
      join public.modifier_groups mg on mg.id = omg.group_id and mg.archived_at is null
      left join lateral (
        select count(*) n from jsonb_array_elements(v_mods) m where (m ->> 'group_id')::uuid = mg.id
      ) c on true
      where omg.offering_id = v_offering.id
        and c.n not between coalesce(omg.min_override, mg.min_select) and coalesce(omg.max_override, mg.max_select)
    ) then
      raise exception 'MAKOLA_INVALID_INPUT: line % has the wrong number of modifier choices', v_index
        using errcode = 'P0001';
    end if;
    if v_price.price_cents + v_mod_total < 0 then
      raise exception 'MAKOLA_INVALID_INPUT: line % would cost less than nothing', v_index using errcode = 'P0001';
    end if;

    -- Tax, preparation and station
    select tc.code, tr.rate_bps into v_tax_code, v_rate
    from public.tax_categories tc
    left join public.tax_rates tr
      on tr.tax_category_id = tc.id and tr.location_id = v_location_id and tr.effective @> now()
    where tc.id = v_offering.tax_category_id;
    if v_rate is null then
      raise exception 'MAKOLA_PRICE_MISSING: no tax rate for % here', v_tax_code using errcode = 'P0001';
    end if;

    select * into v_kos from public.kitchen_offering_settings where offering_id = v_offering.id;
    v_station := null;
    if v_kos.offering_id is not null then
      select ps.id into v_station from public.prep_stations ps
      where ps.division_location_id = v_group_dl and ps.is_active
        and (ps.code = v_kos.prep_station_code or ps.is_default)
      order by (ps.code = v_kos.prep_station_code) desc limit 1;
    end if;

    v_out_lines := v_out_lines || jsonb_build_array(jsonb_build_object(
      'index', v_index,
      'group_index', v_group_index,
      'division_id', v_division_id,
      'division_location_id', v_group_dl,
      'product_id', v_product.id,
      'variant_id', v_variant.id,
      'offering_id', v_offering.id,
      'offering_price_id', v_price.id,
      'product_name', coalesce(v_offering.display_name, v_product.name),
      'variant_name', v_variant.name,
      'kitchen_name', v_kos.kitchen_name,
      'sold_by', v_variant.sold_by,
      'unit_of_measure', v_variant.unit_of_measure,
      'quantity', v_qty,
      'unit_price_cents', v_price.price_cents,
      'compare_at_cents', v_price.compare_at_cents,
      'modifiers_unit_cents', v_mod_total,
      'tax_category_code', v_tax_code,
      'tax_rate_bps', v_rate,
      'requires_preparation', coalesce(v_kos.requires_preparation, false),
      'prep_station_id', v_station,
      'inventory_mode', v_offering.inventory_mode,
      'inventory_location_id', v_ol.inventory_location_id,
      'notes', private.jtext(v_line, 'notes', 240),
      'modifiers', v_mods
    ));
  end loop;

  if exists (
    select 1 from jsonb_array_elements(v_out_groups) g
    where not v_out_lines @> jsonb_build_array(jsonb_build_object('group_index', (g ->> 'index')::integer))
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: every group needs at least one line' using errcode = 'P0001';
  end if;

  return jsonb_build_object('groups', v_out_groups, 'lines', v_out_lines, 'cutoff_overrides', v_overrides);
end;
$function$;

-- ---------------------------------------------------------------------------
-- 9. The old 86 columns go, and the guards are attached
-- ---------------------------------------------------------------------------

alter table public.offering_locations drop column is_available, drop column unavailable_until;
-- Its outlet index included is_available and went with it; the foreign key still needs one.
create index offering_locations_outlet_idx on public.offering_locations (division_location_id, is_listed);

do $$
declare
  r record;
begin
  for r in select table_name, rule from sync.ownership_rules order by table_name loop
    if r.rule = 'site' then
      execute format('create trigger %I before insert or update or delete on public.%I
                        for each row execute function private.assert_owner()', r.table_name || '_owner', r.table_name);
    elsif r.rule in ('cloud', 'cloud_only') then
      execute format('create trigger %I before insert or update or delete on public.%I
                        for each statement execute function private.assert_cloud_owner()',
                     r.table_name || '_cloud_owner', r.table_name);
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function
  private.deployment_site_id(), private.deployment_origin(), private.sync_applying(),
  private.assert_owner(), private.assert_cloud_owner(),
  private.offering_available(uuid, uuid, uuid),
  private.daily_number(public.record_origin, integer), private.next_daily_number(uuid, date)
from public, anon, authenticated;
