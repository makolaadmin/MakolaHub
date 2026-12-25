-- Room checks (0136, ADR-108 A3, ADR-128): who may start, join, scan and end one; the list a
-- check starts with (retired assets left out); a scan sent twice counts once; labels no asset
-- has, retired assets and assets another location keeps to itself; counting a group by hand;
-- moving in what belongs elsewhere; and what a finished check leaves in each asset's history.
begin;
create extension if not exists pgtap with schema extensions;
select plan(46);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- A second location, whose assets the Kitchen staff do not see.
insert into public.locations (id, code, name, address_line1, city, region, postal_code, timezone, order_prefix)
values (pg_temp.id('2'), 'test-second', 'Second site', '1 Test St', 'Houston', 'TX', '77001', 'America/Chicago', 'MKB');
insert into public.division_locations (id, division_id, location_id, online_ordering_enabled, pos_enabled)
values (pg_temp.id('a066'), pg_temp.id('d1'), pg_temp.id('2'), true, true);

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't66-' || p_name || '@test.invalid', '{"account_type":"staff"}'::jsonb, now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't66-' || p_name, initcap(p_name), 'active') returning id into v_staff;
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
select pg_temp.add_user(n) from unnest(array['boss', 'kstaff', 'look', 'cash']) n;
select pg_temp.assign('boss', 'location_manager', null);
select pg_temp.assign('boss', 'location_manager', null, '2');
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
select pg_temp.assign('look', 'viewer', 'kitchen');
select pg_temp.assign('cash', 'cashier', 'kitchen');

create temp table t_ids (name text primary key, id uuid not null);
create function pg_temp.i(p text) returns uuid language sql stable as $$ select id from t_ids where name = p $$;
create function pg_temp.keep(p text, p_result jsonb) returns jsonb language sql as $$
  insert into t_ids values (p, (p_result ->> 'id')::uuid) on conflict (name) do update set id = excluded.id;
  select p_result;
$$;
create function pg_temp.a(p text) returns public.assets language sql security definer stable as $$
  select a.* from public.assets a where a.id = pg_temp.i(p);
$$;
create function pg_temp.cat() returns uuid language sql security definer stable as $$
  select id from public.asset_categories order by name limit 1;
$$;
create function pg_temp.line(p_check text, p_asset text) returns public.asset_check_lines
language sql security definer stable as $$
  select l.* from public.asset_check_lines l where l.check_id = pg_temp.i(p_check) and l.asset_id = pg_temp.i(p_asset);
$$;
create function pg_temp.scan(p_check text, p_code text, p_key uuid default gen_random_uuid()) returns jsonb
language sql as $$
  select api.scan_asset_check(jsonb_build_object('check_id', pg_temp.i(p_check), 'scan_key', p_key, 'code', p_code));
$$;
create function pg_temp.codes(p_check text) returns integer language sql security definer stable as $$
  select count(*)::integer from public.asset_check_codes c where c.check_id = pg_temp.i(p_check);
$$;
create function pg_temp.last_move_check(p text) returns uuid language sql security definer stable as $$
  select m.check_id from public.asset_moves m where m.asset_id = pg_temp.i(p) order by m.moved_at desc, m.id desc limit 1;
$$;
grant select, insert, update on t_users, t_ids to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

-- ── What there is ─────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.as_user('boss');
select pg_temp.keep('line', api.save_place(jsonb_build_object('location_id', pg_temp.id('1'), 'name', 'T66 line')));
select pg_temp.keep('walkin', api.save_place(jsonb_build_object('location_id', pg_temp.id('1'), 'name', 'T66 walk-in')));
select pg_temp.keep('empty', api.save_place(jsonb_build_object('location_id', pg_temp.id('1'), 'name', 'T66 empty')));
select pg_temp.keep('far', api.save_place(jsonb_build_object('location_id', pg_temp.id('2'), 'name', 'T66 far')));
create function pg_temp.add(p_name text, p_place text, p_quantity integer default 1, p_location text default '1')
returns jsonb language sql as $$
  select pg_temp.keep(p_name, api.save_asset(jsonb_build_object(
    'location_id', pg_temp.id(p_location), 'name', 'T66 ' || p_name, 'category_id', pg_temp.cat(),
    'quantity', p_quantity, 'status', 'in_use', 'place_id', pg_temp.i(p_place))));
$$;
select pg_temp.add('fryer', 'line');
select pg_temp.add('mixer', 'line');
select pg_temp.add('stools', 'line', 10);
select pg_temp.add('old', 'line');
select pg_temp.add('kettle', 'walkin');
select pg_temp.add('remote', 'far', 1, '2');
select api.retire_asset(jsonb_build_object('id', pg_temp.i('old'), 'version', (pg_temp.a('old')).version,
                                           'how', 'scrapped', 'reason', 'Broken'));
select pg_temp.keep('gone', api.save_asset(jsonb_build_object(
  'location_id', pg_temp.id('1'), 'name', 'T66 gone', 'category_id', pg_temp.cat(), 'status', 'in_use',
  'place_id', pg_temp.i('walkin'))));
select api.retire_asset(jsonb_build_object('id', pg_temp.i('gone'), 'version', (pg_temp.a('gone')).version,
                                           'how', 'scrapped', 'reason', 'Broken'));

-- ── Who may start, join and look ──────────────────────────────────────────────────────────
select pg_temp.as_user('look');
select throws_like($$ select api.start_asset_check(pg_temp.i('line')) $$, 'MAKOLA_FORBIDDEN%',
                   'a viewer cannot start a room check');
select pg_temp.as_user('cash');
select throws_like($$ select api.asset_checks(pg_temp.id('1')) $$, 'MAKOLA_FORBIDDEN%', 'a cashier sees no room checks');

select pg_temp.as_user('kstaff');
select pg_temp.keep('check', api.start_asset_check(pg_temp.i('line')));
select is((api.asset_check(pg_temp.i('check')) -> 'counts' ->> 'listed')::integer, 12,
          'a check starts with what the register lists there: 1 + 1 + 10 pieces');
select ok(not exists (select 1 from jsonb_array_elements(api.asset_check(pg_temp.i('check')) -> 'lines') l
                      where l ->> 'asset_id' = pg_temp.i('old')::text), '... and leaves retired assets out');
select pg_temp.as_user('boss');
select is(api.start_asset_check(pg_temp.i('line')),
          jsonb_build_object('id', pg_temp.i('check'), 'joined', true), 'a second person joins the same check');
select pg_temp.as_user('look');
select is(api.asset_check(pg_temp.i('check')) ->> 'state', 'open', 'a viewer may look at a check');
select is((api.asset_check(pg_temp.i('check')) ->> 'can_check')::boolean, false, '... but not take part');
select throws_like($$ select pg_temp.scan('check', (pg_temp.a('fryer')).tag) $$, 'MAKOLA_FORBIDDEN%',
                   '... so a viewer cannot scan');
select pg_temp.as_user('cash');
select throws_like($$ select api.asset_check(pg_temp.i('check')) $$, 'MAKOLA_NOT_FOUND%',
                   'a cashier cannot open one');
select throws_ok($$ select * from public.asset_checks $$, '42501', null, 'the tables are read only through the API');

-- ── Scanning ──────────────────────────────────────────────────────────────────────────────
select pg_temp.as_user('kstaff');
select is(pg_temp.scan('check', 'https://admin.example/a/' || (pg_temp.a('fryer')).tag,
                       '11111111-1111-4111-8111-111111111111') ->> 'outcome', 'found', 'a label''s link finds its asset');
select is(pg_temp.scan('check', 'anything at all', '11111111-1111-4111-8111-111111111111') ->> 'outcome', 'found',
          'the same scan sent again gets the first answer');
select is((pg_temp.line('check', 'fryer')).found, 1, '... and counts once');
select is((pg_temp.line('check', 'fryer')).found_by, (select staff_id from t_users where name = 'kstaff'),
          'who found it is kept');
select is(pg_temp.scan('check', (pg_temp.a('fryer')).tag) ->> 'outcome', 'more',
          'a second scan of a single thing says there is one more than listed');
select lives_ok($$ select api.count_asset_check(jsonb_build_object('check_id', pg_temp.i('check'),
                     'asset_id', pg_temp.i('fryer'), 'found', 1)) $$, 'a count by hand puts it right');
select is((pg_temp.line('check', 'fryer')).found, 1, '... at 1');

select pg_temp.scan('check', lower((pg_temp.a('stools')).tag));
select pg_temp.scan('check', (pg_temp.a('stools')).tag);
select is((pg_temp.line('check', 'stools')).found, 2, 'each scan of a group''s label counts one piece');
select is(api.count_asset_check(jsonb_build_object('check_id', pg_temp.i('check'), 'asset_id', pg_temp.i('stools'),
                                                   'found', 8)) ->> 'found', '8', 'a group can be counted by hand');
select is((pg_temp.line('check', 'stools')).by_hand, false, '... and stays scanned when some were');

select is(api.scan_asset_check(jsonb_build_object('check_id', pg_temp.i('check'), 'scan_key', gen_random_uuid(),
                                                  'asset_id', pg_temp.i('mixer'), 'by_hand', true)) ->> 'outcome',
          'found', 'a listed asset can be ticked without its label');
select is((pg_temp.line('check', 'mixer')).by_hand, true, '... and is marked so');
select throws_like($$ select api.scan_asset_check(jsonb_build_object('check_id', pg_temp.i('check'),
                        'scan_key', gen_random_uuid(), 'asset_id', pg_temp.i('kettle'), 'by_hand', true)) $$,
                   'MAKOLA_INVALID_INPUT: only what this check lists%', 'something not listed must show its label');

select is(pg_temp.scan('check', 'NOT-A-TAG') ->> 'outcome', 'unknown', 'a label no asset has is unknown');
select pg_temp.scan('check', 'NOT-A-TAG');
select is(pg_temp.codes('check'), 1, '... and is kept once');
select is(pg_temp.scan('check', (pg_temp.a('gone')).tag) ->> 'outcome', 'retired', 'a retired asset is not counted');
select is(pg_temp.scan('check', (pg_temp.a('remote')).tag) ->> 'outcome', 'unknown',
          'an asset another location keeps to itself stays unknown');
select is(pg_temp.codes('check'), 3, 'both are kept with the unknown labels');

select is(pg_temp.scan('check', (pg_temp.a('kettle')).tag) - 'asset',
          '{"outcome":"extra","found":1,"expected":0,"listed_place":"T66 walk-in"}',
          'something listed elsewhere is extra, with where it is listed');

-- ── Moving in what belongs elsewhere ──────────────────────────────────────────────────────
select throws_like($$ select api.move_into_asset_check(jsonb_build_object('check_id', pg_temp.i('check'),
                        'asset_id', pg_temp.i('fryer'), 'version', (pg_temp.a('fryer')).version)) $$,
                   'MAKOLA_INVALID_INPUT: only something found here%', 'only an extra can be moved in');
select lives_ok($$ select api.move_into_asset_check(jsonb_build_object('check_id', pg_temp.i('check'),
                     'asset_id', pg_temp.i('kettle'), 'version', (pg_temp.a('kettle')).version)) $$,
                'an extra is moved in');
select is((pg_temp.a('kettle')).place_id, pg_temp.i('line'), '... to the place being checked');
select is(pg_temp.last_move_check('kettle'), pg_temp.i('check'), '... by a move that names the check');
select throws_like($$ select api.move_into_asset_check(jsonb_build_object('check_id', pg_temp.i('check'),
                        'asset_id', pg_temp.i('kettle'), 'version', (pg_temp.a('kettle')).version)) $$,
                   'MAKOLA_INVALID_INPUT: it has been moved here already', '... once');

-- ── Ending ────────────────────────────────────────────────────────────────────────────────
select is(api.asset_check(pg_temp.i('check')) -> 'counts',
          '{"listed":12,"found":10,"missing":1,"missing_pieces":2,"extra":1,"unknown":3}',
          'the check says what is found, missing, extra and unknown');
select is(api.end_asset_check(jsonb_build_object('id', pg_temp.i('check'), 'how', 'finished')) ->> 'state', 'finished',
          'a check is finished');
select throws_like($$ select pg_temp.scan('check', (pg_temp.a('mixer')).tag) $$,
                   'MAKOLA_INVALID_INPUT: this room check has ended', 'a finished check takes no more scans');
select is(pg_temp.scan('check', 'x', '11111111-1111-4111-8111-111111111111') ->> 'outcome', 'found',
          '... but a scan it already took still gets its answer');
select is((select e ->> 'result' from jsonb_array_elements(api.asset_history(pg_temp.i('stools'))) e
           where e ->> 'kind' = 'check'), 'missing', 'what was short shows in the asset''s history');
select is((select count(*)::integer from jsonb_array_elements(api.asset_checks(pg_temp.id('1')) -> 'ended') e
           where (e ->> 'id')::uuid = pg_temp.i('check')), 1, 'the location lists the check that ended');
select ok(exists (select 1 from jsonb_array_elements(api.asset_history(pg_temp.i('fryer'))) e
                  where e ->> 'kind' = 'check' and e ->> 'result' = 'seen'), '... and the fryer was seen');

select pg_temp.keep('again', api.start_asset_check(pg_temp.i('line')));
select isnt(pg_temp.i('again'), pg_temp.i('check'), 'the place can be checked again');
select is(api.end_asset_check(jsonb_build_object('id', pg_temp.i('again'), 'how', 'given_up')) ->> 'state', 'given_up',
          'a check can be given up');
select is((select count(*)::integer from jsonb_array_elements(api.asset_history(pg_temp.i('fryer'))) e
           where e ->> 'kind' = 'check'), 1, '... and says nothing in the assets'' history');

select pg_temp.as_user('boss');
select api.save_place(jsonb_build_object('id', pg_temp.i('empty'), 'name', 'T66 empty', 'is_active', false));
select pg_temp.as_user('kstaff');
select throws_like($$ select api.start_asset_check(pg_temp.i('empty')) $$, 'MAKOLA_INVALID_INPUT: T66 empty is switched off',
                   'a place switched off cannot be checked');

reset role;
select is((select count(*)::integer from public.audit_logs where entity_id = pg_temp.i('check')
           and action in ('asset.check_started', 'asset.check_finished')), 2, 'starting and finishing are audited');

select * from finish();
rollback;
