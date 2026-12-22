-- 0004 catalogue (DATABASE_DESIGN §4, §5, §10; ADR-005, ADR-024, ADR-035)
-- Products are global identity only: no price, availability, stock, tax or category
-- column. Divisions sell products through offerings, listed per outlet, priced per
-- variant with an optional location override. Writes go through api.* functions.

-- ---------------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------------
create type public.product_kind as enum
  ('prepared_food', 'packaged_good', 'fresh_produce', 'beverage', 'household', 'other');
create type public.sold_by as enum ('unit', 'weight', 'volume');
create type public.uom as enum ('each', 'lb', 'kg', 'oz', 'g', 'l', 'ml');
create type public.offering_status as enum ('draft', 'active', 'hidden', 'archived');
create type public.inventory_mode as enum ('untracked', 'tracked', 'tracked_allow_negative');
create type public.modifier_selection as enum ('single', 'multiple');

-- ---------------------------------------------------------------------------
-- Payload helpers for api.* functions: typed reads that raise MAKOLA_INVALID_INPUT
-- ---------------------------------------------------------------------------
create function private.jtext(p jsonb, k text, max_len integer default 2000)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text;
begin
  case coalesce(jsonb_typeof(p -> k), 'null')
    when 'string' then v := btrim(p ->> k);
    when 'null' then return null;
    else raise exception 'MAKOLA_INVALID_INPUT: % must be a string', k using errcode = 'P0001';
  end case;
  if char_length(v) > max_len then
    raise exception 'MAKOLA_INVALID_INPUT: % is longer than % characters', k, max_len using errcode = 'P0001';
  end if;
  return nullif(v, '');
end;
$$;

create function private.jbool(p jsonb, k text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  case coalesce(jsonb_typeof(p -> k), 'null')
    when 'boolean' then return (p ->> k)::boolean;
    when 'null' then return null;
    else raise exception 'MAKOLA_INVALID_INPUT: % must be true or false', k using errcode = 'P0001';
  end case;
end;
$$;

create function private.jint(p jsonb, k text)
returns bigint
language plpgsql
immutable
set search_path = ''
as $$
begin
  case coalesce(jsonb_typeof(p -> k), 'null')
    when 'number' then
      if (p ->> k)::numeric <> trunc((p ->> k)::numeric) or abs((p ->> k)::numeric) > 9e15 then
        raise exception 'MAKOLA_INVALID_INPUT: % must be a whole number', k using errcode = 'P0001';
      end if;
      return (p ->> k)::bigint;
    when 'null' then return null;
    else raise exception 'MAKOLA_INVALID_INPUT: % must be a whole number', k using errcode = 'P0001';
  end case;
end;
$$;

create function private.jnum(p jsonb, k text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
begin
  case coalesce(jsonb_typeof(p -> k), 'null')
    when 'number' then return (p ->> k)::numeric;
    when 'null' then return null;
    else raise exception 'MAKOLA_INVALID_INPUT: % must be a number', k using errcode = 'P0001';
  end case;
end;
$$;

create function private.juuid(p jsonb, k text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  case coalesce(jsonb_typeof(p -> k), 'null')
    when 'string' then
      if p ->> k !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'MAKOLA_INVALID_INPUT: % must be an id', k using errcode = 'P0001';
      end if;
      return (p ->> k)::uuid;
    when 'null' then return null;
    else raise exception 'MAKOLA_INVALID_INPUT: % must be an id', k using errcode = 'P0001';
  end case;
end;
$$;

create function private.jarray(p jsonb, k text, max_items integer default 200)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
begin
  case coalesce(jsonb_typeof(p -> k), 'null')
    when 'array' then
      if jsonb_array_length(p -> k) > max_items then
        raise exception 'MAKOLA_INVALID_INPUT: % has more than % items', k, max_items using errcode = 'P0001';
      end if;
      return p -> k;
    when 'null' then return '[]'::jsonb;
    else raise exception 'MAKOLA_INVALID_INPUT: % must be a list', k using errcode = 'P0001';
  end case;
end;
$$;

create function private.slugify(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(nullif(btrim(regexp_replace(lower(coalesce(p_text, '')), '[^a-z0-9]+', '-', 'g'), '-'), ''), 80);
$$;

-- The caller's staff_members.id, or null.
create function private.my_staff_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select sm.id from public.staff_members sm
  where sm.auth_user_id = (select auth.uid()) and private.is_staff_jwt();
$$;

-- ---------------------------------------------------------------------------
-- Division-level permission helpers
-- ---------------------------------------------------------------------------

-- Divisions in which the caller holds the permission at one or more outlets (reads).
create function private.my_divisions(p_permission text)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct g.division_id), '{}')
  from private.my_grants() g
  where g.permission_key = p_permission;
$$;

-- Division-wide writes (an offering, a division default price) affect every outlet of
-- the division, so they need the permission at every active outlet of it.
create function private.has_division_permission(p_permission text, p_division_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select array_agg(dl.id) from public.division_locations dl
     where dl.division_id = p_division_id and dl.is_active)
    <@ private.my_outlets(p_permission),
    false);
$$;

-- ---------------------------------------------------------------------------
-- Taxes (rates are placeholders until the accountant confirms them, Q-04)
-- ---------------------------------------------------------------------------
create table public.tax_categories (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z][a-z0-9_]*$' and char_length(code) <= 40),
  name text not null check (char_length(name) between 1 and 80),
  description text check (char_length(description) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger tax_categories_touch before update on public.tax_categories
  for each row execute function private.touch_updated_at();

insert into public.tax_categories (code, name, description) values
  ('prepared_food', 'Prepared food', 'Meals and food prepared for immediate consumption'),
  ('grocery_exempt', 'Grocery (exempt)', 'Unprepared food for home consumption'),
  ('general_merchandise', 'General merchandise', 'Household and other taxable goods'),
  ('non_taxable', 'Non-taxable', 'Items never taxed');

create table public.tax_rates (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations (id),
  tax_category_id uuid not null references public.tax_categories (id),
  rate_bps integer not null check (rate_bps between 0 and 10000),
  effective tstzrange not null check (not isempty(effective) and lower(effective) is not null),
  is_confirmed boolean not null default false,
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  exclude using gist (location_id with =, tax_category_id with =, effective with &&)
);

comment on column public.tax_rates.is_confirmed is
  'False until the accountant confirms the rate (Q-04). Settings shows unconfirmed rates; launch gate G-TAX.';

create index tax_rates_category_idx on public.tax_rates (tax_category_id);

-- ---------------------------------------------------------------------------
-- products: global identity only (ADR-005)
-- ---------------------------------------------------------------------------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 90),
  name text not null check (char_length(name) between 1 and 120),
  description text check (char_length(description) <= 2000),
  kind public.product_kind not null default 'other',
  brand text check (char_length(brand) <= 80),
  created_by_division_id uuid references public.divisions (id),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index products_created_by_division_idx on public.products (created_by_division_id);
create index products_search_idx on public.products
  using gin (to_tsvector('simple'::regconfig, name || ' ' || coalesce(brand, '')));

create trigger products_touch before update on public.products
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- product_variants (ADR-035: decimal quantities and units of measure)
-- ---------------------------------------------------------------------------
create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  sku text unique check (char_length(sku) between 1 and 64),
  barcode text check (barcode ~ '^[0-9]{8,14}$'),
  sold_by public.sold_by not null default 'unit',
  unit_of_measure public.uom not null default 'each',
  quantity_step numeric(12, 3) not null default 1 check (quantity_step > 0 and quantity_step <= 1000),
  is_default boolean not null default false,
  sort_order integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (sold_by = 'unit' and unit_of_measure = 'each' and quantity_step = trunc(quantity_step))
    or (sold_by = 'weight' and unit_of_measure in ('lb', 'kg', 'oz', 'g'))
    or (sold_by = 'volume' and unit_of_measure in ('l', 'ml'))
  )
);

comment on column public.product_variants.quantity_step is
  'Smallest quantity sold. Whole numbers for each; e.g. 0.01 for weight. Prices of weighted variants are per unit of measure.';

create index product_variants_product_idx on public.product_variants (product_id);
create unique index product_variants_barcode_idx on public.product_variants (barcode) where barcode is not null;
create unique index product_variants_name_idx on public.product_variants (product_id, lower(name))
  where archived_at is null;

create trigger product_variants_touch before update on public.product_variants
  for each row execute function private.touch_updated_at();
create trigger product_variants_protect before update on public.product_variants
  for each row execute function private.protect_columns('product_id');

-- At commit: every product has at least one live variant and exactly one live default.
create function private.check_product_variants()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_product uuid;
  v_live integer;
  v_defaults integer;
begin
  -- IF, not CASE: a CASE expression would be planned against both record shapes.
  if tg_table_name = 'products' then
    v_product := new.id;
  elsif tg_op = 'DELETE' then
    v_product := old.product_id;
  else
    v_product := new.product_id;
  end if;
  if not exists (select 1 from public.products where id = v_product) then
    return null;  -- the product itself was deleted (cascade)
  end if;
  select count(*), count(*) filter (where is_default)
    into v_live, v_defaults
  from public.product_variants
  where product_id = v_product and archived_at is null;

  if v_live = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: a product needs at least one variant' using errcode = 'P0001';
  end if;
  if v_defaults <> 1 then
    raise exception 'MAKOLA_INVALID_INPUT: a product needs exactly one default variant' using errcode = 'P0001';
  end if;
  return null;
end;
$$;

create constraint trigger products_check_variants
  after insert on public.products
  deferrable initially deferred
  for each row execute function private.check_product_variants();
create constraint trigger product_variants_check_variants
  after insert or update or delete on public.product_variants
  deferrable initially deferred
  for each row execute function private.check_product_variants();

-- ---------------------------------------------------------------------------
-- product_images: files live in the product-images bucket (0007)
-- ---------------------------------------------------------------------------
create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  storage_path text not null unique,
  alt_text text check (char_length(alt_text) <= 200),
  width integer not null check (width between 1 and 10000),
  height integer not null check (height between 1 and 10000),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  check (storage_path ~ ('^products/' || product_id::text || '/[0-9a-f-]{36}\.(webp|jpg|png)$'))
);

create index product_images_product_idx on public.product_images (product_id, sort_order);

-- ---------------------------------------------------------------------------
-- division_offerings: a division sells a product
-- ---------------------------------------------------------------------------
create table public.division_offerings (
  id uuid primary key default gen_random_uuid(),
  division_id uuid not null references public.divisions (id),
  product_id uuid not null references public.products (id),
  status public.offering_status not null default 'draft',
  available_online boolean not null default true,
  available_pos boolean not null default true,
  display_name text check (char_length(display_name) between 1 and 120),
  short_description text check (char_length(short_description) <= 500),
  image_id uuid references public.product_images (id),
  tax_category_id uuid not null references public.tax_categories (id),
  fulfillment_division_id uuid not null references public.divisions (id),
  inventory_mode public.inventory_mode not null default 'untracked',
  is_featured boolean not null default false,
  sort_order integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (division_id, product_id),
  check ((status = 'archived') = (archived_at is not null))
);

create index division_offerings_catalogue_idx on public.division_offerings (division_id, status)
  where archived_at is null;
create index division_offerings_product_idx on public.division_offerings (product_id);
create index division_offerings_image_idx on public.division_offerings (image_id);
create index division_offerings_tax_category_idx on public.division_offerings (tax_category_id);
create index division_offerings_fulfillment_division_idx on public.division_offerings (fulfillment_division_id);

create trigger division_offerings_touch before update on public.division_offerings
  for each row execute function private.touch_updated_at();
create trigger division_offerings_protect before update on public.division_offerings
  for each row execute function private.protect_columns('division_id', 'product_id');

create function private.prepare_offering()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.fulfillment_division_id := coalesce(new.fulfillment_division_id, new.division_id);
  if new.image_id is not null and not exists (
    select 1 from public.product_images i where i.id = new.image_id and i.product_id = new.product_id
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: the image belongs to another product' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger division_offerings_prepare
  before insert or update of image_id, fulfillment_division_id on public.division_offerings
  for each row execute function private.prepare_offering();

-- ---------------------------------------------------------------------------
-- offering_locations: listed and available per outlet
-- ---------------------------------------------------------------------------
create table public.offering_locations (
  offering_id uuid not null references public.division_offerings (id),
  division_location_id uuid not null references public.division_locations (id),
  is_listed boolean not null default true,
  is_available boolean not null default true,
  unavailable_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (offering_id, division_location_id),
  check (not is_available or unavailable_until is null)
);

comment on column public.offering_locations.is_available is
  'The "86" switch for this outlet only. unavailable_until restores it automatically.';

create index offering_locations_outlet_idx
  on public.offering_locations (division_location_id, is_listed, is_available);

create trigger offering_locations_touch before update on public.offering_locations
  for each row execute function private.touch_updated_at();
create trigger offering_locations_protect before update on public.offering_locations
  for each row execute function private.protect_columns('offering_id', 'division_location_id');

create function private.check_offering_outlet()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.division_offerings o
    join public.division_locations dl on dl.division_id = o.division_id
    where o.id = new.offering_id and dl.id = new.division_location_id
  ) then
    raise exception 'MAKOLA_INVALID_SCOPE: the outlet belongs to another division' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger offering_locations_check_outlet
  before insert on public.offering_locations
  for each row execute function private.check_offering_outlet();

-- A new offering is listed at every active outlet of its division.
create function private.list_new_offering()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.offering_locations (offering_id, division_location_id, is_listed)
  select new.id, dl.id, true
  from public.division_locations dl
  where dl.division_id = new.division_id and dl.is_active
  on conflict do nothing;
  return null;
end;
$$;

create trigger division_offerings_list after insert on public.division_offerings
  for each row execute function private.list_new_offering();

-- A new outlet gets a row for every offering of its division, not yet listed:
-- a new site starts selling only when someone lists items there.
create function private.add_outlet_offerings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.offering_locations (offering_id, division_location_id, is_listed)
  select o.id, new.id, false
  from public.division_offerings o
  where o.division_id = new.division_id
  on conflict do nothing;
  return null;
end;
$$;

create trigger division_locations_add_offerings after insert on public.division_locations
  for each row execute function private.add_outlet_offerings();

-- ---------------------------------------------------------------------------
-- offering_prices: effective-dated, per variant, optional location override
-- ---------------------------------------------------------------------------
create table public.offering_prices (
  id uuid primary key default gen_random_uuid(),
  offering_id uuid not null references public.division_offerings (id),
  variant_id uuid not null references public.product_variants (id),
  location_id uuid references public.locations (id),  -- null = division-wide default
  price_cents bigint not null check (price_cents between 0 and 10000000),
  compare_at_cents bigint check (compare_at_cents between 0 and 10000000),
  currency char(3) not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  effective tstzrange not null check (not isempty(effective) and lower(effective) is not null),
  created_by uuid references public.staff_members (id),
  created_at timestamptz not null default now(),
  exclude using gist (
    offering_id with =,
    variant_id with =,
    (coalesce(location_id, '00000000-0000-0000-0000-000000000000'::uuid)) with =,
    effective with &&
  )
);

comment on table public.offering_prices is
  'Never updated in place: api.set_offering_price closes the current range and inserts a new row.';

create index offering_prices_variant_idx on public.offering_prices (variant_id);
create index offering_prices_location_idx on public.offering_prices (location_id);
create index offering_prices_created_by_idx on public.offering_prices (created_by);

create function private.check_offering_price()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not exists (
      select 1 from public.division_offerings o
      join public.product_variants v on v.product_id = o.product_id
      where o.id = new.offering_id and v.id = new.variant_id
    ) then
      raise exception 'MAKOLA_INVALID_INPUT: the variant belongs to another product' using errcode = 'P0001';
    end if;
  elsif lower(new.effective) is distinct from lower(old.effective)
        or lower_inc(new.effective) <> lower_inc(old.effective) then
    raise exception 'MAKOLA_IMMUTABLE: a price''s start cannot change; only its end may be set'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger offering_prices_check before insert or update on public.offering_prices
  for each row execute function private.check_offering_price();
create trigger offering_prices_protect before update on public.offering_prices
  for each row execute function private.protect_columns(
    'id', 'offering_id', 'variant_id', 'location_id', 'price_cents', 'compare_at_cents',
    'currency', 'created_by', 'created_at');
create trigger offering_prices_no_delete before delete on public.offering_prices
  for each row execute function private.reject_change();

-- The price at an outlet's location: the location override if one is valid at p_at,
-- otherwise the division default. No other fallback.
create function private.current_price(
  p_offering_id uuid, p_variant_id uuid, p_location_id uuid, p_at timestamptz default now()
)
returns public.offering_prices
language sql
stable
security definer
set search_path = ''
as $$
  select x.*
  from public.offering_prices x
  where x.offering_id = p_offering_id
    and x.variant_id = p_variant_id
    and (x.location_id = p_location_id or x.location_id is null)
    and x.effective @> p_at
  order by x.location_id nulls last
  limit 1;
$$;

-- Inserts a price from p_from (default now), closing the period it falls in and
-- ending before the next scheduled price. Never backdated. No permission checks:
-- callers (api.*) check them.
create function private.set_price(
  p_offering_id uuid,
  p_variant_id uuid,
  p_location_id uuid,
  p_price_cents bigint,
  p_compare_at_cents bigint default null,
  p_from timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := coalesce(p_from, now());
  v_current public.offering_prices;
  v_next timestamptz;
  v_id uuid;
begin
  if v_from < now() then
    raise exception 'MAKOLA_INVALID_INPUT: prices cannot be backdated' using errcode = 'P0001';
  end if;
  if p_price_cents is null or p_price_cents < 0 then
    raise exception 'MAKOLA_INVALID_INPUT: price_cents must be zero or more' using errcode = 'P0001';
  end if;

  select * into v_current
  from public.offering_prices x
  where x.offering_id = p_offering_id and x.variant_id = p_variant_id
    and x.location_id is not distinct from p_location_id
    and x.effective @> v_from
  for update;

  if found then
    if lower(v_current.effective) = v_from then
      raise exception 'MAKOLA_INVALID_INPUT: a price already starts at that moment' using errcode = 'P0001';
    end if;
    update public.offering_prices
    set effective = tstzrange(lower(v_current.effective), v_from)
    where id = v_current.id;
  end if;

  select min(lower(x.effective)) into v_next
  from public.offering_prices x
  where x.offering_id = p_offering_id and x.variant_id = p_variant_id
    and x.location_id is not distinct from p_location_id
    and lower(x.effective) > v_from;

  insert into public.offering_prices
    (offering_id, variant_id, location_id, price_cents, compare_at_cents, effective, created_by)
  values
    (p_offering_id, p_variant_id, p_location_id, p_price_cents, p_compare_at_cents,
     tstzrange(v_from, v_next), private.my_staff_id())
  returning id into v_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- An active offering needs a current price for every live variant at every outlet
-- where it is listed. Checked at commit (and immediately by api.save_offering).
-- ---------------------------------------------------------------------------
create function private.assert_offering_sellable(p_offering_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_missing text;
begin
  select coalesce(v.name, '?') || ' at ' || d.code || '/' || l.code into v_missing
  from public.division_offerings o
  join public.offering_locations ol on ol.offering_id = o.id and ol.is_listed
  join public.division_locations dl on dl.id = ol.division_location_id
  join public.divisions d on d.id = dl.division_id
  join public.locations l on l.id = dl.location_id
  join public.product_variants v on v.product_id = o.product_id and v.archived_at is null
  where o.id = p_offering_id
    and o.status = 'active'
    and private.current_price(o.id, v.id, dl.location_id) is null
  limit 1;

  if v_missing is not null then
    raise exception 'MAKOLA_PRICE_MISSING: an active offering needs a price for % (offering %)',
      v_missing, p_offering_id using errcode = 'P0001';
  end if;
end;
$$;

create function private.check_offering_sellable()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'product_variants' then
    perform private.assert_offering_sellable(o.id)
    from public.division_offerings o where o.product_id = new.product_id;
  elsif tg_table_name = 'division_offerings' then
    perform private.assert_offering_sellable(new.id);
  else
    perform private.assert_offering_sellable(new.offering_id);
  end if;
  return null;
end;
$$;

create constraint trigger division_offerings_sellable
  after insert or update on public.division_offerings
  deferrable initially deferred
  for each row execute function private.check_offering_sellable();
create constraint trigger offering_locations_sellable
  after insert or update on public.offering_locations
  deferrable initially deferred
  for each row execute function private.check_offering_sellable();
create constraint trigger offering_prices_sellable
  after insert or update on public.offering_prices
  deferrable initially deferred
  for each row execute function private.check_offering_sellable();
create constraint trigger product_variants_sellable
  after insert or update on public.product_variants
  deferrable initially deferred
  for each row execute function private.check_offering_sellable();

-- ---------------------------------------------------------------------------
-- categories (division-owned)
-- ---------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  division_id uuid not null references public.divisions (id),
  parent_id uuid references public.categories (id),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  name text not null check (char_length(name) between 1 and 60),
  icon text check (char_length(icon) <= 40),
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (division_id, slug),
  check (parent_id is distinct from id)
);

create index categories_parent_idx on public.categories (parent_id);

create trigger categories_touch before update on public.categories
  for each row execute function private.touch_updated_at();
create trigger categories_protect before update on public.categories
  for each row execute function private.protect_columns('division_id');

create table public.category_assignments (
  category_id uuid not null references public.categories (id) on delete cascade,
  offering_id uuid not null references public.division_offerings (id) on delete cascade,
  sort_order integer not null default 0,
  primary key (category_id, offering_id)
);

create index category_assignments_offering_idx on public.category_assignments (offering_id);
create index category_assignments_sort_idx on public.category_assignments (category_id, sort_order);

-- ---------------------------------------------------------------------------
-- Modifiers (division-owned; price deltas are therefore division-specific)
-- ---------------------------------------------------------------------------
create table public.modifier_groups (
  id uuid primary key default gen_random_uuid(),
  division_id uuid not null references public.divisions (id),
  name text not null check (char_length(name) between 1 and 80),
  selection public.modifier_selection not null default 'single',
  min_select integer not null default 0,
  max_select integer not null default 1,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (0 <= min_select and min_select <= max_select and max_select <= 50),
  check (selection = 'multiple' or max_select = 1)
);

create index modifier_groups_division_idx on public.modifier_groups (division_id);

create trigger modifier_groups_touch before update on public.modifier_groups
  for each row execute function private.touch_updated_at();
create trigger modifier_groups_protect before update on public.modifier_groups
  for each row execute function private.protect_columns('division_id');

create table public.modifier_options (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.modifier_groups (id),
  name text not null check (char_length(name) between 1 and 80),
  kitchen_name text check (char_length(kitchen_name) between 1 and 24),
  price_delta_cents bigint not null default 0 check (price_delta_cents between -1000000 and 1000000),
  is_default boolean not null default false,
  is_available boolean not null default true,
  sort_order integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index modifier_options_group_idx on public.modifier_options (group_id, sort_order);

create trigger modifier_options_touch before update on public.modifier_options
  for each row execute function private.touch_updated_at();
create trigger modifier_options_protect before update on public.modifier_options
  for each row execute function private.protect_columns('group_id');

create table public.offering_modifier_groups (
  offering_id uuid not null references public.division_offerings (id) on delete cascade,
  group_id uuid not null references public.modifier_groups (id),
  sort_order integer not null default 0,
  min_override integer check (min_override >= 0),
  max_override integer check (max_override >= 0),
  primary key (offering_id, group_id),
  check (min_override is null or max_override is null or min_override <= max_override)
);

create index offering_modifier_groups_group_idx on public.offering_modifier_groups (group_id);

-- Categories, modifier groups and offerings joined together must share a division.
create function private.check_same_division()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_a uuid;
  v_b uuid;
begin
  if tg_table_name = 'category_assignments' then
    select division_id into v_a from public.categories where id = new.category_id;
    select division_id into v_b from public.division_offerings where id = new.offering_id;
  elsif tg_table_name = 'offering_modifier_groups' then
    select division_id into v_a from public.modifier_groups where id = new.group_id;
    select division_id into v_b from public.division_offerings where id = new.offering_id;
  elsif tg_table_name = 'categories' then
    if new.parent_id is null then
      return new;
    end if;
    v_a := new.division_id;
    select division_id into v_b from public.categories where id = new.parent_id;
  end if;
  if v_a is distinct from v_b then
    raise exception 'MAKOLA_INVALID_SCOPE: % must stay within one division', tg_table_name using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger category_assignments_same_division before insert or update on public.category_assignments
  for each row execute function private.check_same_division();
create trigger offering_modifier_groups_same_division before insert or update on public.offering_modifier_groups
  for each row execute function private.check_same_division();
create trigger categories_same_division before insert or update of parent_id on public.categories
  for each row execute function private.check_same_division();

-- ---------------------------------------------------------------------------
-- kitchen_offering_settings (1:1 with a Kitchen offering)
-- ---------------------------------------------------------------------------
create table public.kitchen_offering_settings (
  offering_id uuid primary key references public.division_offerings (id) on delete cascade,
  requires_preparation boolean not null default true,
  prep_minutes integer check (prep_minutes between 0 and 600),
  prep_station_code text not null default 'main' check (prep_station_code ~ '^[a-z][a-z0-9_]*$'),
  kitchen_name text check (char_length(kitchen_name) between 1 and 24),
  is_batch_item boolean not null default false,
  allergens text[] not null default '{}'
    check (cardinality(allergens) <= 20 and array_position(allergens, null) is null),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger kitchen_offering_settings_touch before update on public.kitchen_offering_settings
  for each row execute function private.touch_updated_at();

create function private.check_kitchen_offering()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.division_offerings o join public.divisions d on d.id = o.division_id
    where o.id = new.offering_id and d.code = 'kitchen'
  ) then
    raise exception 'MAKOLA_INVALID_SCOPE: kitchen settings apply only to Kitchen offerings' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger kitchen_offering_settings_check before insert on public.kitchen_offering_settings
  for each row execute function private.check_kitchen_offering();

-- ---------------------------------------------------------------------------
-- Visibility sets (evaluated once per statement; security definer so the policies
-- of related tables never recurse into each other)
-- ---------------------------------------------------------------------------

-- Outlets that sell online right now.
create function private.online_outlets()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(dl.id), '{}')
  from public.division_locations dl
  join public.divisions d on d.id = dl.division_id
  join public.locations l on l.id = dl.location_id
  where dl.is_active and dl.online_ordering_enabled and d.is_active and l.is_active;
$$;

-- POS outlets where the caller may sell.
create function private.my_pos_outlets()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(dl.id), '{}')
  from public.division_locations dl
  join public.divisions d on d.id = dl.division_id
  where dl.is_active and dl.pos_enabled and d.is_active
    and dl.id = any ((select private.my_outlets('pos.order.create'))::uuid[]);
$$;

-- Offerings a customer (or anyone) may see: active, online, listed at an online outlet.
create function private.public_offerings()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct o.id), '{}')
  from public.division_offerings o
  join public.products p on p.id = o.product_id and p.archived_at is null
  join public.offering_locations ol on ol.offering_id = o.id and ol.is_listed
  where o.status = 'active' and o.available_online
    and ol.division_location_id = any ((select private.online_outlets())::uuid[]);
$$;

-- Offerings the caller may sell on the POS.
create function private.my_pos_offerings()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct o.id), '{}')
  from public.division_offerings o
  join public.products p on p.id = o.product_id and p.archived_at is null
  join public.offering_locations ol on ol.offering_id = o.id and ol.is_listed
  where o.status = 'active' and o.available_pos
    and ol.division_location_id = any ((select private.my_pos_outlets())::uuid[]);
$$;

-- Divisions whose categories and modifiers a customer may see.
create function private.online_divisions()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct dl.division_id), '{}')
  from public.division_locations dl
  where dl.id = any ((select private.online_outlets())::uuid[]);
$$;

-- ---------------------------------------------------------------------------
-- sellable_items: the current sellable item per outlet (storefronts and POS read this)
-- Security invoker: the caller's RLS applies to every table underneath.
-- ---------------------------------------------------------------------------
create view public.sellable_items with (security_invoker = true) as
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
  coalesce(ol.is_available or ol.unavailable_until <= now(), false) as is_available,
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
  v.sort_order as variant_sort_order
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
  where i.product_id = p.id order by i.sort_order, i.created_at limit 1
) pi on true
where o.status = 'active';

comment on view public.sellable_items is
  'One row per outlet × active offering × live variant with a current price (DATABASE_DESIGN §4). '
  'Callers filter on available_online / available_pos for their channel.';

-- ---------------------------------------------------------------------------
-- Writes: api.save_offering, api.save_product, api.set_offering_price,
-- api.set_offering_availability. Every one checks permissions itself and audits.
-- ---------------------------------------------------------------------------

-- Creates or updates variants from a payload list. Variants are matched by id; new
-- ones are inserted. {"archived": true} archives one. Returns nothing; the deferred
-- check enforces "at least one live variant, exactly one default".
create function private.save_variants(p_product_id uuid, p_variants jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v jsonb;
  v_id uuid;
  v_defaults integer := 0;
begin
  for v in select * from jsonb_array_elements(p_variants) loop
    if jsonb_typeof(v) <> 'object' then
      raise exception 'MAKOLA_INVALID_INPUT: each variant must be an object' using errcode = 'P0001';
    end if;
    if coalesce(private.jbool(v, 'is_default'), false) then
      v_defaults := v_defaults + 1;
    end if;
  end loop;
  if v_defaults > 1 then
    raise exception 'MAKOLA_INVALID_INPUT: only one variant can be the default' using errcode = 'P0001';
  end if;
  if v_defaults = 1 then
    update public.product_variants set is_default = false where product_id = p_product_id and is_default;
  end if;

  for v in select * from jsonb_array_elements(p_variants) loop
    v_id := private.juuid(v, 'id');
    if v_id is null then
      insert into public.product_variants
        (product_id, name, sku, barcode, sold_by, unit_of_measure, quantity_step, is_default, sort_order)
      values (
        p_product_id,
        coalesce(private.jtext(v, 'name', 80), 'Regular'),
        private.jtext(v, 'sku', 64),
        private.jtext(v, 'barcode', 14),
        coalesce(private.jtext(v, 'sold_by', 10)::public.sold_by, 'unit'),
        coalesce(private.jtext(v, 'unit_of_measure', 4)::public.uom, 'each'),
        coalesce(private.jnum(v, 'quantity_step'), 1),
        coalesce(private.jbool(v, 'is_default'), false),
        coalesce(private.jint(v, 'sort_order'), 0)::integer
      );
    else
      update public.product_variants pv set
        name = case when v ? 'name' then coalesce(private.jtext(v, 'name', 80), pv.name) else pv.name end,
        sku = case when v ? 'sku' then private.jtext(v, 'sku', 64) else pv.sku end,
        barcode = case when v ? 'barcode' then private.jtext(v, 'barcode', 14) else pv.barcode end,
        sold_by = case when v ? 'sold_by' then private.jtext(v, 'sold_by', 10)::public.sold_by else pv.sold_by end,
        unit_of_measure = case when v ? 'unit_of_measure'
                               then private.jtext(v, 'unit_of_measure', 4)::public.uom else pv.unit_of_measure end,
        quantity_step = case when v ? 'quantity_step' then private.jnum(v, 'quantity_step') else pv.quantity_step end,
        is_default = case when v ? 'is_default' then private.jbool(v, 'is_default') else pv.is_default end,
        sort_order = case when v ? 'sort_order' then private.jint(v, 'sort_order')::integer else pv.sort_order end,
        archived_at = case when v ? 'archived'
                           then case when private.jbool(v, 'archived') then coalesce(pv.archived_at, now()) end
                           else pv.archived_at end
      where pv.id = v_id and pv.product_id = p_product_id;
      if not found then
        raise exception 'MAKOLA_INVALID_INPUT: variant % does not belong to this product', v_id using errcode = 'P0001';
      end if;
    end if;
  end loop;
exception
  when invalid_text_representation then
    raise exception 'MAKOLA_INVALID_INPUT: unknown sold_by or unit_of_measure' using errcode = 'P0001';
end;
$$;

-- Creates a product with its variants (default: one "Regular" unit variant).
create function private.create_product(p jsonb, p_division_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := private.jtext(p, 'name', 120);
  v_slug text := coalesce(private.slugify(private.jtext(p, 'slug', 90)), private.slugify(v_name));
  v_base text;
  v_n integer := 1;
  v_id uuid;
  v_variants jsonb := private.jarray(p, 'variants', 50);
begin
  if jsonb_typeof(p) is distinct from 'object' then
    raise exception 'MAKOLA_INVALID_INPUT: product must be an object' using errcode = 'P0001';
  end if;
  if v_name is null then
    raise exception 'MAKOLA_INVALID_INPUT: product name is required' using errcode = 'P0001';
  end if;
  if v_slug is null then
    raise exception 'MAKOLA_INVALID_INPUT: the product name needs a letter or digit' using errcode = 'P0001';
  end if;
  v_base := v_slug;
  while exists (select 1 from public.products where slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := left(v_base, 80) || '-' || v_n;
  end loop;

  insert into public.products (slug, name, description, kind, brand, created_by_division_id)
  values (
    v_slug, v_name, private.jtext(p, 'description', 2000),
    coalesce(private.jtext(p, 'kind', 20)::public.product_kind, 'other'),
    private.jtext(p, 'brand', 80), p_division_id
  )
  returning id into v_id;

  if jsonb_array_length(v_variants) = 0 then
    v_variants := '[{"name": "Regular", "is_default": true}]'::jsonb;
  elsif jsonb_array_length(v_variants) = 1 and not (v_variants -> 0 ? 'is_default') then
    v_variants := jsonb_build_array((v_variants -> 0) || '{"is_default": true}'::jsonb);
  end if;
  perform private.save_variants(v_id, v_variants);
  return v_id;
exception
  when invalid_text_representation then
    raise exception 'MAKOLA_INVALID_INPUT: unknown product kind' using errcode = 'P0001';
end;
$$;

-- Permission for a price write: a division default needs catalogue.price at every
-- outlet of the division; a location override needs it at that location's outlet.
create function private.require_price_permission(p_division_id uuid, p_location_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_location_id is null then
    if not private.has_division_permission('catalogue.price', p_division_id) then
      raise exception 'MAKOLA_FORBIDDEN: catalogue.price is required at every outlet of the division'
        using errcode = 'P0001';
    end if;
  elsif not exists (
    select 1 from public.division_locations dl
    where dl.division_id = p_division_id and dl.location_id = p_location_id
      and private.has_permission('catalogue.price', dl.id)
  ) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.price is required at this outlet' using errcode = 'P0001';
  end if;
end;
$$;

-- Creates (FR-M-01, FR-M-03) or updates (FR-M-02) a division offering in one transaction.
-- Payload keys (all optional on update; only keys present change):
--   id | division_id + (product_id | product {name, slug, description, kind, brand, variants[]})
--   status, available_online, available_pos, display_name, short_description, image_id,
--   tax_category_id, inventory_mode, is_featured, sort_order,
--   outlets [{division_location_id, is_listed}], category_ids [], modifier_group_ids [],
--   kitchen {requires_preparation, prep_minutes, prep_station_code, kitchen_name, is_batch_item, allergens[]},
--   prices [{variant_id | variant_name, price_cents, compare_at_cents, location_id, effective_from}]
create function api.save_offering(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_off public.division_offerings;
  v_before jsonb;
  v_division uuid;
  v_division_code text;
  v_product uuid;
  v_status public.offering_status;
  x jsonb;
  v_variant uuid;
  v_location uuid;
  v_ids uuid[];
begin
  if jsonb_typeof(p) is distinct from 'object' then
    raise exception 'MAKOLA_INVALID_INPUT: payload must be an object' using errcode = 'P0001';
  end if;

  if v_id is not null then
    select * into v_off from public.division_offerings where id = v_id for update;
    if not found or not private.has_division_permission('catalogue.edit', v_off.division_id) then
      raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
        using errcode = 'P0001';
    end if;
    if (p ? 'division_id' and private.juuid(p, 'division_id') is distinct from v_off.division_id)
       or (p ? 'product_id' and private.juuid(p, 'product_id') is distinct from v_off.product_id)
       or p ? 'product' then
      raise exception 'MAKOLA_INVALID_INPUT: an offering''s division and product cannot change' using errcode = 'P0001';
    end if;
    v_before := to_jsonb(v_off);
    v_division := v_off.division_id;
    v_product := v_off.product_id;
  else
    v_division := private.juuid(p, 'division_id');
    if v_division is null then
      raise exception 'MAKOLA_INVALID_INPUT: division_id is required' using errcode = 'P0001';
    end if;
    if not private.has_division_permission('catalogue.edit', v_division) then
      raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
        using errcode = 'P0001';
    end if;
    if p ? 'product' and p ? 'product_id' then
      raise exception 'MAKOLA_INVALID_INPUT: give product or product_id, not both' using errcode = 'P0001';
    elsif p ? 'product' then
      v_product := private.create_product(p -> 'product', v_division);
    else
      v_product := private.juuid(p, 'product_id');
      if v_product is null or not exists (
        select 1 from public.products where id = v_product and archived_at is null
      ) then
        raise exception 'MAKOLA_INVALID_INPUT: product_id must name a current product' using errcode = 'P0001';
      end if;
      if exists (select 1 from public.division_offerings where division_id = v_division and product_id = v_product) then
        raise exception 'MAKOLA_INVALID_INPUT: this division already offers the product' using errcode = 'P0001';
      end if;
    end if;
    if private.juuid(p, 'tax_category_id') is null then
      raise exception 'MAKOLA_INVALID_INPUT: tax_category_id is required' using errcode = 'P0001';
    end if;
    insert into public.division_offerings (division_id, product_id, status, tax_category_id)
    values (v_division, v_product, 'draft', private.juuid(p, 'tax_category_id'))
    returning * into v_off;
  end if;

  select code into v_division_code from public.divisions where id = v_division;

  -- Plain fields
  update public.division_offerings o set
    available_online = case when p ? 'available_online' then private.jbool(p, 'available_online') else o.available_online end,
    available_pos = case when p ? 'available_pos' then private.jbool(p, 'available_pos') else o.available_pos end,
    display_name = case when p ? 'display_name' then private.jtext(p, 'display_name', 120) else o.display_name end,
    short_description = case when p ? 'short_description' then private.jtext(p, 'short_description', 500)
                             else o.short_description end,
    image_id = case when p ? 'image_id' then private.juuid(p, 'image_id') else o.image_id end,
    tax_category_id = case when p ? 'tax_category_id' then private.juuid(p, 'tax_category_id') else o.tax_category_id end,
    inventory_mode = case when p ? 'inventory_mode' then private.jtext(p, 'inventory_mode', 30)::public.inventory_mode
                          else o.inventory_mode end,
    is_featured = case when p ? 'is_featured' then private.jbool(p, 'is_featured') else o.is_featured end,
    sort_order = case when p ? 'sort_order' then private.jint(p, 'sort_order')::integer else o.sort_order end
  where o.id = v_off.id;

  -- Listing per outlet
  for x in select * from jsonb_array_elements(private.jarray(p, 'outlets', 50)) loop
    update public.offering_locations
    set is_listed = coalesce(private.jbool(x, 'is_listed'), true)
    where offering_id = v_off.id and division_location_id = private.juuid(x, 'division_location_id');
    if not found then
      raise exception 'MAKOLA_INVALID_INPUT: % is not an outlet of this division',
        x ->> 'division_location_id' using errcode = 'P0001';
    end if;
  end loop;

  -- Categories and modifier groups (the list replaces the current set)
  if p ? 'category_ids' then
    select coalesce(array_agg(value::uuid), '{}') into v_ids
    from jsonb_array_elements_text(private.jarray(p, 'category_ids', 50));
    delete from public.category_assignments where offering_id = v_off.id and category_id <> all (v_ids);
    insert into public.category_assignments (category_id, offering_id, sort_order)
    select c, v_off.id, 0 from unnest(v_ids) c on conflict do nothing;
  end if;
  if p ? 'modifier_group_ids' then
    select coalesce(array_agg(value::uuid), '{}') into v_ids
    from jsonb_array_elements_text(private.jarray(p, 'modifier_group_ids', 30));
    delete from public.offering_modifier_groups where offering_id = v_off.id and group_id <> all (v_ids);
    insert into public.offering_modifier_groups (offering_id, group_id, sort_order)
    select v_off.id, g, ord::integer from unnest(v_ids) with ordinality as t(g, ord)
    on conflict (offering_id, group_id) do update set sort_order = excluded.sort_order;
  end if;

  -- Kitchen preparation settings
  if v_division_code = 'kitchen' then
    insert into public.kitchen_offering_settings (offering_id) values (v_off.id) on conflict do nothing;
  end if;
  if p ? 'kitchen' then
    x := p -> 'kitchen';
    if jsonb_typeof(x) <> 'object' then
      raise exception 'MAKOLA_INVALID_INPUT: kitchen must be an object' using errcode = 'P0001';
    end if;
    update public.kitchen_offering_settings k set
      requires_preparation = case when x ? 'requires_preparation' then private.jbool(x, 'requires_preparation')
                                  else k.requires_preparation end,
      prep_minutes = case when x ? 'prep_minutes' then private.jint(x, 'prep_minutes')::integer else k.prep_minutes end,
      prep_station_code = case when x ? 'prep_station_code' then private.jtext(x, 'prep_station_code', 30)
                               else k.prep_station_code end,
      kitchen_name = case when x ? 'kitchen_name' then private.jtext(x, 'kitchen_name', 24) else k.kitchen_name end,
      is_batch_item = case when x ? 'is_batch_item' then private.jbool(x, 'is_batch_item') else k.is_batch_item end,
      allergens = case when x ? 'allergens'
                       then array(select jsonb_array_elements_text(private.jarray(x, 'allergens', 20)))
                       else k.allergens end
    where k.offering_id = v_off.id;
    if not found then
      raise exception 'MAKOLA_INVALID_SCOPE: kitchen settings apply only to Kitchen offerings' using errcode = 'P0001';
    end if;
  end if;

  -- Prices
  for x in select * from jsonb_array_elements(private.jarray(p, 'prices', 100)) loop
    v_variant := private.juuid(x, 'variant_id');
    if v_variant is null then
      select id into v_variant from public.product_variants
      where product_id = v_product and archived_at is null
        and lower(name) = lower(coalesce(private.jtext(x, 'variant_name', 80), 'Regular'));
    end if;
    if v_variant is null then
      raise exception 'MAKOLA_INVALID_INPUT: each price needs variant_id or a known variant_name' using errcode = 'P0001';
    end if;
    v_location := private.juuid(x, 'location_id');
    perform private.require_price_permission(v_division, v_location);
    perform private.set_price(v_off.id, v_variant, v_location, private.jint(x, 'price_cents'),
                              private.jint(x, 'compare_at_cents'),
                              (private.jtext(x, 'effective_from', 40))::timestamptz);
  end loop;

  -- Status last, so a new offering can be created active with its prices in one call
  if p ? 'status' then
    v_status := private.jtext(p, 'status', 20)::public.offering_status;
    if (v_status = 'archived' or v_off.status = 'archived') and v_status is distinct from v_off.status
       and not private.has_division_permission('catalogue.archive', v_division) then
      raise exception 'MAKOLA_FORBIDDEN: catalogue.archive is required' using errcode = 'P0001';
    end if;
    update public.division_offerings
    set status = v_status,
        archived_at = case when v_status = 'archived' then coalesce(archived_at, now()) end
    where id = v_off.id;
  end if;

  perform private.assert_offering_sellable(v_off.id);

  select * into v_off from public.division_offerings where id = v_off.id;
  perform private.audit(
    case when v_before is null then 'catalogue.offering_created' else 'catalogue.offering_updated' end,
    'division_offering', v_off.id, v_before, to_jsonb(v_off), v_division, null);

  return jsonb_build_object('offering_id', v_off.id, 'product_id', v_product);
exception
  when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception 'MAKOLA_INVALID_INPUT: a value has the wrong format (%)', sqlerrm using errcode = 'P0001';
end;
$$;

-- Edits a product's identity and variants (FR-M-02, FR-M-04). A product offered by
-- one division needs catalogue.edit for it; offered by several, catalogue.shared.edit
-- for every one of them. Archiving needs catalogue.archive for every one.
-- Payload: id, name, slug, description, kind, brand, archived, variants[]
create function api.save_product(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_product public.products;
  v_divisions uuid[];
  v_d uuid;
  v_slug text;
begin
  if jsonb_typeof(p) is distinct from 'object' or v_id is null then
    raise exception 'MAKOLA_INVALID_INPUT: id is required' using errcode = 'P0001';
  end if;
  select * into v_product from public.products where id = v_id for update;
  if not found then
    raise exception 'MAKOLA_FORBIDDEN: product not found or not editable' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(distinct o.division_id), '{}') into v_divisions
  from public.division_offerings o where o.product_id = v_id and o.archived_at is null;

  if cardinality(v_divisions) = 0 then
    if not private.has_division_permission('catalogue.edit', v_product.created_by_division_id) then
      raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required' using errcode = 'P0001';
    end if;
  elsif cardinality(v_divisions) = 1 then
    if not private.has_division_permission('catalogue.edit', v_divisions[1]) then
      raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
        using errcode = 'P0001';
    end if;
  else
    foreach v_d in array v_divisions loop
      if not private.has_division_permission('catalogue.shared.edit', v_d) then
        raise exception 'MAKOLA_FORBIDDEN: catalogue.shared.edit is required for every division offering this product'
          using errcode = 'P0001';
      end if;
    end loop;
  end if;

  if p ? 'archived' and private.jbool(p, 'archived') is distinct from (v_product.archived_at is not null) then
    foreach v_d in array v_divisions loop
      if not private.has_division_permission('catalogue.archive', v_d) then
        raise exception 'MAKOLA_FORBIDDEN: catalogue.archive is required' using errcode = 'P0001';
      end if;
    end loop;
  end if;

  if p ? 'slug' then
    v_slug := private.slugify(private.jtext(p, 'slug', 90));
    if v_slug is null then
      raise exception 'MAKOLA_INVALID_INPUT: slug needs a letter or digit' using errcode = 'P0001';
    end if;
  end if;

  update public.products pr set
    name = case when p ? 'name' then coalesce(private.jtext(p, 'name', 120), pr.name) else pr.name end,
    slug = coalesce(v_slug, pr.slug),
    description = case when p ? 'description' then private.jtext(p, 'description', 2000) else pr.description end,
    kind = case when p ? 'kind' then private.jtext(p, 'kind', 20)::public.product_kind else pr.kind end,
    brand = case when p ? 'brand' then private.jtext(p, 'brand', 80) else pr.brand end,
    archived_at = case when p ? 'archived'
                       then case when private.jbool(p, 'archived') then coalesce(pr.archived_at, now()) end
                       else pr.archived_at end
  where pr.id = v_id;

  if p ? 'variants' then
    perform private.save_variants(v_id, private.jarray(p, 'variants', 50));
  end if;

  perform private.audit('catalogue.product_updated', 'product', v_id, to_jsonb(v_product),
    (select to_jsonb(x) from public.products x where x.id = v_id), null, null);
  return jsonb_build_object('product_id', v_id);
exception
  when invalid_text_representation then
    raise exception 'MAKOLA_INVALID_INPUT: a value has the wrong format (%)', sqlerrm using errcode = 'P0001';
  when unique_violation then
    raise exception 'MAKOLA_INVALID_INPUT: that slug, SKU, barcode or variant name is already used' using errcode = 'P0001';
end;
$$;

-- Sets a price from now or a future moment (FR-M-02, FR-M-08). Location null = the
-- division default; a location id = an override for that location (ADR-024).
create function api.set_offering_price(
  p_offering_id uuid,
  p_variant_id uuid,
  p_price_cents bigint,
  p_location_id uuid default null,
  p_effective_from timestamptz default null,
  p_compare_at_cents bigint default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_off public.division_offerings;
  v_old public.offering_prices;
  v_new uuid;
begin
  select * into v_off from public.division_offerings where id = p_offering_id;
  if not found then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.price is required' using errcode = 'P0001';
  end if;
  perform private.require_price_permission(v_off.division_id, p_location_id);

  select * into v_old from public.offering_prices x
  where x.offering_id = p_offering_id and x.variant_id = p_variant_id
    and x.location_id is not distinct from p_location_id
    and x.effective @> coalesce(p_effective_from, now());

  v_new := private.set_price(p_offering_id, p_variant_id, p_location_id, p_price_cents,
                             p_compare_at_cents, p_effective_from);

  perform private.audit('catalogue.price_changed', 'offering_price', v_new,
    case when v_old.id is null then null
         else jsonb_build_object('price_cents', v_old.price_cents, 'offering_price_id', v_old.id) end,
    jsonb_build_object('price_cents', p_price_cents, 'variant_id', p_variant_id, 'location_id', p_location_id,
                       'effective_from', coalesce(p_effective_from, now())),
    v_off.division_id, p_location_id);
  return v_new;
end;
$$;

-- The "86" switch for one outlet (FR-S-05). Optional automatic restore time.
create function api.set_offering_availability(
  p_offering_id uuid,
  p_division_location_id uuid,
  p_available boolean,
  p_until timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.offering_locations;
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

  select * into v_row from public.offering_locations
  where offering_id = p_offering_id and division_location_id = p_division_location_id
  for update;
  if not found then
    raise exception 'MAKOLA_INVALID_INPUT: the offering is not set up at this outlet' using errcode = 'P0001';
  end if;

  update public.offering_locations
  set is_available = p_available,
      unavailable_until = case when p_available then null else p_until end
  where offering_id = p_offering_id and division_location_id = p_division_location_id;

  perform private.audit('catalogue.availability_changed', 'division_offering', p_offering_id,
    jsonb_build_object('is_available', v_row.is_available, 'unavailable_until', v_row.unavailable_until),
    jsonb_build_object('is_available', p_available, 'unavailable_until', p_until,
                       'division_location_id', p_division_location_id),
    (select division_id from public.division_locations where id = p_division_location_id),
    (select location_id from public.division_locations where id = p_division_location_id));
end;
$$;

-- Restores 86'd items whose restore time has passed (DATABASE_DESIGN §12).
-- sellable_items already treats them as available; this keeps the switch truthful.
create function private.restore_availability()
returns integer
language sql
security definer
set search_path = ''
as $$
  with restored as (
    update public.offering_locations
    set is_available = true, unavailable_until = null
    where not is_available and unavailable_until <= now()
    returning 1
  )
  select count(*)::integer from restored;
$$;

select cron.schedule('restore_availability', '*/5 * * * *', 'select private.restore_availability()');

-- ---------------------------------------------------------------------------
-- Grants and RLS
-- ---------------------------------------------------------------------------
revoke all on function
  private.jtext(jsonb, text, integer), private.jbool(jsonb, text), private.jint(jsonb, text),
  private.jnum(jsonb, text), private.juuid(jsonb, text), private.jarray(jsonb, text, integer),
  private.slugify(text), private.my_staff_id(), private.my_divisions(text),
  private.has_division_permission(text, uuid), private.current_price(uuid, uuid, uuid, timestamptz),
  private.set_price(uuid, uuid, uuid, bigint, bigint, timestamptz),
  private.assert_offering_sellable(uuid), private.online_outlets(), private.my_pos_outlets(),
  private.public_offerings(), private.my_pos_offerings(), private.online_divisions(),
  private.save_variants(uuid, jsonb), private.create_product(jsonb, uuid),
  private.require_price_permission(uuid, uuid), private.restore_availability(),
  api.save_offering(jsonb), api.save_product(jsonb),
  api.set_offering_price(uuid, uuid, bigint, uuid, timestamptz, bigint),
  api.set_offering_availability(uuid, uuid, boolean, timestamptz)
from public;

-- Helpers referenced by policies run as the caller.
grant execute on function
  private.my_divisions(text), private.online_outlets(), private.my_pos_outlets(),
  private.public_offerings(), private.my_pos_offerings(), private.online_divisions()
to anon, authenticated;

grant execute on function
  api.save_offering(jsonb), api.save_product(jsonb),
  api.set_offering_price(uuid, uuid, bigint, uuid, timestamptz, bigint),
  api.set_offering_availability(uuid, uuid, boolean, timestamptz)
to authenticated;

alter table public.tax_categories enable row level security;
alter table public.tax_rates enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_images enable row level security;
alter table public.division_offerings enable row level security;
alter table public.offering_locations enable row level security;
alter table public.offering_prices enable row level security;
alter table public.categories enable row level security;
alter table public.category_assignments enable row level security;
alter table public.modifier_groups enable row level security;
alter table public.modifier_options enable row level security;
alter table public.offering_modifier_groups enable row level security;
alter table public.kitchen_offering_settings enable row level security;

grant select on
  public.tax_categories, public.tax_rates, public.products, public.product_variants,
  public.product_images, public.division_offerings, public.offering_locations, public.offering_prices,
  public.categories, public.category_assignments, public.modifier_groups, public.modifier_options,
  public.offering_modifier_groups, public.kitchen_offering_settings, public.sellable_items
to anon, authenticated;

create policy tax_categories_read on public.tax_categories for select to anon, authenticated using (true);
create policy tax_rates_read on public.tax_rates for select to anon, authenticated using (true);

-- Offerings: public (active, online, listed at an online outlet), the caller's POS
-- offerings, or every offering of a division where the caller has catalogue.view.
create policy division_offerings_read on public.division_offerings for select to anon, authenticated
  using (
    id = any ((select private.public_offerings())::uuid[])
    or id = any ((select private.my_pos_offerings())::uuid[])
    or division_id = any ((select private.my_divisions('catalogue.view'))::uuid[])
  );

create policy offering_locations_read on public.offering_locations for select to anon, authenticated
  using (
    (offering_id = any ((select private.public_offerings())::uuid[])
      and division_location_id = any ((select private.online_outlets())::uuid[]))
    or (offering_id = any ((select private.my_pos_offerings())::uuid[])
      and division_location_id = any ((select private.my_pos_outlets())::uuid[]))
    or division_location_id = any ((select private.my_outlets('catalogue.view'))::uuid[])
  );

-- Customers and cashiers see current prices; catalogue staff see the full history.
create policy offering_prices_read on public.offering_prices for select to anon, authenticated
  using (
    ((offering_id = any ((select private.public_offerings())::uuid[])
       or offering_id = any ((select private.my_pos_offerings())::uuid[]))
      and effective @> now())
    or exists (
      select 1 from public.division_offerings o
      where o.id = offering_prices.offering_id
        and o.division_id = any ((select private.my_divisions('catalogue.view'))::uuid[])
    )
  );

-- Product identity: visible through any visible offering, and to every catalogue
-- editor (to offer an existing product, FR-M-03).
create policy products_read on public.products for select to anon, authenticated
  using (
    exists (select 1 from public.division_offerings o where o.product_id = products.id)
    or cardinality((select private.my_divisions('catalogue.edit'))::uuid[]) > 0
  );
create policy product_variants_read on public.product_variants for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_variants.product_id));
create policy product_images_read on public.product_images for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_images.product_id));

create policy categories_read on public.categories for select to anon, authenticated
  using (
    (is_visible and archived_at is null
      and (division_id = any ((select private.online_divisions())::uuid[])
           or division_id = any ((select private.my_divisions('pos.order.create'))::uuid[])))
    or division_id = any ((select private.my_divisions('catalogue.view'))::uuid[])
  );
create policy category_assignments_read on public.category_assignments for select to anon, authenticated
  using (
    exists (select 1 from public.categories c where c.id = category_assignments.category_id)
    and exists (select 1 from public.division_offerings o where o.id = category_assignments.offering_id)
  );

create policy modifier_groups_read on public.modifier_groups for select to anon, authenticated
  using (
    (archived_at is null
      and (division_id = any ((select private.online_divisions())::uuid[])
           or division_id = any ((select private.my_divisions('pos.order.create'))::uuid[])))
    or division_id = any ((select private.my_divisions('catalogue.view'))::uuid[])
  );
create policy modifier_options_read on public.modifier_options for select to anon, authenticated
  using (exists (select 1 from public.modifier_groups g where g.id = modifier_options.group_id));
create policy offering_modifier_groups_read on public.offering_modifier_groups for select to anon, authenticated
  using (
    exists (select 1 from public.division_offerings o where o.id = offering_modifier_groups.offering_id)
    and exists (select 1 from public.modifier_groups g where g.id = offering_modifier_groups.group_id)
  );

create policy kitchen_offering_settings_read on public.kitchen_offering_settings for select to anon, authenticated
  using (exists (select 1 from public.division_offerings o where o.id = kitchen_offering_settings.offering_id));
