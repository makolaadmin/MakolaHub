-- Landing by role and receiving as its own permission (0027, ADR-060).
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);

create function pg_temp.add_staff(p_name text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_session uuid := gen_random_uuid();
  v_staff uuid;
  v_family uuid;
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data,
                          raw_user_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', v_auth || '@test.invalid',
          '', '{"account_type":"staff"}'::jsonb, '{}'::jsonb, now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, p_name, initcap(p_name), 'active') returning id into v_staff;
  insert into private.staff_session_families (staff_member_id, started_at)
  values (v_staff, now() - interval '1 hour') returning id into v_family;
  insert into private.staff_sessions (session_id, family_id, app) values (v_session, v_family, 'admin');
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;

create function pg_temp.as_user(p_name text) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal1',
    'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;

-- 'key:division:via_role' for each of the caller's workspaces.
create function pg_temp.ws() returns text[] language sql as $$
  select coalesce(array_agg(
    (w ->> 'key') || coalesce(':' || (w ->> 'division_code'), '') || ':' || (w ->> 'via_role') order by n), '{}')
  from jsonb_array_elements(api.my_workspaces()) with ordinality x(w, n);
$$;

-- ---------------------------------------------------------------------------
-- inventory.receive
-- ---------------------------------------------------------------------------
select is((select requires_mfa from public.permissions where key = 'inventory.receive'), false,
  'receiving a delivery needs no authenticator');
select is((select requires_mfa from public.permissions where key = 'inventory.adjust'), true,
  'adjusting stock still needs the authenticator');
select ok(exists (select 1 from public.role_permissions rp join public.roles r on r.id = rp.role_id
                  where r.key = 'division_manager' and rp.permission_key = 'inventory.receive'),
  'division managers can receive deliveries');
select ok(not exists (select 1 from public.role_permissions rp join public.roles r on r.id = rp.role_id
                      where r.key = 'cashier' and rp.permission_key = 'inventory.receive'),
  'cashiers cannot receive unless granted');

-- ---------------------------------------------------------------------------
-- via_role: a cashier with an individual Admin grant
-- ---------------------------------------------------------------------------
select pg_temp.add_staff('kofi');
insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
select u.staff_id, r.id, d.id from t_users u, public.roles r, public.divisions d
where u.name = 'kofi' and r.key = 'cashier' and d.code = 'kitchen';
insert into public.staff_permission_grants (staff_member_id, permission_key, division_id, reason)
select u.staff_id, p.key, d.id, 'Covers deliveries on Saturdays'
from t_users u, public.divisions d, unnest(array['admin.access', 'catalogue.view', 'inventory.receive']) p(key)
where u.name = 'kofi' and d.code = 'kitchen';

select pg_temp.as_user('kofi');
select ok(pg_temp.ws() @> array['pos.register:kitchen:true'], 'the register comes from the cashier role');
select ok(pg_temp.ws() @> array['admin.kitchen:kitchen:false'], 'Admin comes only from the grant');

-- A role that opens Admin marks it as role access.
select set_config('request.jwt.claims', '', true);
insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
select u.staff_id, r.id, d.id from t_users u, public.roles r, public.divisions d
where u.name = 'kofi' and r.key = 'division_manager' and d.code = 'kitchen';
select pg_temp.as_user('kofi');
select ok(pg_temp.ws() @> array['admin.kitchen:kitchen:true'], 'a manager role opens Admin by role');

-- Workspace instances are unchanged by the new function (same rules as 0010).
select set_config('request.jwt.claims', '', true);
select is(
  (select array_agg(x order by x) from (
     select workspace_key || coalesce(division_id::text, '') || coalesce(location_id::text, '') as x
     from private.workspace_instances_from((select staff_id from t_users where name = 'kofi'), true, false)) a),
  (select array_agg(x order by x) from (
     select workspace_key || coalesce(division_id::text, '') || coalesce(location_id::text, '') as x
     from private.staff_workspace_instances((select staff_id from t_users where name = 'kofi'), true)) b),
  'with grants counted, the new function matches staff_workspace_instances');

select * from finish();
rollback;
