-- MAK-009 (0158, ADR-142): an online scheduled pickup must be a time api.pickup_times offers:
-- on the 15-minute grid and no sooner than the longest prep time (less one slot for the time on
-- the page). The till is unchanged.
-- D-8 (0160, owner 2026-12-26): and no further ahead than the 3 days the checkout offers; the
-- till keeps 14 days.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(11);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- The Kitchen outlet (a0c1) is open all day, every day, so only the new rule can refuse a time.
delete from public.division_location_special_hours where division_location_id = pg_temp.id('a0c1');
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '00:00', '24:00' from generate_series(0, 6) d;
update public.division_locations
set ordering_paused_until = null, allow_guest_checkout = true, prep_minutes_max = 30, last_order_cutoff_minutes = 30
where id = pg_temp.id('a0c1');
delete from private.guest_orders;
update private.order_limits set online_per_contact_per_hour = 1000;

-- One water for pickup at p_at, online, as a guest.
create function pg_temp.cart(p_at timestamptz, p_channel text default 'online') returns jsonb language sql volatile as $$
  select jsonb_build_object(
    'channel', p_channel, 'origin_app', case when p_channel = 'online' then 'kitchen' else 'pos' end, 'location_id', pg_temp.id('1'),
    'customer', jsonb_build_object('name', 'Ama Guest', 'email', 'g-' || gen_random_uuid() || '@test.invalid'),
    'idempotency_key', gen_random_uuid(),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup',
                                                   'scheduled_for', p_at)),
    'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0002'),
                                                  'variant_id', (select v.id from public.product_variants v
                                                                 join public.division_offerings o on o.product_id = v.product_id
                                                                 where o.id = pg_temp.id('d0002') order by v.id limit 1),
                                                  'quantity', 1)));
$$;
-- The first slot pickup_times offers, and the next quarter hour from now (sooner than prep allows).
create function pg_temp.first_slot() returns timestamptz language sql stable as $$
  select min((x #>> '{}')::timestamptz) from jsonb_array_elements(api.pickup_times('kitchen') -> 'slots') x;
$$;
create function pg_temp.quarter(p_at timestamptz) returns timestamptz language sql immutable as $$
  select to_timestamp(ceil(extract(epoch from p_at) / 900) * 900);
$$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

select is(pg_temp.first_slot(), pg_temp.quarter(now() + interval '30 minutes'),
          'pickup_times starts at now + prep, rounded up to a quarter hour');

set local role anon;
select lives_ok($$select api.quote_cart(pg_temp.cart(pg_temp.first_slot()))$$,
                'the first slot offered is accepted');
select lives_ok($$select api.quote_cart(pg_temp.cart(pg_temp.first_slot() - interval '15 minutes'))$$,
                'one slot earlier is still accepted (the time spent on the page)');
select throws_ok($$select api.quote_cart(pg_temp.cart(pg_temp.quarter(now())))$$,
                 'P0001', 'MAKOLA_OUTLET_CLOSED: that pickup time is no longer offered',
                 'the next quarter hour, sooner than the prep time, is refused');
select throws_ok($$select api.quote_cart(pg_temp.cart(pg_temp.first_slot() + interval '7 minutes'))$$,
                 'P0001', 'MAKOLA_OUTLET_CLOSED: that pickup time is no longer offered',
                 'a time between slots is refused');
select lives_ok($$select api.quote_cart(pg_temp.cart(pg_temp.first_slot() + interval '2 days'))$$,
                'two days ahead is accepted');
select throws_ok($$select api.quote_cart(pg_temp.cart(pg_temp.quarter(now() + interval '3 days') + interval '15 minutes'))$$,
                 'P0001', 'MAKOLA_OUTLET_CLOSED: that pickup time is no longer offered',
                 'beyond the 3 days the checkout offers is refused (owner decision D-8)');
reset role;

-- A guest order through the server at an offered slot is placed (the server cannot read
-- pickup_times itself; the page sends a slot it read).
select pg_temp.first_slot() as slot \gset
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select ok((api.place_guest_order(pg_temp.cart(:'slot'::timestamptz), null) ->> 'order_ref') is not null,
          'a guest order at an offered slot is placed');
reset role;

-- The till keeps its freedom: the seeded admin, signed in to the till, prices a phone order
-- for a time between slots.
insert into auth.sessions (id, user_id, created_at, updated_at)
select 'a1a1a1a1-0000-4000-8000-00000000f081', auth_user_id, now(), now() from public.staff_members where username = 'admin';
with f as (insert into private.staff_session_families (staff_member_id, started_at)
           select id, now() from public.staff_members where username = 'admin' returning id)
insert into private.staff_sessions (session_id, family_id, app)
select 'a1a1a1a1-0000-4000-8000-00000000f081', f.id, 'pos' from f;
select set_config('request.jwt.claims', jsonb_build_object('sub', auth_user_id, 'role', 'authenticated',
         'session_id', 'a1a1a1a1-0000-4000-8000-00000000f081', 'aal', 'aal2',
         'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
from public.staff_members where username = 'admin';
select ok(private.has_permission('pos.order.create', pg_temp.id('a0c1')), 'the admin may take till orders here');
select lives_ok($$select private.resolve_cart(pg_temp.cart(pg_temp.first_slot() + interval '7 minutes', 'phone'),
                                              jsonb_build_object('channel', 'phone', 'location_id', pg_temp.id('1')))$$,
                'a till (phone) order between slots is not refused by the new rule');
select lives_ok($$select private.resolve_cart(pg_temp.cart(pg_temp.first_slot() + interval '13 days', 'phone'),
                                              jsonb_build_object('channel', 'phone', 'location_id', pg_temp.id('1')))$$,
                'the till still books 13 days ahead');

select * from finish();
rollback;
