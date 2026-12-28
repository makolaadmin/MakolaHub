-- Unified staff identity (ADR-047; SECURITY §12.9): admin.access, workspaces per
-- role, individual grants, session families and the 12-hour cap, family MFA,
-- handoff secrets, sign-out and suspension, default workspaces, manager approvals,
-- sign-in throttling and the server-only functions.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(90);

-- The local dev seed (supabase/seed/03_dev_staff.sql) uses the same usernames as
-- these fixtures. Rename its accounts inside this transaction (rolled back below).
update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';

-- ---------------------------------------------------------------------------
-- Fixtures (rolled back at the end). K1 = Kitchen outlet, S1 = Store outlet, L1 = the location.
-- ---------------------------------------------------------------------------
create temp table t_users (
  name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null, family_id uuid
);

create function pg_temp.add_user(p_name text, p_type text, p_status public.staff_status default 'active',
                                 p_family_age interval default '1 hour', p_password text default null)
returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_session uuid := gen_random_uuid();
  v_staff uuid;
  v_family uuid;
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data,
                          raw_user_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', v_auth || '@test.invalid',
          case when p_password is null then '' else extensions.crypt(p_password, extensions.gen_salt('bf')) end,
          case when p_type is null then '{}'::jsonb else jsonb_build_object('account_type', p_type) end,
          '{}'::jsonb, now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  if p_type = 'staff' then
    insert into public.staff_members (auth_user_id, username, display_name, status)
    values (v_auth, p_name, initcap(p_name), p_status) returning id into v_staff;
    insert into private.staff_session_families (staff_member_id, started_at)
    values (v_staff, now() - p_family_age) returning id into v_family;
    insert into private.staff_sessions (session_id, family_id, app) values (v_session, v_family, 'admin');
  end if;
  insert into t_users values (p_name, v_auth, v_staff, v_session, v_family);
end $$;

create function pg_temp.assign(p_name text, p_role text, p_division text default null) returns void
language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division)
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;

create function pg_temp.as_user(p_name text, p_aal text default 'aal1', p_session uuid default null)
returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', u.auth_id, 'role', 'authenticated', 'session_id', coalesce(p_session, u.session_id), 'aal', p_aal,
    'app_metadata', case when u.staff_id is null then '{}'::jsonb else '{"account_type":"staff"}'::jsonb end
  )::text, true)
  from t_users u where u.name = p_name;
$$;

create function pg_temp.as_system() returns void language sql as $$
  select set_config('request.jwt.claims', '', true);
$$;

-- The caller's workspaces as 'key:division' (division omitted when the instance has none),
-- with ' (planned)' for planned ones, in the order api.my_workspaces returns (registry order).
create function pg_temp.ws() returns text[] language sql as $$
  select coalesce(array_agg(
    (w ->> 'key') || coalesce(':' || (w ->> 'division_code'), '')
    || case when w ->> 'status' = 'planned' then ' (planned)' else '' end order by n), '{}')
  from jsonb_array_elements(api.my_workspaces()) with ordinality x(w, n);
$$;

create function pg_temp.outlets(p_permission text) returns int language sql as $$
  select cardinality(private.my_outlets(p_permission));
$$;

create function pg_temp.k1() returns uuid language sql as $$ select '00000000-0000-4000-8000-00000000a0c1'::uuid $$;
create function pg_temp.s1() returns uuid language sql as $$ select '00000000-0000-4000-8000-00000000a0c2'::uuid $$;
create function pg_temp.kitchen() returns uuid language sql as $$ select '00000000-0000-4000-8000-0000000000d1'::uuid $$;
create function pg_temp.store() returns uuid language sql as $$ select '00000000-0000-4000-8000-0000000000d2'::uuid $$;
create function pg_temp.l1() returns uuid language sql as $$ select '00000000-0000-4000-8000-000000000001'::uuid $$;

select pg_temp.add_user('kcashier', 'staff');
select pg_temp.add_user('unified', 'staff');
select pg_temp.add_user('kstaff', 'staff');
select pg_temp.add_user('sstaff', 'staff');
select pg_temp.add_user('kmgr', 'staff');
select pg_temp.add_user('locmgr', 'staff');
select pg_temp.add_user('admin', 'staff');
select pg_temp.add_user('admin2', 'staff');
select pg_temp.add_user('ksup', 'staff', 'active', '1 hour', 'supervisor-pass');
select pg_temp.add_user('kcashier2', 'staff', 'active', '1 hour', 'cashier2-pass');
select pg_temp.add_user('nobody', 'staff');
select pg_temp.add_user('old', 'staff', 'active', '13 hours');
select pg_temp.add_user('granted', 'staff');
select pg_temp.add_user('customer', null);

select pg_temp.assign('kcashier', 'cashier', 'kitchen');
select pg_temp.assign('unified', 'cashier', 'kitchen');
select pg_temp.assign('unified', 'cashier', 'store');
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
select pg_temp.assign('sstaff', 'division_staff', 'store');
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');
select pg_temp.assign('locmgr', 'location_manager');
select pg_temp.assign('admin', 'platform_admin');
select pg_temp.assign('admin2', 'platform_admin');
select pg_temp.assign('ksup', 'pos_supervisor', 'kitchen');
select pg_temp.assign('kcashier2', 'cashier', 'kitchen');
select pg_temp.assign('old', 'division_staff', 'kitchen');

-- ---------------------------------------------------------------------------
-- Catalogue: admin.access, approvable, workspaces
-- ---------------------------------------------------------------------------
select is(
  (select array_agg(r.key order by r.key) from public.role_permissions rp join public.roles r on r.id = rp.role_id
   where rp.permission_key = 'admin.access'),
  array['division_manager', 'division_staff', 'location_manager', 'platform_admin', 'viewer'],
  'admin.access: the five back-office roles, not cashier or pos_supervisor');
select is(
  (select array_agg(key order by key) from public.permissions where approvable),
  array['orders.cancel.after_accept', 'payments.refund', 'pos.order.override_cutoff', 'pos.order.void_unpaid'],
  'approvable permissions');
select is(
  (select count(*)::int from public.workspaces w, unnest(w.required_all || w.required_any) k(key)
   where not exists (select 1 from public.permissions p where p.key = k.key)),
  0, 'every workspace names known permissions');
select throws_like(
  $$insert into public.workspaces (key, app, path, label, description, instance_scope, required_all, availability, sort_order)
    values ('admin.bogus', 'admin', '/bogus', 'Bogus', 'Bogus', 'none', '{bogus.permission}', 'live', 99)$$,
  '%MAKOLA_INVALID_INPUT%', 'a workspace with an unknown permission is refused');

-- ---------------------------------------------------------------------------
-- my_workspaces per role (§12.2)
-- ---------------------------------------------------------------------------
select pg_temp.as_user('kcashier');
select is(pg_temp.ws(), array['pos.register:kitchen'], 'Kitchen cashier: only the Kitchen register');
select pg_temp.as_user('unified');
select is(pg_temp.ws(), array['pos.register:kitchen', 'pos.register:store'], 'unified cashier: both registers');
select pg_temp.as_user('kstaff');
select is(pg_temp.ws(), array['admin.kitchen:kitchen', 'admin.assets'],
  'Kitchen staff: Kitchen management and assets; the board runs on paired screens (ADR-059)');
select pg_temp.as_user('sstaff');
select is(pg_temp.ws(), array['admin.store:store', 'admin.assets'], 'Store staff: Store management and assets');
select pg_temp.as_user('kmgr');
select is(pg_temp.ws(), array['pos.register:kitchen', 'admin.kitchen:kitchen', 'admin.location', 'admin.assets'],
  'Kitchen manager: the Kitchen''s till (ADR-087), Kitchen, devices and assets; no Store, dashboard or platform');
select pg_temp.as_user('locmgr');
select is(pg_temp.ws(), array['admin.dashboard', 'admin.kitchen:kitchen', 'admin.store:store', 'admin.location', 'admin.assets'],
  'location manager: dashboard, both divisions, devices, assets');
select pg_temp.as_user('admin');
select ok(not ('admin.platform' = any (pg_temp.ws())), 'platform admin at aal1: no platform workspace (MFA)');
select pg_temp.as_user('admin', 'aal2');
select is(pg_temp.ws(),
  array['pos.register:kitchen', 'pos.register:store', 'admin.dashboard', 'admin.kitchen:kitchen',
        'admin.store:store', 'admin.location', 'admin.assets', 'admin.platform'],
  'platform admin at aal2: every workspace');
select pg_temp.as_user('nobody');
select is(pg_temp.ws(), '{}'::text[], 'no roles: no workspaces');
select pg_temp.as_user('customer');
select is(api.my_workspaces(), '[]'::jsonb, 'customer JWT: no workspaces');
select is(api.my_staff_session(), null, 'customer JWT: no staff session');

-- The workspace JSON carries what the selector needs.
select pg_temp.as_user('kcashier');
select is(
  (select jsonb_build_object('app', w -> 'app', 'path', w -> 'path', 'location', w -> 'location_name', 'default', w -> 'is_default')
   from jsonb_array_elements(api.my_workspaces()) w),
  '{"app": "pos", "path": "/", "location": "West Bellfort", "default": false}'::jsonb,
  'workspace JSON: app, path, location name, default flag');

-- ---------------------------------------------------------------------------
-- Individual grants (§12.5)
-- ---------------------------------------------------------------------------
insert into public.staff_permission_grants (staff_member_id, permission_key, division_id, reason)
select staff_id, k, pg_temp.kitchen(), 'Covering the counter'
from t_users, unnest(array['pos.access', 'pos.order.create']) k where name = 'granted';
select pg_temp.as_user('granted');
select is(pg_temp.ws(), array['pos.register:kitchen'], 'a Kitchen-scoped grant adds the Kitchen register only');
select is(pg_temp.outlets('pos.order.create'), 1, 'grant: one outlet');

update public.staff_permission_grants set revoked_at = now()
where staff_member_id = (select staff_id from t_users where name = 'granted') and permission_key = 'pos.access';
select is(pg_temp.ws(), '{}'::text[], 'revoking one granted permission removes the workspace');

insert into public.staff_permission_grants (staff_member_id, permission_key, division_id, reason, created_at, expires_at)
select staff_id, 'pos.access', pg_temp.kitchen(), 'Expired cover', now() - interval '2 hours', now() - interval '1 hour'
from t_users where name = 'granted';
select is(pg_temp.outlets('pos.access'), 0, 'an expired grant does not count');

insert into public.staff_permission_grants (staff_member_id, permission_key, division_id, reason, expires_at)
select staff_id, 'pos.access', pg_temp.kitchen(), 'Cover until tonight', now() + interval '1 hour'
from t_users where name = 'granted';
select is(pg_temp.outlets('pos.access'), 1, 'an unexpired grant counts');

select pg_temp.as_system();
select throws_like(
  $$update public.staff_permission_grants set permission_key = 'platform.manage'
    where staff_member_id = (select staff_id from t_users where name = 'granted')$$,
  '%MAKOLA_IMMUTABLE%', 'a grant cannot be edited into another permission');

-- ---------------------------------------------------------------------------
-- Sessions, families and the 12-hour cap (§12.4)
-- ---------------------------------------------------------------------------
select pg_temp.as_user('kstaff');
select ok((api.my_staff_session() ->> 'family_id')::uuid = (select family_id from t_users where name = 'kstaff'),
  'my_staff_session: the family of this session');
select is(api.my_staff_session() ->> 'app', 'admin', 'my_staff_session: the session''s app');

select pg_temp.as_user('old');
select is(pg_temp.outlets('orders.view'), 0, 'family started 13 hours ago: no permissions');
select is(api.my_staff_session(), null, 'family started 13 hours ago: no staff session');

-- A fresh session joined to the old family still counts from the family start.
insert into auth.sessions (id, user_id, created_at, updated_at)
select '00000000-0000-4000-8000-0000000005e1', auth_id, now(), now() from t_users where name = 'old';
insert into private.staff_sessions (session_id, family_id, app)
select '00000000-0000-4000-8000-0000000005e1', family_id, 'pos' from t_users where name = 'old';
select pg_temp.as_user('old', 'aal1', '00000000-0000-4000-8000-0000000005e1');
select is(pg_temp.outlets('orders.view'), 0, 'a handoff session does not restart the 12-hour cap');

-- A session the server did not register never counts.
insert into auth.sessions (id, user_id, created_at, updated_at)
select '00000000-0000-4000-8000-0000000005e2', auth_id, now(), now() from t_users where name = 'kstaff';
select pg_temp.as_user('kstaff', 'aal1', '00000000-0000-4000-8000-0000000005e2');
select is(pg_temp.outlets('orders.view'), 0, 'an unregistered session (direct Supabase sign-in) has no permissions');

-- Family MFA: a TOTP verification on any session of the family counts for all of them.
select pg_temp.as_user('kmgr');
select is(pg_temp.outlets('catalogue.price'), 0, 'manager at aal1 without family MFA: MFA permission denied');
select throws_like('select api.record_session_mfa()', '%MAKOLA_MFA_REQUIRED%', 'recording MFA needs an aal2 JWT');
select pg_temp.as_user('kmgr', 'aal2');
select is(pg_temp.outlets('catalogue.price'), 1, 'manager at aal2: MFA permission allowed');
select lives_ok('select api.record_session_mfa()', 'aal2 session records MFA on the family');
select pg_temp.as_user('kmgr', 'aal1');
select is(pg_temp.outlets('catalogue.price'), 1, 'another aal1 session of the same family: MFA permission allowed');
select is((api.my_staff_session() ->> 'mfa_verified')::boolean, true, 'my_staff_session reports family MFA');
select is((api.my_staff_session() ->> 'mfa_required')::boolean, true, 'my_staff_session: manager needs MFA');
select pg_temp.as_user('kcashier');
select is((api.my_staff_session() ->> 'mfa_required')::boolean, false, 'my_staff_session: cashier does not');

-- ---------------------------------------------------------------------------
-- Handoff (§12.4)
-- ---------------------------------------------------------------------------
select pg_temp.as_user('kstaff');
select throws_like($$select api.create_workspace_handoff('pos.register', pg_temp.kitchen(), pg_temp.l1())$$,
  '%MAKOLA_FORBIDDEN%', 'Kitchen staff cannot create a handoff to the POS');
select pg_temp.as_user('kmgr');
select throws_like($$select api.create_workspace_handoff('pos.register', (select id from public.divisions where code = 'store'), pg_temp.l1())$$,
  '%MAKOLA_FORBIDDEN%', 'Kitchen manager cannot create a handoff to the Store''s register');
-- No workspace is planned since M2.6; mark one planned for this check.
update public.workspaces set availability = 'planned' where key = 'admin.kitchen';
select throws_like($$select api.create_workspace_handoff('admin.kitchen', pg_temp.kitchen(), pg_temp.l1())$$,
  '%MAKOLA_FORBIDDEN%', 'no handoff to a planned workspace');
update public.workspaces set availability = 'live' where key = 'admin.kitchen';
select pg_temp.as_user('customer');
select throws_like($$select api.create_workspace_handoff('pos.register', pg_temp.kitchen(), pg_temp.l1())$$,
  '%MAKOLA_FORBIDDEN%', 'customer cannot create a handoff');

select pg_temp.as_user('admin');
create temp table t_handoff as
select api.create_workspace_handoff('pos.register', pg_temp.kitchen(), pg_temp.l1()) as h;
select is((select h ->> 'target_app' from t_handoff), 'pos', 'handoff targets the workspace''s app');
select ok((select h ->> 'secret' ~ '^[0-9a-f]{64}$' from t_handoff), 'secret: 256 bits, hex');
select is(
  (select count(*)::int from private.workspace_handoffs where secret_hash = extensions.digest((select h ->> 'secret' from t_handoff), 'sha256')),
  1, 'only the SHA-256 of the secret is stored');
select is((select count(*)::int from private.workspace_handoffs where secret_hash::text like '%' || (select h ->> 'secret' from t_handoff) || '%'),
  0, 'the secret itself is not stored');

select pg_temp.as_system();
select throws_like($$select api.redeem_workspace_handoff((select h ->> 'secret' from t_handoff), 'admin')$$,
  '%MAKOLA_HANDOFF_INVALID%', 'a handoff for pos. is refused by admin.');
select is(
  (select api.redeem_workspace_handoff((select h ->> 'secret' from t_handoff), 'pos') ->> 'family_id')::uuid,
  (select family_id from t_users where name = 'admin'), 'redeem: returns the family');
select throws_like($$select api.redeem_workspace_handoff((select h ->> 'secret' from t_handoff), 'pos')$$,
  '%MAKOLA_HANDOFF_INVALID%', 'a used secret is refused (single use)');
select throws_like($$select api.redeem_workspace_handoff(repeat('a', 64), 'pos')$$,
  '%MAKOLA_HANDOFF_INVALID%', 'an unknown secret is refused');

select pg_temp.as_user('admin');
create temp table t_handoff2 as
select api.create_workspace_handoff('pos.register', pg_temp.kitchen(), pg_temp.l1()) as h;
update private.workspace_handoffs set expires_at = now() - interval '1 second', created_at = now() - interval '2 minutes'
where secret_hash = extensions.digest((select h ->> 'secret' from t_handoff2), 'sha256');
select pg_temp.as_system();
select throws_like($$select api.redeem_workspace_handoff((select h ->> 'secret' from t_handoff2), 'pos')$$,
  '%MAKOLA_HANDOFF_INVALID%', 'an expired secret is refused');

-- Joining: the session must belong to the family's employee.
select throws_like(
  $$select api.staff_session_join((select session_id from t_users where name = 'kstaff'),
                                  (select family_id from t_users where name = 'admin'), 'pos')$$,
  '%MAKOLA_HANDOFF_INVALID%', 'another employee''s session cannot join the family');
insert into auth.sessions (id, user_id, created_at, updated_at)
select '00000000-0000-4000-8000-0000000005e3', auth_id, now(), now() from t_users where name = 'admin';
select lives_ok(
  $$select api.staff_session_join('00000000-0000-4000-8000-0000000005e3',
                                  (select family_id from t_users where name = 'admin'), 'pos')$$,
  'the employee''s new session joins the family');

-- A suspended employee's handoff is refused (suspension ends the family).
select pg_temp.as_user('unified');
create temp table t_handoff3 as
select api.create_workspace_handoff('pos.register', pg_temp.store(), pg_temp.l1()) as h;
select pg_temp.as_system();
update public.staff_members set status = 'suspended' where id = (select staff_id from t_users where name = 'unified');
select throws_like($$select api.redeem_workspace_handoff((select h ->> 'secret' from t_handoff3), 'pos')$$,
  '%MAKOLA_HANDOFF_INVALID%', 'a suspended employee''s handoff is refused');
select isnt((select ended_at from private.staff_session_families where id = (select family_id from t_users where name = 'unified')),
  null, 'suspension ends the family');
select is((select count(*)::int from auth.sessions where id = (select session_id from t_users where name = 'unified')),
  0, 'suspension deletes the auth sessions (refresh tokens revoked)');

-- ---------------------------------------------------------------------------
-- Sign-out ends the family on every host (§12.4)
-- ---------------------------------------------------------------------------
select pg_temp.as_user('admin', 'aal1', '00000000-0000-4000-8000-0000000005e3');
select ok(pg_temp.outlets('orders.view') > 0, 'the joined pos. session has permissions');
select pg_temp.as_user('admin');
select lives_ok('select api.end_my_session_family()', 'sign-out on admin.');
select is((select end_reason from private.staff_session_families where id = (select family_id from t_users where name = 'admin')),
  'sign_out', 'the family is ended');
select is((select count(*)::int from auth.sessions
           where id in ((select session_id from t_users where name = 'admin'), '00000000-0000-4000-8000-0000000005e3')),
  0, 'both hosts'' auth sessions are deleted');
select pg_temp.as_user('admin', 'aal1', '00000000-0000-4000-8000-0000000005e3');
select is(pg_temp.outlets('orders.view'), 0, 'the pos. access token no longer counts');
select pg_temp.as_user('customer');
select throws_like('select api.end_my_session_family()', '%MAKOLA_FORBIDDEN%', 'customers do not end staff families');

-- ---------------------------------------------------------------------------
-- Default workspace: set by the admin only (Q-36; ADR-073 took it from managers)
-- ---------------------------------------------------------------------------
select pg_temp.as_user('kcashier');
select throws_like(
  $$select api.set_default_workspace((select staff_id from t_users where name = 'kcashier'), 'pos.register', pg_temp.kitchen(), pg_temp.l1())$$,
  '%MAKOLA_FORBIDDEN%', 'an employee cannot set their own default');
select pg_temp.as_user('kmgr', 'aal1');
update private.staff_session_families set mfa_verified_at = null where id = (select family_id from t_users where name = 'kmgr');
select throws_like(
  $$select api.set_default_workspace((select staff_id from t_users where name = 'kcashier'), 'pos.register', pg_temp.kitchen(), pg_temp.l1())$$,
  '%MAKOLA_FORBIDDEN%', 'staff.manage needs MFA');
select pg_temp.as_user('kmgr', 'aal2');
select throws_like(
  $$select api.set_default_workspace((select staff_id from t_users where name = 'kcashier'), 'pos.register', pg_temp.kitchen(), pg_temp.l1())$$,
  '%MAKOLA_FORBIDDEN%', 'the Kitchen manager no longer sets defaults (ADR-073)');
select pg_temp.as_user('admin2', 'aal2');
select lives_ok(
  $$select api.set_default_workspace((select staff_id from t_users where name = 'kcashier'), 'pos.register', pg_temp.kitchen(), pg_temp.l1())$$,
  'the admin sets a Kitchen cashier''s default');
select throws_like(
  $$select api.set_default_workspace((select staff_id from t_users where name = 'kcashier'), 'pos.register', pg_temp.store(), pg_temp.l1())$$,
  '%MAKOLA_INVALID_INPUT%', 'a default the employee is not authorized for is refused');
select pg_temp.as_user('kcashier');
select is((select count(*)::int from jsonb_array_elements(api.my_workspaces()) w where (w ->> 'is_default')::boolean),
  1, 'the cashier sees the default marked');
select is((select count(*)::int from public.audit_logs where action = 'staff.default_workspace_set' and occurred_at >= now()),
  1, 'setting a default is audited');

-- ---------------------------------------------------------------------------
-- Manager approvals (§12.6)
-- ---------------------------------------------------------------------------
select pg_temp.as_user('kcashier');
select is(
  api.create_approval('pos.order.void_unpaid', 'order', '00000000-0000-4000-8000-00000000f001', pg_temp.k1(),
                      'ksup', 'wrong-pass') ->> 'reason',
  'invalid_credentials', 'wrong approver password: refused');
select is((select count(*)::int from private.login_attempts where username = 'ksup' and kind = 'approval' and not succeeded),
  1, 'the failed approval is recorded for throttling');
select is(
  api.create_approval('pos.order.void_unpaid', 'order', '00000000-0000-4000-8000-00000000f001', pg_temp.k1(),
                      'kcashier2', 'cashier2-pass') ->> 'reason',
  'approver_not_authorized', 'an approver without the permission is refused');
select throws_like(
  $$select api.create_approval('orders.view', 'order', '00000000-0000-4000-8000-00000000f001', pg_temp.k1(), 'ksup', 'supervisor-pass')$$,
  '%MAKOLA_INVALID_INPUT%', 'a permission that is not approvable is refused');
select throws_like(
  $$select api.create_approval('payments.refund', 'order', '00000000-0000-4000-8000-00000000f001', pg_temp.k1(), 'ksup', 'supervisor-pass')$$,
  '%MAKOLA_MFA_REQUIRED%', 'an MFA permission needs a TOTP approval (not yet supported)');

create temp table t_approval as
select api.create_approval('pos.order.void_unpaid', 'order', '00000000-0000-4000-8000-00000000f001', pg_temp.k1(),
                           'ksup', 'supervisor-pass', 'Customer left') as a;
select is((select (a ->> 'ok')::boolean from t_approval), true, 'a supervisor approves the cashier''s void');

select pg_temp.as_user('ksup');
select throws_like(
  $$select api.create_approval('pos.order.void_unpaid', 'order', '00000000-0000-4000-8000-00000000f002', pg_temp.k1(), 'ksup', 'supervisor-pass')$$,
  '%MAKOLA_FORBIDDEN%', 'self-approval is refused');
select throws_like(
  $$select private.consume_approval((select (a ->> 'approval_id')::uuid from t_approval), 'pos.order.void_unpaid', 'order',
                                    '00000000-0000-4000-8000-00000000f001', pg_temp.k1())$$,
  '%MAKOLA_APPROVAL_INVALID%', 'another session cannot use the approval');

select pg_temp.as_user('kcashier');
select throws_like(
  $$select private.consume_approval((select (a ->> 'approval_id')::uuid from t_approval), 'pos.order.void_unpaid', 'order',
                                    '00000000-0000-4000-8000-00000000f999', pg_temp.k1())$$,
  '%MAKOLA_APPROVAL_INVALID%', 'the approval is bound to its target');
select is(
  private.consume_approval((select (a ->> 'approval_id')::uuid from t_approval), 'pos.order.void_unpaid', 'order',
                           '00000000-0000-4000-8000-00000000f001', pg_temp.k1()),
  (select staff_id from t_users where name = 'ksup'), 'consuming returns the approver');
select throws_like(
  $$select private.consume_approval((select (a ->> 'approval_id')::uuid from t_approval), 'pos.order.void_unpaid', 'order',
                                    '00000000-0000-4000-8000-00000000f001', pg_temp.k1())$$,
  '%MAKOLA_APPROVAL_INVALID%', 'an approval is single use');

-- ---------------------------------------------------------------------------
-- Sign-in steps (server only) and throttling (§8)
-- ---------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'api.staff_sign_in_begin(text, text)', 'execute')
          and not has_function_privilege('authenticated', 'api.staff_sign_in_begin(text, text)', 'execute')
          and not has_function_privilege('authenticated', 'api.staff_session_start(uuid, text)', 'execute')
          and not has_function_privilege('authenticated', 'api.redeem_workspace_handoff(text, text)', 'execute')
          and not has_function_privilege('authenticated', 'api.staff_session_join(uuid, uuid, text)', 'execute'),
  'sign-in, family and redeem steps are not callable by API roles');
select ok(has_function_privilege('service_role', 'api.staff_sign_in_begin(text, text)', 'execute')
          and has_function_privilege('service_role', 'api.redeem_workspace_handoff(text, text)', 'execute'),
  'the server (service_role) can call them');

select pg_temp.as_system();
select is(api.staff_sign_in_begin('KStaff', null) ->> 'login_email',
  (select auth_id || '@test.invalid' from t_users where name = 'kstaff'), 'username lookup is case-insensitive');
select is(api.staff_sign_in_begin('no-such-user', null) ->> 'login_email', null, 'unknown username: no address');
select is(api.staff_sign_in_begin('customer', null) ->> 'login_email', null, 'a customer is never found by staff sign-in');
select is(api.staff_sign_in_begin('unified', null) ->> 'login_email', null, 'a suspended employee is not found');

select api.staff_sign_in_begin('kcashier', repeat('b', 64)) from generate_series(1, 5);
select is(api.staff_sign_in_begin('kcashier', null) -> 'allowed', 'false'::jsonb, 'five failures: throttled');
select is(api.staff_sign_in_begin('kcashier', null) ->> 'login_email', null, 'throttled: no address');
select api.staff_sign_in_begin('kcashier2', repeat('c', 64)) from generate_series(1, 20);
select is(api.staff_sign_in_begin('kstaff', repeat('c', 64)) -> 'allowed', 'false'::jsonb,
  'twenty failures from one address: throttled for every username');

select throws_like($$select api.staff_session_start((select session_id from t_users where name = 'customer'), 'admin')$$,
  '%MAKOLA_FORBIDDEN%', 'a customer session cannot start a staff family');
select throws_like($$select api.staff_session_start((select session_id from t_users where name = 'kstaff'), 'admin')$$,
  '%MAKOLA_INVALID_INPUT%', 'a registered session cannot start a second family');
insert into auth.sessions (id, user_id, created_at, updated_at)
select '00000000-0000-4000-8000-0000000005e4', auth_id, now(), now() from t_users where name = 'nobody';
select isnt(api.staff_session_start('00000000-0000-4000-8000-0000000005e4', 'pos'), null, 'a new staff session starts a family');

select * from finish();
rollback;
