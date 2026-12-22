-- 0003 identity and access (DATABASE_DESIGN §6, §14; SECURITY_AND_PERMISSIONS §2–4, §8; ADR-036, ADR-040)
-- Profiles, staff accounts, the permission catalogue, roles, assignments and the
-- set-based permission helpers that every RLS policy uses.

-- ---------------------------------------------------------------------------
-- JWT helpers
-- ---------------------------------------------------------------------------

-- True when the caller's JWT is a staff account (app_metadata is set only by the server).
create function private.is_staff_jwt()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select auth.jwt()) -> 'app_metadata' ->> 'account_type' = 'staff', false);
$$;

-- Staff permissions count only while the Supabase session behind the JWT is
-- younger than 12 hours (SECURITY §8). auth.sessions is not readable by API roles.
create function private.staff_session_is_fresh()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.sessions s
    where s.id = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
      and s.user_id = (select auth.uid())
      and s.created_at > now() - interval '12 hours'
  );
$$;

-- ---------------------------------------------------------------------------
-- profiles: one per auth user, created by trigger
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) between 1 and 80),
  avatar_path text check (char_length(avatar_path) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();

create function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name',
                               new.raw_user_meta_data ->> 'full_name', '')), 80), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();

-- ---------------------------------------------------------------------------
-- staff_members: separate auth users with account_type = staff (ADR-040)
-- ---------------------------------------------------------------------------
create type public.staff_status as enum ('invited', 'active', 'suspended', 'deactivated');

create table public.staff_members (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users (id) on delete restrict,
  username extensions.citext not null unique
    check (username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'),
  display_name text not null check (char_length(display_name) between 1 and 80),
  contact_email extensions.citext check (contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  status public.staff_status not null default 'invited',
  must_change_password boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on column public.staff_members.contact_email is
  'Notifications only. Never an auth identifier: staff sign in with username + password.';

create trigger staff_members_touch before update on public.staff_members
  for each row execute function private.touch_updated_at();

create trigger staff_members_protect before update on public.staff_members
  for each row execute function private.protect_columns('auth_user_id');

-- A staff row may only point at an auth user created as a staff account.
create function private.check_staff_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from auth.users u
    where u.id = new.auth_user_id
      and u.raw_app_meta_data ->> 'account_type' = 'staff'
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: staff_members.auth_user_id must reference a staff account'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger staff_members_check_auth_user
  before insert on public.staff_members
  for each row execute function private.check_staff_auth_user();

-- ---------------------------------------------------------------------------
-- Permission catalogue and roles
-- ---------------------------------------------------------------------------
create type public.permission_scope as enum ('outlet', 'location', 'platform');
create type public.role_scope as enum ('platform', 'division', 'any');

create table public.permissions (
  key text primary key check (key ~ '^[a-z_]+(\.[a-z_]+)+$' and char_length(key) <= 60),
  module text not null check (module ~ '^[a-z_]+$'),
  description text not null check (char_length(description) between 1 and 200),
  scope public.permission_scope not null,
  is_sensitive boolean not null default false,
  requires_mfa boolean not null default false,
  cross_division boolean not null default false
);

comment on column public.permissions.requires_mfa is
  'Counts only in an aal2 session.';
comment on column public.permissions.cross_division is
  'Grants visibility across divisions (whole transactions, platform settings). Counts only '
  'from assignments without a division scope, whatever role carries it.';

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z][a-z0-9_]*$' and char_length(key) <= 40),
  name text not null check (char_length(name) between 1 and 80),
  description text check (char_length(description) <= 300),
  scope public.role_scope not null,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on column public.roles.scope is
  'platform: assigned without a division; division: assigned to one division; '
  'any: either (pos_supervisor). Enforced by a trigger on staff_role_assignments.';

create trigger roles_touch before update on public.roles
  for each row execute function private.touch_updated_at();

create table public.role_permissions (
  role_id uuid not null references public.roles (id) on delete cascade,
  permission_key text not null references public.permissions (key),
  primary key (role_id, permission_key)
);

create index role_permissions_permission_idx on public.role_permissions (permission_key);

create table public.staff_role_assignments (
  id uuid primary key default gen_random_uuid(),
  staff_member_id uuid not null references public.staff_members (id),
  role_id uuid not null references public.roles (id),
  division_id uuid references public.divisions (id),   -- null = all divisions
  location_id uuid references public.locations (id),   -- null = all locations
  granted_by uuid references public.staff_members (id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references public.staff_members (id),
  check (revoked_by is null or revoked_at is not null)
);

create unique index staff_role_assignments_active_idx
  on public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  nulls not distinct
  where revoked_at is null;

create index staff_role_assignments_staff_member_idx on public.staff_role_assignments (staff_member_id);
create index staff_role_assignments_role_idx on public.staff_role_assignments (role_id);
create index staff_role_assignments_division_idx on public.staff_role_assignments (division_id);
create index staff_role_assignments_location_idx on public.staff_role_assignments (location_id);
create index staff_role_assignments_granted_by_idx on public.staff_role_assignments (granted_by);
create index staff_role_assignments_revoked_by_idx on public.staff_role_assignments (revoked_by);

-- Only revocation may change an assignment; everything else is a new row.
create trigger staff_role_assignments_protect before update on public.staff_role_assignments
  for each row execute function private.protect_columns(
    'staff_member_id', 'role_id', 'division_id', 'location_id', 'granted_by', 'created_at');

-- The role's scope decides whether a division is required (the check spans tables).
create function private.check_assignment_scope()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_scope public.role_scope;
begin
  select r.scope into v_scope from public.roles r where r.id = new.role_id;
  if (v_scope = 'platform' and new.division_id is not null)
     or (v_scope = 'division' and new.division_id is null) then
    raise exception 'MAKOLA_INVALID_SCOPE: a % role % a division', v_scope,
      case when v_scope = 'platform' then 'cannot take' else 'needs' end
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger staff_role_assignments_check_scope
  before insert on public.staff_role_assignments
  for each row execute function private.check_assignment_scope();

-- ---------------------------------------------------------------------------
-- Set-based permission helpers (ADR-036). Policies call them wrapped in
-- (select ...) so Postgres evaluates them once per statement.
-- ---------------------------------------------------------------------------

-- Every (permission, outlet) the caller holds right now. Empty unless the JWT is
-- a staff account, the staff member is active, the session is younger than 12 h,
-- and (for MFA permissions) the session is aal2.
create function private.my_grants()
returns table (
  permission_key text,
  division_location_id uuid,
  division_id uuid,
  location_id uuid,
  all_divisions boolean,
  all_locations boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct
    p.key,
    dl.id,
    dl.division_id,
    dl.location_id,
    a.division_id is null,
    a.location_id is null
  from public.staff_members sm
  join public.staff_role_assignments a on a.staff_member_id = sm.id and a.revoked_at is null
  join public.role_permissions rp on rp.role_id = a.role_id
  join public.permissions p on p.key = rp.permission_key
  join public.division_locations dl
    on (a.division_id is null or dl.division_id = a.division_id)
   and (a.location_id is null or dl.location_id = a.location_id)
  where sm.auth_user_id = (select auth.uid())
    and private.is_staff_jwt()
    and sm.status = 'active'
    and private.staff_session_is_fresh()
    and (not p.requires_mfa or coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2')
    and (not p.cross_division or a.division_id is null);
$$;

-- Outlets (division_locations) where the caller holds the permission.
create function private.my_outlets(p_permission text)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct g.division_location_id), '{}')
  from private.my_grants() g
  where g.permission_key = p_permission;
$$;

-- Locations where the caller holds the permission. Cross-division permissions
-- (orders.view.all, platform.manage) come only from assignments without a
-- division, which my_grants() already enforces.
create function private.my_locations(p_permission text)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct g.location_id), '{}')
  from private.my_grants() g
  where g.permission_key = p_permission;
$$;

-- Single check, for use inside functions.
create function private.has_permission(p_permission text, p_division_location_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.my_grants() g
    where g.permission_key = p_permission and g.division_location_id = p_division_location_id
  );
$$;

-- Platform-wide check: the permission is held through an assignment that covers
-- every division and every location (platform.manage, platform audit rows).
create function private.has_platform_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.my_grants() g
    where g.permission_key = p_permission and g.all_divisions and g.all_locations
  );
$$;

-- The outlets an existing staff member's active assignments cover (scope checks
-- on staff rows: a manager sees the staff who work in their outlets).
create function private.staff_member_outlets(p_staff_member_id uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct dl.id), '{}')
  from public.staff_role_assignments a
  join public.division_locations dl
    on (a.division_id is null or dl.division_id = a.division_id)
   and (a.location_id is null or dl.location_id = a.location_id)
  where a.staff_member_id = p_staff_member_id and a.revoked_at is null;
$$;

revoke all on function
  private.is_staff_jwt(),
  private.staff_session_is_fresh(),
  private.my_grants(),
  private.my_outlets(text),
  private.my_locations(text),
  private.has_permission(text, uuid),
  private.has_platform_permission(text),
  private.staff_member_outlets(uuid)
from public;

-- RLS policies run as the caller, so the API roles need EXECUTE on the helpers
-- they reference. The private schema itself is not exposed through the Data API.
grant usage on schema private to anon, authenticated;
grant execute on function
  private.is_staff_jwt(),
  private.staff_session_is_fresh(),
  private.my_grants(),
  private.my_outlets(text),
  private.my_locations(text),
  private.has_permission(text, uuid),
  private.has_platform_permission(text),
  private.staff_member_outlets(uuid)
to anon, authenticated;

-- ---------------------------------------------------------------------------
-- api.my_access(): the caller's permissions per outlet, for UI gating only.
-- The database re-checks every permission on every call.
-- ---------------------------------------------------------------------------
create function api.my_access()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'account_type', case when private.is_staff_jwt() then 'staff'
                         when (select auth.uid()) is not null then 'customer'
                         else 'anonymous' end,
    'aal', (select auth.jwt()) ->> 'aal',
    'staff', (
      select jsonb_build_object(
        'id', sm.id,
        'username', sm.username,
        'display_name', sm.display_name,
        'status', sm.status,
        'must_change_password', sm.must_change_password,
        'session_fresh', private.staff_session_is_fresh()
      )
      from public.staff_members sm
      where sm.auth_user_id = (select auth.uid()) and private.is_staff_jwt()
    ),
    'outlets', coalesce((
      select jsonb_agg(o order by o ->> 'division_code', o ->> 'location_id')
      from (
        select jsonb_build_object(
          'division_location_id', g.division_location_id,
          'division_id', g.division_id,
          'division_code', d.code,
          'location_id', g.location_id,
          'permissions', jsonb_agg(distinct g.permission_key)
        ) as o
        from private.my_grants() g
        join public.divisions d on d.id = g.division_id
        group by g.division_location_id, g.division_id, d.code, g.location_id
      ) x
    ), '[]'::jsonb),
    'platform_permissions', coalesce((
      select jsonb_agg(distinct g.permission_key)
      from private.my_grants() g
      where g.all_divisions and g.all_locations
    ), '[]'::jsonb)
  );
$$;

grant execute on function api.my_access() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.staff_members enable row level security;
alter table public.permissions enable row level security;
alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.staff_role_assignments enable row level security;

create policy profiles_own on public.profiles for select to authenticated
  using (id = (select auth.uid()));

-- Staff: own row, or rows of staff working in outlets where the caller has
-- staff.view. Unassigned staff are visible to holders of staff.view at every outlet.
create policy staff_members_read on public.staff_members for select to authenticated
  using (
    auth_user_id = (select auth.uid())
    or private.staff_member_outlets(id) && (select private.my_outlets('staff.view'))
    or (cardinality(private.staff_member_outlets(id)) = 0
        and (select private.has_platform_permission('staff.view')))
  );

create policy staff_role_assignments_read on public.staff_role_assignments for select to authenticated
  using (
    staff_member_id in (select sm.id from public.staff_members sm where sm.auth_user_id = (select auth.uid()))
    or exists (
      select 1 from public.division_locations dl
      where (staff_role_assignments.division_id is null
             or dl.division_id = staff_role_assignments.division_id)
        and (staff_role_assignments.location_id is null
             or dl.location_id = staff_role_assignments.location_id)
        and dl.id = any ((select private.my_outlets('staff.view'))::uuid[])
    )
  );

-- The catalogue of roles and permissions is readable by any staff session.
create policy permissions_read on public.permissions for select to authenticated
  using ((select private.is_staff_jwt()));
create policy roles_read on public.roles for select to authenticated
  using ((select private.is_staff_jwt()));
create policy role_permissions_read on public.role_permissions for select to authenticated
  using ((select private.is_staff_jwt()));

grant select on public.profiles, public.staff_members, public.permissions, public.roles,
  public.role_permissions, public.staff_role_assignments to authenticated;

-- Tables from 0001 and 0002 whose policies need the helpers above.
create policy prep_stations_read on public.prep_stations for select to authenticated
  using (
    division_location_id = any ((select private.my_outlets('settings.view'))::uuid[])
    or division_location_id = any ((select private.my_outlets('orders.view'))::uuid[])
  );
grant select on public.prep_stations to authenticated;

create policy audit_logs_read on public.audit_logs for select to authenticated
  using (
    (division_id is null and location_id is null
      and (select private.has_platform_permission('audit.view')))
    or (division_id is null and location_id = any ((select private.my_locations('audit.view'))::uuid[]))
    or (division_id is not null and exists (
      select 1 from public.division_locations dl
      where dl.division_id = audit_logs.division_id
        and (audit_logs.location_id is null or dl.location_id = audit_logs.location_id)
        and dl.id = any ((select private.my_outlets('audit.view'))::uuid[])
    ))
  );
grant select on public.audit_logs to authenticated;

-- ---------------------------------------------------------------------------
-- Permission catalogue (SECURITY §3). Adding a key is a migration.
-- ---------------------------------------------------------------------------
insert into public.permissions (key, module, description, scope, is_sensitive, requires_mfa, cross_division) values
  ('catalogue.view',              'catalogue', 'View products, offerings and prices (including drafts) for the division', 'outlet', false, false, false),
  ('catalogue.edit',              'catalogue', 'Create and edit offerings, categories, modifiers and images in the division', 'outlet', false, false, false),
  ('catalogue.availability',      'catalogue', 'Toggle an offering''s availability at an outlet', 'outlet', false, false, false),
  ('catalogue.price',             'catalogue', 'Set offering and modifier prices (division default or location override)', 'outlet', true, true, false),
  ('catalogue.shared.edit',       'catalogue', 'Edit the identity of a product offered by more than one division', 'outlet', true, true, false),
  ('catalogue.archive',           'catalogue', 'Archive offerings and products', 'outlet', true, true, false),
  ('orders.view',                 'orders',    'View fulfillment groups and items for the outlet', 'outlet', false, false, false),
  ('orders.view.all',             'orders',    'View whole transactions (every group, totals, payments) at a location', 'location', true, false, true),
  ('orders.fulfill',              'orders',    'Accept, start, mark ready, undo and complete groups; change pickup time or phone before ready', 'outlet', false, false, false),
  ('orders.cancel',               'orders',    'Cancel pending or held groups', 'outlet', false, false, false),
  ('orders.cancel.after_accept',  'orders',    'Cancel accepted, preparing or ready groups', 'outlet', true, true, false),
  ('pos.access',                  'pos',       'Sign in to the POS app', 'outlet', false, false, false),
  ('pos.order.create',            'pos',       'Submit POS orders containing items of the outlet', 'outlet', false, false, false),
  ('pos.order.override_cutoff',   'pos',       'Place a POS order after the last-order cutoff', 'outlet', false, false, false),
  ('pos.payment.record',          'pos',       'Record that an order was paid at the counter (full amount)', 'outlet', false, false, false),
  ('pos.order.void_unpaid',       'pos',       'Void an unpaid POS order', 'outlet', true, false, false),
  ('customers.view',              'customers', 'Look up customers and their history', 'outlet', true, false, false),
  ('customers.create',            'customers', 'Create customers (POS)', 'outlet', false, false, false),
  ('customers.manage',            'customers', 'Edit, merge and block customers', 'outlet', true, true, false),
  ('inventory.view',              'inventory', 'View stock levels', 'outlet', false, false, false),
  ('inventory.adjust',            'inventory', 'Adjust stock and record receipts', 'outlet', true, true, false),
  ('payments.view',               'payments',  'View payment details', 'outlet', true, false, false),
  ('payments.refund',             'payments',  'Issue refunds (item-level or amount)', 'outlet', true, true, false),
  ('reports.view',                'reports',   'Sales and operational reports for the outlet', 'outlet', false, false, false),
  ('settings.view',               'settings',  'View outlet settings, hours, fees and prep stations', 'outlet', false, false, false),
  ('settings.edit',               'settings',  'Edit outlet settings, hours, fees and prep stations', 'outlet', true, true, false),
  ('staff.view',                  'staff',     'View staff within scope', 'outlet', false, false, false),
  ('staff.manage',                'staff',     'Invite, suspend, reset passwords and assign roles within scope', 'outlet', true, true, false),
  ('devices.view',                'devices',   'View devices, health and print status at a location', 'location', false, false, false),
  ('devices.manage',              'devices',   'Create and pair devices, rotate and revoke tokens, configure KDS screens', 'location', true, true, false),
  ('print.view',                  'print',     'View printers, routes and the print queue', 'location', false, false, false),
  ('print.configure',             'print',     'Add or edit printers and print routes; test prints', 'location', true, true, false),
  ('print.reprint',               'print',     'Reprint or manually print documents for orders the caller may view', 'outlet', false, false, false),
  ('audit.view',                  'audit',     'View audit logs', 'outlet', true, true, false),
  ('platform.manage',             'platform',  'Divisions, locations, outlets, tax categories and rates, platform settings', 'platform', true, true, true);

-- ---------------------------------------------------------------------------
-- System roles (SECURITY §4)
-- ---------------------------------------------------------------------------
insert into public.roles (key, name, description, scope, is_system) values
  ('platform_admin',   'Platform admin',   'Everything, all divisions and locations (MFA required)', 'platform', true),
  ('location_manager', 'Location manager', 'Whole transactions, devices, printing, reports and audit for a location', 'platform', true),
  ('division_manager', 'Division manager', 'Runs one division: catalogue, orders, customers, inventory, payments, settings, staff', 'division', true),
  ('division_staff',   'Division staff',   'Fulfils orders and toggles availability for one division', 'division', true),
  ('cashier',          'Cashier',          'Sells one division''s items on the POS (assign once per division)', 'division', true),
  ('pos_supervisor',   'POS supervisor',   'Cashier plus cutoff overrides, voids and cancellations; whole transactions when assigned without a division', 'any', true),
  ('viewer',           'Viewer',           'Read-only catalogue, orders and reports for one division', 'division', true);

insert into public.role_permissions (role_id, permission_key)
select r.id, p.key
from public.roles r
join public.permissions p on
  case r.key
    when 'platform_admin' then true
    when 'location_manager' then p.key in (
      'orders.view.all', 'devices.view', 'devices.manage', 'print.view', 'print.configure',
      'print.reprint', 'reports.view', 'audit.view')
    when 'division_manager' then (
      p.module in ('catalogue', 'customers', 'inventory', 'payments', 'settings')
      or (p.module = 'orders' and p.key <> 'orders.view.all')
      or p.key in ('reports.view', 'staff.view', 'staff.manage', 'audit.view',
                   'print.reprint', 'devices.view', 'print.view'))
    when 'division_staff' then p.key in (
      'catalogue.view', 'catalogue.availability', 'orders.view', 'orders.fulfill',
      'orders.cancel', 'customers.view', 'print.reprint')
    when 'cashier' then p.key in (
      'pos.access', 'pos.order.create', 'pos.payment.record', 'customers.view',
      'customers.create', 'orders.view', 'print.reprint')
    when 'pos_supervisor' then p.key in (
      'pos.access', 'pos.order.create', 'pos.payment.record', 'customers.view',
      'customers.create', 'orders.view', 'print.reprint',
      'orders.view.all', 'pos.order.override_cutoff', 'pos.order.void_unpaid', 'orders.cancel')
    when 'viewer' then p.key in ('catalogue.view', 'orders.view', 'reports.view')
    else false
  end;
