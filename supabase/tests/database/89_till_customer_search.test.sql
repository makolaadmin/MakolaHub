-- The till finds a saved customer by name, phone or email (0168, ADR-151): what matches, in what
-- order, and who may ask. On its own, so it does not depend on what the catalogue sells.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;
create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text, p_app text) returns void language plpgsql as $$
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
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.assign(p_name text, p_role text, p_division text) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id('1')
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
-- A staff request, optionally from a till (the device token header).
create function pg_temp.as_user(p_name text, p_token text default null, p_aal text default 'aal1')
returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('makola.pos_terminal_id', '', true),
         set_config('request.headers', case when p_token is null then '{}'
                                            else json_build_object('x-makola-device-token', p_token)::text end, true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
select pg_temp.add_user('e2e-lookup-cash', 'pos'), pg_temp.add_user('e2e-lookup-none', 'pos');
select pg_temp.assign('e2e-lookup-cash', 'cashier', 'kitchen');

insert into public.customers (full_name, phone_e164, email, created_via, blocked_at, blocked_reason) values
  ('Qwabena Zzlookup', '+15005554198', 'zz_first@lookup.test.invalid', 'pos', null, null),
  ('Zzlookup Adjoa', '+15004198777', null, 'pos', null, null),
  ('Yaa Other', null, 'zzlookup.yaa@lookup.test.invalid', 'pos', null, null),
  ('Blocked Zzlookup', null, null, 'pos', now(), 'Test');
create function pg_temp.found(p_query text) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_array(c ->> 'name', c ->> 'found_by') order by n), '[]')
  from jsonb_array_elements(api.pos_find_customers(pg_temp.id('1'), p_query)) with ordinality x(c, n);
$$;
grant execute on all functions in schema pg_temp to authenticated;
select pg_temp.as_user('e2e-lookup-cash');
set local role authenticated;
select is(pg_temp.found('ZZlookup'),
          '[["Zzlookup Adjoa","name"],["Blocked Zzlookup","name"],["Qwabena Zzlookup","name"],["Yaa Other","email"]]'::jsonb,
          'names that start with the search first, then other names, then emails');
select is(pg_temp.found('zz_first@look'), '[["Qwabena Zzlookup","email"]]'::jsonb,
          'an email finds its customer from its first letters');
select is(pg_temp.found('lookup.test.invalid'), '[]'::jsonb, 'the part after the @ lists nobody');
select is(pg_temp.found('4198'), '[["Qwabena Zzlookup","phone"]]'::jsonb,
          'four digits are the end of a number, not its middle');
select is(pg_temp.found('(500) 419-8'), '[["Zzlookup Adjoa","phone"]]'::jsonb, 'seven digits may be any part of it');
select is(pg_temp.found('+1 500 555 4198'), '[["Qwabena Zzlookup","phone"]]'::jsonb, 'a whole number, as it is written');
select is(pg_temp.found('%%'), '[]'::jsonb, 'like wildcards list nobody');
select is(pg_temp.found('__'), '[]'::jsonb, 'nor do underscores');
select ok(api.pos_find_customers(pg_temp.id('1'), 'blocked zzl') @> '[{"blocked":true}]'::jsonb,
          'a blocked customer is found and says so');
select throws_ok($$ select api.pos_find_customers('00000000-0000-4000-8000-0000000000ff', 'zzlookup') $$, 'P0001',
                 'MAKOLA_FORBIDDEN: looking up customers needs customers.view here', 'never for another location');
reset role;
update private.staff_sessions set pos_active_at = now() - interval '1 day'
where session_id = (select session_id from t_users where name = 'e2e-lookup-cash');
select pg_temp.as_user('e2e-lookup-cash');
set local role authenticated;
select throws_like($$ select api.pos_find_customers(pg_temp.id('1'), 'zzlookup') $$, 'MAKOLA_POS_LOCKED%',
                   'nor while the till is locked');
reset role;
update private.staff_sessions set pos_active_at = now()
where session_id = (select session_id from t_users where name = 'e2e-lookup-cash');

select pg_temp.as_user('e2e-lookup-none');
set local role authenticated;
select throws_ok($$ select api.pos_find_customers(pg_temp.id('1'), 'zzlookup') $$, 'P0001',
                 'MAKOLA_FORBIDDEN: looking up customers needs customers.view here', 'staff without customers.view find nobody');
reset role;
select ok(not has_function_privilege('anon', 'api.pos_find_customers(uuid, text)', 'execute'),
          'nobody signed out may ask');

select * from finish();
rollback;
