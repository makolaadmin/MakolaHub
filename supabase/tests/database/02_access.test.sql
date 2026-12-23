-- Identity and access (DATABASE_DESIGN §6, §14; SECURITY §2–4, §8).
-- The my_outlets matrix: division and location scope, MFA, customer JWTs,
-- inactive staff, stale sessions, revoked assignments, cross-division permissions.
begin;
create extension if not exists pgtap with schema extensions;
select plan(59);

-- The local dev seed (supabase/seed/03_dev_staff.sql) uses the same usernames as
-- these fixtures. Rename its accounts inside this transaction (rolled back below).
update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres; rolled back at the end)
-- ---------------------------------------------------------------------------

-- A second location with a Kitchen outlet, to exercise location scope.
insert into public.locations (id, code, name, address_line1, city, region, postal_code, timezone, order_prefix)
values ('00000000-0000-4000-8000-000000000002', 'test-second', 'Second site', '1 Test St',
        'Houston', 'TX', '77001', 'America/Chicago', 'MKB');
insert into public.division_locations (id, division_id, location_id, online_ordering_enabled, pos_enabled)
values ('00000000-0000-4000-8000-00000000a0c3', '00000000-0000-4000-8000-0000000000d1',
        '00000000-0000-4000-8000-000000000002', true, true);

create temp table t_outlets (id uuid primary key, label text not null);
insert into t_outlets values
  ('00000000-0000-4000-8000-00000000a0c1', 'K1'),
  ('00000000-0000-4000-8000-00000000a0c2', 'S1'),
  ('00000000-0000-4000-8000-00000000a0c3', 'K2');
create temp table t_locations (id uuid primary key, label text not null);
insert into t_locations values
  ('00000000-0000-4000-8000-000000000001', 'L1'),
  ('00000000-0000-4000-8000-000000000002', 'L2');
create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);

create function pg_temp.new_auth_user(p_type text) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', v || '@test.invalid',
          case when p_type is null then '{}'::jsonb else jsonb_build_object('account_type', p_type) end,
          '{}'::jsonb, now(), now());
  return v;
end $$;

create function pg_temp.add_user(p_name text, p_type text, p_status public.staff_status default 'active',
                                 p_session_age interval default '1 hour') returns void language plpgsql as $$
declare
  v_auth uuid := pg_temp.new_auth_user(p_type);
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  if p_type = 'staff' then
    insert into public.staff_members (auth_user_id, username, display_name, status)
    values (v_auth, p_name, initcap(p_name), p_status) returning id into v_staff;
  end if;
  insert into auth.sessions (id, user_id, created_at, updated_at)
  values (v_session, v_auth, now() - p_session_age, now());
  if v_staff is not null then
    with f as (insert into private.staff_session_families (staff_member_id, started_at)
               values (v_staff, now() - p_session_age) returning id)
    insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  end if;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;

create function pg_temp.assign(p_name text, p_role text, p_division text default null, p_location text default null)
returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select u.staff_id, r.id,
         (select d.id from public.divisions d where d.code = p_division),
         (select l.id from t_locations l where l.label = p_location)
  from t_users u, public.roles r
  where u.name = p_name and r.key = p_role;
$$;

-- Presents the given user's JWT for the rest of the transaction (or until the next call).
create function pg_temp.as_user(p_name text, p_aal text default 'aal1', p_type text default 'staff')
returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
    'app_metadata', case when p_type is null then '{}'::jsonb else jsonb_build_object('account_type', p_type) end
  )::text, true)
  from t_users u where u.name = p_name;
$$;

create function pg_temp.as_anon() returns void language sql as $$
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
$$;

create function pg_temp.outlets(p_permission text) returns text[] language sql as $$
  select coalesce(array_agg(o.label order by o.label), '{}')
  from unnest(private.my_outlets(p_permission)) x(id) join t_outlets o on o.id = x.id;
$$;

create function pg_temp.locations(p_permission text) returns text[] language sql as $$
  select coalesce(array_agg(l.label order by l.label), '{}')
  from unnest(private.my_locations(p_permission)) x(id) join t_locations l on l.id = x.id;
$$;

select pg_temp.add_user('kstaff', 'staff');
select pg_temp.add_user('kstaff_l1', 'staff');
select pg_temp.add_user('sstaff', 'staff');
select pg_temp.add_user('kmgr', 'staff');
select pg_temp.add_user('unified', 'staff');
select pg_temp.add_user('ksup', 'staff');
select pg_temp.add_user('locsup', 'staff');
select pg_temp.add_user('admin', 'staff');
select pg_temp.add_user('suspended', 'staff', 'suspended');
select pg_temp.add_user('invited', 'staff', 'invited');
select pg_temp.add_user('stale', 'staff', 'active', '13 hours');
select pg_temp.add_user('revoked', 'staff');
select pg_temp.add_user('customer', null);

select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
select pg_temp.assign('kstaff_l1', 'division_staff', 'kitchen', 'L1');
select pg_temp.assign('sstaff', 'division_staff', 'store');
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');
select pg_temp.assign('unified', 'cashier', 'kitchen');
select pg_temp.assign('unified', 'cashier', 'store');
select pg_temp.assign('ksup', 'pos_supervisor', 'kitchen');
select pg_temp.assign('locsup', 'pos_supervisor', null, 'L1');
select pg_temp.assign('admin', 'platform_admin');
select pg_temp.assign('suspended', 'division_staff', 'kitchen');
select pg_temp.assign('invited', 'division_staff', 'kitchen');
select pg_temp.assign('stale', 'division_staff', 'kitchen');
select pg_temp.assign('revoked', 'division_staff', 'kitchen');
update public.staff_role_assignments set revoked_at = now()
where staff_member_id = (select staff_id from t_users where name = 'revoked');

-- ---------------------------------------------------------------------------
-- Catalogue integrity
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.roles r where r.is_system
     and not exists (select 1 from public.role_permissions rp where rp.role_id = r.id)),
  0, 'every system role grants at least one permission');
select is(
  (select count(*)::int from public.role_permissions rp join public.roles r on r.id = rp.role_id
   where r.key = 'platform_admin'),
  (select count(*)::int from public.permissions),
  'platform_admin holds every permission');
select ok(
  not exists (select 1 from public.role_permissions rp join public.roles r on r.id = rp.role_id
              where r.key = 'division_manager' and rp.permission_key = 'orders.view.all'),
  'division_manager does not hold orders.view.all');

-- ---------------------------------------------------------------------------
-- Assignment and account guards
-- ---------------------------------------------------------------------------
select throws_ok($$ select pg_temp.assign('kstaff', 'cashier') $$,
  'P0001', 'MAKOLA_INVALID_SCOPE: a division role needs a division',
  'a division role cannot be assigned without a division');
select throws_ok($$ select pg_temp.assign('kstaff', 'platform_admin', 'kitchen') $$,
  'P0001', 'MAKOLA_INVALID_SCOPE: a platform role cannot take a division',
  'a platform role cannot be assigned to a division');
select throws_ok($$ select pg_temp.assign('kstaff', 'division_staff', 'kitchen') $$,
  '23505', null, 'a duplicate active assignment is rejected');
select lives_ok($$ select pg_temp.assign('revoked', 'division_staff', 'kitchen') $$,
  'a revoked assignment can be granted again');
update public.staff_role_assignments set revoked_at = now()
where staff_member_id = (select staff_id from t_users where name = 'revoked') and revoked_at is null;
select throws_ok(
  $$ update public.staff_role_assignments set role_id = (select id from public.roles where key = 'viewer')
     where staff_member_id = (select staff_id from t_users where name = 'kstaff') $$,
  'P0001', 'MAKOLA_IMMUTABLE: staff_role_assignments.role_id cannot be changed',
  'an assignment cannot be edited into a different role');
select throws_ok(
  $$ insert into public.staff_members (auth_user_id, username, display_name)
     select auth_id, 'sneaky', 'Sneaky' from t_users where name = 'customer' $$,
  'P0001', 'MAKOLA_INVALID_INPUT: staff_members.auth_user_id must reference a staff account',
  'a customer account cannot be linked as staff');
select throws_ok(
  $$ insert into public.staff_members (auth_user_id, username, display_name)
     values (pg_temp.new_auth_user('staff'), 'Bad Name!', 'Bad') $$,
  '23514', null, 'usernames are restricted to a safe pattern');
select ok(
  exists (select 1 from public.profiles p join t_users u on u.auth_id = p.id where u.name = 'customer'),
  'a profile is created for every new auth user');

-- ---------------------------------------------------------------------------
-- my_outlets / my_locations matrix
-- ---------------------------------------------------------------------------
select pg_temp.as_user('kstaff');
select is(pg_temp.outlets('orders.view'), array['K1', 'K2'], 'Kitchen staff: Kitchen outlets at every location');
select is(pg_temp.outlets('catalogue.edit'), '{}'::text[], 'Kitchen staff: no permission outside the role');

select pg_temp.as_user('kstaff_l1');
select is(pg_temp.outlets('orders.view'), array['K1'], 'location-scoped Kitchen staff: Kitchen at L1 only');

select pg_temp.as_user('sstaff');
select is(pg_temp.outlets('orders.view'), array['S1'], 'Store staff: the Store outlet only');

select pg_temp.as_user('kmgr');
select is(pg_temp.outlets('catalogue.edit'), array['K1', 'K2'], 'Kitchen manager: non-MFA permission at aal1');
select is(pg_temp.outlets('catalogue.price'), '{}'::text[], 'Kitchen manager: MFA permission denied at aal1');
select pg_temp.as_user('kmgr', 'aal2');
select is(pg_temp.outlets('catalogue.price'), array['K1', 'K2'], 'Kitchen manager: MFA permission granted at aal2');
select is(pg_temp.locations('devices.view'), array['L1', 'L2'],
  'Kitchen manager: location permission covers the locations of the Kitchen outlets');
select is(pg_temp.locations('orders.view.all'), '{}'::text[], 'Kitchen manager: no whole-transaction view');
select is(pg_temp.outlets('pos.order.create'), array['K1', 'K2'], 'Kitchen manager: sells on the till, own division only (ADR-087)');
select is(pg_temp.outlets('pos.order.void_unpaid'), array['K1', 'K2'], 'Kitchen manager: voids an unpaid order');
select is(pg_temp.locations('customers.create'), array['L1', 'L2'], 'Kitchen manager: adds a customer at the till');

select pg_temp.as_user('unified');
select is(pg_temp.outlets('pos.order.create'), array['K1', 'K2', 'S1'], 'unified cashier: both divisions');

select pg_temp.as_user('ksup');
select is(pg_temp.locations('orders.view.all'), '{}'::text[],
  'division-scoped POS supervisor: cross-division permission does not count');
select is(pg_temp.outlets('pos.order.void_unpaid'), array['K1', 'K2'], 'division-scoped POS supervisor: own division');

select pg_temp.as_user('locsup');
select is(pg_temp.locations('orders.view.all'), array['L1'], 'location POS supervisor: whole transactions at L1');
select is(pg_temp.outlets('pos.order.create'), array['K1', 'S1'], 'location POS supervisor: every outlet at L1');

select pg_temp.as_user('admin');
select is(pg_temp.outlets('orders.view'), array['K1', 'K2', 'S1'], 'platform admin: every outlet');
select ok(not private.has_platform_permission('platform.manage'), 'platform admin: platform.manage needs aal2');
select pg_temp.as_user('admin', 'aal2');
select ok(private.has_platform_permission('platform.manage'), 'platform admin at aal2: platform.manage');
select ok(private.has_permission('settings.edit', '00000000-0000-4000-8000-00000000a0c2'),
  'has_permission: single outlet check');

select pg_temp.as_user('kstaff', 'aal1', null);
select is(pg_temp.outlets('orders.view'), '{}'::text[], 'a staff user presenting a JWT without account_type staff: empty');
select pg_temp.as_user('kstaff', 'aal1', 'customer');
select is(pg_temp.outlets('orders.view'), '{}'::text[], 'a staff user presenting a customer JWT: empty');
select pg_temp.as_user('customer', 'aal1', null);
select is(pg_temp.outlets('orders.view'), '{}'::text[], 'customer JWT: empty');
select pg_temp.as_user('customer', 'aal1', 'staff');
select is(pg_temp.outlets('orders.view'), '{}'::text[], 'customer claiming account_type staff without a staff row: empty');
select pg_temp.as_user('suspended');
select is(pg_temp.outlets('orders.view'), '{}'::text[], 'suspended staff: empty');
select pg_temp.as_user('invited');
select is(pg_temp.outlets('orders.view'), '{}'::text[], 'invited (not yet active) staff: empty');
select pg_temp.as_user('stale');
select is(pg_temp.outlets('orders.view'), '{}'::text[], 'staff session older than 12 hours: empty');
select pg_temp.as_user('revoked');
select is(pg_temp.outlets('orders.view'), '{}'::text[], 'revoked assignment: empty');
select pg_temp.as_anon();
select is(pg_temp.outlets('orders.view'), '{}'::text[], 'anonymous: empty');

-- A JWT whose session was signed out (row deleted) loses staff permissions.
select pg_temp.as_user('kstaff');
delete from auth.sessions where id = (select session_id from t_users where name = 'kstaff');
select is(pg_temp.outlets('orders.view'), '{}'::text[], 'signed-out session: empty');
insert into auth.sessions (id, user_id, created_at, updated_at)
select session_id, auth_id, now(), now() from t_users where name = 'kstaff';
with f as (insert into private.staff_session_families (staff_member_id)
           select staff_id from t_users where name = 'kstaff' returning id)
insert into private.staff_sessions (session_id, family_id, app)
select (select session_id from t_users where name = 'kstaff'), f.id, 'admin' from f;

-- ---------------------------------------------------------------------------
-- api.my_access
-- ---------------------------------------------------------------------------
select pg_temp.as_user('kstaff');
select is(api.my_access() ->> 'account_type', 'staff', 'my_access: account type');
select ok(
  (select bool_and(o -> 'permissions' ? 'orders.view') and count(*) = 2
   from jsonb_array_elements(api.my_access() -> 'outlets') o),
  'my_access: orders.view at both Kitchen outlets');
select pg_temp.as_user('customer', 'aal1', null);
select is(api.my_access() -> 'outlets', '[]'::jsonb, 'my_access: a customer has no outlets');

-- ---------------------------------------------------------------------------
-- RLS as the authenticated role
-- ---------------------------------------------------------------------------
select pg_temp.as_user('kmgr');
set local role authenticated;
select ok(exists (select 1 from public.staff_members where username = 'kstaff'),
  'a Kitchen manager sees Kitchen staff');
select ok(not exists (select 1 from public.staff_members where username = 'sstaff'),
  'a Kitchen manager does not see Store-only staff');
select ok(exists (select 1 from public.prep_stations), 'a Kitchen manager sees Kitchen prep stations');
reset role;

select pg_temp.as_user('sstaff');
set local role authenticated;
select is((select count(*)::int from public.staff_members), 1, 'Store staff see only their own staff row');
select is((select count(*)::int from public.prep_stations), 0, 'Store staff do not see Kitchen prep stations');
reset role;

select pg_temp.as_user('customer', 'aal1', null);
set local role authenticated;
select is((select count(*)::int from public.staff_members), 0, 'a customer sees no staff');
select is((select count(*)::int from public.permissions), 0, 'a customer cannot read the permission catalogue');
select is((select count(*)::int from public.profiles), 1, 'a customer sees only their own profile');
select is(private.my_outlets('orders.view'), '{}'::uuid[], 'authenticated may execute the helpers');
reset role;

-- ---------------------------------------------------------------------------
-- Audit log (only this transaction's rows: a local database also holds rows from e2e runs)
-- ---------------------------------------------------------------------------
select pg_temp.as_anon();
select private.audit('platform.settings_changed', 'platform_settings', null, null, '{"brand_name":"Makola"}');
select pg_temp.as_user('kmgr', 'aal2');
select private.audit('catalogue.price_changed', 'offering', gen_random_uuid(), '{"cents":100}', '{"cents":150}',
  '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-000000000001');
select is(
  (select array_agg(actor_kind::text order by occurred_at, actor_kind) from public.audit_logs where occurred_at = now()),
  array['staff', 'system'],
  'audit rows record the actor kind from the request, not from the caller');
select throws_ok($$ update public.audit_logs set action = 'x.y' $$, 'P0001', null, 'audit rows cannot be updated');
select throws_ok($$ delete from public.audit_logs $$, 'P0001', null, 'audit rows cannot be deleted');

set local role authenticated;
-- The audit log is the admin's only (ADR-080): managers no longer hold audit.view.
select is((select count(*)::int from public.audit_logs where occurred_at = now()), 0,
  'a Kitchen manager at aal2 sees no audit rows (ADR-080)');
reset role;
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select is((select count(*)::int from public.audit_logs where occurred_at = now()), 2, 'a platform admin at aal2 sees every audit row');
reset role;

select * from finish();
rollback;
