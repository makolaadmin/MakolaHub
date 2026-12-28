-- Checkout on the till (0084, 0101; ADR-096, ADR-109): a sale and its payment in one transaction, retried
-- safely, refused whole; and barcodes in the till's catalogue.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(29);

update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';
update public.devices set status = 'revoked', revoked_at = now() where status <> 'revoked';

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

delete from public.division_location_special_hours where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
delete from public.division_location_hours where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select o, d, '00:00', '24:00' from unnest(array[pg_temp.id('a0c1'), pg_temp.id('a0c2')]) o, generate_series(0, 6) d;
-- The Kitchen accepts till orders by itself (the seed's setting; set here so a change in Admin cannot break the run).
update public.division_locations set pos_enabled = true, ordering_paused_until = null, auto_accept_pos = true
where id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
update public.division_locations set allowed_pos_methods = '{pickup,counter_handover}' where id = pg_temp.id('a0c2');
update public.locations set require_registered_pos_terminal = true where id = pg_temp.id('1');

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text, p_app text) returns void language plpgsql as $$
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
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, p_app from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.assign(p_name text, p_role text, p_division text) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id('1')
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
-- A staff request, optionally from a till (the device token header).
create function pg_temp.as_user(p_name text, p_token text default null, p_aal text default 'aal1')
returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('makola.pos_terminal_id', '', true),
         set_config('request.headers', case when p_token is null then '{}'
                                            else json_build_object('x-makola-device-token', p_token)::text end, true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
select pg_temp.add_user('mgr', 'admin');
select pg_temp.add_user('kcash', 'pos');
select pg_temp.add_user('both', 'pos');
select pg_temp.assign('mgr', 'location_manager', null);
select pg_temp.assign('kcash', 'cashier', 'kitchen');
select pg_temp.assign('both', 'cashier', 'kitchen');
select pg_temp.assign('both', 'cashier', 'store');

-- Kitchen water (pickup) and Store water (handed over): one order as the till sends it.
create function pg_temp.sale(p_key uuid, p_total bigint, p_with jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object(
    'channel', 'pos', 'origin_app', 'pos', 'location_id', pg_temp.id('1'), 'idempotency_key', p_key,
    'expected_total_cents', p_total,
    'groups', jsonb_build_array(
      jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup'),
      jsonb_build_object('division_id', pg_temp.id('d2'), 'method', 'counter_handover')),
    'lines', jsonb_build_array(
      jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0016'),
                         'variant_id', pg_temp.id('c0151'), 'quantity', 2),
      jsonb_build_object('division_id', pg_temp.id('d2'), 'offering_id', pg_temp.id('d0003'),
                         'variant_id', pg_temp.id('c0021'), 'quantity', 1))) || p_with;
$$;
-- One tender, as the till's window sends it (0101).
create function pg_temp.one(p_method text, p_amount bigint, p_received bigint default null) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('method', p_method, 'amount_cents', p_amount,
                                                                'received_cents', p_received)));
$$;
create temp table t_dev (token text);
create temp table t_n (name text primary key, n bigint, j jsonb);
grant select on t_users to authenticated;
grant all on t_dev, t_n to authenticated, anon;
grant execute on all functions in schema pg_temp to anon, authenticated;

select pg_temp.as_user('mgr', null, 'aal2');
set local role authenticated;
insert into t_dev select api.create_device('pos_terminal', pg_temp.id('1'), null, 'Counter 1') ->> 'pairing_code';
reset role;
select set_config('request.jwt.claims', '', true), set_config('request.headers', '{}', true);
set local role anon;
update t_dev set token = api.device_pair(token) ->> 'token';
reset role;
insert into t_n (name, n) select 'orders', count(*) from public.orders;
insert into t_n (name, n) select 'stock', sum(on_hand) from public.inventory_levels where variant_id = pg_temp.id('c0021');

-- ── Who may, and what is refused ─────────────────────────────────────────────
select pg_temp.as_user('both');
set local role authenticated;
select throws_ok($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), 1), pg_temp.one('cash', 1, 5000)) $$, 'P0001',
                 'MAKOLA_DEVICE_UNAUTHORIZED: this location takes orders only from a registered POS terminal',
                 'a sale is taken only on a till');
select pg_temp.as_user('both', (select token from t_dev));
insert into t_n (name, n) select 'total',
  (api.quote_cart(pg_temp.sale(null, null) - 'idempotency_key' - 'expected_total_cents') ->> 'total_cents')::bigint;
select ok((select n > 0 from t_n where name = 'total'), 'the sale has a total');
select throws_like($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), 1), pg_temp.one('cash', 1, 5000)) $$,
                   'MAKOLA_PRICE_CHANGED%', 'a stale total is refused');
select throws_ok($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), 1) - 'expected_total_cents', pg_temp.one('cash', 1, 5000)) $$,
                 'P0001', 'MAKOLA_INVALID_INPUT: expected_total_cents is required', 'the till says the total it showed');
select throws_ok($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), (select n from t_n where name = 'total')),
                                               pg_temp.one('cash', (select n from t_n where name = 'total'), (select n - 1 from t_n where name = 'total'))) $$,
                 'P0001', 'MAKOLA_INVALID_INPUT: cash received must cover the amount', 'too little cash is refused');
select throws_ok($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), (select n from t_n where name = 'total')),
                                               pg_temp.one('card_present', (select n from t_n where name = 'total'), 5000)) $$,
                 'P0001', 'MAKOLA_INVALID_INPUT: only cash has an amount received', 'a card has no cash received');
select throws_ok($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), 1), pg_temp.one('card_online', 1)) $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: that is not a payment taken at the counter', 'online card is not a counter payment');
select throws_ok($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), 1, '{"channel":"phone"}'), pg_temp.one('cash', 1, 5000)) $$,
                 'P0001', 'MAKOLA_INVALID_INPUT: only a walk-in sale is paid as it is made',
                 'a phone order is paid when it is collected');
reset role;
select is((select count(*) from public.orders), (select n from t_n where name = 'orders'),
          'nothing refused left an order behind');
select is((select sum(on_hand)::bigint from public.inventory_levels where variant_id = pg_temp.id('c0021')),
          (select n from t_n where name = 'stock'), 'or took stock');

select pg_temp.as_user('kcash', (select token from t_dev));
set local role authenticated;
select throws_like($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), (select n from t_n where name = 'total')),
                                                 pg_temp.one('cash', (select n from t_n where name = 'total'), 5000)) $$,
                   'MAKOLA_%', 'a Kitchen cashier cannot sell Store items');
reset role;

-- ── A cash sale, and its retry ───────────────────────────────────────────────
select pg_temp.as_user('both', (select token from t_dev));
set local role authenticated;
insert into t_n (name, j) select 'sold', api.sell_at_counter(
  pg_temp.sale(pg_temp.id('5a1e'), (select n from t_n where name = 'total')),
  pg_temp.one('cash', (select n from t_n where name = 'total'), 5000));
insert into t_n (name, j) select 'again', api.sell_at_counter(
  pg_temp.sale(pg_temp.id('5a1e'), (select n from t_n where name = 'total')),
  pg_temp.one('cash', (select n from t_n where name = 'total'), 5000));
insert into t_n (name, j) select 'other way', api.sell_at_counter(
  pg_temp.sale(pg_temp.id('5a1e'), (select n from t_n where name = 'total')),
  pg_temp.one('card_present', (select n from t_n where name = 'total')));
select is((select j ->> 'payment_status' from t_n where name = 'sold'), 'paid', 'the sale is paid as it is made');
select is((select (j ->> 'due_cents')::int from t_n where name = 'sold'), 0, 'and owes nothing');
select is((select (j #>> '{payments,0,change_cents}')::bigint from t_n where name = 'sold'),
          (select 5000 - n from t_n where name = 'total'), 'the change is the cash less the total');
select is((select array_agg(g ->> 'division_code' || ':' || (g ->> 'status') order by g ->> 'division_code')
           from t_n, jsonb_array_elements(j -> 'groups') g where name = 'sold'),
          array['kitchen:accepted', 'store:completed'], 'food goes to the kitchen; groceries are handed over');
select is((select j ->> 'id' from t_n where name = 'again'), (select j ->> 'id' from t_n where name = 'sold'),
          'a retry answers with the same sale');
select is((select jsonb_array_length(j -> 'payments') from t_n where name = 'other way'), 1,
          'and never records a second payment, whatever it asks for');
select throws_like($$ select api.sell_at_counter(pg_temp.sale(pg_temp.id('5a1e'), 1), pg_temp.one('cash', 1, 5000)) $$,
                   'MAKOLA_IDEMPOTENCY_CONFLICT%', 'one key is one sale');
reset role;
select is((select count(*) from public.orders), (select n + 1 from t_n where name = 'orders'), 'one order was made');
select ok((select count(*) = 1 and bool_and(collected_on_device_id is not null and method = 'cash')
           from public.payments where order_id = (select (j ->> 'id')::uuid from t_n where name = 'sold')),
          'with one cash payment, on its till');

-- ── Card ─────────────────────────────────────────────────────────────────────
set local role authenticated;
select is(api.sell_at_counter(pg_temp.sale(gen_random_uuid(), (select n from t_n where name = 'total')),
                              pg_temp.one('card_present', (select n from t_n where name = 'total')))
            #>> '{payments,0,method}', 'card_present', 'a card sale records the card');
reset role;

-- ── Barcodes ─────────────────────────────────────────────────────────────────
update public.product_variants set barcode = '0099999999990' where id = pg_temp.id('c0021');
set local role authenticated;
select is((select v ->> 'barcode' from jsonb_array_elements(api.pos_catalogue(pg_temp.id('1')) -> 'items') i,
                  jsonb_array_elements(i -> 'variants') v
           where i ->> 'division_code' = 'store' and v ->> 'variant_id' = pg_temp.id('c0021')::text),
          '0099999999990', 'the catalogue says a size''s barcode');
select ok((select bool_and(v ? 'barcode') from jsonb_array_elements(api.pos_catalogue(pg_temp.id('1')) -> 'items') i,
                  jsonb_array_elements(i -> 'variants') v), 'and says when there is none');
reset role;
select ok(not has_function_privilege('anon', 'api.sell_at_counter(jsonb, jsonb)', 'execute'),
          'nobody sells without signing in');

-- ── After hours (0174, ADR-158) ──────────────────────────────────────────────
-- Groceries at the counter are sold at any hour; what the Kitchen makes, or someone collects later, is not.
delete from public.division_location_hours where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
create function pg_temp.part(p_sale jsonb, p_division text, p_with jsonb default '{}') returns jsonb language sql as $$
  select p_sale || jsonb_build_object(
    'groups', (select jsonb_agg(g || p_with) from jsonb_array_elements(p_sale -> 'groups') g
               where g ->> 'division_id' = pg_temp.id(p_division)::text),
    'lines', (select jsonb_agg(l) from jsonb_array_elements(p_sale -> 'lines') l
              where l ->> 'division_id' = pg_temp.id(p_division)::text));
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;
select pg_temp.as_user('both', (select token from t_dev));
set local role authenticated;
insert into t_n (name, n) select 'late total', (api.quote_cart(
  pg_temp.part(pg_temp.sale(null, null), 'd2') - 'idempotency_key' - 'expected_total_cents') ->> 'total_cents')::bigint;
select lives_ok($$ insert into t_n (name, j) select 'late sale', api.sell_at_counter(
                     pg_temp.part(pg_temp.sale(pg_temp.id('1a7e'), (select n from t_n where name = 'late total')), 'd2'),
                     pg_temp.one('card_present', (select n from t_n where name = 'late total'))) $$,
                'a cashier sells groceries after closing, with nobody''s approval');
select throws_like($$ select api.quote_cart(pg_temp.sale(null, null) - 'idempotency_key' - 'expected_total_cents') $$,
                   'MAKOLA_OUTLET_CLOSED%', 'with Kitchen food in it, the sale still needs the Kitchen''s word');
select throws_like($$ select api.quote_cart(pg_temp.part(pg_temp.sale(null, null), 'd1')
                                            - 'idempotency_key' - 'expected_total_cents') $$,
                   'MAKOLA_OUTLET_CLOSED%', 'and so does Kitchen food alone');
select throws_like($$ select api.quote_cart(pg_temp.part(pg_temp.sale(null, null, '{"channel":"phone"}'), 'd2',
                                                         '{"method":"pickup"}')
                                            - 'idempotency_key' - 'expected_total_cents') $$,
                   'MAKOLA_OUTLET_CLOSED%', 'groceries someone comes back for keep the last-order time');
reset role;
select is((select count(*) from public.order_events e join public.orders o on o.id = e.order_id
           where o.id = (select (j ->> 'id')::uuid from t_n where name = 'late sale') and e.event_type = 'cutoff_overridden'), 0::bigint,
          'and no override is recorded for the groceries');

select * from finish();
rollback;
