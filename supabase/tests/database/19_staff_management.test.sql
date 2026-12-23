-- Staff and roles in Admin (0043; roadmap M3.3; ADR-073; SECURITY §4, §8, §12): only
-- the admin manages staff, Kitchen managers see their staff, invitations, a temporary
-- password that blocks every permission until changed, roles and one-off permissions,
-- resets that sign the employee out, suspend and deactivate, and the last admin.
begin;
create extension if not exists pgtap with schema extensions;
select plan(67);

update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';
-- The seed's admins step aside, so the last-admin rule can be tested here.
update public.staff_members s set status = 'suspended'
where exists (select 1 from public.staff_role_assignments a join public.roles r on r.id = a.role_id
              where a.staff_member_id = s.id and r.key = 'platform_admin' and a.revoked_at is null);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
-- An employee signed in to admin. (a live session family).
create function pg_temp.add_staff(p_name text) returns void language plpgsql as $$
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
  values (v_auth, 's19-' || p_name, initcap(p_name), 'active') returning id into v_staff;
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
create function pg_temp.member(p_name text) returns public.staff_members language sql security definer as $$
  select s.* from public.staff_members s join t_users u on u.staff_id = s.id where u.name = p_name;
$$;
create function pg_temp.audits(p_action text) returns integer language sql security definer as $$
  select count(*)::int from public.audit_logs where action = p_action and occurred_at >= now();
$$;
create function pg_temp.live_families(p_name text) returns integer language sql security definer as $$
  select count(*)::int from private.staff_session_families f
  where f.staff_member_id = pg_temp.sid(p_name) and f.ended_at is null;
$$;
-- A fresh signed-in session for an employee (after a reset or suspension ended theirs).
create function pg_temp.new_session(p_name text) returns void language plpgsql security definer as $$
declare
  v_session uuid := gen_random_uuid();
begin
  insert into auth.sessions (id, user_id, created_at, updated_at)
  select v_session, auth_id, now(), now() from t_users where name = p_name;
  with f as (insert into private.staff_session_families (staff_member_id, started_at)
             values (pg_temp.sid(p_name), now()) returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  update t_users set session_id = v_session where name = p_name;
end $$;
-- The auth user the server makes before create_staff_member (synthetic address).
create function pg_temp.auth_for(p_staff uuid) returns uuid language plpgsql security definer as $$
declare
  v_auth uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_staff || '@staff-login.localtest.me', '{"account_type":"staff"}', now(), now());
  return v_auth;
end $$;
create function pg_temp.kitchen_role(p_role text) returns jsonb language sql immutable as $$
  select jsonb_build_array(jsonb_build_object('role_key', p_role, 'division_id', pg_temp.id('d1'),
                                              'location_id', pg_temp.id('1')));
$$;

select pg_temp.add_staff('admin');
select pg_temp.add_staff('helper');
select pg_temp.add_staff('kmgr');
select pg_temp.add_staff('kstaff');
select pg_temp.add_staff('sstaff');
select pg_temp.assign('admin', 'platform_admin', null);
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
select pg_temp.assign('sstaff', 'division_staff', 'store');
-- helper manages staff through a one-off permission, not the admin role.
insert into public.staff_permission_grants (staff_member_id, permission_key, reason)
values (pg_temp.sid('helper'), 'staff.manage', 'test'), (pg_temp.sid('helper'), 'staff.view', 'test');
create temp table t_ids (name text primary key, id uuid);
grant select on t_users to authenticated, service_role;
grant all on t_ids to authenticated, service_role;
grant execute on all functions in schema pg_temp to authenticated, service_role;

-- ── Who sees and who manages ────────────────────────────────────────────────
select is((select count(*)::int from public.role_permissions rp join public.roles r on r.id = rp.role_id
           where r.key = 'division_manager' and rp.permission_key = 'staff.manage'), 0,
          'division managers no longer hold staff.manage (owner decision)');
select pg_temp.as_user('kstaff');
set local role authenticated;
select throws_ok($$ select api.staff_list() $$, 'P0001', 'MAKOLA_FORBIDDEN: staff need staff.view',
                 'Kitchen staff do not see the staff list');
reset role;
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select ok(api.staff_list() -> 'staff' @> jsonb_build_array(jsonb_build_object('id', pg_temp.sid('kstaff'))),
          'the Kitchen manager sees Kitchen staff');
select ok(not api.staff_list() -> 'staff' @> jsonb_build_array(jsonb_build_object('id', pg_temp.sid('sstaff'))),
          'not Store staff');
select is(api.staff_list() -> 'can_manage', 'false'::jsonb, 'and only looks');
select is(api.staff_member(pg_temp.sid('kstaff')) ->> 'username', 's19-kstaff', 'they open a Kitchen employee');
select throws_ok(format($$ select api.staff_member(%L) $$, pg_temp.sid('sstaff')), 'P0001',
                 'MAKOLA_NOT_FOUND: no such staff member', 'but not a Store one');
select throws_ok(format($$ select api.set_staff_status(%L, 'suspended') $$, pg_temp.sid('kstaff')), 'P0001',
                 'MAKOLA_FORBIDDEN: only the admin manages staff, signed in with two-step verification',
                 'the Kitchen manager cannot suspend');
select throws_ok(format($$ select api.begin_staff_password_reset(%L) $$, pg_temp.sid('kstaff')), 'P0001', null,
                 'nor reset a password');
select throws_ok(format($$ select api.assign_staff_role(%L, 'cashier', %L) $$, pg_temp.sid('kstaff'), pg_temp.id('d1')),
                 'P0001', null, 'nor give a role');
select throws_ok($$ select api.staff_options() $$, 'P0001', null, 'nor read the admin''s choices');
reset role;
select pg_temp.as_user('admin', 'aal1');
set local role authenticated;
select throws_ok(format($$ select api.set_staff_status(%L, 'suspended') $$, pg_temp.sid('kstaff')), 'P0001', null,
                 'the admin needs two-step verification');
reset role;
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select is(api.staff_list() -> 'can_manage', 'true'::jsonb, 'the verified admin manages staff');
select ok(api.staff_list() -> 'staff' @> jsonb_build_array(jsonb_build_object('id', pg_temp.sid('sstaff'))),
          'and sees everyone');
select is(jsonb_array_length(api.staff_list('s19-kst') -> 'staff'), 1, 'search finds by username');
select ok(jsonb_array_length(api.staff_options() -> 'roles') >= 7, 'the admin reads the roles to choose from');

-- ── Inviting ────────────────────────────────────────────────────────────────
select throws_ok($$ select api.check_new_staff('A b', 'Ama', pg_temp.kitchen_role('cashier')) $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: a username has 3 to 32 lower-case letters, digits, dots, dashes or underscores',
                 'a username with a space is refused');
select throws_ok($$ select api.check_new_staff('s19-kstaff', 'Ama', pg_temp.kitchen_role('cashier')) $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: that username is taken', 'a taken username is refused');
select throws_ok($$ select api.check_new_staff('ama.k', 'Ama', '[]') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: give at least one role', 'an invitation needs a role');
select throws_ok($$ select api.check_new_staff('ama.k', 'Ama', '[{"role_key":"chef"}]') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: unknown role', 'an unknown role is refused');
select throws_ok($$ select api.check_new_staff('ama.k', 'Ama', '[{"role_key":"cashier"}]') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: Cashier needs a division', 'a division role needs a division');
select throws_ok(format($$ select api.check_new_staff('ama.k', 'Ama', '[{"role_key":"platform_admin","division_id":"%s"}]') $$,
                        pg_temp.id('d1')), 'P0001',
                 'MAKOLA_INVALID_INPUT: Platform admin covers every division; choose no division',
                 'the admin role takes no division');
select lives_ok($$ select api.check_new_staff(' Ama.K ', 'Ama Kitchen', pg_temp.kitchen_role('cashier')) $$,
                'a valid invitation passes the check (the username is lower-cased)');
insert into t_ids values ('new', gen_random_uuid());
insert into t_ids select 'new_auth', pg_temp.auth_for((select id from t_ids where name = 'new'));
select throws_ok(format($$ select api.create_staff_member(%L, %L, 'ama.k', 'Ama Kitchen', pg_temp.kitchen_role('cashier')) $$,
                        gen_random_uuid(), (select id from t_ids where name = 'new_auth')), 'P0001',
                 'MAKOLA_INVALID_INPUT: that sign-in account is not a new staff account',
                 'the sign-in account must carry the new employee''s id');
select lives_ok(format($$ select api.create_staff_member(%L, %L, 'Ama.K', ' Ama Kitchen ', pg_temp.kitchen_role('cashier')) $$,
                       (select id from t_ids where name = 'new'), (select id from t_ids where name = 'new_auth')),
                'the admin invites a Kitchen cashier');
select throws_ok(format($$ select api.create_staff_member(%L, %L, 'ama.k2', 'Ama', pg_temp.kitchen_role('cashier')) $$,
                        (select id from t_ids where name = 'new'), (select id from t_ids where name = 'new_auth')),
                 'P0001', 'MAKOLA_INVALID_INPUT: that sign-in account is not a new staff account',
                 'the same account cannot be used twice');
reset role;
select is((select row(username::text, display_name, status::text, must_change_password)::text
           from public.staff_members where id = (select id from t_ids where name = 'new')),
          row('ama.k', 'Ama Kitchen', 'invited', true)::text, 'the employee is invited and must choose a password');
select is((select count(*)::int from public.staff_role_assignments
           where staff_member_id = (select id from t_ids where name = 'new') and revoked_at is null), 1,
          'with the role');
select is(pg_temp.audits('staff.invited'), 1, 'the invitation is audited');

-- Until the temporary password is changed, no permission counts.
insert into t_users select 'ama', (select id from t_ids where name = 'new_auth'), (select id from t_ids where name = 'new'),
  gen_random_uuid();
select pg_temp.new_session('ama');
select pg_temp.as_user('ama');
set local role authenticated;
select is(cardinality(private.my_outlets('pos.order.create')), 0, 'an invited employee holds nothing yet');
select is(api.my_staff_session() ->> 'must_change_password', 'true', 'their session says to change the password');
select throws_ok(format($$ select api.staff_password_changed(%L) $$, (select id from t_ids where name = 'new_auth')),
                 '42501', null, 'they cannot clear the flag themselves');
reset role;
set local role service_role;
select lives_ok(format($$ select api.staff_password_changed(%L) $$, (select id from t_ids where name = 'new_auth')),
                'the server records the new password');
reset role;
select is((pg_temp.member('ama')).status::text, 'active', 'the employee is active');
select pg_temp.as_user('ama');
set local role authenticated;
select ok(cardinality(private.my_outlets('pos.order.create')) > 0, 'and their role counts');
reset role;

-- ── Roles and one-off permissions ───────────────────────────────────────────
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.assign_staff_role(%L, 'cashier', %L, %L) $$, pg_temp.sid('ama'),
                        pg_temp.id('d1'), pg_temp.id('1')), 'P0001',
                 'MAKOLA_INVALID_INPUT: they already have that role there', 'a role is not given twice');
insert into t_ids select 'store_role', api.assign_staff_role(pg_temp.sid('ama'), 'cashier', pg_temp.id('d2'));
select is(jsonb_array_length(api.staff_member(pg_temp.sid('ama')) -> 'roles'), 2, 'the admin adds a Store cashier role');
select lives_ok(format($$ select api.revoke_staff_role(%L) $$, (select id from t_ids where name = 'store_role')),
                'and removes it');
select throws_ok(format($$ select api.revoke_staff_role(%L) $$, (select id from t_ids where name = 'store_role')),
                 'P0001', 'MAKOLA_NOT_FOUND: no such role', 'a removed role cannot be removed again');
select throws_ok(format($$ select api.grant_staff_permission(%L, 'orders.cancel', %L, null, ' ') $$,
                        pg_temp.sid('ama'), pg_temp.id('d1')), 'P0001',
                 'MAKOLA_INVALID_INPUT: give a reason of up to 300 characters', 'a one-off permission needs a reason');
select throws_ok(format($$ select api.grant_staff_permission(%L, 'orders.cancel', %L, null, 'Cover', now() - interval '1 day') $$,
                        pg_temp.sid('ama'), pg_temp.id('d1')), 'P0001',
                 'MAKOLA_INVALID_INPUT: the end date is in the next year', 'and an end date in the future');
insert into t_ids select 'grant', api.grant_staff_permission(pg_temp.sid('ama'), 'orders.cancel', pg_temp.id('d1'), null,
                                                             'Covering the lunch shift', now() + interval '7 days');
select is(api.staff_member(pg_temp.sid('ama')) -> 'grants' -> 0 ->> 'permission_key', 'orders.cancel',
          'the admin gives a one-off permission until a date');
reset role;
select pg_temp.as_user('ama');
set local role authenticated;
select ok(cardinality(private.my_outlets('orders.cancel')) > 0, 'it counts for the employee');
reset role;
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select lives_ok(format($$ select api.revoke_staff_permission(%L) $$, (select id from t_ids where name = 'grant')),
                'the admin takes it back');
select is(api.staff_member(pg_temp.sid('ama')) -> 'grants', '[]'::jsonb, 'it is gone');
select lives_ok(format($$ select api.save_staff_details(%L, '{"first_name":"Ama","last_name":"K."}') $$, pg_temp.sid('ama')), 'the admin renames them');
reset role;
select is(pg_temp.audits('staff.role_assigned') + pg_temp.audits('staff.role_revoked')
          + pg_temp.audits('staff.permission_granted') + pg_temp.audits('staff.permission_revoked')
          + pg_temp.audits('staff.renamed'), 6, 'roles, permissions and names are audited');

-- ── Password reset ──────────────────────────────────────────────────────────
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select is(api.begin_staff_password_reset(pg_temp.sid('ama')), (select id from t_ids where name = 'new_auth'),
          'a reset returns the sign-in account for the server');
select throws_ok(format($$ select api.begin_staff_password_reset(%L) $$, pg_temp.sid('admin')), 'P0001',
                 'MAKOLA_FORBIDDEN: you cannot change your own access; ask another admin',
                 'the admin cannot reset their own password here');
reset role;
select is(pg_temp.live_families('ama'), 0, 'the reset signs the employee out everywhere');
select is((pg_temp.member('ama')).must_change_password, true, 'and asks for a new password');
select pg_temp.new_session('ama');
select pg_temp.as_user('ama');
set local role authenticated;
select is(cardinality(private.my_outlets('pos.order.create')), 0, 'a reset account holds nothing until it changes it');
reset role;

-- ── Suspend, reactivate, deactivate ─────────────────────────────────────────
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select lives_ok(format($$ select api.set_staff_status(%L, 'suspended') $$, pg_temp.sid('kstaff')),
                'the admin suspends Kitchen staff');
reset role;
select is(pg_temp.live_families('kstaff'), 0, 'their sessions end');
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.set_staff_status(%L, 'active') $$, pg_temp.sid('kmgr')), 'P0001',
                 'MAKOLA_INVALID_INPUT: only a suspended account can be reactivated', 'only a suspended account comes back');
select lives_ok(format($$ select api.set_staff_status(%L, 'active') $$, pg_temp.sid('kstaff')), 'reactivating works');
select lives_ok(format($$ select api.set_staff_status(%L, 'deactivated') $$, pg_temp.sid('kstaff')),
                'the admin deactivates a leaver');
select throws_ok(format($$ select api.set_staff_status(%L, 'active') $$, pg_temp.sid('kstaff')), 'P0001',
                 'MAKOLA_INVALID_INPUT: a deactivated account stays deactivated', 'deactivation is final');
select throws_ok($$ select api.check_new_staff('s19-kstaff', 'New', pg_temp.kitchen_role('cashier')) $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: that username is taken', 'the leaver''s username stays reserved');
reset role;
select is((select count(*)::int from public.staff_role_assignments
           where staff_member_id = pg_temp.sid('kstaff') and revoked_at is null), 0, 'a leaver''s roles end');
select is(pg_temp.audits('staff.suspended') + pg_temp.audits('staff.reactivated') + pg_temp.audits('staff.deactivated'),
          3, 'status changes are audited');

-- ── The last admin ──────────────────────────────────────────────────────────
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.set_staff_status(%L, 'suspended') $$, pg_temp.sid('admin')), 'P0001',
                 'MAKOLA_FORBIDDEN: you cannot change your own access; ask another admin',
                 'the admin cannot suspend themselves');
reset role;
select pg_temp.as_user('helper', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.set_staff_status(%L, 'suspended') $$, pg_temp.sid('admin')), 'P0001',
                 'MAKOLA_INVALID_INPUT: this is the last admin; make someone else an admin first',
                 'the last admin cannot be suspended');
select throws_ok(format($$ select api.set_staff_status(%L, 'deactivated') $$, pg_temp.sid('admin')), 'P0001',
                 'MAKOLA_INVALID_INPUT: this is the last admin; make someone else an admin first',
                 'nor deactivated');
select throws_ok(format($$ select api.revoke_staff_role(%L) $$,
                        (select a.id from public.staff_role_assignments a where a.staff_member_id = pg_temp.sid('admin')
                         and a.revoked_at is null)), 'P0001',
                 'MAKOLA_INVALID_INPUT: this is the last admin; make someone else an admin first',
                 'nor lose the admin role');
select lives_ok(format($$ select api.assign_staff_role(%L, 'platform_admin') $$, pg_temp.sid('kmgr')),
                'once someone else is an admin');
select lives_ok(format($$ select api.set_staff_status(%L, 'suspended') $$, pg_temp.sid('admin')),
                'the first one can be suspended');
reset role;

select * from finish();
rollback;
