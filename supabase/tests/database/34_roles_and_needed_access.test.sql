-- Clear access and custom roles (0062, 0063; ADR-082; FR-A-03): a permission is given with the app
-- and the pages it needs, the admin makes roles, and an employee's page says what they can
-- do and where it comes from.
begin;
create extension if not exists pgtap with schema extensions;
select plan(60);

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
          't34-' || p_name || '@test.invalid', '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't34-' || p_name, initcap(p_name), 'active') returning id into v_staff;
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
create function pg_temp.div(p_code text) returns uuid language sql security definer as $$
  select id from public.divisions where code = p_code;
$$;
create function pg_temp.sorted(p text[]) returns text[] language sql immutable as $$
  select array_agg(k order by k) from unnest(p) k;
$$;
create function pg_temp.role_keys(p_name text) returns text[] language sql security definer as $$
  select array_agg(rp.permission_key order by rp.permission_key)
  from public.roles r join public.role_permissions rp on rp.role_id = r.id where r.name = p_name;
$$;
create function pg_temp.grants(p_name text) returns text[] language sql security definer as $$
  select array_agg(permission_key order by permission_key) from public.staff_permission_grants
  where staff_member_id = pg_temp.sid(p_name) and revoked_at is null;
$$;
create function pg_temp.audits(p_action text) returns integer language sql security definer as $$
  select count(*)::int from public.audit_logs where action = p_action and occurred_at >= now();
$$;
create function pg_temp.workspaces(p_name text) returns text[] language sql security definer as $$
  select array_agg(distinct workspace_key order by workspace_key)
  from private.staff_workspace_instances(pg_temp.sid(p_name), true);
$$;
-- One permission as an employee's page shows it.
create function pg_temp.access(p_name text, p_key text) returns jsonb language sql security definer as $$
  select a from jsonb_array_elements(private.staff_access_json(pg_temp.sid(p_name))) a where a ->> 'key' = p_key;
$$;
create temp table t_ids (name text primary key, id uuid);

select pg_temp.add_staff('admin');
select pg_temp.add_staff('helper');
select pg_temp.add_staff('kmgr');
select pg_temp.add_staff('till');
select pg_temp.add_staff('blank');
select pg_temp.assign('admin', 'platform_admin', null);
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');
select pg_temp.assign('till', 'cashier', 'kitchen');
insert into public.staff_permission_grants (staff_member_id, permission_key, reason)
values (pg_temp.sid('helper'), 'staff.manage', 'test'), (pg_temp.sid('helper'), 'staff.view', 'test');
grant select on t_users to anon, authenticated;
grant all on t_ids to authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ── The permission list itself ──────────────────────────────────────────────
select is((select count(*)::int from public.permissions p, unnest(p.needs || p.apps) n
           where not exists (select 1 from public.permissions x where x.key = n)), 0,
          'every needed permission exists');
select is((select count(*)::int from public.permissions where cardinality(apps) = 0
             -- The stock tablet's own (ADR-156) are used with a PIN, by people with neither app.
             and key not in ('admin.access', 'pos.access') and key not like 'inventory.tablet\_%'), 0,
          'every permission names the app it is used in');
select is((select count(*)::int from public.permissions p, unnest(p.apps) a where a not in ('admin.access', 'pos.access')), 0,
          '... which is Admin or the till');
select is((select string_agg(r.key, ', ') from public.roles r
           where r.is_system and not (private.with_needed_permissions(
             (select array_agg(permission_key) from public.role_permissions where role_id = r.id))
             <@ (select array_agg(permission_key) from public.role_permissions where role_id = r.id))), null,
          'every ready-made role already has what its permissions need');

select is(pg_temp.sorted(private.with_needed_permissions('{inventory.receive}')),
          '{admin.access,inventory.receive,inventory.view}'::text[], 'receiving stock needs the stock page and Admin');
select is(pg_temp.sorted(private.with_needed_permissions('{pos.payment.record}')),
          '{pos.access,pos.order.create,pos.payment.record}'::text[], 'taking payment needs the till');
select is(pg_temp.sorted(private.with_needed_permissions('{orders.cancel}', '{pos.access,orders.view}')),
          '{orders.cancel}'::text[], 'a permission used in both apps needs only one of them');
select is(pg_temp.sorted(private.with_needed_permissions('{orders.view,pos.order.create}')),
          '{orders.view,pos.access,pos.order.create}'::text[], '... and takes the one already needed');

-- ── Who may manage roles ────────────────────────────────────────────────────
select ok(not has_function_privilege('anon', 'api.save_role(uuid, text, text, text[])', 'EXECUTE')
          and not has_function_privilege('anon', 'api.archive_role(uuid)', 'EXECUTE')
          and not has_function_privilege('anon', 'api.staff_roles()', 'EXECUTE'), 'visitors cannot call the role functions');
select ok(not has_function_privilege('authenticated', 'private.staff_access_json(uuid)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'private.custom_role(uuid)', 'EXECUTE'),
          'nor anyone the internal ones');
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select throws_ok($$ select api.save_role(null, 'T34 Mine', null, '{orders.view}') $$, 'P0001',
                 'MAKOLA_FORBIDDEN: only the admin manages staff, signed in with two-step verification',
                 'a Kitchen manager cannot make a role');
select throws_ok($$ select api.staff_roles() $$, 'P0001', null, 'nor open the roles page');
reset role;
select pg_temp.as_user('admin', 'aal1');
set local role authenticated;
select throws_ok($$ select api.save_role(null, 'T34 Mine', null, '{orders.view}') $$, 'P0001', null,
                 'the admin needs two-step verification');
reset role;

-- ── Making a role ───────────────────────────────────────────────────────────
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select throws_ok($$ select api.save_role(null, ' ', null, '{orders.view}') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: a role name has 1 to 80 characters', 'a role has a name');
select throws_ok($$ select api.save_role(null, 'cashier', null, '{orders.view}') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: another role has that name', '... of its own');
select throws_ok($$ select api.save_role(null, 'T34 Empty', null, '{}') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: choose at least one permission', '... and a permission');
select throws_ok($$ select api.save_role(null, 'T34 Odd', null, '{orders.fly}') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: unknown permission', '... that exists');
select throws_ok($$ select api.save_role(null, 'T34 Boss', null, '{staff.manage}') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: only the admin role has that permission', 'staff management stays with the admin role');
select throws_ok($$ select api.save_role(null, 'T34 Log', null, '{audit.view}') $$, 'P0001', null, 'and the audit log');
insert into t_ids select 'senior', api.save_role(null, 'T34  Senior cashier', 'Cashier who receives stock',
                                                 '{pos.payment.record,inventory.receive}');
reset role;
select is(pg_temp.role_keys('T34 Senior cashier'),
          '{admin.access,inventory.receive,inventory.view,pos.access,pos.order.create,pos.payment.record}'::text[],
          'the role is saved with everything its permissions need');
select is((select r.key || ' ' || r.scope || ' ' || r.is_system from public.roles r join t_ids t on t.id = r.id),
          't34_senior_cashier any false', 'a readable key, any division, not ready-made');
select is(pg_temp.audits('role.created'), 1, 'creating it is audited');

-- ── Giving it ───────────────────────────────────────────────────────────────
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select lives_ok(format($$ select api.assign_staff_role(%L, 't34_senior_cashier', %L) $$,
                       pg_temp.sid('blank'), pg_temp.div('kitchen')), 'the admin gives it to someone');
select ok(api.staff_options() -> 'roles' @> '[{"key": "t34_senior_cashier"}]', 'it is among the roles to choose from');
select ok(api.staff_roles() @> jsonb_build_array(jsonb_build_object('key', 't34_senior_cashier', 'people',
            jsonb_build_array(jsonb_build_object('id', pg_temp.sid('blank'), 'is_me', false)))),
          'the roles page names who has it');
select lives_ok(format($$ select api.check_new_staff('t34-new', 'New', %L) $$,
                       jsonb_build_array(jsonb_build_object('role_key', 't34_senior_cashier',
                                                            'division_id', pg_temp.div('kitchen')))),
                'and an invitation may use it');
reset role;
select is(pg_temp.workspaces('blank'), '{admin.kitchen,pos.register}'::text[],
          'they open the till and the Kitchen pages of Admin, no others');
select pg_temp.as_user('blank');
set local role authenticated;
select is((select count(*)::int from jsonb_array_elements(api.my_access() -> 'outlets') o
           where o -> 'permissions' ? 'inventory.receive'), 1, 'the role counts for them, in the Kitchen only');
reset role;

-- ── Changing it ─────────────────────────────────────────────────────────────
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.save_role(%L, 'T34 Senior cashier', null, '{orders.view.all}') $$,
                        (select id from t_ids where name = 'senior')), 'P0001', null,
                 'a role held in one division cannot turn into one that covers them all');
select lives_ok(format($$ select api.save_role(%L, 'T34 Senior cashier', null, '{pos.payment.record}') $$,
                       (select id from t_ids where name = 'senior')), 'the admin takes stock out of the role');
reset role;
select is(pg_temp.role_keys('T34 Senior cashier'), '{pos.access,pos.order.create,pos.payment.record}'::text[],
          'the role changed');
select is(pg_temp.workspaces('blank'), '{pos.register}'::text[], '... at once, for everyone who has it');
select is(pg_temp.audits('role.updated'), 1, '... and the change is audited');
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.save_role(%L, 'Cashier 2', null, '{pos.order.create}') $$,
                        (select id from public.roles where key = 'cashier')), 'P0001',
                 'MAKOLA_INVALID_INPUT: ready-made roles cannot be changed; copy it instead',
                 'ready-made roles stay as they are');
select throws_ok(format($$ select api.archive_role(%L) $$, (select id from public.roles where key = 'cashier')), 'P0001',
                 null, '... and cannot be deleted');
reset role;

-- Someone who manages staff through a permission cannot widen a role they hold themselves.
insert into public.staff_role_assignments (staff_member_id, role_id)
select pg_temp.sid('helper'), id from t_ids where name = 'senior';
select pg_temp.as_user('helper', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.save_role(%L, 'T34 Senior cashier', null, '{payments.refund}') $$,
                        (select id from t_ids where name = 'senior')), 'P0001',
                 'MAKOLA_FORBIDDEN: you cannot change your own access; ask another admin',
                 'nobody changes a role they have');
reset role;

-- ── Deleting it ─────────────────────────────────────────────────────────────
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.archive_role(%L) $$, (select id from t_ids where name = 'senior')), 'P0001',
                 'MAKOLA_INVALID_INPUT: people still have this role; remove it from them first',
                 'a role in use cannot be deleted');
reset role;
update public.staff_role_assignments a set revoked_at = now() from t_ids t where a.role_id = t.id;
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select lives_ok(format($$ select api.archive_role(%L) $$, (select id from t_ids where name = 'senior')),
                'an unused role can');
select ok(not api.staff_options() -> 'roles' @> '[{"key": "t34_senior_cashier"}]', 'it is no longer offered');
select throws_ok(format($$ select api.assign_staff_role(%L, 't34_senior_cashier', null) $$, pg_temp.sid('blank')), 'P0001',
                 'MAKOLA_INVALID_INPUT: unknown role', 'nor given');
select lives_ok($$ select api.save_role(null, 'T34 Senior cashier', null, '{pos.order.create}') $$, 'its name is free again');
reset role;
select is(pg_temp.audits('role.archived'), 1, 'deleting is audited');

-- ── One extra permission brings its screen ──────────────────────────────────
select is(pg_temp.workspaces('till'), '{pos.register}'::text[], 'a cashier has the till only');
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.grant_staff_permission(%L, 'platform.manage', null, null, 'Cover') $$,
                        pg_temp.sid('till')), 'P0001',
                 'MAKOLA_INVALID_INPUT: only the admin role has that permission', 'admin-only permissions are never extras');
select is(api.extra_permission_needs(pg_temp.sid('till'), 'inventory.receive', pg_temp.div('kitchen'), null),
          '{Open Admin,See stock}'::text[], 'the admin is told what comes with "Receive stock"');
insert into t_ids select 'receive', api.grant_staff_permission(pg_temp.sid('till'), 'inventory.receive',
                                                               pg_temp.div('kitchen'), null, 'Deliveries');
reset role;
select is(pg_temp.grants('till'), '{admin.access,inventory.receive,inventory.view}'::text[],
          'Admin and the stock page come with it');
select is(pg_temp.workspaces('till'), '{admin.kitchen,pos.register}'::text[], '... so they can reach it');
select is(pg_temp.access('till', 'inventory.receive') -> 'missing', '[]'::jsonb, 'and nothing is missing');

select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select is(api.staff_member(pg_temp.sid('till')) -> 'grants' -> 0 -> 'includes', '["Open Admin", "See stock"]'::jsonb,
          'their page shows one extra permission and what it includes');
insert into t_ids select 'adjust', api.grant_staff_permission(pg_temp.sid('till'), 'inventory.adjust',
                                                              pg_temp.div('kitchen'), null, 'Counting');
select lives_ok(format($$ select api.revoke_staff_permission(%L) $$, (select id from t_ids where name = 'receive')),
                'taking "Receive stock" away');
reset role;
select is(pg_temp.grants('till'), '{admin.access,inventory.adjust,inventory.view}'::text[],
          '... leaves what another extra permission still needs');
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select lives_ok(format($$ select api.revoke_staff_permission(%L) $$, (select id from t_ids where name = 'adjust')),
                'taking the last one away');
reset role;
select is(pg_temp.grants('till'), null::text[], '... takes Admin away with it');
select is(pg_temp.workspaces('till'), '{pos.register}'::text[], '... so they are back to the till only');
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select is(api.extra_permission_needs(pg_temp.sid('till'), 'orders.cancel', null, null), '{Open Admin,See orders}'::text[],
          'beyond the outlets of their role, more comes along');
select is(api.extra_permission_needs(pg_temp.sid('till'), 'orders.cancel', pg_temp.div('kitchen'), null), '{}'::text[],
          'within them, a till permission needs nothing more');
select api.grant_staff_permission(pg_temp.sid('till'), 'inventory.receive', pg_temp.div('kitchen'), null, 'Deliveries');
reset role;

-- ── "What they can do" ──────────────────────────────────────────────────────
select is(pg_temp.access('till', 'pos.order.create') -> 'sources' -> 0 ->> 'name', 'Cashier', 'a permission names its role');
select is(pg_temp.access('till', 'payments.refund') -> 'sources', '[]'::jsonb, 'one they do not have has no source');
update public.staff_permission_grants set revoked_at = now()
where staff_member_id = pg_temp.sid('till') and permission_key = 'admin.access';
select is(pg_temp.access('till', 'inventory.receive') -> 'missing', '["Open Admin"]'::jsonb,
          'a permission left without its app says so');
select is(pg_temp.access('till', 'orders.view') -> 'missing', '[]'::jsonb, '... but not one the till still uses');

select * from finish();
rollback;
