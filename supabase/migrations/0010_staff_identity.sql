-- 0010 unified staff identity (ADR-040, ADR-047; SECURITY_AND_PERMISSIONS §8, §12;
-- DATABASE_DESIGN "Unified staff identity and workspaces").
-- Application entry permission, approvable permissions, individual grants, the
-- workspace registry, session families with cross-host handoff, manager approvals
-- and sign-in throttling. Staff sessions count only when the server registered
-- them in a live family that is younger than 12 hours.

-- ---------------------------------------------------------------------------
-- Permission catalogue changes
-- ---------------------------------------------------------------------------
alter table public.permissions add column approvable boolean not null default false;

comment on column public.permissions.approvable is
  'A manager present at the device may approve one action of this kind for a caller '
  'who lacks the permission (SECURITY §12.6).';

insert into public.permissions (key, module, description, scope, is_sensitive, requires_mfa, cross_division) values
  ('admin.access', 'admin', 'Sign in to the admin back office', 'outlet', false, false, false);

insert into public.role_permissions (role_id, permission_key)
select r.id, 'admin.access'
from public.roles r
where r.key in ('platform_admin', 'location_manager', 'division_manager', 'division_staff', 'viewer');

update public.permissions set approvable = true
where key in ('orders.cancel.after_accept', 'pos.order.override_cutoff', 'pos.order.void_unpaid', 'payments.refund');

-- ---------------------------------------------------------------------------
-- Individual permission grants (SECURITY §12.5)
-- ---------------------------------------------------------------------------
create table public.staff_permission_grants (
  id uuid primary key default gen_random_uuid(),
  staff_member_id uuid not null references public.staff_members (id),
  permission_key text not null references public.permissions (key),
  division_id uuid references public.divisions (id),   -- null = all divisions
  location_id uuid references public.locations (id),   -- null = all locations
  granted_by uuid references public.staff_members (id),
  reason text not null check (char_length(reason) between 1 and 300),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references public.staff_members (id),
  check (revoked_by is null or revoked_at is not null),
  check (expires_at is null or expires_at > created_at)
);

comment on table public.staff_permission_grants is
  'One permission for one employee, optionally time-limited. Counts like a role assignment '
  'while unrevoked and unexpired (ADR-047).';

create index staff_permission_grants_staff_member_idx on public.staff_permission_grants (staff_member_id);
create index staff_permission_grants_permission_idx on public.staff_permission_grants (permission_key);
create index staff_permission_grants_division_idx on public.staff_permission_grants (division_id);
create index staff_permission_grants_location_idx on public.staff_permission_grants (location_id);
create index staff_permission_grants_granted_by_idx on public.staff_permission_grants (granted_by);
create index staff_permission_grants_revoked_by_idx on public.staff_permission_grants (revoked_by);

-- Only revocation may change a grant; a new scope or expiry is a new row.
create trigger staff_permission_grants_protect before update on public.staff_permission_grants
  for each row execute function private.protect_columns(
    'staff_member_id', 'permission_key', 'division_id', 'location_id', 'granted_by', 'reason',
    'expires_at', 'created_at');

-- ---------------------------------------------------------------------------
-- Workspaces (SECURITY §12.2). The registry mirrors @makola/config/workspaces.ts;
-- a Vitest check compares the two through the marked block below.
-- ---------------------------------------------------------------------------
create table public.workspaces (
  key text primary key check (key ~ '^[a-z]+(\.[a-z_]+)+$' and char_length(key) <= 60),
  app text not null check (app in ('admin', 'pos')),
  path text not null check (path ~ '^/[a-z0-9/_-]*$' and char_length(path) <= 100),
  label text not null check (char_length(label) between 1 and 60),
  description text not null check (char_length(description) between 1 and 200),
  instance_scope text not null check (instance_scope in ('none', 'location', 'outlet')),
  -- Division codes are fixed by @makola/config (DivisionCode); divisions rows are seed data.
  division_code text check (division_code in ('kitchen', 'store')),
  required_all text[] not null default '{}',
  required_any text[] not null default '{}',
  availability text not null check (availability in ('live', 'planned')),
  sort_order integer not null,
  check (division_code is null or instance_scope = 'outlet'),
  check (cardinality(required_all) > 0)
);

comment on column public.workspaces.instance_scope is
  'none: one instance (platform-wide permissions); location: one per location; '
  'outlet: one per division-location, optionally limited to division_code.';
comment on column public.workspaces.availability is
  'live: the route exists and enforces its own authorization. planned: listed, not openable.';

create function private.check_workspace_permissions()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from unnest(new.required_all || new.required_any) k(key)
    where not exists (select 1 from public.permissions p where p.key = k.key)
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: workspace % names an unknown permission', new.key
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger workspaces_check_permissions
  before insert or update on public.workspaces
  for each row execute function private.check_workspace_permissions();

-- workspace-registry:begin (keep identical to packages/config/src/workspaces.ts)
insert into public.workspaces
  (key, app, path, label, description, instance_scope, division_code, required_all, required_any, availability, sort_order)
values
  ('pos.register', 'pos', '/', 'POS register', 'Take counter orders and record payments', 'outlet', null, '{pos.access,pos.order.create}', '{}', 'live', 10),
  ('admin.dashboard', 'admin', '/', 'Location dashboard', 'Whole transactions across divisions', 'location', null, '{admin.access,orders.view.all}', '{}', 'live', 20),
  ('admin.kitchen', 'admin', '/kitchen', 'Kitchen management', 'Menu, orders, customers and settings of the Kitchen', 'outlet', 'kitchen', '{admin.access}', '{catalogue.view,orders.view,reports.view,settings.view,staff.view}', 'live', 30),
  ('admin.kitchen.kds', 'admin', '/kitchen/kds', 'Kitchen display', 'Prepare and complete Kitchen orders', 'outlet', 'kitchen', '{admin.access,orders.fulfill}', '{}', 'planned', 40),
  ('admin.store', 'admin', '/store', 'Store management', 'Products, orders, customers and settings of the Store', 'outlet', 'store', '{admin.access}', '{catalogue.view,orders.view,reports.view,settings.view,staff.view}', 'live', 50),
  ('admin.location', 'admin', '/location', 'Devices and printing', 'Devices, printers and the print queue of a location', 'location', null, '{admin.access}', '{devices.view,print.view}', 'live', 60),
  ('admin.platform', 'admin', '/platform', 'Platform settings', 'Divisions, locations, taxes and platform settings', 'none', null, '{admin.access,platform.manage}', '{}', 'live', 70);
-- workspace-registry:end

-- Default workspace: set only by holders of staff.manage (Q-36).
alter table public.staff_members
  add column default_workspace_key text references public.workspaces (key),
  add column default_division_id uuid references public.divisions (id),
  add column default_location_id uuid references public.locations (id);

comment on column public.staff_members.default_workspace_key is
  'Where sign-in lands (with default_division_id/default_location_id). Set by a manager with '
  'staff.manage through api.set_default_workspace (Q-36). Ignored when no longer authorized.';

create index staff_members_default_workspace_idx on public.staff_members (default_workspace_key);
create index staff_members_default_division_idx on public.staff_members (default_division_id);
create index staff_members_default_location_idx on public.staff_members (default_location_id);

-- ---------------------------------------------------------------------------
-- Session families (SECURITY §12.4). One sign-in starts a family; a handoff to
-- another staff host adds a session to it. Sign-out ends the whole family.
-- ---------------------------------------------------------------------------
create table private.staff_session_families (
  id uuid primary key default gen_random_uuid(),
  staff_member_id uuid not null references public.staff_members (id),
  started_at timestamptz not null default now(),
  mfa_verified_at timestamptz,
  ended_at timestamptz,
  end_reason text check (end_reason in ('sign_out', 'suspended', 'deactivated', 'revoked')),
  origin text not null default 'cloud' check (origin in ('cloud', 'site')),
  check ((ended_at is null) = (end_reason is null))
);

create index staff_session_families_staff_member_idx on private.staff_session_families (staff_member_id);

create table private.staff_sessions (
  session_id uuid primary key references auth.sessions (id) on delete cascade,
  family_id uuid not null references private.staff_session_families (id) on delete cascade,
  app text not null check (app in ('admin', 'pos')),
  created_at timestamptz not null default now()
);

create index staff_sessions_family_idx on private.staff_sessions (family_id);

create table private.workspace_handoffs (
  id uuid primary key default gen_random_uuid(),
  secret_hash bytea not null unique,
  family_id uuid not null references private.staff_session_families (id) on delete cascade,
  source_session_id uuid not null,
  workspace_key text not null references public.workspaces (key),
  division_id uuid,
  location_id uuid,
  target_app text not null check (target_app in ('admin', 'pos')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);

create index workspace_handoffs_family_idx on private.workspace_handoffs (family_id, created_at);
create index workspace_handoffs_workspace_idx on private.workspace_handoffs (workspace_key);

-- Sign-in and approval attempts, for throttling (SECURITY §8).
create table private.login_attempts (
  id bigint generated always as identity primary key,
  username extensions.citext not null,
  ip_hash text check (char_length(ip_hash) = 64),
  kind text not null check (kind in ('sign_in', 'approval')),
  succeeded boolean,
  created_at timestamptz not null default now()
);

create index login_attempts_username_idx on private.login_attempts (username, created_at);
create index login_attempts_ip_idx on private.login_attempts (ip_hash, created_at);

-- ---------------------------------------------------------------------------
-- Session helpers
-- ---------------------------------------------------------------------------
create function private.jwt_session_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
$$;

-- The caller's family, while it is live and younger than 12 hours.
create function private.my_session_family()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select f.id
  from private.staff_sessions ss
  join private.staff_session_families f on f.id = ss.family_id
  join auth.sessions s on s.id = ss.session_id
  join public.staff_members sm on sm.id = f.staff_member_id and sm.auth_user_id = s.user_id
  where ss.session_id = private.jwt_session_id()
    and s.user_id = (select auth.uid())
    and f.ended_at is null
    and f.started_at > now() - interval '12 hours';
$$;

-- Replaces the 0003 version: the 12-hour cap now counts from the family's first
-- sign-in, and a session the server did not register (for example one created by
-- calling Supabase Auth directly) never counts.
create or replace function private.staff_session_is_fresh()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.my_session_family() is not null;
$$;

-- MFA for this request: an aal2 JWT, or a TOTP verification recorded on the family
-- (so a handoff does not ask for the code again).
create function private.staff_mfa_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
      or exists (
        select 1 from private.staff_session_families f
        where f.id = private.my_session_family() and f.mfa_verified_at is not null
      );
$$;

-- Every (permission, outlet) an employee's active assignments and grants cover,
-- before session, status and MFA checks. cross_division permissions count only
-- from scopes without a division.
create function private.staff_member_grants(p_staff_member_id uuid)
returns table (
  permission_key text,
  division_location_id uuid,
  division_id uuid,
  location_id uuid,
  all_divisions boolean,
  all_locations boolean,
  requires_mfa boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with scopes as (
    select rp.permission_key, a.division_id, a.location_id
    from public.staff_role_assignments a
    join public.role_permissions rp on rp.role_id = a.role_id
    where a.staff_member_id = p_staff_member_id and a.revoked_at is null
    union
    select g.permission_key, g.division_id, g.location_id
    from public.staff_permission_grants g
    where g.staff_member_id = p_staff_member_id
      and g.revoked_at is null
      and (g.expires_at is null or g.expires_at > now())
  )
  select distinct
    p.key, dl.id, dl.division_id, dl.location_id,
    s.division_id is null, s.location_id is null, p.requires_mfa
  from scopes s
  join public.permissions p on p.key = s.permission_key
  join public.division_locations dl
    on (s.division_id is null or dl.division_id = s.division_id)
   and (s.location_id is null or dl.location_id = s.location_id)
  where not p.cross_division or s.division_id is null;
$$;

-- Replaces the 0003 version: adds individual grants, the family-aware session
-- check and family MFA. Same signature, so every policy keeps working.
create or replace function private.my_grants()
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
  with me as (
    select sm.id, private.staff_mfa_ok() as mfa_ok
    from public.staff_members sm
    where sm.auth_user_id = (select auth.uid())
      and private.is_staff_jwt()
      and sm.status = 'active'
      and private.staff_session_is_fresh()
  )
  select distinct g.permission_key, g.division_location_id, g.division_id, g.location_id,
         g.all_divisions, g.all_locations
  from me
  cross join lateral private.staff_member_grants(me.id) g
  where not g.requires_mfa or me.mfa_ok;
$$;

-- Workspace instances an employee is authorized for (§12.2). p_mfa_ok decides
-- whether MFA-marked permissions count.
create function private.staff_workspace_instances(p_staff_member_id uuid, p_mfa_ok boolean)
returns table (workspace_key text, division_id uuid, location_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  with g as (
    select x.permission_key, x.division_location_id, x.location_id, x.all_divisions, x.all_locations
    from private.staff_member_grants(p_staff_member_id) x
    where p_mfa_ok or not x.requires_mfa
  ),
  candidates as (
    select w.key, w.instance_scope, w.required_all, w.required_any,
           dl.id as division_location_id, dl.division_id, dl.location_id
    from public.workspaces w
    join public.division_locations dl on dl.is_active
    join public.divisions d on d.id = dl.division_id and d.is_active
    join public.locations l on l.id = dl.location_id and l.is_active
    where w.instance_scope = 'outlet' and (w.division_code is null or d.code = w.division_code)
    union all
    select w.key, w.instance_scope, w.required_all, w.required_any, null, null, l.id
    from public.workspaces w
    join public.locations l on l.is_active
    where w.instance_scope = 'location'
    union all
    select w.key, w.instance_scope, w.required_all, w.required_any, null, null, null
    from public.workspaces w
    where w.instance_scope = 'none'
  )
  select c.key, c.division_id, c.location_id
  from candidates c
  where not exists (
      select 1 from unnest(c.required_all) k(key)
      where not exists (
        select 1 from g
        where g.permission_key = k.key
          and case c.instance_scope
                when 'outlet' then g.division_location_id = c.division_location_id
                when 'location' then g.location_id = c.location_id
                else g.all_divisions and g.all_locations
              end))
    and (cardinality(c.required_any) = 0 or exists (
      select 1 from g
      where g.permission_key = any (c.required_any)
        and case c.instance_scope
              when 'outlet' then g.division_location_id = c.division_location_id
              when 'location' then g.location_id = c.location_id
              else g.all_divisions and g.all_locations
            end));
$$;

-- The caller's staff row when the session is live (fresh family, active or invited).
create function private.my_live_staff_member()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select sm.id
  from public.staff_members sm
  where sm.auth_user_id = (select auth.uid())
    and private.is_staff_jwt()
    and sm.status in ('active', 'invited')
    and private.staff_session_is_fresh();
$$;

-- Ends a family: marks it ended and deletes its auth sessions, which revokes their
-- refresh tokens. Access tokens that have not expired yet stop counting at once,
-- because staff_session_is_fresh() needs a live family.
create function private.end_session_family(p_family_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.staff_session_families
  set ended_at = now(), end_reason = p_reason
  where id = p_family_id and ended_at is null;

  delete from auth.sessions s
  using private.staff_sessions ss
  where ss.family_id = p_family_id and s.id = ss.session_id;
end;
$$;

-- Suspension and deactivation end every family of the employee at once (§12.5).
create function private.end_families_on_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
begin
  for v_family in
    select f.id from private.staff_session_families f
    where f.staff_member_id = new.id and f.ended_at is null
  loop
    perform private.end_session_family(v_family, new.status::text);
  end loop;
  return new;
end;
$$;

create trigger staff_members_end_families
  after update of status on public.staff_members
  for each row
  when (new.status in ('suspended', 'deactivated') and old.status is distinct from new.status)
  execute function private.end_families_on_status_change();

-- Failed attempts since the last success, within 15 minutes.
create function private.login_throttled(p_username extensions.citext, p_ip_hash text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*) from private.login_attempts a
     where a.username = p_username
       and a.succeeded is distinct from true
       and a.created_at > greatest(
         now() - interval '15 minutes',
         coalesce((select max(b.created_at) from private.login_attempts b
                   where b.username = p_username and b.succeeded), '-infinity'))) >= 5
    or (p_ip_hash is not null and
        (select count(*) from private.login_attempts a
         where a.ip_hash = p_ip_hash
           and a.succeeded is distinct from true
           and a.created_at > now() - interval '15 minutes') >= 20);
$$;

-- ---------------------------------------------------------------------------
-- Server-only functions (service_role through @makola/database/admin)
-- ---------------------------------------------------------------------------

-- Step 1 of username sign-in: records the attempt, applies throttling and returns
-- the synthetic login address. A missing username and a throttled one look the
-- same to the caller (no login_email).
create function api.staff_sign_in_begin(p_username text, p_ip_hash text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_username extensions.citext := lower(btrim(coalesce(p_username, '')));
  v_ip text := case when p_ip_hash ~ '^[0-9a-f]{64}$' then p_ip_hash end;
  v_allowed boolean;
  v_attempt bigint;
  v_email text;
begin
  if char_length(v_username) not between 1 and 64 then
    return jsonb_build_object('attempt_id', null, 'allowed', true, 'login_email', null);
  end if;

  v_allowed := not private.login_throttled(v_username, v_ip);

  insert into private.login_attempts (username, ip_hash, kind)
  values (v_username, v_ip, 'sign_in')
  returning id into v_attempt;

  if v_allowed then
    select u.email into v_email
    from public.staff_members sm
    join auth.users u on u.id = sm.auth_user_id
    where sm.username = v_username
      and sm.status in ('active', 'invited')
      and u.raw_app_meta_data ->> 'account_type' = 'staff';
  end if;

  return jsonb_build_object('attempt_id', v_attempt, 'allowed', v_allowed, 'login_email', v_email);
end;
$$;

create function api.staff_sign_in_finish(p_attempt_id bigint, p_succeeded boolean)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update private.login_attempts set succeeded = p_succeeded
  where id = p_attempt_id and succeeded is null and kind = 'sign_in';
$$;

-- Step 2: registers the session the server just created and starts its family.
create function api.staff_session_start(p_session_id uuid, p_app text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_staff uuid;
  v_family uuid;
begin
  if p_app is null or p_app not in ('admin', 'pos') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown staff app' using errcode = 'P0001';
  end if;

  select sm.id into v_staff
  from auth.sessions s
  join auth.users u on u.id = s.user_id
  join public.staff_members sm on sm.auth_user_id = u.id
  where s.id = p_session_id
    and u.raw_app_meta_data ->> 'account_type' = 'staff'
    and sm.status in ('active', 'invited');
  if v_staff is null then
    raise exception 'MAKOLA_FORBIDDEN: not a staff session' using errcode = 'P0001';
  end if;
  if exists (select 1 from private.staff_sessions where session_id = p_session_id) then
    raise exception 'MAKOLA_INVALID_INPUT: session already registered' using errcode = 'P0001';
  end if;

  insert into private.staff_session_families (staff_member_id) values (v_staff) returning id into v_family;
  insert into private.staff_sessions (session_id, family_id, app) values (p_session_id, v_family, p_app);

  perform private.audit('staff.signed_in', 'staff_member', v_staff, null,
                        jsonb_build_object('app', p_app, 'family_id', v_family));
  return v_family;
end;
$$;

-- Redeems a handoff secret on the target host: single use, unexpired, for this
-- application, family still live, employee active and still authorized.
create function api.redeem_workspace_handoff(p_secret text, p_target_app text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_handoff private.workspace_handoffs;
  v_staff public.staff_members;
  v_family private.staff_session_families;
  v_email text;
begin
  if p_secret is null or p_secret !~ '^[0-9a-f]{64}$' then
    raise exception 'MAKOLA_HANDOFF_INVALID: malformed secret' using errcode = 'P0001';
  end if;

  update private.workspace_handoffs h
  set used_at = now()
  where h.secret_hash = extensions.digest(p_secret, 'sha256')
    and h.used_at is null
    and h.expires_at > now()
  returning * into v_handoff;

  if v_handoff.id is null or v_handoff.target_app is distinct from p_target_app then
    raise exception 'MAKOLA_HANDOFF_INVALID: unknown, used, expired or for another application'
      using errcode = 'P0001';
  end if;

  select * into v_family from private.staff_session_families f
  where f.id = v_handoff.family_id and f.ended_at is null and f.started_at > now() - interval '12 hours';
  select * into v_staff from public.staff_members sm
  where sm.id = v_family.staff_member_id and sm.status = 'active';
  if v_family.id is null or v_staff.id is null or not exists (
    select 1 from private.staff_workspace_instances(v_staff.id, v_family.mfa_verified_at is not null) i
    join public.workspaces w on w.key = i.workspace_key and w.availability = 'live'
    where i.workspace_key = v_handoff.workspace_key
      and i.division_id is not distinct from v_handoff.division_id
      and i.location_id is not distinct from v_handoff.location_id
  ) then
    raise exception 'MAKOLA_HANDOFF_INVALID: session ended or workspace no longer authorized'
      using errcode = 'P0001';
  end if;

  select u.email into v_email from auth.users u where u.id = v_staff.auth_user_id;

  return jsonb_build_object(
    'family_id', v_family.id,
    'staff_member_id', v_staff.id,
    'auth_user_id', v_staff.auth_user_id,
    'login_email', v_email,
    'workspace_key', v_handoff.workspace_key,
    'division_id', v_handoff.division_id,
    'division_code', (select d.code from public.divisions d where d.id = v_handoff.division_id),
    'location_id', v_handoff.location_id
  );
end;
$$;

-- Adds a session minted on the target host to the family.
create function api.staff_session_join(p_session_id uuid, p_family_id uuid, p_app text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_staff uuid;
begin
  if p_app is null or p_app not in ('admin', 'pos') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown staff app' using errcode = 'P0001';
  end if;

  select f.staff_member_id into v_staff
  from private.staff_session_families f
  join public.staff_members sm on sm.id = f.staff_member_id and sm.status = 'active'
  join auth.sessions s on s.user_id = sm.auth_user_id and s.id = p_session_id
  where f.id = p_family_id and f.ended_at is null and f.started_at > now() - interval '12 hours';
  if v_staff is null then
    raise exception 'MAKOLA_HANDOFF_INVALID: family ended or session belongs to someone else'
      using errcode = 'P0001';
  end if;

  insert into private.staff_sessions (session_id, family_id, app) values (p_session_id, p_family_id, p_app);
  perform private.audit('staff.workspace_handoff', 'staff_member', v_staff, null,
                        jsonb_build_object('app', p_app, 'family_id', p_family_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff-facing functions (authenticated)
-- ---------------------------------------------------------------------------

-- The caller's live staff session, or null. Staff layouts call it on every request,
-- so a signed-out family stops working before its access token expires.
create function api.my_staff_session()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'staff_member_id', sm.id,
    'username', sm.username,
    'display_name', sm.display_name,
    'status', sm.status,
    'must_change_password', sm.must_change_password,
    'family_id', f.id,
    'started_at', f.started_at,
    'expires_at', f.started_at + interval '12 hours',
    'app', ss.app,
    'mfa_verified', private.staff_mfa_ok(),
    'mfa_required', exists (select 1 from private.staff_member_grants(sm.id) g where g.requires_mfa)
  )
  from public.staff_members sm
  join private.staff_session_families f on f.id = private.my_session_family()
  join private.staff_sessions ss on ss.session_id = private.jwt_session_id()
  where sm.id = private.my_live_staff_member() and f.staff_member_id = sm.id;
$$;

-- The caller's workspace instances (§12.2), default first-class. UI only: every
-- destination re-checks on the server and in the database.
create function api.my_workspaces()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select sm.id, sm.default_workspace_key, sm.default_division_id, sm.default_location_id
    from public.staff_members sm
    where sm.id = private.my_live_staff_member() and sm.status = 'active'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'key', w.key,
      'app', w.app,
      'path', w.path,
      'label', w.label,
      'description', w.description,
      'division_id', i.division_id,
      'division_code', d.code,
      'division_name', d.name,
      'location_id', i.location_id,
      'location_name', l.name,
      'status', case w.availability when 'live' then 'available' else 'planned' end,
      'is_default', me.default_workspace_key = w.key
                    and me.default_division_id is not distinct from i.division_id
                    and me.default_location_id is not distinct from i.location_id
    ) order by w.sort_order, d.code nulls first, l.name nulls first), '[]'::jsonb)
  from me
  cross join lateral private.staff_workspace_instances(me.id, private.staff_mfa_ok()) i
  join public.workspaces w on w.key = i.workspace_key
  left join public.divisions d on d.id = i.division_id
  left join public.locations l on l.id = i.location_id;
$$;

-- Creates a 60-second, single-use handoff secret to open a workspace on another
-- staff host (§12.4). Returns the secret once; only its SHA-256 is stored.
create function api.create_workspace_handoff(
  p_workspace_key text,
  p_division_id uuid default null,
  p_location_id uuid default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_staff uuid := private.my_live_staff_member();
  v_family uuid := private.my_session_family();
  v_app text;
  v_secret text;
  v_expires timestamptz := now() + interval '60 seconds';
begin
  if v_staff is null or v_family is null
     or not exists (select 1 from public.staff_members where id = v_staff and status = 'active') then
    raise exception 'MAKOLA_FORBIDDEN: no live staff session' using errcode = 'P0001';
  end if;

  select w.app into v_app
  from private.staff_workspace_instances(v_staff, private.staff_mfa_ok()) i
  join public.workspaces w on w.key = i.workspace_key and w.availability = 'live'
  where i.workspace_key = p_workspace_key
    and i.division_id is not distinct from p_division_id
    and i.location_id is not distinct from p_location_id;
  if v_app is null then
    raise exception 'MAKOLA_FORBIDDEN: workspace not authorized' using errcode = 'P0001';
  end if;

  if (select count(*) from private.workspace_handoffs h
      where h.family_id = v_family and h.created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'MAKOLA_RATE_LIMITED: too many workspace switches' using errcode = 'P0001';
  end if;

  v_secret := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.workspace_handoffs
    (secret_hash, family_id, source_session_id, workspace_key, division_id, location_id, target_app, expires_at)
  values
    (extensions.digest(v_secret, 'sha256'), v_family, private.jwt_session_id(), p_workspace_key,
     p_division_id, p_location_id, v_app, v_expires);

  return jsonb_build_object(
    'secret', v_secret,
    'target_app', v_app,
    'workspace_key', p_workspace_key,
    'division_id', p_division_id,
    'location_id', p_location_id,
    'expires_at', v_expires
  );
end;
$$;

-- Records a TOTP verification on the family once this session reached aal2, so
-- the other staff hosts of the family do not ask again.
create function api.record_session_mfa()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_family uuid := private.my_session_family();
begin
  if v_family is null or coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    raise exception 'MAKOLA_MFA_REQUIRED: verify the authenticator code first' using errcode = 'P0001';
  end if;
  update private.staff_session_families set mfa_verified_at = now()
  where id = v_family and mfa_verified_at is null;
end;
$$;

-- Sign-out on any staff host ends the whole family (§12.4).
create function api.end_my_session_family()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_staff uuid;
begin
  if not private.is_staff_jwt() then
    raise exception 'MAKOLA_FORBIDDEN: not a staff session' using errcode = 'P0001';
  end if;

  select ss.family_id, f.staff_member_id into v_family, v_staff
  from private.staff_sessions ss
  join private.staff_session_families f on f.id = ss.family_id
  join auth.sessions s on s.id = ss.session_id
  where ss.session_id = private.jwt_session_id() and s.user_id = (select auth.uid());

  if v_family is null then
    delete from auth.sessions where id = private.jwt_session_id() and user_id = (select auth.uid());
    return;
  end if;

  perform private.end_session_family(v_family, 'sign_out');
  perform private.audit('staff.signed_out', 'staff_member', v_staff, null,
                        jsonb_build_object('family_id', v_family));
end;
$$;

-- Sets (or clears, with a null key) another employee's default workspace (Q-36).
-- The caller needs staff.manage over the employee and over the chosen instance.
create function api.set_default_workspace(
  p_staff_member_id uuid,
  p_workspace_key text,
  p_division_id uuid default null,
  p_location_id uuid default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_outlet uuid;
begin
  if not (
    private.staff_member_outlets(p_staff_member_id) && private.my_outlets('staff.manage')
    or private.has_platform_permission('staff.manage')
  ) then
    raise exception 'MAKOLA_FORBIDDEN: staff.manage required for this employee' using errcode = 'P0001';
  end if;

  if p_workspace_key is not null then
    if not exists (
      select 1 from private.staff_workspace_instances(p_staff_member_id, true) i
      where i.workspace_key = p_workspace_key
        and i.division_id is not distinct from p_division_id
        and i.location_id is not distinct from p_location_id
    ) then
      raise exception 'MAKOLA_INVALID_INPUT: the employee is not authorized for that workspace'
        using errcode = 'P0001';
    end if;

    -- The chosen instance must also lie within the caller's own staff.manage scope.
    select dl.id into v_outlet from public.division_locations dl
    where dl.division_id = p_division_id and dl.location_id = p_location_id;
    if not (
      private.has_platform_permission('staff.manage')
      or (v_outlet is not null and v_outlet = any (private.my_outlets('staff.manage')))
      or (p_division_id is null and p_location_id is not null
          and p_location_id = any (private.my_locations('staff.manage')))
    ) then
      raise exception 'MAKOLA_FORBIDDEN: workspace outside your staff.manage scope' using errcode = 'P0001';
    end if;
  end if;

  select jsonb_build_object('key', default_workspace_key, 'division_id', default_division_id,
                            'location_id', default_location_id)
  into v_before from public.staff_members where id = p_staff_member_id;

  update public.staff_members
  set default_workspace_key = p_workspace_key,
      default_division_id = case when p_workspace_key is null then null else p_division_id end,
      default_location_id = case when p_workspace_key is null then null else p_location_id end
  where id = p_staff_member_id;

  perform private.audit('staff.default_workspace_set', 'staff_member', p_staff_member_id, v_before,
                        jsonb_build_object('key', p_workspace_key, 'division_id', p_division_id,
                                           'location_id', p_location_id),
                        p_division_id, p_location_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Manager approvals (SECURITY §12.6)
-- ---------------------------------------------------------------------------
create type public.approval_method as enum ('password', 'password_totp', 'pin');

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  action_key text not null references public.permissions (key),
  target_type text not null check (char_length(target_type) between 1 and 60),
  target_id uuid not null,
  division_location_id uuid not null references public.division_locations (id),
  requested_by_session uuid not null,
  requester_staff_id uuid not null references public.staff_members (id),
  approver_staff_id uuid not null references public.staff_members (id),
  method public.approval_method not null,
  reason text check (char_length(reason) <= 300),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  check (approver_staff_id <> requester_staff_id),
  check (expires_at > created_at)
);

comment on table public.approvals is
  'Single-use manager approvals: valid 2 minutes, bound to the action, target, outlet and '
  'requesting session. Created by api.create_approval, consumed by private.consume_approval.';

create index approvals_action_idx on public.approvals (action_key);
create index approvals_division_location_idx on public.approvals (division_location_id);
create index approvals_requester_idx on public.approvals (requester_staff_id);
create index approvals_approver_idx on public.approvals (approver_staff_id);

-- Only consumption changes an approval.
create trigger approvals_protect before update on public.approvals
  for each row execute function private.protect_columns(
    'action_key', 'target_type', 'target_id', 'division_location_id', 'requested_by_session',
    'requester_staff_id', 'approver_staff_id', 'method', 'reason', 'created_at', 'expires_at');

-- A manager at the device approves one action. The password is checked against
-- the stored hash; no session is created for the manager. Failures are recorded
-- (and returned, not raised, so the record survives) for throttling.
create function api.create_approval(
  p_action_key text,
  p_target_type text,
  p_target_id uuid,
  p_division_location_id uuid,
  p_approver_username text,
  p_approver_password text,
  p_reason text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_requester uuid := private.my_live_staff_member();
  v_permission public.permissions;
  v_username extensions.citext := lower(btrim(coalesce(p_approver_username, '')));
  v_ip text := btrim(split_part(coalesce(private.request_header('x-forwarded-for'), ''), ',', 1));
  v_ip_hash text;
  v_approver public.staff_members;
  v_hash text;
  v_id uuid;
  v_expires timestamptz := now() + interval '2 minutes';
  v_outlet public.division_locations;
begin
  if v_requester is null
     or not exists (select 1 from public.staff_members where id = v_requester and status = 'active') then
    raise exception 'MAKOLA_FORBIDDEN: no live staff session' using errcode = 'P0001';
  end if;

  select * into v_permission from public.permissions where key = p_action_key;
  if v_permission.key is null or not v_permission.approvable then
    raise exception 'MAKOLA_INVALID_INPUT: % cannot be approved by a manager', p_action_key
      using errcode = 'P0001';
  end if;
  if v_permission.requires_mfa then
    -- TOTP-verified approvals arrive with the POS approval screen (M2.8).
    raise exception 'MAKOLA_MFA_REQUIRED: % needs the approver''s authenticator code', p_action_key
      using errcode = 'P0001';
  end if;

  select * into v_outlet from public.division_locations where id = p_division_location_id;
  if v_outlet.id is null or p_target_id is null or char_length(coalesce(p_target_type, '')) not between 1 and 60 then
    raise exception 'MAKOLA_INVALID_INPUT: approval target' using errcode = 'P0001';
  end if;

  v_ip_hash := case when v_ip <> '' then encode(extensions.digest(v_ip, 'sha256'), 'hex') end;
  if private.login_throttled(v_username, v_ip_hash) then
    raise exception 'MAKOLA_RATE_LIMITED: too many attempts, try again later' using errcode = 'P0001';
  end if;

  select sm.* into v_approver
  from public.staff_members sm
  where sm.username = v_username and sm.status = 'active';
  select u.encrypted_password into v_hash
  from auth.users u
  where u.id = v_approver.auth_user_id and u.raw_app_meta_data ->> 'account_type' = 'staff';

  if v_hash is null or v_hash = '' or extensions.crypt(coalesce(p_approver_password, ''), v_hash) <> v_hash then
    insert into private.login_attempts (username, ip_hash, kind, succeeded)
    values (v_username, v_ip_hash, 'approval', false);
    return jsonb_build_object('ok', false, 'reason', 'invalid_credentials');
  end if;

  if v_approver.id = v_requester then
    raise exception 'MAKOLA_FORBIDDEN: you cannot approve your own request' using errcode = 'P0001';
  end if;

  insert into private.login_attempts (username, ip_hash, kind, succeeded)
  values (v_username, v_ip_hash, 'approval', true);

  if not exists (
    select 1 from private.staff_member_grants(v_approver.id) g
    where g.permission_key = p_action_key and g.division_location_id = p_division_location_id
  ) then
    return jsonb_build_object('ok', false, 'reason', 'approver_not_authorized');
  end if;

  insert into public.approvals (action_key, target_type, target_id, division_location_id, requested_by_session,
                                requester_staff_id, approver_staff_id, method, reason, expires_at)
  values (p_action_key, p_target_type, p_target_id, p_division_location_id, private.jwt_session_id(),
          v_requester, v_approver.id, 'password', nullif(btrim(p_reason), ''), v_expires)
  returning id into v_id;

  perform private.audit('approval.granted', 'approval', v_id, null,
                        jsonb_build_object('action', p_action_key, 'target_type', p_target_type,
                                           'target_id', p_target_id, 'requester', v_requester,
                                           'approver', v_approver.id),
                        v_outlet.division_id, v_outlet.location_id);

  return jsonb_build_object('ok', true, 'approval_id', v_id, 'expires_at', v_expires,
                            'approver_display_name', v_approver.display_name);
end;
$$;

-- Called inside an action's RPC: consumes the approval atomically or raises.
-- Returns the approver's staff id for the action's own audit row.
create function private.consume_approval(
  p_approval_id uuid,
  p_action_key text,
  p_target_type text,
  p_target_id uuid,
  p_division_location_id uuid
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_approver uuid;
begin
  update public.approvals a
  set used_at = now()
  where a.id = p_approval_id
    and a.used_at is null
    and a.expires_at > now()
    and a.action_key = p_action_key
    and a.target_type = p_target_type
    and a.target_id = p_target_id
    and a.division_location_id = p_division_location_id
    and a.requested_by_session = private.jwt_session_id()
    and exists (select 1 from public.staff_members sm where sm.id = a.approver_staff_id and sm.status = 'active')
  returning a.approver_staff_id into v_approver;

  if v_approver is null then
    raise exception 'MAKOLA_APPROVAL_INVALID: approval unknown, used, expired or for another action'
      using errcode = 'P0001';
  end if;
  return v_approver;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants and RLS
-- ---------------------------------------------------------------------------
revoke all on function
  private.check_workspace_permissions(),
  private.jwt_session_id(),
  private.my_session_family(),
  private.staff_mfa_ok(),
  private.staff_member_grants(uuid),
  private.staff_workspace_instances(uuid, boolean),
  private.my_live_staff_member(),
  private.end_session_family(uuid, text),
  private.end_families_on_status_change(),
  private.login_throttled(extensions.citext, text),
  private.consume_approval(uuid, text, text, uuid, uuid),
  api.staff_sign_in_begin(text, text),
  api.staff_sign_in_finish(bigint, boolean),
  api.staff_session_start(uuid, text),
  api.redeem_workspace_handoff(text, text),
  api.staff_session_join(uuid, uuid, text),
  api.my_staff_session(),
  api.my_workspaces(),
  api.create_workspace_handoff(text, uuid, uuid),
  api.record_session_mfa(),
  api.end_my_session_family(),
  api.set_default_workspace(uuid, text, uuid, uuid),
  api.create_approval(text, text, uuid, uuid, text, text, text)
from public, anon, authenticated;

-- Helpers that policies or my_grants() reach as the caller.
grant execute on function
  private.jwt_session_id(),
  private.my_session_family(),
  private.staff_mfa_ok(),
  private.staff_member_grants(uuid)
to anon, authenticated;

grant execute on function
  api.my_staff_session(),
  api.my_workspaces(),
  api.create_workspace_handoff(text, uuid, uuid),
  api.record_session_mfa(),
  api.end_my_session_family(),
  api.set_default_workspace(uuid, text, uuid, uuid),
  api.create_approval(text, text, uuid, uuid, text, text, text)
to authenticated;

-- Server-only steps: the web server calls them with the secret key (@makola/database/admin).
grant execute on function
  api.staff_sign_in_begin(text, text),
  api.staff_sign_in_finish(bigint, boolean),
  api.staff_session_start(uuid, text),
  api.redeem_workspace_handoff(text, text),
  api.staff_session_join(uuid, uuid, text)
to service_role;

alter table public.staff_permission_grants enable row level security;
alter table public.workspaces enable row level security;
alter table public.approvals enable row level security;

create policy staff_permission_grants_read on public.staff_permission_grants for select to authenticated
  using (
    staff_member_id in (select sm.id from public.staff_members sm where sm.auth_user_id = (select auth.uid()))
    or exists (
      select 1 from public.division_locations dl
      where (staff_permission_grants.division_id is null or dl.division_id = staff_permission_grants.division_id)
        and (staff_permission_grants.location_id is null or dl.location_id = staff_permission_grants.location_id)
        and dl.id = any ((select private.my_outlets('staff.view'))::uuid[])
    )
  );

create policy workspaces_read on public.workspaces for select to authenticated
  using ((select private.is_staff_jwt()));

create policy approvals_read on public.approvals for select to authenticated
  using (
    requester_staff_id in (select sm.id from public.staff_members sm where sm.auth_user_id = (select auth.uid()))
    or approver_staff_id in (select sm.id from public.staff_members sm where sm.auth_user_id = (select auth.uid()))
    or division_location_id = any ((select private.my_outlets('audit.view'))::uuid[])
  );

grant select on public.staff_permission_grants, public.workspaces, public.approvals to authenticated;

-- Housekeeping: handoffs are useless after a minute, attempts after a month.
select cron.schedule('purge_workspace_handoffs', '23 3 * * *',
  $$delete from private.workspace_handoffs where created_at < now() - interval '1 day'$$);
select cron.schedule('purge_login_attempts', '29 3 * * *',
  $$delete from private.login_attempts where created_at < now() - interval '30 days'$$);
