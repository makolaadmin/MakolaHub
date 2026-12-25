-- The asset register (0097, ADR-108): who may do what, adding and changing, groups that split
-- when part of them moves or retires, the estimated value, costs kept from those without
-- assets.costs everywhere (the asset, its papers and its history), labels found by tag or serial,
-- and places that cannot be switched off while they hold something.
begin;
create extension if not exists pgtap with schema extensions;
select plan(70);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- A second location with a Kitchen, for moves between locations.
insert into public.locations (id, code, name, address_line1, city, region, postal_code, timezone, order_prefix)
values (pg_temp.id('2'), 'test-second', 'Second site', '1 Test St', 'Houston', 'TX', '77001', 'America/Chicago', 'MKB');
insert into public.division_locations (id, division_id, location_id, online_ordering_enabled, pos_enabled)
values (pg_temp.id('a0c3'), pg_temp.id('d1'), pg_temp.id('2'), true, true);

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't48-' || p_name || '@test.invalid', '{"account_type":"staff"}'::jsonb, now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't48-' || p_name, initcap(p_name), 'active') returning id into v_staff;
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
select pg_temp.assign('boss', 'location_manager', null, '2');
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
select pg_temp.assign('look', 'viewer', 'kitchen');
select pg_temp.assign('cash', 'cashier', 'kitchen');

-- Names for what the tests make.
create temp table t_ids (name text primary key, id uuid not null);
create function pg_temp.i(p text) returns uuid language sql stable as $$ select id from t_ids where name = p $$;
create function pg_temp.keep(p text, p_result jsonb) returns jsonb language sql as $$
  insert into t_ids values (p, (p_result ->> 'id')::uuid) on conflict (name) do update set id = excluded.id;
  select p_result;
$$;
create function pg_temp.a(p text) returns public.assets language sql security definer stable as $$
  select a.* from public.assets a where a.id = pg_temp.i(p);
$$;
create function pg_temp.ver(p text) returns integer language sql security definer stable as $$
  select version from public.assets where id = pg_temp.i(p);
$$;
create function pg_temp.moves(p text, p_first boolean default false) returns integer language sql security definer stable as $$
  select count(*)::integer from public.asset_moves m
  where m.asset_id = pg_temp.i(p) and (not p_first or m.from_location_id is null);
$$;
create function pg_temp.cat(p text) returns uuid language sql security definer stable as $$
  select id from public.asset_categories where name = p;
$$;
grant select, insert, update on t_users, t_ids to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

-- ── The module ────────────────────────────────────────────────────────────────────────────
select is((select count(*)::integer from public.permissions where key like 'assets.%'), 6, 'six asset permissions');
select ok((select requires_mfa from public.permissions where key = 'assets.retire'), 'retiring needs two-step sign-in');
select is((select path from public.workspaces where key = 'admin.assets'), '/assets', 'an Assets workspace on Admin');
select is((select count(*)::integer from public.asset_categories), 8, 'eight categories to start with');
select is((select count(*)::integer from public.role_permissions rp join public.roles r on r.id = rp.role_id
           where r.key = 'cashier' and rp.permission_key like 'assets.%'), 0, 'a cashier gets nothing of it');

-- ── Who may do what ───────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.as_user('boss');
select is(api.asset_setup(pg_temp.id('1')) -> 'can',
          '{"edit":true,"move":true,"check":true,"costs":true,"retire":true}', 'a location manager does everything');
select pg_temp.as_user('kmgr');
select is(api.asset_setup(pg_temp.id('1')) -> 'can',
          '{"edit":true,"move":true,"check":true,"costs":true,"retire":false}', 'a division manager does not retire');
select pg_temp.as_user('kstaff');
select is(api.asset_setup(pg_temp.id('1')) -> 'can',
          '{"edit":false,"move":true,"check":true,"costs":false,"retire":false}', 'division staff move and check');
select pg_temp.as_user('look');
select is(api.asset_setup(pg_temp.id('1')) -> 'can',
          '{"edit":false,"move":false,"check":false,"costs":false,"retire":false}', 'a viewer views');
select pg_temp.as_user('cash');
select throws_like($$ select api.asset_setup(pg_temp.id('1')) $$, 'MAKOLA_FORBIDDEN%', 'a cashier sees no assets');
select pg_temp.as_user('kmgr');
select throws_like($$ select api.asset_setup(pg_temp.id('2')) $$, 'MAKOLA_FORBIDDEN%',
                   'a manager sees only their own location');
select throws_ok($$ select * from public.assets $$, '42501', null, 'the table is read only through the API');

-- ── Places and suppliers ──────────────────────────────────────────────────────────────────
select pg_temp.as_user('boss');
select pg_temp.keep('line', api.save_place(jsonb_build_object('location_id', pg_temp.id('1'), 'name', 'Kitchen line')));
select pg_temp.keep('walkin', api.save_place(jsonb_build_object('location_id', pg_temp.id('1'), 'name', 'Walk-in')));
select pg_temp.keep('floor', api.save_place(jsonb_build_object('location_id', pg_temp.id('1'), 'name', 'Shop floor')));
select pg_temp.keep('back2', api.save_place(jsonb_build_object('location_id', pg_temp.id('2'), 'name', 'Back room')));
select throws_like($$ select api.save_place(jsonb_build_object('location_id', pg_temp.id('1'), 'name', 'walk-IN')) $$,
                   'MAKOLA_INVALID_INPUT: name: there is already%', 'place names are unique in a location, any case');
select lives_ok($$ select api.save_place(jsonb_build_object('location_id', pg_temp.id('2'), 'name', 'Walk-in')) $$,
                '... but another location may use the name');
select throws_like($$ select api.save_supplier('{"name":"Cool Air","email":"not an email"}') $$,
                   'MAKOLA_INVALID_INPUT: email%', 'a supplier''s email is checked');
select pg_temp.keep('coolair', api.save_supplier('{"name":"Cool Air","phone":"713 555 0100"}'));
select pg_temp.as_user('kstaff');
select throws_like($$ select api.save_place(jsonb_build_object('location_id', pg_temp.id('1'), 'name', 'Office')) $$,
                   'MAKOLA_FORBIDDEN%', 'staff do not add places');
select throws_like($$ select api.save_supplier('{"name":"Fixit"}') $$, 'MAKOLA_FORBIDDEN%', '... nor suppliers');
select throws_like($$ select api.save_asset_category('{"name":"Signs"}') $$, 'MAKOLA_FORBIDDEN%', '... nor categories');

-- ── Adding ────────────────────────────────────────────────────────────────────────────────
select pg_temp.as_user('boss');
select pg_temp.keep('fryer', api.save_asset(jsonb_build_object(
  'location_id', pg_temp.id('1'), 'name', 'Deep fryer', 'category_id', pg_temp.cat('Kitchen equipment'),
  'make', 'Frymaster', 'serial_number', 'FRY-001', 'status', 'in_use', 'condition', 'good',
  'place_id', pg_temp.i('line'), 'division_id', pg_temp.id('d1'), 'supplier_id', pg_temp.i('coolair'),
  'bought_on', '2024-01-15', 'price_cents', 120000, 'warranty_until', '2025-01-15')));
select pg_temp.keep('chairs', api.save_asset(jsonb_build_object(
  'location_id', pg_temp.id('1'), 'name', 'Customer chair', 'category_id', pg_temp.cat('Furniture and fixtures'),
  'quantity', 10, 'status', 'in_use', 'condition', 'good', 'place_id', pg_temp.i('floor'),
  'bought_on', '2024-06-01', 'price_cents', 4500)));
select matches((pg_temp.a('fryer')).tag, '^A-[0-9]{4,}$', 'an asset gets a tag');
select is(pg_temp.moves('fryer', true), 1, '... and its first move says where it started');
select throws_like($$ select api.save_asset(jsonb_build_object('location_id', pg_temp.id('1'), 'name', 'Mixer',
                        'category_id', pg_temp.cat('Kitchen equipment'), 'place_id', pg_temp.i('back2'))) $$,
                   'MAKOLA_INVALID_INPUT%', 'a place of another location is refused');
select throws_like($$ select api.save_asset(jsonb_build_object('location_id', pg_temp.id('1'), 'name', 'Mixer',
                        'category_id', pg_temp.cat('Kitchen equipment'), 'price', 5)) $$,
                   'MAKOLA_INVALID_INPUT%', 'an unknown field is refused');
select pg_temp.as_user('kstaff');
select throws_like($$ select api.save_asset(jsonb_build_object('location_id', pg_temp.id('1'), 'name', 'Mixer',
                        'category_id', pg_temp.cat('Kitchen equipment'))) $$,
                   'MAKOLA_FORBIDDEN%', 'staff do not add assets');

-- ── Costs only for those with assets.costs ────────────────────────────────────────────────
select is(jsonb_typeof(api.asset(pg_temp.i('fryer')) -> 'costs'), 'null', 'staff see no costs');
select is(api.asset(pg_temp.i('fryer')) ->> 'supplier', 'Cool Air', '... but they see the rest');
select pg_temp.as_user('kmgr');
select is((api.asset(pg_temp.i('fryer')) -> 'costs' ->> 'paid_cents')::bigint, 120000::bigint, 'a manager sees the price');
select is((api.asset(pg_temp.i('chairs')) -> 'costs' ->> 'paid_cents')::bigint, 45000::bigint, '... of a group, all pieces');
reset role;
select is(private.asset_value(pg_temp.a('fryer'), '2025-01-15'), 102857::bigint,
          'after 12 of 84 months, 12/84 of the price is gone');
select is(private.asset_value(pg_temp.a('fryer'), '2025-01-14'), 104286::bigint, '... counted in whole months');
select is(private.asset_value(pg_temp.a('fryer'), '2040-01-01'), 0::bigint, '... and never below what is left');

-- ── Changing ──────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.as_user('kmgr');
select throws_like($$ select api.save_asset(jsonb_build_object('id', pg_temp.i('fryer'), 'version', 99,
                        'name', 'Fryer', 'category_id', pg_temp.cat('Kitchen equipment'))) $$,
                   'MAKOLA_STALE%', 'a change on an old copy is refused');
select throws_like(format($$ select api.save_asset(jsonb_build_object('id', pg_temp.i('fryer'), 'version', %s,
                        'name', 'Fryer', 'category_id', pg_temp.cat('Kitchen equipment'),
                        'place_id', pg_temp.i('walkin'))) $$, pg_temp.ver('fryer')),
                   'MAKOLA_INVALID_INPUT: move the asset%', 'where it is changes only by a move');
select throws_like(format($$ select api.save_asset(jsonb_build_object('id', pg_temp.i('chairs'), 'version', %s,
                        'name', 'Customer chair', 'category_id', pg_temp.cat('Furniture and fixtures'),
                        'quantity', 8)) $$, pg_temp.ver('chairs')),
                   'MAKOLA_INVALID_INPUT%', 'fewer pieces is a retirement, not a change');
select is(api.save_asset(jsonb_build_object('id', pg_temp.i('fryer'), 'version', pg_temp.ver('fryer'),
            'name', 'Deep fryer', 'category_id', pg_temp.cat('Kitchen equipment'), 'make', 'Frymaster',
            'serial_number', 'FRY-001', 'status', 'in_use', 'condition', 'good', 'supplier_id', pg_temp.i('coolair'),
            'bought_on', '2024-01-15', 'price_cents', 120000, 'warranty_until', '2025-01-15')) ->> 'changed',
          'false', 'saving without a change writes nothing');
select is(api.save_asset(jsonb_build_object('id', pg_temp.i('fryer'), 'version', pg_temp.ver('fryer'),
            'name', 'Deep fryer', 'category_id', pg_temp.cat('Kitchen equipment'), 'make', 'Frymaster',
            'serial_number', 'FRY-001', 'status', 'in_repair', 'condition', 'fair', 'supplier_id', pg_temp.i('coolair'),
            'bought_on', '2024-01-15', 'price_cents', 125000, 'warranty_until', '2025-01-15')) ->> 'changed',
          'true', 'a change is saved');
select is((pg_temp.a('fryer')).version, 2, '... with a new version');

-- ── Moving, and groups that split ─────────────────────────────────────────────────────────
select pg_temp.as_user('kstaff');
select pg_temp.keep('chairs3', api.move_asset(jsonb_build_object('id', pg_temp.i('chairs'),
  'version', pg_temp.ver('chairs'), 'quantity', 3, 'place_id', pg_temp.i('walkin'), 'note', 'For the party')));
select isnt(pg_temp.i('chairs3'), pg_temp.i('chairs'), 'moving part of a group makes a new entry');
select is(array[(pg_temp.a('chairs')).quantity, (pg_temp.a('chairs3')).quantity], array[7, 3], '... 7 stay, 3 go');
select is((pg_temp.a('chairs3')).split_from, pg_temp.i('chairs'), '... and it says where it came from');
select is((pg_temp.a('chairs3')).place_id, pg_temp.i('walkin'), '... and is where it went');
select is(pg_temp.moves('chairs3'), 1,
          '... with its own move');
select throws_like(format($$ select api.move_asset(jsonb_build_object('id', pg_temp.i('fryer'), 'version', %s,
                        'location_id', pg_temp.id('2'))) $$, pg_temp.ver('fryer')),
                   'MAKOLA_FORBIDDEN%', 'staff do not move to a location they do not work at');
select pg_temp.as_user('boss');
select lives_ok(format($$ select api.move_asset(jsonb_build_object('id', pg_temp.i('fryer'), 'version', %s,
                        'location_id', pg_temp.id('2'), 'place_id', pg_temp.i('back2'), 'division_id', null)) $$,
                       pg_temp.ver('fryer')), 'a manager of both moves it to the other location');
select pg_temp.as_user('kmgr');
select throws_like($$ select api.asset(pg_temp.i('fryer')) $$, 'MAKOLA_NOT_FOUND%',
                   'it is gone from the first location''s managers');

-- ── Retiring ──────────────────────────────────────────────────────────────────────────────
select throws_like(format($$ select api.retire_asset(jsonb_build_object('id', pg_temp.i('chairs'), 'version', %s,
                        'how', 'scrapped', 'reason', 'Broken')) $$, pg_temp.ver('chairs')),
                   'MAKOLA_FORBIDDEN%', 'a division manager does not retire');
select pg_temp.as_user('boss', 'aal1');
select throws_like(format($$ select api.retire_asset(jsonb_build_object('id', pg_temp.i('chairs'), 'version', %s,
                        'how', 'scrapped', 'reason', 'Broken')) $$, pg_temp.ver('chairs')),
                   'MAKOLA_FORBIDDEN%', 'retiring needs two-step sign-in');
select pg_temp.as_user('boss');
select throws_like(format($$ select api.retire_asset(jsonb_build_object('id', pg_temp.i('chairs'), 'version', %s,
                        'how', 'sold', 'reason', 'Sold', 'on', (current_date + 3)::text)) $$, pg_temp.ver('chairs')),
                   'MAKOLA_INVALID_INPUT: on%', 'not on a day still to come');
select pg_temp.keep('sold2', api.retire_asset(jsonb_build_object('id', pg_temp.i('chairs'), 'version',
  pg_temp.ver('chairs'), 'quantity', 2, 'how', 'sold', 'on', '2025-06-01', 'reason', 'Sold to the caterer',
  'received_cents', 2000)));
select is(array[(pg_temp.a('chairs')).quantity, (pg_temp.a('sold2')).quantity], array[5, 2],
          'retiring part of a group splits it');
select is((pg_temp.a('sold2')).status, 'retired'::public.asset_status, '... and only that part is retired');
select is(api.asset(pg_temp.i('sold2')) -> 'costs' ->> 'gain_cents', '-5714',
          'a sale shows its gain or loss against the estimated value that day');
select throws_like(format($$ select api.move_asset(jsonb_build_object('id', pg_temp.i('sold2'), 'version', %s,
                        'place_id', pg_temp.i('line'))) $$, pg_temp.ver('sold2')),
                   'MAKOLA_INVALID_INPUT%', 'a retired asset does not move');

-- History: staff see what happened, not what it was sold for.
select pg_temp.as_user('kstaff');
select ok(exists (select 1 from jsonb_array_elements(api.asset_history(pg_temp.i('sold2'))) e
                  where e ->> 'action' = 'asset.retired'), 'the history shows the retirement');
select ok(not exists (select 1 from jsonb_array_elements(api.asset_history(pg_temp.i('sold2'))) e
                      where e -> 'after' ? 'costs' or e -> 'before' ? 'costs'),
          '... without the money for staff');
select pg_temp.as_user('boss');
select is((select e -> 'after' -> 'costs' ->> 'received_cents' from jsonb_array_elements(
             api.asset_history(pg_temp.i('sold2'))) e where e ->> 'action' = 'asset.retired'), '2000',
          '... and with it for a manager');
select lives_ok(format($$ select api.bring_back_asset(jsonb_build_object('id', pg_temp.i('sold2'), 'version', %s,
                        'reason', 'The sale fell through')) $$, pg_temp.ver('sold2')), 'a retired asset comes back');
select is((pg_temp.a('sold2')).status, 'in_storage'::public.asset_status, '... in storage');

-- ── The list and labels ───────────────────────────────────────────────────────────────────
select is((api.asset_list(jsonb_build_object('location_id', pg_temp.id('1'), 'search', 'customer chair'))
           ->> 'total')::integer, 3, 'every word of a search must match');
select is((api.asset_list(jsonb_build_object('location_id', pg_temp.id('1'), 'search', '%'))
           ->> 'total')::integer, 0, '... and % is just a character');
select is(api.find_asset(lower((pg_temp.a('chairs')).tag)) ->> 'id', pg_temp.i('chairs')::text,
          'a tag is found in any case');
select is(api.find_asset('HTTPS://ADMIN.EXAMPLE/A/' || (pg_temp.a('chairs3')).tag) ->> 'id', pg_temp.i('chairs3')::text,
          '... and from a label''s link');
select is(api.find_asset('fry-001') ->> 'id', pg_temp.i('fryer')::text, 'an asset is found by its serial number');

-- ── Places that hold something ────────────────────────────────────────────────────────────
select throws_like($$ select api.save_place(jsonb_build_object('id', pg_temp.i('walkin'), 'name', 'Walk-in',
                        'is_active', false)) $$,
                   'MAKOLA_INVALID_INPUT: Walk-in still has 1 asset%', 'a place that holds assets stays in use');

-- ── Papers ────────────────────────────────────────────────────────────────────────────────
insert into t_ids values ('receipt', gen_random_uuid()), ('manual', gen_random_uuid());
create function pg_temp.path(p_asset text, p_file text, p_ext text default 'pdf') returns text language sql stable as $$
  select 'assets/' || pg_temp.i(p_asset) || '/files/' || pg_temp.i(p_file) || '.' || p_ext;
$$;
grant execute on function pg_temp.path(text, text, text) to authenticated;
select throws_like($$ select api.add_asset_file(jsonb_build_object('asset_id', pg_temp.i('chairs'), 'kind', 'receipt',
                        'title', 'Receipt', 'path', pg_temp.path('chairs', 'receipt'), 'bytes', 900)) $$,
                   'MAKOLA_INVALID_INPUT: the file was not uploaded', 'a paper must be uploaded first');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('asset-files', pg_temp.path('chairs', 'receipt')) $$,
                'a manager uploads a paper for an asset');
insert into storage.objects (bucket_id, name) values ('asset-files', pg_temp.path('chairs', 'manual'));
select pg_temp.keep('receipt', api.add_asset_file(jsonb_build_object('asset_id', pg_temp.i('chairs'), 'kind', 'receipt',
  'title', 'Receipt', 'path', pg_temp.path('chairs', 'receipt'), 'bytes', 900)));
select pg_temp.keep('manual', api.add_asset_file(jsonb_build_object('asset_id', pg_temp.i('chairs'), 'kind', 'manual',
  'title', 'Care guide', 'path', pg_temp.path('chairs', 'manual'), 'bytes', 900)));
select is(jsonb_array_length(api.asset(pg_temp.i('chairs')) -> 'files'), 2, 'a manager sees both papers');
select pg_temp.as_user('look');
select is((select string_agg(f ->> 'title', ',') from jsonb_array_elements(api.asset(pg_temp.i('chairs')) -> 'files') f),
          'Care guide', 'a viewer does not see the receipt');
select is((select count(*)::integer from storage.objects
           where bucket_id = 'asset-files' and name like 'assets/' || pg_temp.i('chairs') || '/%'), 1,
          '... nor can open it');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('asset-files', 'assets/' || pg_temp.i('chairs') || '/' || gen_random_uuid() || '.webp') $$,
                 '42501', null, '... nor upload');
select pg_temp.as_user('boss');
select lives_ok($$ select api.remove_asset_file(jsonb_build_object('id', pg_temp.i('manual'), 'reason', 'Wrong chair')) $$,
                'a paper comes off with a reason');
select is(jsonb_array_length(api.asset(pg_temp.i('chairs')) -> 'files'), 1, '... and is no longer listed');
reset role;

select * from finish();
rollback;
