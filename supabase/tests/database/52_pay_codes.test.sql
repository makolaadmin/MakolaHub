-- The shop's payment codes (0103; ADR-111): only the admin with two-step verification changes where
-- customers pay, every change is logged, and the till can read them.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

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
delete from public.location_pay_codes;

-- A PNG's first bytes and some more; the app makes the real one.
create function pg_temp.png(p text) returns text language sql as $$
  select encode('\x89504e470d0a1a0a'::bytea || convert_to(repeat(p, 200), 'utf8'), 'base64');
$$;
grant select on t_users to authenticated;
grant execute on all functions in schema pg_temp to authenticated, anon;

select ok(not has_function_privilege('anon', 'api.pay_codes(uuid)', 'execute')
          and not has_function_privilege('anon', 'api.save_pay_code(uuid, text, text)', 'execute'), 'staff only');
select ok(not has_table_privilege('authenticated', 'public.location_pay_codes', 'select, insert, update, delete'),
          'the table is reached only through the functions');

-- ── Who may change where the money goes ─────────────────────────────────────
select pg_temp.as_user('cash');
set local role authenticated;
select throws_like($$ select api.save_pay_code(pg_temp.id('1'), 'Zelle', pg_temp.png('a')) $$,
  'MAKOLA_FORBIDDEN%', 'not a cashier');
select is(api.pay_codes(pg_temp.id('1')), '{}'::jsonb, 'whose till reads that there is none');
select throws_like($$ select api.pay_codes(gen_random_uuid()) $$, 'MAKOLA_FORBIDDEN%', 'and only at their location');
reset role;
select pg_temp.as_user('manager', 'aal2');
set local role authenticated;
select throws_like($$ select api.save_pay_code(pg_temp.id('1'), 'Zelle', pg_temp.png('a')) $$,
  'MAKOLA_FORBIDDEN%', 'nor a manager, even of both divisions');
reset role;
select pg_temp.as_user('boss', 'aal1');
set local role authenticated;
select throws_like($$ select api.save_pay_code(pg_temp.id('1'), 'Zelle', pg_temp.png('a')) $$,
  'MAKOLA_FORBIDDEN%', 'nor anyone without the authenticator code');
reset role;

-- ── Saving, replacing, removing ─────────────────────────────────────────────
select pg_temp.as_user('boss', 'aal2');
set local role authenticated;
select throws_ok($$ select api.save_pay_code(pg_temp.id('1'), 'PayPal', pg_temp.png('a')) $$, 'P0001',
  'MAKOLA_INVALID_INPUT: choose the app of the code', 'an app the till knows');
select throws_ok($$ select api.save_pay_code(pg_temp.id('1'), 'Zelle', encode(convert_to(repeat('<svg>', 60), 'utf8'), 'base64')) $$,
  'P0001', 'MAKOLA_INVALID_INPUT: that is not a picture', 'a PNG and nothing else');
select throws_ok($$ select api.save_pay_code(pg_temp.id('1'), 'Zelle', '!!') $$, 'P0001',
  'MAKOLA_INVALID_INPUT: that is not a picture', 'and not nonsense');
select lives_ok($$ select api.save_pay_code(pg_temp.id('1'), 'Zelle', pg_temp.png('a')) $$, 'the admin saves the code');
select lives_ok($$ select api.save_pay_code(pg_temp.id('1'), 'Zelle', pg_temp.png('a')) $$, 'the same one again is nothing new');
select lives_ok($$ select api.save_pay_code(pg_temp.id('1'), 'Zelle', pg_temp.png('b')) $$, 'another takes its place');
reset role;
select pg_temp.as_user('cash');
set local role authenticated;
select is(api.pay_codes(pg_temp.id('1')) ->> 'Zelle', translate(pg_temp.png('b'), E'\n', ''), 'and the till shows that one');
reset role;
select pg_temp.as_user('boss', 'aal2');
set local role authenticated;
select lives_ok($$ select api.save_pay_code(pg_temp.id('1'), 'Zelle') $$, 'no picture takes it away');
reset role;
select is((select count(*)::int from public.location_pay_codes), 0, 'it is gone');
select is((select array_agg(a.action order by a.occurred_at, a.id) from public.audit_logs a, t_users u
           where u.name = 'boss' and a.actor_id = u.auth_id and a.action like 'location.pay_code%'),
          array['location.pay_code_saved', 'location.pay_code_saved', 'location.pay_code_removed'],
          'each change is in the audit log, once');

select * from finish();
rollback;
