-- The joint checkout (0069; roadmap M5.3; ADR-057, ADR-083, ADR-085): Kitchen and Store
-- items from the main site become one order, one payment and one group per division.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(14);

-- Guests order through the server's key since 0137 (ADR-130): this stands in for the server.
create function pg_temp.guest_order(p jsonb, p_client_hash text default null) returns jsonb
language sql security definer as $guest$ select api.place_guest_order(p, p_client_hash) $guest$;
grant execute on function pg_temp.guest_order(jsonb, text) to anon, authenticated;

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- Both outlets open 09:00-21:00 every day and take online pickup orders in these tests.
delete from public.division_location_special_hours where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
delete from public.division_location_hours where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select o, d, '09:00', '21:00' from unnest(array[pg_temp.id('a0c1'), pg_temp.id('a0c2')]) o, generate_series(0, 6) d;
update public.division_locations
set ordering_paused_until = null, online_ordering_enabled = true, pickup_enabled = true, auto_accept_online = false
where id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));

-- The first time that suits both, as the checkout picks it.
create temp table t_slot as
select min(k) as at from (select (x #>> '{}')::timestamptz as k from jsonb_array_elements(api.pickup_times('kitchen') -> 'slots') x) a
where k in (select (x #>> '{}')::timestamptz from jsonb_array_elements(api.pickup_times('store') -> 'slots') x);
grant select on t_slot to anon;

create function pg_temp.line(p_div text, p_slug text, p_quantity numeric) returns jsonb language sql stable security definer as $$
  select jsonb_build_object('division_id', pg_temp.id(p_div), 'offering_id', o.id, 'variant_id', v.id, 'quantity', p_quantity)
  from public.division_offerings o join public.products p on p.id = o.product_id and p.slug = p_slug
  join public.product_variants v on v.product_id = p.id and v.archived_at is null
  where o.division_id = pg_temp.id(p_div) order by v.id limit 1;
$$;
create function pg_temp.cart(p_origin text, p_lines jsonb, p_at timestamptz) returns jsonb language sql volatile as $$
  select jsonb_build_object(
    'channel', 'online', 'origin_app', p_origin, 'idempotency_key', gen_random_uuid(),
    'customer', '{"name":"Ama Joint","email":"ama.joint@test.invalid"}'::jsonb,
    'groups', (select jsonb_agg(jsonb_build_object('division_id', d, 'method', 'pickup', 'scheduled_for', p_at))
               from (select distinct l -> 'division_id' as d from jsonb_array_elements(p_lines) l) x),
    'lines', p_lines);
$$;
grant execute on function pg_temp.id(text), pg_temp.line(text, text, numeric), pg_temp.cart(text, jsonb, timestamptz) to anon;

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;

create temp table t_lines as
select jsonb_build_array(pg_temp.line('d1', 'bottled-water', 2), pg_temp.line('d2', 'chin-chin', 3)) as lines;
create temp table t_quote as
select api.quote_cart(pg_temp.cart('landing', (select lines from t_lines), (select at from t_slot)) - 'idempotency_key') as q;
select is(jsonb_array_length((select q -> 'groups' from t_quote)), 2, 'the quote has a part per division');
select is((select (q ->> 'total_cents')::bigint from t_quote),
          (select sum((g ->> 'total_cents')::bigint)::bigint from t_quote, jsonb_array_elements(q -> 'groups') g),
          'the parts add up to the total');

create temp table t_order as
select pg_temp.guest_order(pg_temp.cart('landing', (select lines from t_lines), (select at from t_slot))
                       || jsonb_build_object('expected_total_cents', (select q -> 'total_cents' from t_quote))) as r;
create temp table t_seen as select api.get_order_by_token((select r ->> 'public_token' from t_order)) as v;
select is((select array_agg(g ->> 'division_code' order by g ->> 'division_code')
           from t_seen, jsonb_array_elements(v -> 'groups') g), array['kitchen', 'store'], 'the customer sees both parts');
select is((select v ->> 'can_cancel' from t_seen), 'true', 'and can cancel the whole order');
select throws_like($$ select pg_temp.guest_order(pg_temp.cart('admin', (select lines from t_lines), (select at from t_slot))) $$,
                   '%origin_app must be landing, kitchen or store%', 'an online order names a customer site');
select throws_like(format($$ select api.quote_cart(pg_temp.cart('landing', %L, (select at from t_slot))) $$,
                          jsonb_build_array(pg_temp.line('d2', 'goat-meat', 1))),
                   'MAKOLA_%', 'an item sold by weight cannot be ordered online');
select lives_ok($$ select pg_temp.guest_order(pg_temp.cart('landing', jsonb_build_array(pg_temp.line('d2', 'chin-chin', 1)),
                                                        (select at from t_slot))) $$, 'groceries alone are an order too');
reset role;

create temp table t_id as select id from public.orders where order_ref = (select r ->> 'order_ref' from t_order);
select is((select origin_app::text from public.orders where id = (select id from t_id)), 'landing', 'the order comes from the main site');
select is((select count(*)::int from public.payments where order_id = (select id from t_id)), 1, 'one payment');
select is((select amount_cents from public.payments where order_id = (select id from t_id)),
          (select total_cents from public.orders where id = (select id from t_id)), 'for the whole total');
select is((select count(distinct scheduled_for)::int from public.fulfillment_groups where order_id = (select id from t_id)), 1,
          'both parts share one pickup time');
select is((select count(*)::int from public.notification_outbox where order_id = (select id from t_id)
           and kind = 'order_confirmation'), 1, 'one confirmation email');

-- A closed Store keeps the whole order from being placed: the checkout leaves its part out first.
update public.division_locations set ordering_paused_until = now() + interval '9 days' where id = pg_temp.id('a0c2');
select throws_like($$ select api.place_order(pg_temp.cart('landing', (select lines from t_lines), (select at from t_slot))) $$,
                   'MAKOLA_OUTLET_CLOSED%', 'a part that is not taking orders stops the order');
select is((select count(*)::int from public.orders where contact_email = 'ama.joint@test.invalid'), 2,
          'and nothing of it is kept');

select * from finish();
rollback;
