-- The side a till opens on (0086, ADR-097): set per till in Admin -> Devices, read by the till.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';
create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text) returns void language plpgsql as $$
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
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.assign(p_name text, p_role text, p_division text) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id('1')
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
-- p_aal 'aal2' = signed in with the authenticator code (devices.manage needs MFA).
create function pg_temp.as_user(p_name text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.as_device(p_token text) returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.jwt.claims', '', true),
         set_config('request.headers', json_build_object('x-makola-device-token', p_token)::text, true);
$$;
select pg_temp.add_user('mgr');
select pg_temp.add_user('kitchenboss');
select pg_temp.add_user('teller');
select pg_temp.assign('mgr', 'location_manager', null);
select pg_temp.assign('kitchenboss', 'division_manager', 'kitchen');
select pg_temp.assign('teller', 'cashier', 'kitchen');

create temp table t_dev (name text primary key, device_id uuid, token text);
grant all on t_users, t_dev to authenticated, anon;
create function pg_temp.listed(p_name text) returns jsonb language sql stable as $$
  select d from jsonb_array_elements(api.list_devices(pg_temp.id('1'))) d
  where d ->> 'id' = (select device_id::text from t_dev where name = p_name);
$$;
create function pg_temp.set_side(p_name text, p_side text) returns void language sql volatile as $$
  select api.set_till_side((select device_id from t_dev where name = p_name), p_side);
$$;
create function pg_temp.on_till() returns void language sql as $$
  select set_config('request.headers', '{"x-makola-device-token": "side-token"}', true);
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;

set local role authenticated;
select pg_temp.as_user('mgr', 'aal2');
insert into t_dev (name, device_id)
select 'till', (api.create_device('pos_terminal', pg_temp.id('1'), null, 'Side till') ->> 'device_id')::uuid;
insert into t_dev (name, device_id)
select 'screen', (api.create_device('kds_display', pg_temp.id('1'), pg_temp.id('a0c1'), 'Side screen') ->> 'device_id')::uuid;


select is(pg_temp.listed('till') ->> 'opens_on', 'order', 'a new till opens on Order');
select is(pg_temp.listed('screen') -> 'opens_on', 'null'::jsonb, 'a display has no side');
select lives_ok($$ select pg_temp.set_side('till', 'checkout') $$, 'the location manager sets it to Checkout');
select is(pg_temp.listed('till') ->> 'opens_on', 'checkout', 'and Devices shows it');
select lives_ok($$ select pg_temp.set_side('till', 'checkout') $$, 'saving the same side again is fine');
select throws_ok($$ select pg_temp.set_side('till', 'menu') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: choose Order or Checkout', 'any other side is refused');
select throws_ok($$ select pg_temp.set_side('till', null) $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: choose Order or Checkout', 'so is none');
select throws_ok($$ select pg_temp.set_side('screen', 'checkout') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: only a till opens on Order or Checkout', 'a display cannot have one');
select throws_like($$ select api.set_till_side(gen_random_uuid(), 'order') $$, 'MAKOLA_%', 'an unknown device is refused');

select pg_temp.as_user('mgr', 'aal1');
select throws_like($$ select pg_temp.set_side('till', 'order') $$, 'MAKOLA_FORBIDDEN%', 'two-step sign-in is needed');
select pg_temp.as_user('kitchenboss', 'aal2');
select throws_like($$ select pg_temp.set_side('till', 'order') $$, 'MAKOLA_FORBIDDEN%',
                   'a division manager does not manage tills');
select pg_temp.as_user('teller', 'aal2');
select throws_like($$ select pg_temp.set_side('till', 'order') $$, 'MAKOLA_FORBIDDEN%', 'nor does a cashier');

reset role;
select is((select count(*)::int from public.audit_logs
           where action = 'device.till_side_changed' and entity_id = (select device_id from t_dev where name = 'till')),
          1, 'the one real change is in the audit log');
select throws_ok($$ update public.devices set opens_on = 'checkout' where id = (select device_id from t_dev where name = 'screen') $$,
                 '23514', null, 'the table itself keeps displays without one');
select ok(not has_function_privilege('anon', 'api.set_till_side(uuid, text)', 'execute'), 'nobody signed out can call it');

-- The till reads its own side.
update public.devices set status = 'active', paired_at = now(), token_hash = extensions.digest('side-token', 'sha256')
where id = (select device_id from t_dev where name = 'till');
set local role authenticated;
select pg_temp.as_user('teller');
select pg_temp.on_till();
select is(api.pos_register() -> 'terminal' ->> 'opens_on', 'checkout', 'the register is told its till opens on Checkout');
select pg_temp.as_user('mgr', 'aal2');
select pg_temp.set_side('till', 'order');
select pg_temp.as_user('teller');
select pg_temp.on_till();
select is(api.pos_register() -> 'terminal' ->> 'opens_on', 'order', 'and of a change');

reset role;
update public.devices set status = 'revoked', revoked_at = now() where id = (select device_id from t_dev where name = 'till');
set local role authenticated;
select pg_temp.as_user('mgr', 'aal2');
select throws_ok($$ select pg_temp.set_side('till', 'checkout') $$, 'P0001', 'MAKOLA_INVALID_INPUT: this till is revoked',
                 'a revoked till is on record only');

select * from finish();
rollback;
