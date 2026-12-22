-- 0002 business structure (DATABASE_DESIGN §3, ADR-024, ADR-033, ADR-037)
-- Locations, divisions, outlets (division_locations), hours, prep stations, platform settings.

create type public.fulfillment_method as enum ('pickup', 'delivery', 'counter_handover');

-- ---------------------------------------------------------------------------
-- locations: a physical site
-- ---------------------------------------------------------------------------
create table public.locations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(code) <= 40),
  name text not null check (char_length(name) between 1 and 120),
  address_line1 text not null check (char_length(address_line1) between 1 and 120),
  address_line2 text check (char_length(address_line2) <= 120),
  city text not null check (char_length(city) between 1 and 80),
  region text not null check (char_length(region) between 1 and 80),
  postal_code text not null check (char_length(postal_code) between 1 and 20),
  country char(2) not null default 'US' check (country ~ '^[A-Z]{2}$'),
  timezone text not null,
  phone_e164 text check (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  order_prefix text not null unique check (order_prefix ~ '^[A-Z]{2,4}$'),
  first_daily_number integer not null default 1001 check (first_daily_number between 1 and 99999),
  require_registered_pos_terminal boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A CHECK cannot query pg_timezone_names, so a trigger validates the zone.
create function private.validate_timezone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'MAKOLA_INVALID_INPUT: unknown time zone %', new.timezone using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger locations_validate_timezone
  before insert or update of timezone on public.locations
  for each row execute function private.validate_timezone();

create trigger locations_touch before update on public.locations
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- divisions: data, not a code enum
-- ---------------------------------------------------------------------------
create table public.divisions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z][a-z0-9_]*$' and char_length(code) <= 30),
  name text not null check (char_length(name) between 1 and 120),
  short_label char(1) not null unique check (short_label ~ '^[A-Z]$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on column public.divisions.is_active is
  'Operating: the division may sell on any channel enabled for its outlets (ADR-033). Not "storefront live".';

create trigger divisions_touch before update on public.divisions
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- division_locations: a division operating at a location (an "outlet")
-- Typed settings only, no jsonb bag.
-- ---------------------------------------------------------------------------
create table public.division_locations (
  id uuid primary key default gen_random_uuid(),
  division_id uuid not null references public.divisions (id),
  location_id uuid not null references public.locations (id),
  is_active boolean not null default true,
  online_ordering_enabled boolean not null default false,
  pos_enabled boolean not null default false,
  allow_guest_checkout boolean not null default true,
  ordering_paused_until timestamptz,
  last_order_cutoff_minutes integer not null default 15 check (last_order_cutoff_minutes between 0 and 240),
  pickup_enabled boolean not null default true,
  delivery_enabled boolean not null default false,
  delivery_fee_cents bigint not null default 0 check (delivery_fee_cents between 0 and 100000),
  delivery_fee_taxable boolean not null default false,
  delivery_minimum_cents bigint not null default 0 check (delivery_minimum_cents between 0 and 10000000),
  free_delivery_threshold_cents bigint check (free_delivery_threshold_cents between 0 and 10000000),
  currency char(3) not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  prep_minutes_min integer not null default 15 check (prep_minutes_min between 0 and 1440),
  prep_minutes_max integer not null default 30 check (prep_minutes_max between 0 and 1440),
  auto_accept_online boolean not null default false,
  auto_accept_pos boolean not null default true,
  require_payment_before_handover boolean not null default true,
  customer_cancel_window_minutes integer not null default 5 check (customer_cancel_window_minutes between 0 and 120),
  allowed_pos_methods public.fulfillment_method[] not null default '{pickup}'
    check (cardinality(allowed_pos_methods) between 1 and 3 and array_position(allowed_pos_methods, null) is null),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (division_id, location_id),
  check (prep_minutes_min <= prep_minutes_max)
);

create index division_locations_location_idx on public.division_locations (location_id);

create trigger division_locations_touch before update on public.division_locations
  for each row execute function private.touch_updated_at();

-- Outlets are never re-pointed at another division or location once created.
create trigger division_locations_protect before update on public.division_locations
  for each row execute function private.protect_columns('division_id', 'location_id');

-- ---------------------------------------------------------------------------
-- Opening hours (evaluated in the location's time zone)
-- ---------------------------------------------------------------------------
-- Overlap checks compare shifts as timestamp ranges on a fixed date
-- ('24:00' becomes midnight of the next day), using the built-in tsrange.

create table public.division_location_hours (
  id uuid primary key default gen_random_uuid(),
  division_location_id uuid not null references public.division_locations (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),  -- 0 = Sunday, as extract(dow)
  opens_at time not null,
  closes_at time not null,                                    -- '24:00' closes at midnight
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (opens_at < closes_at),
  exclude using gist (
    division_location_id with =,
    weekday with =,
    tsrange(date '2000-01-01' + opens_at, date '2000-01-01' + closes_at) with &&
  )
);

comment on table public.division_location_hours is
  'Weekly hours. Several rows per day allow split shifts; a shift past midnight is two rows.';

create trigger division_location_hours_touch before update on public.division_location_hours
  for each row execute function private.touch_updated_at();

create table public.division_location_special_hours (
  id uuid primary key default gen_random_uuid(),
  division_location_id uuid not null references public.division_locations (id) on delete cascade,
  date date not null,
  is_closed boolean not null default false,
  opens_at time,
  closes_at time,
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (is_closed and opens_at is null and closes_at is null)
    or (not is_closed and opens_at is not null and closes_at is not null and opens_at < closes_at)
  ),
  exclude using gist (
    division_location_id with =,
    date with =,
    tsrange(date '2000-01-01' + coalesce(opens_at, '00:00'), date '2000-01-01' + coalesce(closes_at, '24:00')) with &&
  )
);

create trigger division_location_special_hours_touch before update on public.division_location_special_hours
  for each row execute function private.touch_updated_at();

-- Is the outlet open at the given instant? Special hours for the local date
-- replace the weekly hours for that date entirely.
create function private.outlet_is_open(p_division_location_id uuid, p_at timestamptz default now())
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_local timestamp;
  v_date date;
  v_time time;
begin
  select p_at at time zone l.timezone into v_local
  from public.division_locations dl
  join public.locations l on l.id = dl.location_id
  where dl.id = p_division_location_id;

  if v_local is null then
    return false;
  end if;

  v_date := v_local::date;
  v_time := v_local::time;

  if exists (select 1 from public.division_location_special_hours s
             where s.division_location_id = p_division_location_id and s.date = v_date) then
    return exists (
      select 1 from public.division_location_special_hours s
      where s.division_location_id = p_division_location_id and s.date = v_date
        and not s.is_closed and v_time >= s.opens_at and v_time < s.closes_at
    ) and not exists (
      select 1 from public.division_location_special_hours s
      where s.division_location_id = p_division_location_id and s.date = v_date and s.is_closed
    );
  end if;

  return exists (
    select 1 from public.division_location_hours h
    where h.division_location_id = p_division_location_id
      and h.weekday = extract(dow from v_date)
      and v_time >= h.opens_at and v_time < h.closes_at
  );
end;
$$;

revoke all on function private.outlet_is_open(uuid, timestamptz) from public;

-- ---------------------------------------------------------------------------
-- prep_stations: exactly one default per Kitchen outlet
-- ---------------------------------------------------------------------------
create table public.prep_stations (
  id uuid primary key default gen_random_uuid(),
  division_location_id uuid not null references public.division_locations (id),
  code text not null check (code ~ '^[a-z][a-z0-9_]*$' and char_length(code) <= 30),
  name text not null check (char_length(name) between 1 and 60),
  is_default boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (division_location_id, code),
  check (not is_default or is_active)
);

create unique index prep_stations_one_default_idx
  on public.prep_stations (division_location_id) where is_default;

create trigger prep_stations_touch before update on public.prep_stations
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- platform_settings: one row (the platform serves one business, ADR-037)
-- ---------------------------------------------------------------------------
create table public.platform_settings (
  id boolean primary key default true check (id),
  brand_name text not null check (char_length(brand_name) between 1 and 80),
  support_email extensions.citext check (support_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger platform_settings_touch before update on public.platform_settings
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- RLS and grants. Business structure is public information; writes go through
-- api.* functions (M3.1). Policies that depend on staff permissions
-- (prep_stations, staff-only outlet columns) are added in 0003.
-- ---------------------------------------------------------------------------
alter table public.locations enable row level security;
alter table public.divisions enable row level security;
alter table public.division_locations enable row level security;
alter table public.division_location_hours enable row level security;
alter table public.division_location_special_hours enable row level security;
alter table public.prep_stations enable row level security;
alter table public.platform_settings enable row level security;

create policy locations_read on public.locations for select to anon, authenticated using (true);
create policy divisions_read on public.divisions for select to anon, authenticated using (true);
create policy division_locations_read on public.division_locations for select to anon, authenticated using (true);
create policy hours_read on public.division_location_hours for select to anon, authenticated using (true);
create policy special_hours_read on public.division_location_special_hours for select to anon, authenticated using (true);
create policy platform_settings_read on public.platform_settings for select to anon, authenticated using (true);

grant select on public.locations, public.divisions, public.division_location_hours,
  public.division_location_special_hours, public.platform_settings to anon, authenticated;

-- Outlets: customer-facing columns only. Internal workflow settings
-- (auto-accept, payment-before-handover) are read by staff through api functions.
grant select (
  id, division_id, location_id, is_active, online_ordering_enabled, pos_enabled,
  allow_guest_checkout, ordering_paused_until, last_order_cutoff_minutes,
  pickup_enabled, delivery_enabled, delivery_fee_cents, delivery_minimum_cents,
  free_delivery_threshold_cents, currency, prep_minutes_min, prep_minutes_max,
  customer_cancel_window_minutes, allowed_pos_methods
) on public.division_locations to anon, authenticated;
