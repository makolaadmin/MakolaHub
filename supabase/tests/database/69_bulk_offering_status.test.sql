-- The Products bulk bar's status change (0133, ADR-127): every product in one call, all or
-- nothing, with save_offering's checks and audit for each, and the product a refusal was about.
begin;
\ir demo_data.psql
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
          't69-' || p_name || '@test.invalid', '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't69-' || p_name, initcap(p_name), 'active') returning id into v_staff;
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
create function pg_temp.st(p text) returns text language sql stable security definer as $$
  select status::text from public.division_offerings where id = pg_temp.id(p);
$$;
create function pg_temp.bulk(p_ids text[], p_status text) returns jsonb language sql as $$
  select api.set_offerings_status(jsonb_build_object(
    'ids', (select jsonb_agg(pg_temp.id(i)) from unnest(p_ids) i), 'status', p_status));
$$;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;
select pg_temp.as_staff('kstaff');
select throws_like($$ select pg_temp.bulk(array['d0007'], 'hidden') $$, 'MAKOLA_FORBIDDEN%', 'Kitchen staff cannot change a status');

select pg_temp.as_staff('kmgr');
select is(pg_temp.bulk(array['d0007', 'd0016', 'd0007'], 'hidden') ->> 'count', '2', 'two products, one call (the same id once)');
select is(pg_temp.st('d0007') || ',' || pg_temp.st('d0016'), 'hidden,hidden', 'both are hidden');
-- Goat meat (d0004) is the Store's: the Kitchen manager may not change it, so nothing changes.
select throws_like($$ select pg_temp.bulk(array['d0007', 'd0004'], 'draft') $$, 'MAKOLA_FORBIDDEN%', 'one refused refuses all');
select is(pg_temp.st('d0007') || ',' || pg_temp.st('d0004'), 'hidden,active', '... and none changed');
select throws_like($$ select pg_temp.bulk(array['d0007'], 'sideways') $$, 'MAKOLA_INVALID_INPUT%', 'an unknown status is refused');
select throws_like($$ select api.set_offerings_status('{"ids":[],"status":"draft"}') $$, 'MAKOLA_INVALID_INPUT: ids%', 'so is no product');
select throws_like($$ select api.set_offerings_status('{"ids":["nope"],"status":"draft"}') $$, 'MAKOLA_INVALID_INPUT: ids%', 'and an id that is not one');
select throws_like($$ select api.set_offerings_status('{"ids":[],"status":"draft","force":true}') $$, 'MAKOLA_INVALID_INPUT%', 'nothing else is taken');

reset role;
select is((select count(*)::int from public.audit_logs a where a.entity_id in (pg_temp.id('d0007'), pg_temp.id('d0016'))
             and a.occurred_at = now()), 2, 'save_offering audited each product, as before');
set local role authenticated;
select pg_temp.as_staff('kmgr');
do $$
declare v text;
begin
  perform pg_temp.bulk(array['d0004'], 'draft');
exception when others then
  get stacked diagnostics v = pg_exception_detail;
  perform set_config('t69.detail', v, true);
end $$;
select is(current_setting('t69.detail', true), 'Goat Meat', 'a refusal names the product in its detail');

select * from finish();
rollback;
