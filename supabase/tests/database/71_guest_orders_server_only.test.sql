-- Guest orders only through the server (0137, ADR-130; closes R-66): anon cannot call
-- api.place_order; api.place_guest_order is the server's (service_role), with limits per
-- network address and per location that no change of contact details gets around.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(20);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- The Kitchen outlet (a0c1) opens 09:00–21:00 every day in these tests.
delete from public.division_location_special_hours where division_location_id = pg_temp.id('a0c1');
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '09:00', '21:00' from generate_series(0, 6) d;
update public.division_locations set ordering_paused_until = null, allow_guest_checkout = true
where id = pg_temp.id('a0c1');
-- Earlier test runs' notes do not count here.
delete from private.guest_orders;
-- Contact limits (0051) stay out of the way: each order below uses its own email.
update private.order_limits set online_per_contact_per_hour = 1000;

-- One water for pickup, as a guest with a fresh email each time.
create function pg_temp.water(p_key uuid default gen_random_uuid()) returns jsonb language sql volatile security definer as $$
  select jsonb_build_object(
    'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'),
    'customer', jsonb_build_object('name', 'Ama Guest', 'email', 'g-' || gen_random_uuid() || '@test.invalid'),
    'idempotency_key', p_key,
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup',
                                                   'scheduled_for', (select min((x #>> '{}')::timestamptz)
                                                     from jsonb_array_elements(api.pickup_times('kitchen') -> 'slots') x))),
    'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0002'),
                                                  'variant_id', (select v.id from public.product_variants v
                                                                 join public.division_offerings o on o.product_id = v.product_id
                                                                 where o.id = pg_temp.id('d0002') order by v.id limit 1),
                                                  'quantity', 1)));
$$;
grant execute on function pg_temp.id(text), pg_temp.water(uuid) to anon, authenticated, service_role;

select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'api.place_order(jsonb)', 'execute'),
          'anon can no longer call place_order');
select ok(has_function_privilege('authenticated', 'api.place_order(jsonb)', 'execute'),
          'signed-in customers and staff still can');
select ok(has_function_privilege('service_role', 'api.place_guest_order(jsonb, text)', 'execute')
          and not has_function_privilege('anon', 'api.place_guest_order(jsonb, text)', 'execute')
          and not has_function_privilege('authenticated', 'api.place_guest_order(jsonb, text)', 'execute'),
          'place_guest_order is the server''s alone');

set local role anon;
select throws_like($$select api.place_order(pg_temp.water())$$, '%permission denied%',
                   'a direct guest order is refused');
reset role;

-- ---------------------------------------------------------------------------
-- A guest order through the server
-- ---------------------------------------------------------------------------
create temp table t_payload as select pg_temp.water() as p;
grant select on t_payload to service_role;
set local role service_role;
create temp table t_first as select api.place_guest_order((select p from t_payload), repeat('a', 64)) as r;
reset role;
select ok((select r ->> 'public_token' from t_first) is not null, 'the server places a guest order, with its token');
select is((select count(*) from private.guest_orders g
           where g.order_id = (select (r ->> 'order_id')::uuid from t_first)
             and g.location_id = pg_temp.id('1') and g.client_hash = repeat('a', 64)),
          1::bigint, 'it is noted with its location and address');
select is((select o.customer_id is not null and c.auth_user_id is null
           from public.orders o join public.customers c on c.id = o.customer_id
           where o.id = (select (r ->> 'order_id')::uuid from t_first)), true,
          'it is a guest''s order');


-- ---------------------------------------------------------------------------
-- Refusals
-- ---------------------------------------------------------------------------
set local role service_role;
select throws_like(format('select api.place_guest_order(pg_temp.water(), %L)', 'not-a-hash'), '%MAKOLA_INVALID_INPUT%',
                   'an address that is not a SHA-256 is refused');
select throws_like($$select api.place_guest_order(pg_temp.water() || '{"channel":"pos"}')$$,
                   '%MAKOLA_INVALID_INPUT: a guest order is an online order%', 'only online orders');
select throws_like($$select api.place_guest_order('[]'::jsonb)$$, '%MAKOLA_INVALID_INPUT%', 'an order is an object');
reset role;

select set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
set local role service_role;
select throws_like($$select api.place_guest_order(pg_temp.water())$$, '%MAKOLA_FORBIDDEN%',
                   'never on behalf of a signed-in person');
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ---------------------------------------------------------------------------
-- The same request again is the same order, counted once
-- ---------------------------------------------------------------------------
set local role service_role;
create temp table t_again as select api.place_guest_order((select p from t_payload), repeat('a', 64)) as r;
reset role;
select is((select r ->> 'order_id' from t_again), (select r ->> 'order_id' from t_first),
          'a retried request returns the same order');
select is((select count(*) from private.guest_orders), 1::bigint, 'and is noted once');

-- ---------------------------------------------------------------------------
-- Per address
-- ---------------------------------------------------------------------------
update private.order_limits set guest_per_address_per_hour = 2;
set local role service_role;
select lives_ok(format('select api.place_guest_order(pg_temp.water(), %L)', repeat('a', 64)),
                'a second order from the same address passes');
reset role;
select count(*) as orders_before from public.orders \gset
set local role service_role;
select throws_like(format('select api.place_guest_order(pg_temp.water(), %L)', repeat('a', 64)),
                   '%MAKOLA_RATE_LIMITED: too many guest orders from this connection%',
                   'a third order from it within the hour is refused, whatever the email');
reset role;
select is((select count(*) from public.orders), :orders_before::bigint,
          'the refused order is rolled back with everything it made');
set local role service_role;
select lives_ok(format('select api.place_guest_order(pg_temp.water(), %L)', repeat('b', 64)),
                'another address still orders');
select lives_ok($$select api.place_guest_order(pg_temp.water())$$,
                'with no address, only the location limit applies');
reset role;

-- ---------------------------------------------------------------------------
-- Per location
-- ---------------------------------------------------------------------------
update private.order_limits set guest_per_location_per_10_minutes = (select count(*) from private.guest_orders);
set local role service_role;
select throws_like(format('select api.place_guest_order(pg_temp.water(), %L)', repeat('c', 64)),
                   '%MAKOLA_RATE_LIMITED: guest checkout is busy%',
                   'once the location''s guest ceiling is reached, a new address is refused too');
reset role;

-- Signed-in customers are not held by the guest ceiling.
create temp table t_users (auth_id uuid, session_id uuid);
insert into t_users values (gen_random_uuid(), gen_random_uuid());
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select auth_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'efua71@test.invalid',
       '{}'::jsonb, '{"full_name":"Efua"}'::jsonb, now(), now() from t_users;
insert into auth.sessions (id, user_id, created_at, updated_at) select session_id, auth_id, now(), now() from t_users;
select set_config('request.jwt.claims', (select jsonb_build_object('sub', auth_id, 'role', 'authenticated',
                  'session_id', session_id, 'aal', 'aal1')::text from t_users), true);
set local role authenticated;
select lives_ok($$select api.place_order(pg_temp.water() - 'customer')$$,
                'a signed-in customer still orders while guests wait');
reset role;

select * from finish();
rollback;
