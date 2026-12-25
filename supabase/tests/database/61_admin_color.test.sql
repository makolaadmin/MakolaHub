-- The color of Makola Admin (0127; ADR-118): only the admin with two-step verification changes it,
-- and the change is logged.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;
create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text, p_app text, p_role text, p_division text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@test.invalid',
          '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, p_app from f;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select v_staff, r.id, (select d.id from public.divisions d where d.code = p_division),
         case when p_role = 'platform_admin' then null else pg_temp.id('1') end
  from public.roles r where r.key = p_role;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.as_user(p_name text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
select pg_temp.add_user('boss', 'admin', 'platform_admin', null);
select pg_temp.add_user('manager', 'admin', 'division_manager', 'kitchen');
insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
select u.staff_id, r.id, d.id, pg_temp.id('1') from t_users u, public.roles r, public.divisions d
where u.name = 'manager' and r.key = 'division_manager' and d.code = 'store';
select pg_temp.add_user('cash', 'pos', 'cashier', 'kitchen');
grant select on t_users to authenticated;
grant execute on all functions in schema pg_temp to authenticated, anon;
update public.platform_settings set admin_color = 'red';

select ok(not has_function_privilege('anon', 'api.save_admin_color(text)', 'execute'), 'staff only');
select ok(not has_table_privilege('authenticated', 'public.platform_settings', 'insert, update, delete'),
          'the settings are changed only through functions');

set local role authenticated;
select pg_temp.as_user('cash');
select throws_like($$select api.save_admin_color('blue')$$, 'MAKOLA_FORBIDDEN%', 'not a cashier');
select pg_temp.as_user('manager', 'aal2');
select throws_like($$select api.save_admin_color('blue')$$, 'MAKOLA_FORBIDDEN%', 'not a manager');
select pg_temp.as_user('boss');
select throws_like($$select api.save_admin_color('blue')$$, 'MAKOLA_%', 'not the admin without the authenticator code');
select is((select admin_color from public.platform_settings), 'red', 'nothing changed');

select pg_temp.as_user('boss', 'aal2');
select lives_ok($$select api.save_admin_color('blue')$$, 'the admin chooses blue');
select is((select admin_color from public.platform_settings), 'blue', 'it is blue');
select lives_ok($$select api.save_admin_color('blue')$$, 'the same again changes nothing');
select throws_like($$select api.save_admin_color('beige')$$, 'MAKOLA_INVALID_INPUT%', 'only a color on the list');
select throws_like($$select api.save_admin_color(null)$$, 'MAKOLA_INVALID_INPUT%', 'a color is needed');
select pg_temp.as_user('cash');
select is((select admin_color from public.platform_settings), 'blue', 'all staff see it');

reset role;
select is((select jsonb_agg(jsonb_build_array(a.before, a.after)) from public.audit_logs a, t_users u
            where u.name = 'boss' and a.actor_id = u.auth_id and a.action = 'platform.color_changed'),
          '[[{"color": "red"}, {"color": "blue"}]]'::jsonb, 'one line in the audit log');

select * from finish();
rollback;
