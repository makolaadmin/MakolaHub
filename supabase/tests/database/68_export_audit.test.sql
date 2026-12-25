-- Exports in the audit log (0132, ADR-126 §3): who may note which list, what is kept, and what
-- is refused.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_staff(p_name text, p_role text, p_division text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't68-' || p_name || '@test.invalid', '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't68-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select v_staff, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id('1')
  from public.roles r where r.key = p_role;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.as_staff(p_name text) returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal2',
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
select pg_temp.add_staff('kmgr', 'division_manager', 'kitchen');
select pg_temp.add_staff('kstaff', 'division_staff', 'kitchen');
grant execute on all functions in schema pg_temp to anon, authenticated;
grant select on t_users to anon, authenticated;
create function pg_temp.note(p_list text, p_rows integer, p_filters jsonb default '{}') returns jsonb language sql as $$
  select api.note_export(jsonb_build_object('list', p_list, 'rows', p_rows, 'filters', p_filters));
$$;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;
select pg_temp.as_staff('kmgr');
select lives_ok($$ select pg_temp.note('customers', 42, '{"q":"ama","type":"guest"}') $$, 'a manager notes a customer export');
select lives_ok($$ select pg_temp.note('products', 30) $$, '... and a products export');
select throws_like($$ select pg_temp.note('transactions', 5) $$, 'MAKOLA_FORBIDDEN%', 'not Finance''s, which is the admin''s');
select throws_like($$ select pg_temp.note('everything', 5) $$, 'MAKOLA_INVALID_INPUT: list%', 'an unknown list is refused');
select throws_like($$ select pg_temp.note('orders', -1) $$, 'MAKOLA_INVALID_INPUT: rows%', 'so is a count below zero');
select throws_like($$ select pg_temp.note('orders', 1, '{"a":{"b":1}}') $$, 'MAKOLA_INVALID_INPUT: filters%', 'filters are plain values');
select throws_like($$ select api.note_export('{"list":"orders","rows":1,"who":"me"}') $$, 'MAKOLA_INVALID_INPUT%', 'nothing else is taken');

select pg_temp.as_staff('kstaff');
select throws_like($$ select pg_temp.note('customers', 1) $$, 'MAKOLA_FORBIDDEN%', 'staff who only view customers cannot export them');
select lives_ok($$ select pg_temp.note('orders', 3) $$, '... but may export the orders they see');

reset role;
select is((select a.after from public.audit_logs a join t_users u on a.actor_id in (u.staff_id, u.auth_id)
           where u.name = 'kmgr' and a.action = 'export.customers'),
          '{"rows":42,"filters":{"q":"ama","type":"guest"}}'::jsonb, 'the log keeps the list, the rows and the filters, with who');
select is((select count(*)::int from public.audit_logs a join t_users u on a.actor_id in (u.staff_id, u.auth_id)
           where u.name in ('kmgr', 'kstaff') and a.action like 'export.%'), 3, 'one entry for each export written');

select * from finish();
rollback;
