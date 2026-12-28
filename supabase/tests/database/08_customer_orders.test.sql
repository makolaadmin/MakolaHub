-- Customer orders (0012; roadmap M2.4): pickup times, the customer's order view,
-- "my orders", and cancellation by the customer (FR-C-14, FR-C-30…34, FR-C-48).
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(31);

-- Guests order through the server's key since 0137 (ADR-130): this stands in for the server.
create function pg_temp.guest_order(p jsonb, p_client_hash text default null) returns jsonb
language sql security definer as $guest$ select api.place_guest_order(p, p_client_hash) $guest$;
grant execute on function pg_temp.guest_order(jsonb, text) to anon, authenticated;

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- The Kitchen outlet (a0c1) opens 09:00–21:00 every day in these tests.
delete from public.division_location_special_hours where division_location_id = pg_temp.id('a0c1');
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '09:00', '21:00' from generate_series(0, 6) d;
update public.division_locations set ordering_paused_until = null, customer_cancel_window_minutes = 5
where id = pg_temp.id('a0c1');

create temp table t_users (name text primary key, auth_id uuid not null, session_id uuid not null);
create function pg_temp.add_user(p_name text, p_type text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@test.invalid',
          case when p_type is null then '{}'::jsonb else jsonb_build_object('account_type', p_type) end,
          jsonb_build_object('full_name', initcap(p_name)), now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into t_users values (p_name, v_auth, v_session);
end $$;
create function pg_temp.as_user(p_name text) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal1')::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.as_anon() returns void language sql as $$
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
$$;
select pg_temp.add_user(n, null) from unnest(array['efua', 'kojo']) n;

-- A Kitchen pickup order of one water (no choices), as a guest or a signed-in customer.
create function pg_temp.water(p_guest boolean) returns jsonb language sql volatile as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'),
    'customer', case when p_guest then '{"name":"Ama Guest","email":"ama@test.invalid"}'::jsonb end,
    'idempotency_key', gen_random_uuid(),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup',
                                                   'scheduled_for', (select min((x #>> '{}')::timestamptz)
                                                     from jsonb_array_elements(api.pickup_times('kitchen') -> 'slots') x))),
    'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0002'),
                                                  'variant_id', (select v.id from public.product_variants v
                                                                 join public.division_offerings o on o.product_id = v.product_id
                                                                 where o.id = pg_temp.id('d0002') order by v.id limit 1),
                                                  'quantity', 2))));
$$;

grant select on t_users to anon, authenticated;
grant execute on function pg_temp.id(text), pg_temp.as_user(text), pg_temp.as_anon(), pg_temp.water(boolean)
  to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Pickup times
-- ---------------------------------------------------------------------------
select pg_temp.as_anon();
set local role anon;
create temp table t_times as select api.pickup_times('kitchen') as t;
select ok(jsonb_array_length((select t -> 'slots' from t_times)) > 0, 'pickup_times: a guest sees slots');
select is((select count(*) from t_times, jsonb_array_elements(t -> 'slots') x
           where ((x #>> '{}')::timestamptz at time zone 'America/Chicago')::time not between '09:00' and '20:59:59'),
          0::bigint, 'pickup_times: every slot is within opening hours');
select is((select count(*) from t_times, jsonb_array_elements(t -> 'slots') x
           where extract(epoch from (x #>> '{}')::timestamptz)::bigint % 900 <> 0),
          0::bigint, 'pickup_times: slots fall on the quarter hour');
select ok((select min((x #>> '{}')::timestamptz) from t_times, jsonb_array_elements(t -> 'slots') x)
          >= now() + interval '30 minutes', 'pickup_times: the first slot is after the longest prep time');
select is((select t ->> 'timezone' from t_times), 'America/Chicago', 'pickup_times: gives the location time zone');
select throws_like($$select api.pickup_times('nope')$$, '%MAKOLA_ITEM_UNAVAILABLE%', 'pickup_times: unknown division');
reset role;

update public.division_locations set ordering_paused_until = now() + interval '1 day' where id = pg_temp.id('a0c1');
select is((api.pickup_times('kitchen') ->> 'asap')::boolean, false, 'pickup_times: no ASAP while paused');
select is((api.pickup_times('kitchen') ->> 'paused')::boolean, true, 'pickup_times: reports the pause');
select ok((select bool_and((x #>> '{}')::timestamptz > now() + interval '1 day')
           from jsonb_array_elements(api.pickup_times('kitchen') -> 'slots') x),
          'pickup_times: only slots after the pause ends');
update public.division_locations set ordering_paused_until = null where id = pg_temp.id('a0c1');

-- ---------------------------------------------------------------------------
-- Guest: view and cancel by token
-- ---------------------------------------------------------------------------
select pg_temp.as_anon();
set local role anon;
create temp table t_guest as select pg_temp.guest_order(pg_temp.water(true)) as r;
select ok((select r ->> 'public_token' from t_guest) is not null, 'a guest order returns a token');
create temp table t_gview as select api.get_order_by_token((select r ->> 'public_token' from t_guest)) as v;
select is((select v ->> 'order_ref' from t_gview), (select r ->> 'order_ref' from t_guest), 'the token view finds it');
select ok((select (v ->> 'can_cancel')::boolean from t_gview), 'a held order can be cancelled');
select ok(not ((select v from t_gview) ? 'contact_email'), 'the view has no contact email');
select is((select v #>> '{groups,0,status}' from t_gview), 'held', 'a scheduled order is held');
select ok((select v #>> '{groups,0,ready_estimate}' from t_gview) is not null, 'the view gives a ready estimate');
select is((select v #>> '{location,timezone}' from t_gview), 'America/Chicago', 'the view gives the location');

create temp table t_gcancel as select api.cancel_order_by_token((select r ->> 'public_token' from t_guest)) as v;
select is((select v ->> 'status' from t_gcancel), 'cancelled', 'cancel by token cancels the order');
select is((select v ->> 'payment_status' from t_gcancel), 'unpaid', 'the pay-at-pickup payment is cancelled');
select throws_like(format('select api.cancel_order_by_token(%L)', (select r ->> 'public_token' from t_guest)),
                   '%MAKOLA_TRANSITION_NOT_ALLOWED%', 'a cancelled order cannot be cancelled again');
select throws_like(format('select api.cancel_order_by_token(%L)', repeat('0', 64)), '%MAKOLA_FORBIDDEN%',
                   'an unknown token cancels nothing');
reset role;
select is((select count(*) from public.order_events e join public.orders o on o.id = e.order_id
           where o.order_ref = (select r ->> 'order_ref' from t_guest) and e.to_status = 'cancelled'
             and e.actor_kind = 'customer'), 1::bigint, 'the cancellation is recorded as a customer event');

-- ---------------------------------------------------------------------------
-- Signed-in customer: my orders, my order, cancel
-- ---------------------------------------------------------------------------
select pg_temp.as_user('efua');
set local role authenticated;
create temp table t_mine as select api.place_order(pg_temp.water(false)) as r;
select is((select jsonb_array_length(api.my_orders())), 1, 'my_orders lists the customer''s order');
select is(api.my_orders() #>> '{0,summary}', (select api.my_order((select r ->> 'order_ref' from t_mine)) #>> '{groups,0,items,0,name}'),
          'my_orders summarises the items');
select is(api.my_order((select r ->> 'order_ref' from t_mine)) ->> 'contact_name', 'Efua', 'my_order shows the order');
reset role;

select pg_temp.as_user('kojo');
set local role authenticated;
select is(api.my_orders(), '[]'::jsonb, 'another customer sees no orders');
select throws_like(format('select api.my_order(%L)', (select r ->> 'order_ref' from t_mine)), '%MAKOLA_FORBIDDEN%',
                   'another customer cannot open the order');
select throws_like(format('select api.cancel_my_order(%L)', (select r ->> 'order_ref' from t_mine)),
                   '%MAKOLA_FORBIDDEN%', 'another customer cannot cancel it');
reset role;

select pg_temp.as_anon();
set local role anon;
select throws_like('select api.my_orders()', '%permission denied%', 'guests cannot list orders');
reset role;

-- Past the cancellation window, nothing can be cancelled.
update public.division_locations set customer_cancel_window_minutes = 0 where id = pg_temp.id('a0c1');
select pg_temp.as_user('efua');
set local role authenticated;
select is((api.my_order((select r ->> 'order_ref' from t_mine)) ->> 'can_cancel')::boolean, false,
          'past the window the order cannot be cancelled');
select throws_like(format('select api.cancel_my_order(%L)', (select r ->> 'order_ref' from t_mine)),
                   '%MAKOLA_TRANSITION_NOT_ALLOWED%', 'and cancel_my_order refuses');
reset role;

-- Inside the window again, the owner cancels.
update public.division_locations set customer_cancel_window_minutes = 5 where id = pg_temp.id('a0c1');
select pg_temp.as_user('efua');
set local role authenticated;
select is(api.cancel_my_order((select r ->> 'order_ref' from t_mine)) ->> 'status', 'cancelled',
          'the owner cancels inside the window');
reset role;

select * from finish();
rollback;
