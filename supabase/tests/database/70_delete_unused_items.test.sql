-- Deleting what was made by mistake (0135, ADR-129): assets, plans, places, asset categories,
-- catalogue categories and option groups, only while nothing names them; who may; what is
-- audited; and the no-delete triggers still refusing every other delete.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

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
          't70-' || p_name || '@test.invalid', '{"account_type":"staff"}'::jsonb, now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't70-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.assign(p_name text, p_role text, p_division text, p_location text default '1')
returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id(p_location)
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
create function pg_temp.as_user(p_name text, p_aal text default 'aal2') returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
select pg_temp.add_user(n) from unnest(array['boss', 'kmgr', 'kstaff', 'look', 'cash']) n;
select pg_temp.assign('boss', 'location_manager', null);
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
select pg_temp.assign('look', 'viewer', 'kitchen');
select pg_temp.assign('cash', 'cashier', 'kitchen');

create temp table t_ids (name text primary key, id uuid not null);
create function pg_temp.i(p text) returns uuid language sql stable security definer as $$ select id from t_ids where name = p $$;
create function pg_temp.keep(p text, p_result jsonb) returns jsonb language sql security definer as $$
  insert into t_ids values (p, (p_result ->> 'id')::uuid) on conflict (name) do update set id = excluded.id;
  select p_result;
$$;
create function pg_temp.keepid(p text, p_id uuid) returns uuid language sql security definer as $$
  insert into t_ids values (p, p_id) on conflict (name) do update set id = excluded.id;
  select p_id;
$$;
create function pg_temp.ver(p text) returns integer language sql security definer stable as $$
  select version from public.assets where id = pg_temp.i(p);
$$;
create function pg_temp.cat(p text) returns uuid language sql security definer stable as $$
  select id from public.asset_categories where name = p;
$$;
create function pg_temp.n(p_table text, p text) returns integer language plpgsql security definer as $$
declare v integer;
begin
  execute format('select count(*)::int from public.%I where id = $1', p_table) into v using pg_temp.i(p);
  return v;
end $$;
create function pg_temp.asset(p text) returns jsonb language sql as $$
  select jsonb_build_object('id', pg_temp.i(p), 'version', pg_temp.ver(p));
$$;
grant select, insert, update on t_users, t_ids to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;
select pg_temp.as_user('boss');
select pg_temp.keep('spare', api.save_place(jsonb_build_object('location_id', pg_temp.id('1'), 'name', 'T70 Spare room')));
select pg_temp.keep('used', api.save_place(jsonb_build_object('location_id', pg_temp.id('1'), 'name', 'T70 Store room')));
select pg_temp.keep('other', api.save_place(jsonb_build_object('location_id', pg_temp.id('1'), 'name', 'T70 Back')));
select pg_temp.keep('typo', api.save_asset(jsonb_build_object('location_id', pg_temp.id('1'), 'name', 'T70 Mixr',
  'category_id', pg_temp.cat('Kitchen equipment'), 'status', 'in_use', 'place_id', pg_temp.i('used'))));
select pg_temp.keep('moved', api.save_asset(jsonb_build_object('location_id', pg_temp.id('1'), 'name', 'T70 Slicer',
  'category_id', pg_temp.cat('Kitchen equipment'), 'status', 'in_use', 'place_id', pg_temp.i('used'))));
select pg_temp.keep('serviced', api.save_asset(jsonb_build_object('location_id', pg_temp.id('1'), 'name', 'T70 Oven',
  'category_id', pg_temp.cat('Kitchen equipment'), 'status', 'in_use')));
select pg_temp.keep('plan', api.save_maintenance_plan(jsonb_build_object('asset_id', pg_temp.i('typo'),
  'name', 'Oil', 'every_count', 3, 'every_unit', 'month', 'next_due', '2027-01-01')));
select pg_temp.keep('svc', api.save_maintenance_plan(jsonb_build_object('asset_id', pg_temp.i('serviced'),
  'name', 'Descale', 'every_count', 3, 'every_unit', 'month', 'next_due', '2027-01-01')));
select pg_temp.keep('spare_plan', api.save_maintenance_plan(jsonb_build_object('asset_id', pg_temp.i('serviced'),
  'name', 'Clean fans', 'every_count', 1, 'every_unit', 'month', 'next_due', '2027-01-01')));
select api.log_maintenance(jsonb_build_object('asset_id', pg_temp.i('serviced'), 'kind', 'service',
  'plan_id', pg_temp.i('svc'), 'done_on', '2026-12-01', 'work', 'Descaled'));
select api.move_asset(jsonb_build_object('id', pg_temp.i('moved'), 'version', pg_temp.ver('moved'),
  'location_id', pg_temp.id('1'), 'place_id', pg_temp.i('other')));
select pg_temp.keep('acat', api.save_asset_category('{"name":"T70 Signs"}'));

-- ── Assets ────────────────────────────────────────────────────────────────────────────────
select pg_temp.as_user('kstaff');
select throws_like($$ select api.delete_asset(pg_temp.asset('typo')) $$, 'MAKOLA_FORBIDDEN%', 'staff cannot delete an asset');
select pg_temp.as_user('boss');
select throws_like($$ select api.delete_asset(jsonb_build_object('id', pg_temp.i('typo'), 'version', 0)) $$, 'MAKOLA_STALE%',
                   'an old version is refused');
select throws_like($$ select api.delete_asset(pg_temp.asset('moved')) $$, 'MAKOLA_IN_USE: it has been moved%', 'a moved asset is kept');
select throws_like($$ select api.delete_asset(pg_temp.asset('serviced')) $$, 'MAKOLA_IN_USE: repairs or services%',
                   'one with work logged is kept');
select is(api.delete_asset(pg_temp.asset('typo')) ->> 'name', 'T70 Mixr', 'an asset added by mistake is deleted');
select is(pg_temp.n('assets', 'typo') + pg_temp.n('maintenance_plans', 'plan'), 0, '... with its plan that had nothing logged');
select is(current_setting('makola.delete_checked', true), '', '... and the way through is closed after it');

-- ── Plans ─────────────────────────────────────────────────────────────────────────────────
select throws_like($$ select api.delete_maintenance_plan(jsonb_build_object('id', pg_temp.i('svc'))) $$,
                   'MAKOLA_IN_USE: services are logged%', 'a plan with services logged is kept');
select is(api.delete_maintenance_plan(jsonb_build_object('id', pg_temp.i('spare_plan'))) ->> 'name', 'Clean fans',
          'a plan with nothing logged is deleted');
select pg_temp.as_user('kstaff');
select throws_like($$ select api.delete_maintenance_plan(jsonb_build_object('id', pg_temp.i('svc'))) $$, 'MAKOLA_FORBIDDEN%',
                   'staff cannot delete a plan');

-- ── Places ────────────────────────────────────────────────────────────────────────────────
select throws_like($$ select api.delete_place(jsonb_build_object('id', pg_temp.i('spare'))) $$, 'MAKOLA_FORBIDDEN%',
                   'staff cannot delete a place');
select pg_temp.as_user('boss');
select throws_like($$ select api.delete_place(jsonb_build_object('id', pg_temp.i('used'))) $$, 'MAKOLA_IN_USE: assets are or were%',
                   'a place that holds assets is kept');
select throws_like($$ select api.delete_place(jsonb_build_object('id', pg_temp.i('other'))) $$, 'MAKOLA_IN_USE: assets are or were%',
                   '... and one an asset moved to');
select is(api.delete_place(jsonb_build_object('id', pg_temp.i('spare'))) ->> 'name', 'T70 Spare room', 'an empty place is deleted');

-- ── Asset categories ──────────────────────────────────────────────────────────────────────
select throws_like($$ select api.delete_asset_category(jsonb_build_object('id', pg_temp.cat('Kitchen equipment'))) $$,
                   'MAKOLA_IN_USE: assets are in this category%', 'a category assets use is kept');
select is(api.delete_asset_category(jsonb_build_object('id', pg_temp.i('acat'))) ->> 'name', 'T70 Signs', 'an unused category is deleted');

-- ── Catalogue categories and option groups ────────────────────────────────────────────────
select pg_temp.as_user('kmgr');
select pg_temp.keepid('ccat', api.save_category(jsonb_build_object('division_id', pg_temp.id('d1'), 'name', 'T70 Pastries')));
select pg_temp.keepid('opts', api.save_modifier_group(jsonb_build_object('division_id', pg_temp.id('d1'), 'name', 'T70 Sauces',
  'max_select', 2, 'options', jsonb_build_array(jsonb_build_object('name', 'Shito'), jsonb_build_object('name', 'Pepper')))));
select throws_like($$ select api.delete_category((select a.category_id from public.category_assignments a
                      join public.categories c on c.id = a.category_id where c.division_id = pg_temp.id('d1') limit 1)) $$,
                   'MAKOLA_IN_USE: products are in this category%', 'a category with products is kept');
select is(api.delete_category(pg_temp.i('ccat')) ->> 'name', 'T70 Pastries', 'an empty category is deleted');
select throws_like($$ select api.delete_modifier_group((select group_id from public.offering_modifier_groups limit 1)) $$,
                   'MAKOLA_IN_USE: products offer these options%', 'an option group on a product is kept');
select is(api.delete_modifier_group(pg_temp.i('opts')) ->> 'name', 'T70 Sauces', 'an unused option group is deleted');
select pg_temp.as_user('kstaff');
select throws_like($$ select api.delete_category((select id from public.categories limit 1)) $$, 'MAKOLA_FORBIDDEN%',
                   'staff cannot delete a category');

-- ── What is kept, and what is still refused ───────────────────────────────────────────────
reset role;
select is((select count(*)::int from public.modifier_options where group_id = pg_temp.i('opts')), 0, 'the group''s options went with it');
select is((select count(*)::int from public.asset_moves where asset_id = pg_temp.i('typo')), 0, 'the deleted asset''s arrival went with it');
select is((select array_agg(action order by action collate "C") from public.audit_logs where occurred_at = now() and action like '%deleted'),
          array['asset.deleted', 'asset.plan_deleted', 'asset_category.deleted', 'catalogue.category_deleted',
                'catalogue.option_group_deleted', 'place.deleted'], 'each deletion is audited');
select throws_like($$ delete from public.assets where id = pg_temp.i('moved') $$, 'MAKOLA_IMMUTABLE%', 'a plain delete of an asset is refused');
select throws_like($$ delete from public.asset_moves where asset_id = pg_temp.i('moved') $$, 'MAKOLA_IMMUTABLE%', '... and of a move');
select throws_like($$ delete from public.places where id = pg_temp.i('used') $$, 'MAKOLA_IMMUTABLE%', '... and of a place');
select set_config('makola.delete_checked', 'place:' || pg_temp.i('other'), true);
select throws_like($$ delete from public.places where id = pg_temp.i('used') $$, 'MAKOLA_IMMUTABLE%', 'the way through lets only the row it names');

select * from finish();
rollback;
