-- 0006 customers (DATABASE_DESIGN §6; SECURITY §2, §5; ADR-040)
-- Customers are platform-wide: one account signs in on every customer site.
-- Staff accounts are never customers.

create type public.customer_created_via as enum ('online_signup', 'guest_checkout', 'pos', 'integration');

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users (id) on delete set null,
  full_name text check (char_length(full_name) between 1 and 120),
  email extensions.citext check (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  email_normalized text generated always as (lower(btrim(email::text))) stored,
  phone_e164 text check (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  marketing_opt_in boolean not null default false,
  merged_into_id uuid references public.customers (id),
  blocked_at timestamptz,
  blocked_reason text check (char_length(blocked_reason) <= 300),
  created_via public.customer_created_via not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (merged_into_id is distinct from id),
  check ((blocked_at is null) = (blocked_reason is null))
);

comment on column public.customers.auth_user_id is
  'Null for guest and POS-created customers. SET NULL on account deletion (after anonymisation); not an order snapshot.';

create unique index customers_account_email_idx on public.customers (email_normalized)
  where email_normalized is not null and auth_user_id is not null;
create index customers_email_idx on public.customers (email_normalized);
create index customers_phone_idx on public.customers (phone_e164);
create index customers_merged_into_idx on public.customers (merged_into_id);

create trigger customers_touch before update on public.customers
  for each row execute function private.touch_updated_at();

-- A customer row may never point at a staff account (ADR-040).
create function private.check_customer_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.auth_user_id is not null and exists (
    select 1 from auth.users u
    where u.id = new.auth_user_id and u.raw_app_meta_data ->> 'account_type' = 'staff'
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: a staff account cannot be linked to a customer' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger customers_check_auth_user
  before insert or update of auth_user_id on public.customers
  for each row execute function private.check_customer_auth_user();

create table public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  label text check (char_length(label) <= 40),
  line1 text not null check (char_length(line1) between 1 and 120),
  line2 text check (char_length(line2) <= 120),
  city text not null check (char_length(city) between 1 and 80),
  region text not null check (char_length(region) between 1 and 80),
  postal_code text not null check (char_length(postal_code) between 1 and 20),
  country char(2) not null default 'US' check (country ~ '^[A-Z]{2}$'),
  delivery_instructions text check (char_length(delivery_instructions) <= 300),
  is_default boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index customer_addresses_customer_idx on public.customer_addresses (customer_id);
create unique index customer_addresses_one_default_idx on public.customer_addresses (customer_id)
  where is_default and archived_at is null;

create trigger customer_addresses_touch before update on public.customer_addresses
  for each row execute function private.touch_updated_at();
create trigger customer_addresses_protect before update on public.customer_addresses
  for each row execute function private.protect_columns('customer_id');

-- ---------------------------------------------------------------------------
-- New auth users: a profile for everyone, a customer row for customer accounts.
-- Staff auth users are created by the server with account_type = staff already set.
-- ---------------------------------------------------------------------------
create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name',
                                            new.raw_user_meta_data ->> 'full_name', '')), 80), '');
begin
  insert into public.profiles (id, display_name) values (new.id, v_name) on conflict (id) do nothing;

  if coalesce(new.raw_app_meta_data ->> 'account_type', 'customer') <> 'staff' then
    insert into public.customers (auth_user_id, full_name, email, created_via)
    values (
      new.id,
      v_name,
      case when new.email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then new.email end,
      'online_signup'
    )
    on conflict (auth_user_id) do nothing;
  end if;
  return new;
end;
$$;

-- The caller's own customer id, or null.
create function private.my_customer_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id from public.customers c
  where c.auth_user_id = (select auth.uid()) and not private.is_staff_jwt();
$$;

revoke all on function private.check_customer_auth_user(), private.my_customer_id() from public;
grant execute on function private.my_customer_id() to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.customers enable row level security;
alter table public.customer_addresses enable row level security;

grant select on public.customers, public.customer_addresses to authenticated;

-- Customer: own row. Staff with customers.view anywhere (customers are platform-wide).
create policy customers_read on public.customers for select to authenticated
  using (
    id = (select private.my_customer_id())
    or cardinality((select private.my_outlets('customers.view'))::uuid[]) > 0
  );

create policy customer_addresses_read on public.customer_addresses for select to authenticated
  using (
    customer_id = (select private.my_customer_id())
    or cardinality((select private.my_outlets('customers.view'))::uuid[]) > 0
  );

-- Addresses are the one low-risk customer-owned table written directly (§14 rule 3).
grant insert (label, line1, line2, city, region, postal_code, country, delivery_instructions, is_default, customer_id),
  update (label, line1, line2, city, region, postal_code, country, delivery_instructions, is_default, archived_at)
  on public.customer_addresses to authenticated;

create policy customer_addresses_insert_own on public.customer_addresses for insert to authenticated
  with check (customer_id = (select private.my_customer_id()));
create policy customer_addresses_update_own on public.customer_addresses for update to authenticated
  using (customer_id = (select private.my_customer_id()))
  with check (customer_id = (select private.my_customer_id()));
