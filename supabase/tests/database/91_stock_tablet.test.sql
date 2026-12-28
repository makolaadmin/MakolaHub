-- The stock tablet (0171, 0172; ADR-156): a PIN opens three tasks and nothing else, what is done
-- there is done by the person, counts are blind, and a finished count waits for a manager or not
-- as the switch in Settings says.
begin;
create extension if not exists pgtap with schema extensions;
select plan(73);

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
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '-r91@test.invalid',
          '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 'r91-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select v_staff, r.id, (select d.id from public.divisions d where d.code = p_division),
         case when p_role = 'platform_admin' then null else pg_temp.id('1') end
  from public.roles r where r.key = p_role;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.nobody() returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('makola.tablet_id', '', true),
         set_config('makola.tablet_staff_id', '', true), set_config('request.jwt.claims', '', true),
         set_config('request.headers', '{}', true);
$$;
create function pg_temp.as_staff(p_name text, p_aal text default 'aal2') returns void language sql as $$
  select pg_temp.nobody();
  select set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create temp table t_tablet (name text primary key, token text, secret text);
create function pg_temp.as_tablet(p_name text default 'tablet') returns void language sql as $$
  select pg_temp.nobody();
  select set_config('request.headers', jsonb_strip_nulls(jsonb_build_object(
           'x-makola-device-token', t.token, 'x-makola-tablet-session', t.secret))::text, true)
  from t_tablet t where t.name = p_name;
$$;
create function pg_temp.enter(p_person text, p_pin text) returns text language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_tablet();
  v := api.tablet_unlock(jsonb_build_object('staff_id', (select staff_id from t_users where name = p_person), 'pin', p_pin));
  if (v ->> 'ok')::boolean then
    update t_tablet set secret = v ->> 'secret' where name = 'tablet';
  end if;
  perform pg_temp.as_tablet();
  return coalesce(v ->> 'error', 'ok');
end $$;

-- Sobolo (d0016 / c0151) tracks stock at the Kitchen outlet, 10 on hand.
update public.division_offerings set inventory_mode = 'tracked' where id = pg_temp.id('d0016');
create function pg_temp.place() returns uuid language sql security definer as $$
  select ol.inventory_location_id from public.offering_locations ol
  where ol.offering_id = pg_temp.id('d0016') and ol.division_location_id = pg_temp.id('a0c1');
$$;
create function pg_temp.on_hand() returns numeric language sql security definer as $$
  select l.on_hand from public.inventory_levels l
  where l.inventory_location_id = pg_temp.place() and l.variant_id = pg_temp.id('c0151');
$$;
insert into public.inventory_levels (inventory_location_id, variant_id, on_hand)
values (pg_temp.place(), pg_temp.id('c0151'), 10)
on conflict (inventory_location_id, variant_id) do update set on_hand = 10;
update public.stock_counts set state = 'given_up', finished_at = now() where state = 'open';
update public.locations set stock_counts_need_approval = true where id = pg_temp.id('1');

select pg_temp.add_staff('ama', 'division_staff', 'kitchen');
select pg_temp.add_staff('esi', 'division_staff', 'store');
select pg_temp.add_staff('till', 'cashier', 'kitchen');
select pg_temp.add_staff('boss', 'platform_admin', null);
select pg_temp.add_staff('kmgr', 'division_manager', 'kitchen');
select pg_temp.add_staff('lmgr', 'location_manager', null);
grant select, update on t_tablet to anon, authenticated;
grant select on t_users to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ---------------------------------------------------------------------------
-- The device
-- ---------------------------------------------------------------------------
select pg_temp.as_staff('kmgr');
set local role authenticated;
select throws_like($$ select api.create_device('stock_tablet', pg_temp.id('1'), null, 'T') $$, 'MAKOLA_FORBIDDEN%',
                   'a division manager does not add the tablet');
select pg_temp.as_staff('lmgr');
select throws_like($$ select api.create_device('stock_tablet', pg_temp.id('1'), pg_temp.id('a0c1'), 'T') $$,
                   'MAKOLA_INVALID_INPUT%', 'a stock tablet serves the whole location');
create temp table t_code as select api.create_device('stock_tablet', pg_temp.id('1'), null, 'Stock room') ->> 'pairing_code' as code;
create temp table t_till as select api.create_device('pos_terminal', pg_temp.id('1'), null, 'A till') ->> 'pairing_code' as code;
reset role;
grant select on t_code, t_till to anon;
select pg_temp.nobody();
set local role anon;
select is(api.device_pair((select code from t_code), '{}', 'kds_display') ->> 'error', 'wrong_kind',
          'its code pairs nothing else');
reset role;
insert into t_tablet (name, token) select 'tablet', api.device_pair((select code from t_code), '{}', 'stock_tablet') ->> 'token';
insert into t_tablet (name, token) select 'till', api.device_pair((select code from t_till), '{}', 'pos_terminal') ->> 'token';

select pg_temp.nobody();
set local role anon;
select throws_like($$ select api.tablet_state() $$, 'MAKOLA_DEVICE_UNAUTHORIZED%', 'without a token there is no tablet');
select pg_temp.as_tablet('till');
select throws_like($$ select api.tablet_state() $$, 'MAKOLA_FORBIDDEN%', 'a till is not a stock tablet');
select pg_temp.as_tablet();
select ok(api.tablet_state() -> 'people' @> '[{"name":"Ama","has_pin":false},{"name":"Boss"}]', 'the tablet names who may use it');
select ok(not (api.tablet_state() -> 'people' @> '[{"name":"Till"}]'), 'someone without its tasks is not named');
select is(api.tablet_state() -> 'person', 'null'::jsonb, 'nobody is signed in');
select throws_like($$ select api.tablet_call('home') $$, 'MAKOLA_TABLET_LOCKED%', 'and nothing opens');
select throws_like($$ select api.set_tablet_pin((select auth_id from t_users where name = 'ama'), '4826') $$,
                   'permission denied%', 'the tablet cannot set a PIN itself');
reset role;

-- ---------------------------------------------------------------------------
-- PINs
-- ---------------------------------------------------------------------------
create function pg_temp.set_pin(p_name text, p_pin text) returns void language sql as $$
  select api.set_tablet_pin((select auth_id from t_users where name = p_name), p_pin);
$$;
select pg_temp.nobody();
select throws_like($$ select pg_temp.set_pin('ama', '48') $$, '%4 digits%', 'a PIN has 4 digits');
select throws_like($$ select pg_temp.set_pin('ama', '1111') $$, '%too easy%', 'not one digit four times');
select throws_like($$ select pg_temp.set_pin('ama', '3456') $$, '%too easy%', 'not a run up');
select throws_like($$ select pg_temp.set_pin('ama', '9876') $$, '%too easy%', 'not a run down');
select pg_temp.set_pin('ama', '4826'), pg_temp.set_pin('esi', '7193'), pg_temp.set_pin('boss', '2580'),
       pg_temp.set_pin('till', '2580');
select isnt((select pin_hash from private.staff_pins k join t_users u on u.staff_id = k.staff_member_id where u.name = 'ama'),
            '4826', 'a PIN is kept hashed');
select ok((select count(*) = 1 from jsonb_array_elements(private.staff_auth_rows(pg_temp.id('1')) -> 'pins') k
           join t_users u on u.staff_id = (k ->> 'staff_member_id')::uuid where u.name = 'ama'),
          'a shop server receives it with the staff accounts');

set local role anon;
select is(pg_temp.enter('till', '2580'), 'unknown', 'a PIN does not help someone without the tasks');
select is(pg_temp.enter('ama', '0000'), 'wrong', 'a wrong PIN is refused');
select is(array[pg_temp.enter('ama', '0000'), pg_temp.enter('ama', '0000'), pg_temp.enter('ama', '0000'),
                pg_temp.enter('ama', '0000')], array['wrong', 'wrong', 'wrong', 'wait'], 'the fifth wrong try waits');
select is(pg_temp.enter('ama', '4826'), 'wait', 'then even the right one waits');
reset role;
update private.staff_pin_tries set last_failed_at = now() - interval '16 minutes';
update private.staff_pins set set_at = now() - interval '1 day';
update private.staff_pin_tries set failed = 9;
set local role anon;
select is(pg_temp.enter('ama', '0000'), 'new_pin', 'the tenth in a row needs a new PIN');
reset role;
update private.staff_pin_tries set last_failed_at = now() - interval '5 hours';
set local role anon;
select is(pg_temp.enter('ama', '4826'), 'new_pin', 'however long it waits');
reset role;
select pg_temp.nobody();
select pg_temp.set_pin('ama', '4826');
set local role anon;
select is(pg_temp.enter('ama', '4826'), 'ok', 'a new PIN opens the tablet');
select is(api.tablet_state() -> 'person' ->> 'name', 'Ama', 'and it knows who is there');

-- ---------------------------------------------------------------------------
-- What a PIN opens
-- ---------------------------------------------------------------------------
select ok((api.tablet_call('home') ->> 'receive')::boolean, 'Ama may take in deliveries');
select is((select array_agg(c ->> 'division') from jsonb_array_elements(api.tablet_call('home') -> 'count') c),
          array['kitchen'], 'and count the Kitchen, their division');
select is(jsonb_typeof(api.tablet_call('home') -> 'rooms'), 'array', 'and check rooms');
select throws_like($$ select api.tablet_call('staff') $$, 'MAKOLA_FORBIDDEN%', 'there is nothing else to call');
select throws_like($$ select api.stock_levels(pg_temp.id('a0c1')) $$, 'permission denied%',
                   'the functions Admin uses stay closed to the tablet');
select is((select count(*) from jsonb_path_query(api.tablet_call('receiving'), '$.**.on_hand')), 0::bigint,
          'what is on hand is not told');
select is(pg_temp.enter('boss', '2580'), 'ok', 'the admin has a PIN too');
select api.tablet_call('home');
reset role;
select is((select array_agg(distinct permission_key order by permission_key) from private.my_grants()),
          array['assets.check', 'assets.view', 'inventory.receive', 'inventory.tablet_count', 'inventory.view'],
          'but at the tablet the admin holds the tablet''s rights only');

-- ---------------------------------------------------------------------------
-- A delivery
-- ---------------------------------------------------------------------------
create temp table t_go (k text primary key, v uuid);
insert into t_go values ('delivery', gen_random_uuid());
grant select, insert on t_go to anon, authenticated;
set local role anon;
select is(pg_temp.enter('ama', '4826'), 'ok', 'Ama is back');
select is(api.tablet_call('may_receive', jsonb_build_object('outlet_id', pg_temp.id('a0c2'))), 'false'::jsonb,
          'not for the Store');
select throws_like($$ select api.tablet_call('receive', jsonb_build_object('id', gen_random_uuid(),
    'outlet_id', pg_temp.id('a0c2'), 'supplier_name', 'R91 Farms', 'files', '[]'::jsonb,
    'items', '[{"name":"Tomatoes","quantity":3}]'::jsonb)) $$, 'MAKOLA_FORBIDDEN%', 'and the database refuses it');
select lives_ok($$ select api.tablet_call('receive', jsonb_build_object('id', (select v from t_go where k = 'delivery'),
    'outlet_id', pg_temp.id('a0c1'), 'supplier_name', 'R91 Farms', 'files', '[]'::jsonb,
    'items', jsonb_build_array(jsonb_build_object('variant_id', pg_temp.id('c0151'), 'quantity', 5)))) $$,
    'Ama takes in five');
reset role;
select is(pg_temp.on_hand(), 15::numeric, 'the stock has them');
select is((select d.received_by from public.stock_deliveries d join t_go on t_go.v = d.id),
          (select staff_id from t_users where name = 'ama'), 'received by Ama');
select is((select (m.actor_kind::text, m.actor_id)::text from public.inventory_movements m
           join public.stock_delivery_lines l on l.movement_id = m.id join t_go on t_go.v = l.delivery_id),
          (select ('staff', auth_id)::text from t_users where name = 'ama'), 'the movement is Ama''s');
select ok((select a.actor_kind = 'staff' and a.device_id is not null
                  and a.actor_id = (select auth_id from t_users where name = 'ama')
           from public.audit_logs a join t_go on t_go.v = a.entity_id
           where a.action = 'inventory.delivery_received'), 'the audit log names Ama and the tablet');

-- ---------------------------------------------------------------------------
-- A count that waits for a manager
-- ---------------------------------------------------------------------------
set local role anon;
select pg_temp.as_tablet();
select throws_like($$ select api.tablet_call('start_count', jsonb_build_object('outlet_id', pg_temp.id('a0c2'))) $$,
                   'MAKOLA_FORBIDDEN%', 'Ama does not count the Store');
insert into t_go select 'count', (api.tablet_call('start_count', jsonb_build_object('outlet_id', pg_temp.id('a0c1'))) ->> 'id')::uuid;
select is(api.tablet_call('start_count', jsonb_build_object('outlet_id', pg_temp.id('a0c1'))) ->> 'id',
          (select v::text from t_go where k = 'count'), 'starting again joins the open count');
create function pg_temp.count_it(p_n numeric, p_k text default 'count') returns jsonb language sql as $$
  select api.tablet_call('count_item', jsonb_build_object('count_id', (select v from t_go where k = p_k),
                                                          'variant_id', pg_temp.id('c0151'), 'counted', p_n));
$$;
select throws_like($$ select api.tablet_call('end_count', jsonb_build_object('id', (select v from t_go where k = 'count'), 'how', 'finished')) $$,
                   '%nothing is counted yet%', 'an empty count does not finish');
select throws_like($$ select pg_temp.count_it(-1) $$, 'MAKOLA_INVALID_INPUT%', 'nothing is below zero');
select throws_like($$ select pg_temp.count_it(2.5) $$, 'MAKOLA_INVALID_INPUT%', 'bottles are whole');
select is((select l ->> 'counted' from jsonb_array_elements(pg_temp.count_it(12) -> 'lines') l), '12.000', 'twelve counted');
select ok(not (pg_temp.count_it(12)::text ~ 'on_hand|expected|difference|change'), 'the tablet is not told what was expected');
select is(jsonb_array_length(pg_temp.count_it(null) -> 'lines'), 0, 'an item can be taken out again');
select pg_temp.count_it(12);
select is(api.tablet_call('end_count', jsonb_build_object('id', (select v from t_go where k = 'count'), 'how', 'finished')) ->> 'state',
          'waiting', 'finished, it waits');
select throws_like($$ select pg_temp.count_it(9) $$, '%has ended%', 'and takes nothing more');
reset role;
select is(pg_temp.on_hand(), 15::numeric, 'the stock is as it was');
-- Two are sold before the manager looks.
select pg_temp.nobody();
select private.apply_movement(pg_temp.place(), pg_temp.id('c0151'), -2, 'waste', true);

select pg_temp.as_staff('ama');
set local role authenticated;
select throws_like($$ select api.stock_counts() $$, 'MAKOLA_FORBIDDEN%', 'in Admin, Ama sees no counts');
select pg_temp.as_staff('kmgr', 'aal1');
select is(jsonb_array_length(api.stock_counts() -> 'waiting') > 0, true, 'the manager sees it waiting');
select throws_like($$ select api.decide_stock_count(jsonb_build_object('id', (select v from t_go where k = 'count'), 'how', 'approve')) $$,
                   'MAKOLA_FORBIDDEN%', 'approving needs the authenticator code');
select pg_temp.as_staff('kmgr');
select is((select jsonb_build_array((l ->> 'expected')::numeric::int, (l ->> 'counted')::numeric::int, (l ->> 'change')::numeric::int)
           from jsonb_array_elements(api.stock_count((select v from t_go where k = 'count')) -> 'lines') l),
          '[15, 12, -3]'::jsonb, 'expected 15, counted 12, 3 fewer');
select is(api.decide_stock_count(jsonb_build_object('id', (select v from t_go where k = 'count'), 'how', 'approve')) ->> 'state',
          'applied', 'the manager approves it');
select throws_like($$ select api.decide_stock_count(jsonb_build_object('id', (select v from t_go where k = 'count'), 'how', 'approve')) $$,
                   'MAKOLA_STALE%', 'once');
reset role;
select is(pg_temp.on_hand(), 10::numeric, 'twelve less the two that went since');

-- Two counts of one item, approved in either order, do not take it off twice.
create function pg_temp.old_count(p_k text, p_counted numeric, p_on_hand numeric, p_ago interval) returns void
language plpgsql as $$
declare
  v uuid;
begin
  insert into public.stock_counts (division_location_id, state, finished_at) values (pg_temp.id('a0c1'), 'waiting', now())
  returning id into v;
  insert into public.stock_count_lines (count_id, variant_id, inventory_location_id, counted, on_hand, counted_at)
  values (v, pg_temp.id('c0151'), pg_temp.place(), p_counted, p_on_hand, now() - p_ago);
  insert into t_go values (p_k, v);
end $$;
select pg_temp.nobody();
alter table public.inventory_movements disable trigger user;
update public.inventory_movements set created_at = now() - interval '1 day'
where inventory_location_id = pg_temp.place() and variant_id = pg_temp.id('c0151');
alter table public.inventory_movements enable trigger user;
update public.stock_count_lines set counted_at = now() - interval '1 day' where variant_id = pg_temp.id('c0151');
select pg_temp.old_count('older', 8, 10, '3 hours'), pg_temp.old_count('newer', 8, 10, '1 hour');
select pg_temp.as_staff('kmgr');
set local role authenticated;
select api.decide_stock_count(jsonb_build_object('id', (select v from t_go where k = 'older'), 'how', 'approve'));
select api.decide_stock_count(jsonb_build_object('id', (select v from t_go where k = 'newer'), 'how', 'approve'));
reset role;
select is(pg_temp.on_hand(), 8::numeric, 'the older first: eight');
select pg_temp.old_count('late', 3, 10, '4 hours');
set local role authenticated;
select is((select l -> 'change' from jsonb_array_elements(api.stock_count((select v from t_go where k = 'late')) -> 'lines') l),
          'null'::jsonb, 'a count older than one that stands changes nothing');
select api.decide_stock_count(jsonb_build_object('id', (select v from t_go where k = 'late'), 'how', 'approve'));
reset role;
select is(pg_temp.on_hand(), 8::numeric, 'still eight');

-- ---------------------------------------------------------------------------
-- The switch
-- ---------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_staff('kmgr');
select throws_like($$ select api.save_stock_count_approval(pg_temp.id('1'), false) $$, 'MAKOLA_FORBIDDEN%',
                   'the switch is not a division manager''s');
select pg_temp.as_staff('boss');
select lives_ok($$ select api.save_stock_count_approval(pg_temp.id('1'), false) $$, 'the admin lets counts apply at once');
reset role;
set local role anon;
select is(pg_temp.enter('ama', '4826'), 'ok', 'Ama counts again');
insert into t_go select 'count2', (api.tablet_call('start_count', jsonb_build_object('outlet_id', pg_temp.id('a0c1'))) ->> 'id')::uuid;
select pg_temp.count_it(20, 'count2');
select is(api.tablet_call('end_count', jsonb_build_object('id', (select v from t_go where k = 'count2'), 'how', 'finished')) ->> 'state',
          'applied', 'finished, it stands');
reset role;
select is(pg_temp.on_hand(), 20::numeric, 'twenty on hand');
select is((select m.actor_id from public.inventory_movements m join public.stock_count_lines l on l.movement_id = m.id
           join t_go on t_go.v = l.count_id and t_go.k = 'count2'),
          (select auth_id from t_users where name = 'ama'), 'by Ama');

-- ---------------------------------------------------------------------------
-- It locks
-- ---------------------------------------------------------------------------
update private.tablet_sessions set active_at = now() - interval '6 minutes';
set local role anon;
select pg_temp.as_tablet();
select throws_like($$ select api.tablet_call('home') $$, 'MAKOLA_TABLET_LOCKED%', 'five quiet minutes lock it');
select is(pg_temp.enter('ama', '4826'), 'ok', 'the PIN opens it again');
reset role;
update private.tablet_sessions set active_at = now() - interval '4 minutes';
set local role anon;
select pg_temp.as_tablet();
select api.tablet_call('stay');
reset role;
select is((select active_at from private.tablet_sessions s join t_users u on u.staff_id = s.staff_member_id where u.name = 'ama'),
          now(), 'using it keeps it open');
select pg_temp.nobody();
update public.staff_members set status = 'suspended' where id = (select staff_id from t_users where name = 'ama');
set local role anon;
select pg_temp.as_tablet();
select throws_like($$ select api.tablet_call('home') $$, 'MAKOLA_TABLET_LOCKED%', 'someone suspended is out at once');
select is(pg_temp.enter('esi', '7193'), 'ok', 'Esi comes in');
select api.tablet_lock();
select throws_like($$ select api.tablet_call('home') $$, 'MAKOLA_TABLET_LOCKED%', 'locking ends it');
reset role;

select * from finish();
rollback;
