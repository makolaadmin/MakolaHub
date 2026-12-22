-- Business details in Admin (0045; ADR-075): the location's phone, email, address and
-- time zone. Viewed with the outlet's settings; changed only with settings.edit at every
-- active outlet of the location (the admin, or a manager of every division there), with two-step verification.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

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
create function pg_temp.as_user(p_name text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.as_guest() returns void language sql as $$
  select set_config('request.jwt.claims', '', true), set_config('request.headers', '{}', true);
$$;
create function pg_temp.details(p_change jsonb default '{}') returns jsonb language sql immutable as $$
  select '{"phone_e164": "+17139954343", "contact_email": "Hello@Makola.test", "address_line1": "9051 West Bellfort Ave",
           "address_line2": null, "city": "Houston", "region": "tx", "postal_code": "77031",
           "timezone": "America/Chicago"}'::jsonb || p_change;
$$;
create function pg_temp.location() returns public.locations language sql security definer as $$
  select * from public.locations where id = pg_temp.id('1');
$$;
create function pg_temp.audits() returns integer language sql security definer as $$
  select count(*)::int from public.audit_logs
  where action = 'location.details_saved' and entity_id = pg_temp.id('1') and occurred_at >= now();
$$;

select pg_temp.add_user('lmgr');
select pg_temp.add_user('kmgr');
select pg_temp.add_user('kstaff');
-- Manages both outlets at the location (Kitchen and Store), as the admin does.
select pg_temp.assign('lmgr', 'division_manager', 'kitchen');
select pg_temp.assign('lmgr', 'division_manager', 'store');
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
grant select on t_users to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ── Who reads ───────────────────────────────────────────────────────────────
select pg_temp.as_guest();
set local role anon;
select throws_ok(format($$ select api.location_details(%L) $$, pg_temp.id('a0c1')), '42501', null,
                 'customers cannot read the business details');
reset role;
select pg_temp.as_user('kstaff');
set local role authenticated;
select is((api.location_details(pg_temp.id('a0c1')) ->> 'city'), 'Houston', 'Kitchen staff see the details');
select is((api.location_details(pg_temp.id('a0c1')) ->> 'can_edit')::boolean, false, '... but may not change them');
select is((api.location_details(pg_temp.id('a0c1')) ->> 'currency'), 'USD', 'the currency is shown');
select ok(jsonb_array_length(api.location_details(pg_temp.id('a0c1')) -> 'time_zones') = 7, 'seven US time zones are offered');
select throws_like(format($$ select api.save_location_details(%L, %L) $$, pg_temp.id('a0c1'), pg_temp.details()),
                   '%MAKOLA_FORBIDDEN%', 'Kitchen staff cannot change them');
reset role;

-- A Kitchen-only manager does not cover the Store at the same location.
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select is((api.location_details(pg_temp.id('a0c1')) ->> 'can_edit')::boolean, false,
          'a Kitchen manager may not change details the Store shares');
select throws_like(format($$ select api.save_location_details(%L, %L) $$, pg_temp.id('a0c1'), pg_temp.details()),
                   '%MAKOLA_FORBIDDEN%', '... and the database refuses it');
reset role;

-- ── A manager of every outlet there changes them, with two-step verification ───────────
select pg_temp.as_user('lmgr', 'aal1');
set local role authenticated;
select throws_like(format($$ select api.save_location_details(%L, %L) $$, pg_temp.id('a0c1'), pg_temp.details()),
                   '%MAKOLA_%', 'not without two-step verification');
reset role;
select pg_temp.as_user('lmgr', 'aal2');
set local role authenticated;
select is((api.location_details(pg_temp.id('a0c1')) ->> 'can_edit')::boolean, true, 'a manager of both outlets may change them');
select lives_ok(format($$ select api.save_location_details(%L, %L) $$, pg_temp.id('a0c1'), pg_temp.details()),
                'and saves them');
reset role;
select is((pg_temp.location()).contact_email, 'hello@makola.test', 'the email is kept in lower case');
select is((pg_temp.location()).region, 'TX', 'the state is kept in upper case');
select is(pg_temp.audits(), 1, 'the change is audited');

-- ── Validation ──────────────────────────────────────────────────────────────
select pg_temp.as_user('lmgr', 'aal2');
set local role authenticated;
select throws_like(format($$ select api.save_location_details(%L, %L) $$, pg_temp.id('a0c1'),
                          pg_temp.details('{"timezone": "Europe/London"}')),
                   '%US time zone%', 'only US time zones');
select throws_like(format($$ select api.save_location_details(%L, %L) $$, pg_temp.id('a0c1'),
                          pg_temp.details('{"postal_code": "7703"}')),
                   '%ZIP code%', 'a 5-digit ZIP code');
reset role;

select * from finish();
rollback;
