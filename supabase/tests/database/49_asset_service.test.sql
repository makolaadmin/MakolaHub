-- Asset service (0098, ADR-108 A2): service plans, logging repairs and services, a plan's next
-- day moved only by its latest service, corrections that keep the plan in step, take-backs that
-- restore the day it had (past others taken back too), costs kept from those without
-- assets.costs, the Maintenance page's lists and the asset list's cost columns.
begin;
create extension if not exists pgtap with schema extensions;
select plan(54);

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
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't49-' || p_name || '@test.invalid', '{"account_type":"staff"}'::jsonb, now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't49-' || p_name, initcap(p_name), 'active') returning id into v_staff;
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
create function pg_temp.as_user(p_name text) returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal2',
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
select pg_temp.add_user(n) from unnest(array['boss', 'kmgr', 'kstaff', 'fixer', 'look']) n;
select pg_temp.assign('boss', 'location_manager', null);
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
select pg_temp.assign('fixer', 'division_staff', 'kitchen');
select pg_temp.assign('look', 'viewer', 'kitchen');
-- Fixer may change assets, but does not see what they cost.
insert into public.staff_permission_grants (staff_member_id, permission_key, division_id, location_id, reason)
select staff_id, 'assets.edit', pg_temp.id('d1'), pg_temp.id('1'), 'pgTAP 49' from t_users where name = 'fixer';

create temp table t_ids (name text primary key, id uuid not null);
create function pg_temp.i(p text) returns uuid language sql stable as $$ select id from t_ids where name = p $$;
create function pg_temp.keep(p text, p_result jsonb) returns jsonb language sql as $$
  insert into t_ids values (p, (p_result ->> 'id')::uuid) on conflict (name) do update set id = excluded.id;
  select p_result;
$$;
create function pg_temp.ver(p text) returns integer language sql security definer stable as $$
  select coalesce((select version from public.assets where id = pg_temp.i(p)),
                  (select version from public.maintenance_plans where id = pg_temp.i(p)),
                  (select version from public.maintenance_records where id = pg_temp.i(p)));
$$;
create function pg_temp.due(p text) returns date language sql security definer stable as $$
  select next_due from public.maintenance_plans where id = pg_temp.i(p);
$$;
create function pg_temp.rec(p text) returns public.maintenance_records language sql security definer stable as $$
  select * from public.maintenance_records where id = pg_temp.i(p);
$$;
create function pg_temp.status(p text) returns text language sql security definer stable as $$
  select status::text from public.assets where id = pg_temp.i(p);
$$;
create function pg_temp.cat(p text) returns uuid language sql security definer stable as $$
  select id from public.asset_categories where name = p;
$$;
create function pg_temp.audits(p_action text) returns integer language sql security definer stable as $$
  select count(*)::integer from public.audit_logs where entity_id = pg_temp.i('oven') and action = p_action;
$$;
grant select, insert, update on t_users, t_ids to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;
select pg_temp.as_user('boss');
select pg_temp.keep('fixit', api.save_supplier('{"name":"Fixit Service Co"}'));
select pg_temp.keep('oven', api.save_asset(jsonb_build_object(
  'location_id', pg_temp.id('1'), 'name', 'Combi oven T49', 'category_id', pg_temp.cat('Kitchen equipment'),
  'status', 'in_use', 'division_id', pg_temp.id('d1'), 'bought_on', '2024-01-01', 'price_cents', 900000)));
select pg_temp.keep('mixer', api.save_asset(jsonb_build_object(
  'location_id', pg_temp.id('1'), 'name', 'Stand mixer T49', 'category_id', pg_temp.cat('Kitchen equipment'),
  'status', 'in_use', 'bought_on', '2024-03-01', 'price_cents', 50000)));

-- ── Plans ─────────────────────────────────────────────────────────────────────────────────
select pg_temp.as_user('kstaff');
select throws_like($$ select api.save_maintenance_plan(jsonb_build_object('asset_id', pg_temp.i('oven'),
                      'name', 'Descale', 'every_count', 3, 'every_unit', 'month', 'next_due', '2025-01-01')) $$,
                   'MAKOLA_FORBIDDEN%', 'staff do not plan service');
select pg_temp.as_user('kmgr');
select pg_temp.keep('descale', api.save_maintenance_plan(jsonb_build_object(
  'asset_id', pg_temp.i('oven'), 'name', 'Descale', 'every_count', 3, 'every_unit', 'month',
  'next_due', '2025-01-01', 'supplier_id', pg_temp.i('fixit'))));
select is(pg_temp.due('descale'), '2025-01-01'::date, 'a manager adds a plan');
select throws_like($$ select api.save_maintenance_plan(jsonb_build_object('asset_id', pg_temp.i('oven'),
                      'name', 'DESCALE', 'every_count', 1, 'every_unit', 'year', 'next_due', '2025-01-01')) $$,
                   'MAKOLA_CONFLICT: name%', 'two plans of an asset do not share a name');
select throws_like($$ select api.save_maintenance_plan(jsonb_build_object('asset_id', pg_temp.i('oven'),
                      'name', 'Gaskets', 'every_count', 1, 'every_unit', 'fortnight', 'next_due', '2025-01-01')) $$,
                   'MAKOLA_INVALID_INPUT: every_unit%', 'the interval is days, weeks, months or years');
select throws_like($$ select api.save_maintenance_plan(jsonb_build_object('asset_id', pg_temp.i('oven'),
                      'name', 'Gaskets', 'every_count', 0, 'every_unit', 'week', 'next_due', '2025-01-01')) $$,
                   'MAKOLA_INVALID_INPUT: every_count%', 'at least every 1');
select pg_temp.keep('gaskets', api.save_maintenance_plan(jsonb_build_object(
  'asset_id', pg_temp.i('oven'), 'name', 'Gaskets', 'every_count', 2, 'every_unit', 'week', 'next_due', '2025-02-01')));
select throws_like(format($$ select api.save_maintenance_plan(jsonb_build_object('id', pg_temp.i('gaskets'),
                      'version', %s, 'name', 'Gaskets', 'every_count', 2, 'every_unit', 'week', 'next_due', '2025-02-01')) $$,
                      pg_temp.ver('gaskets') + 1),
                   'MAKOLA_STALE%', 'a plan changed in the meantime is not overwritten');
select is(api.save_maintenance_plan(jsonb_build_object('id', pg_temp.i('gaskets'), 'version', pg_temp.ver('gaskets'),
            'name', 'Gaskets', 'every_count', 2, 'every_unit', 'week', 'next_due', '2025-02-01')) -> 'changed',
          'false'::jsonb, 'saving a plan unchanged writes nothing');
select is((api.save_maintenance_plan(jsonb_build_object('id', pg_temp.i('gaskets'), 'version', pg_temp.ver('gaskets'),
             'name', 'Gaskets', 'every_count', 2, 'every_unit', 'week', 'next_due', '2025-02-01',
             'is_active', false)) ->> 'changed')::boolean, true, 'a plan is paused');
select is(pg_temp.audits('asset.plan_changed'), 1, '... and the change is in the audit log');

-- ── Logging ───────────────────────────────────────────────────────────────────────────────
select pg_temp.keep('s1', api.log_maintenance(jsonb_build_object(
  'asset_id', pg_temp.i('oven'), 'kind', 'service', 'plan_id', pg_temp.i('descale'), 'done_on', '2025-01-10',
  'work', 'Descaled the boiler', 'supplier_id', pg_temp.i('fixit'), 'cost_cents', 15000)));
select is(pg_temp.due('descale'), '2025-04-10'::date, 'a service moves its plan to the day done plus the interval');
select is((pg_temp.rec('s1')).plan_due_before, '2025-01-01'::date, '... and keeps the day it had');
select pg_temp.keep('s2', api.log_maintenance(jsonb_build_object(
  'asset_id', pg_temp.i('oven'), 'kind', 'service', 'plan_id', pg_temp.i('descale'), 'done_on', '2025-04-12',
  'work', 'Descaled again', 'done_by', 'Kofi')));
select is(pg_temp.due('descale'), '2025-07-12'::date, 'the next service moves it again');
select is((pg_temp.rec('s2')).done_by, 'Kofi', 'someone who is not a supplier did it');
select pg_temp.keep('s0', api.log_maintenance(jsonb_build_object(
  'asset_id', pg_temp.i('oven'), 'kind', 'service', 'plan_id', pg_temp.i('descale'), 'done_on', '2025-02-15',
  'work', 'Logged late')));
select is(pg_temp.due('descale'), '2025-07-12'::date, 'a service logged late does not move the plan back');
select ok((pg_temp.rec('s0')).plan_due_after is null, '... and holds no day to restore');
select throws_like($$ select api.log_maintenance(jsonb_build_object('asset_id', pg_temp.i('oven'), 'kind', 'repair',
                      'plan_id', pg_temp.i('descale'), 'done_on', '2025-05-01', 'work', 'Fixed')) $$,
                   'MAKOLA_INVALID_INPUT: plan_id%', 'a repair is not done under a plan');
select throws_like($$ select api.log_maintenance(jsonb_build_object('asset_id', pg_temp.i('oven'), 'kind', 'service',
                      'plan_id', pg_temp.i('gaskets'), 'done_on', '2025-05-01', 'work', 'Gaskets')) $$,
                   'MAKOLA_INVALID_INPUT: plan_id: that plan is paused%', 'nor under a paused plan');
select throws_like($$ select api.log_maintenance(jsonb_build_object('asset_id', pg_temp.i('mixer'), 'kind', 'service',
                      'plan_id', pg_temp.i('descale'), 'done_on', '2025-05-01', 'work', 'Wrong one')) $$,
                   'MAKOLA_INVALID_INPUT: plan_id: that plan is not this asset%', 'nor under another asset''s plan');
select throws_like(format($$ select api.log_maintenance(jsonb_build_object('asset_id', pg_temp.i('oven'),
                      'kind', 'repair', 'done_on', %L, 'work', 'Tomorrow')) $$, current_date + 2),
                   'MAKOLA_INVALID_INPUT: done_on: this day has not come yet%', 'not on a day to come');
select throws_like($$ select api.log_maintenance(jsonb_build_object('asset_id', pg_temp.i('oven'), 'kind', 'repair',
                      'done_on', '2023-12-01', 'work', 'Before')) $$,
                   'MAKOLA_INVALID_INPUT: done_on: that is before%', 'nor before it was bought');
select throws_like($$ select api.log_maintenance(jsonb_build_object('asset_id', pg_temp.i('oven'), 'kind', 'repair',
                      'done_on', '2025-05-01')) $$,
                   'MAKOLA_INVALID_INPUT: work%', 'it says what was done');

-- A repair that brings it back into use.
select api.save_asset(jsonb_build_object('id', pg_temp.i('oven'), 'version', pg_temp.ver('oven'),
  'name', 'Combi oven T49', 'category_id', pg_temp.cat('Kitchen equipment'), 'status', 'in_repair',
  'bought_on', '2024-01-01', 'price_cents', 900000));
select throws_like(format($$ select api.log_maintenance(jsonb_build_object('asset_id', pg_temp.i('oven'),
                      'version', %s, 'kind', 'repair', 'done_on', '2025-05-02', 'work', 'Fan', 'status', 'in_use')) $$,
                      pg_temp.ver('oven') - 1),
                   'MAKOLA_STALE%', 'changing the status with a repair needs the asset as it is');
select pg_temp.keep('r1', api.log_maintenance(jsonb_build_object(
  'asset_id', pg_temp.i('oven'), 'version', pg_temp.ver('oven'), 'kind', 'repair', 'done_on', '2025-05-02',
  'work', 'Replaced the fan motor', 'supplier_id', pg_temp.i('fixit'), 'cost_cents', 42000, 'status', 'in_use')));
select is(pg_temp.status('oven'), 'in_use', 'a repair logged sets the asset back in use');

-- ── Who sees costs ────────────────────────────────────────────────────────────────────────
select pg_temp.as_user('kstaff');
select throws_like($$ select api.log_maintenance(jsonb_build_object('asset_id', pg_temp.i('oven'), 'kind', 'repair',
                      'done_on', '2025-05-03', 'work', 'Knob')) $$, 'MAKOLA_FORBIDDEN%', 'staff do not log repairs');
select pg_temp.as_user('fixer');
select throws_like($$ select api.log_maintenance(jsonb_build_object('asset_id', pg_temp.i('oven'), 'kind', 'repair',
                      'done_on', '2025-05-03', 'work', 'Knob', 'cost_cents', 500)) $$,
                   'MAKOLA_FORBIDDEN: costs%', 'an editor without costs cannot enter one');
select pg_temp.keep('r2', api.log_maintenance(jsonb_build_object('asset_id', pg_temp.i('oven'), 'kind', 'repair',
  'done_on', '2025-05-03', 'work', 'Knob')));
select ok(jsonb_typeof(api.asset(pg_temp.i('oven')) -> 'records' -> 0 -> 'cost_cents') = 'null'
          and api.asset(pg_temp.i('oven')) -> 'this_year' -> 'cost_cents' = 'null'::jsonb,
          'the asset page shows them no cost');
select is((select count(*)::integer from jsonb_array_elements(api.asset_history(pg_temp.i('oven'))) e
           where e ? 'cost_cents' and jsonb_typeof(e -> 'cost_cents') <> 'null'), 0, '... nor does the history');
select is(api.correct_maintenance(jsonb_build_object('id', pg_temp.i('r1'), 'version', pg_temp.ver('r1'),
            'done_on', '2025-05-02', 'work', 'Replaced the fan motor and belt', 'supplier_id', pg_temp.i('fixit'))) ->> 'changed',
          'true', 'they correct the work');
select is((pg_temp.rec('r1')).cost_cents, 42000::bigint, '... and the cost they cannot see stays');
select is((select count(*)::integer from public.audit_logs g where g.entity_id = pg_temp.i('oven')
           and g.action = 'asset.maintenance_corrected' and (g.after ? 'costs' or g.before ? 'costs')), 0,
          '... and is not in the correction');
select pg_temp.as_user('look');
select is(jsonb_array_length(api.asset(pg_temp.i('oven')) -> 'records'), 5, 'a viewer sees the latest records');
select is((api.maintenance_list(jsonb_build_object('location_id', pg_temp.id('1'), 'show', 'log', 'search', 'T49')) ->> 'cost_cents'),
          null, '... and no total cost');

-- ── Correcting ────────────────────────────────────────────────────────────────────────────
select pg_temp.as_user('kmgr');
select throws_like(format($$ select api.correct_maintenance(jsonb_build_object('id', pg_temp.i('s2'), 'version', %s,
                      'done_on', '2025-04-20', 'work', 'Descaled again', 'done_by', 'Kofi')) $$, pg_temp.ver('s2') + 1),
                   'MAKOLA_STALE%', 'a record changed in the meantime is not overwritten');
select api.correct_maintenance(jsonb_build_object('id', pg_temp.i('s2'), 'version', pg_temp.ver('s2'),
  'done_on', '2025-04-20', 'work', 'Descaled again', 'done_by', 'Kofi'));
select is(pg_temp.due('descale'), '2025-07-20'::date, 'a new day for the latest service moves the plan with it');
select is((pg_temp.rec('s2')).plan_due_after, '2025-07-20'::date, '... and keeps the day it set');
select api.correct_maintenance(jsonb_build_object('id', pg_temp.i('s1'), 'version', pg_temp.ver('s1'),
  'done_on', '2025-01-12', 'work', 'Descaled the boiler', 'supplier_id', pg_temp.i('fixit'), 'cost_cents', 16000));
select is(pg_temp.due('descale'), '2025-07-20'::date, 'correcting an older service leaves the plan');
select is((pg_temp.rec('s1')).cost_cents, 16000::bigint, 'a manager corrects the cost');

-- ── Taking back ───────────────────────────────────────────────────────────────────────────
select throws_like(format($$ select api.take_back_maintenance(jsonb_build_object('id', pg_temp.i('s1'),
                      'version', %s)) $$, pg_temp.ver('s1')),
                   'MAKOLA_INVALID_INPUT: reason%', 'taking back needs a reason');
select is(api.take_back_maintenance(jsonb_build_object('id', pg_temp.i('s1'), 'version', pg_temp.ver('s1'),
            'reason', 'Logged twice')) ->> 'plan_restored', 'false',
          'taking back an older service leaves the plan where a later one set it');
select is(api.take_back_maintenance(jsonb_build_object('id', pg_temp.i('s2'), 'version', pg_temp.ver('s2'),
            'reason', 'Wrong oven')) ->> 'plan_next_due', '2025-05-15',
          'taking back the latest puts the plan an interval after the service that still stands');
select is(pg_temp.due('descale'), '2025-05-15'::date, '... and the plan has it');
select api.take_back_maintenance(jsonb_build_object('id', pg_temp.i('s0'), 'version', pg_temp.ver('s0'),
  'reason', 'Never done'));
select is(pg_temp.due('descale'), '2025-01-01'::date,
          'with no service of the plan left, it goes back to the day it had before them');
select ok((pg_temp.rec('s2')).removed_at is not null and (pg_temp.rec('s2')).removed_reason = 'Wrong oven',
          'the record stays, taken back with its reason');
select is(api.take_back_maintenance(jsonb_build_object('id', pg_temp.i('s2'), 'reason', 'Again')) ->> 'plan_restored',
          'false', 'taking it back twice changes nothing');
select throws_like(format($$ select api.correct_maintenance(jsonb_build_object('id', pg_temp.i('s2'), 'version', %s,
                      'done_on', '2025-04-20', 'work', 'x')) $$, pg_temp.ver('s2')),
                   'MAKOLA_INVALID_INPUT: this record was taken back%', 'a record taken back is not corrected');
select ok(exists (select 1 from jsonb_array_elements(api.asset_history(pg_temp.i('oven'))) e
                  where e ->> 'id' = pg_temp.i('s2')::text and e -> 'removed' ->> 'reason' = 'Wrong oven'),
          'the history shows it struck through, with the reason');
select throws_ok($$ delete from public.maintenance_records $$, '42501', null, 'records are never deleted');

-- ── The Maintenance page ──────────────────────────────────────────────────────────────────
select is((api.maintenance_list(jsonb_build_object('location_id', pg_temp.id('1'), 'show', 'due', 'search', 'T49'))
           -> 'rows' -> 0 ->> 'name'), 'Descale', 'a late plan is due');
select ok((api.maintenance_list(jsonb_build_object('location_id', pg_temp.id('1'), 'show', 'due', 'search', 'T49'))
           -> 'rows' -> 0 ->> 'late')::boolean, '... and late');
select is((api.maintenance_list(jsonb_build_object('location_id', pg_temp.id('1'), 'show', 'plans', 'search', 'T49'))
           ->> 'total')::integer, 2, 'every plan, paused ones too');
select is((api.maintenance_list(jsonb_build_object('location_id', pg_temp.id('1'), 'show', 'log', 'search', 'oven T49',
                                                   'kind', 'repair')) ->> 'cost_cents')::bigint, 42000::bigint,
          'the log totals what its repairs cost');
select is((api.maintenance_list(jsonb_build_object('location_id', pg_temp.id('1'), 'show', 'log', 'search', 'T49'))
           -> 'counts' ->> 'log')::integer, 2, '... and counts only what stands');

-- ── The asset list, for the export ────────────────────────────────────────────────────────
select is((api.asset_list(jsonb_build_object('location_id', pg_temp.id('1'), 'search', 'Combi T49'))
           -> 'rows' -> 0 -> 'costs' ->> 'paid_cents')::bigint, 900000::bigint, 'the list gives costs to those who see them');
select pg_temp.as_user('kstaff');
select is(api.asset_list(jsonb_build_object('location_id', pg_temp.id('1'), 'search', 'Combi T49'))
          -> 'rows' -> 0 -> 'costs', 'null'::jsonb, '... and not to the rest');

select * from finish();
rollback;
