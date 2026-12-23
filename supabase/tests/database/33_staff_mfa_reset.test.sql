-- Reset a staff member's two-step sign-in (0061; ADR-073): only the admin, with two-step
-- verification, never for their own account. The reset signs the employee out everywhere,
-- is audited and returns the sign-in account whose authenticator the server then removes
-- through the Auth admin API (the database never deletes from auth.mfa_factors).
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
-- An employee signed in to admin. (a live session family).
create function pg_temp.add_staff(p_name text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't33-' || p_name || '@test.invalid', '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't33-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.assign(p_name text, p_role text, p_division text) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division)
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
create function pg_temp.as_user(p_name text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.sid(p_name text) returns uuid language sql security definer as $$
  select staff_id from t_users where name = p_name;
$$;
create function pg_temp.auth_id(p_name text) returns uuid language sql security definer as $$
  select auth_id from t_users where name = p_name;
$$;
create function pg_temp.member(p_name text) returns public.staff_members language sql security definer as $$
  select s.* from public.staff_members s join t_users u on u.staff_id = s.id where u.name = p_name;
$$;
create function pg_temp.audits(p_name text) returns integer language sql security definer as $$
  select count(*)::int from public.audit_logs
  where action = 'staff.mfa_reset' and entity_type = 'staff_member' and entity_id = pg_temp.sid(p_name)
    and occurred_at >= now();
$$;
create function pg_temp.live_families(p_name text) returns integer language sql security definer as $$
  select count(*)::int from private.staff_session_families f
  where f.staff_member_id = pg_temp.sid(p_name) and f.ended_at is null;
$$;
create function pg_temp.factors(p_name text) returns integer language sql security definer as $$
  select count(*)::int from auth.mfa_factors f where f.user_id = pg_temp.auth_id(p_name);
$$;

select pg_temp.add_staff('admin');
select pg_temp.add_staff('kmgr');
select pg_temp.add_staff('kstaff');
select pg_temp.add_staff('gone');
select pg_temp.assign('admin', 'platform_admin', null);
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
update public.staff_members set status = 'suspended' where id = pg_temp.sid('gone');
-- The manager's authenticator, as Supabase Auth keeps it.
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
values (gen_random_uuid(), pg_temp.auth_id('kmgr'), 't33', 'totp', 'verified', now(), now(), 'JBSWY3DPEHPK3PXP');
grant select on t_users to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ── Grants ──────────────────────────────────────────────────────────────────
select ok(not has_function_privilege('anon', 'api.begin_staff_mfa_reset(uuid)', 'EXECUTE'),
          'anonymous visitors hold no grant on the reset');
select ok(has_function_privilege('authenticated', 'api.begin_staff_mfa_reset(uuid)', 'EXECUTE'),
          'signed-in sessions may call it (the function checks who)');
select ok(not has_function_privilege('service_role', 'api.begin_staff_mfa_reset(uuid)', 'EXECUTE'),
          'the secret key cannot start a reset: an admin''s own session must');

-- ── Who may reset ───────────────────────────────────────────────────────────
select set_config('request.headers', '{}', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok(format($$ select api.begin_staff_mfa_reset(%L) $$, pg_temp.sid('kmgr')), '42501', null,
                 'a visitor cannot reset anyone''s two-step sign-in');
reset role;
select pg_temp.as_user('kstaff');
set local role authenticated;
select throws_ok(format($$ select api.begin_staff_mfa_reset(%L) $$, pg_temp.sid('kmgr')), 'P0001',
                 'MAKOLA_FORBIDDEN: only the admin manages staff, signed in with two-step verification',
                 'Kitchen staff cannot');
reset role;
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.begin_staff_mfa_reset(%L) $$, pg_temp.sid('kstaff')), 'P0001',
                 'MAKOLA_FORBIDDEN: only the admin manages staff, signed in with two-step verification',
                 'a Kitchen manager cannot, even with two-step verification');
reset role;
select pg_temp.as_user('admin', 'aal1');
set local role authenticated;
select throws_ok(format($$ select api.begin_staff_mfa_reset(%L) $$, pg_temp.sid('kmgr')), 'P0001',
                 'MAKOLA_FORBIDDEN: only the admin manages staff, signed in with two-step verification',
                 'the admin needs two-step verification');
reset role;
select is(pg_temp.live_families('kmgr'), 1, 'a refused reset signs nobody out');
select is(pg_temp.audits('kmgr'), 0, '... and writes no audit entry');

-- ── The admin resets another employee, never themselves ─────────────────────
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.begin_staff_mfa_reset(%L) $$, pg_temp.sid('admin')), 'P0001',
                 'MAKOLA_FORBIDDEN: you cannot change your own access; ask another admin',
                 'the admin cannot reset their own two-step sign-in');
select throws_ok(format($$ select api.begin_staff_mfa_reset(%L) $$, gen_random_uuid()), 'P0001',
                 'MAKOLA_NOT_FOUND: no such staff member', 'an unknown employee is refused');
select throws_ok(format($$ select api.begin_staff_mfa_reset(%L) $$, pg_temp.sid('gone')), 'P0001',
                 'MAKOLA_INVALID_INPUT: reactivate the account before resetting its two-step sign-in',
                 'a suspended account is reactivated first');
select is(api.begin_staff_mfa_reset(pg_temp.sid('kmgr')), pg_temp.auth_id('kmgr'),
          'a reset returns the sign-in account for the server');
reset role;
select is(pg_temp.live_families('kmgr'), 0, 'the reset signs the employee out everywhere');
select is(pg_temp.live_families('admin'), 1, '... and nobody else');
select is(pg_temp.audits('kmgr'), 1, 'the reset is audited');
select is((select a.actor_id from public.audit_logs a
           where a.action = 'staff.mfa_reset' and a.entity_id = pg_temp.sid('kmgr') and a.occurred_at >= now()),
          pg_temp.auth_id('admin'), '... in the admin''s name');
select is((pg_temp.member('kmgr')).must_change_password, false, 'the password is left alone');
select is(pg_temp.factors('kmgr'), 1,
          'the database leaves auth.mfa_factors alone: the server removes it through the Auth admin API');

select * from finish();
rollback;
