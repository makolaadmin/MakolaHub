-- Business structure (DATABASE_DESIGN §3) and its seed.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

-- Seed
select is((select count(*)::int from public.locations), 1, 'one location is seeded');
select is(
  (select array_agg(code || ':' || short_label order by code) from public.divisions),
  array['kitchen:K', 'store:S'],
  'Kitchen and Store divisions are seeded with their short labels'
);
select is((select count(*)::int from public.division_locations), 2, 'two outlets are seeded');
select ok(
  (select online_ordering_enabled and pos_enabled from public.division_locations dl
   join public.divisions d on d.id = dl.division_id where d.code = 'kitchen'),
  'the Kitchen outlet sells online and on the POS'
);
select ok(
  (select pos_enabled from public.division_locations dl
   join public.divisions d on d.id = dl.division_id where d.code = 'store'),
  'the Store outlet sells on the POS (Q-14, answered 2026-12-21)'
);
select is(
  (select count(*)::int from public.prep_stations ps
   join public.division_locations dl on dl.id = ps.division_location_id
   join public.divisions d on d.id = dl.division_id
   where d.code = 'kitchen' and ps.is_default),
  1,
  'the Kitchen outlet has exactly one default prep station'
);

-- Constraints
select throws_ok(
  $$ insert into public.locations (code, name, address_line1, city, region, postal_code, timezone, order_prefix)
     values ('nowhere', 'Nowhere', '1 Main St', 'X', 'TX', '00000', 'Mars/Olympus', 'NW') $$,
  'P0001', null,
  'an unknown time zone is rejected'
);
select throws_ok(
  $$ insert into public.prep_stations (division_location_id, code, name, is_default)
     values ('00000000-0000-4000-8000-00000000a0c1', 'grill', 'Grill', true) $$,
  '23505', null,
  'a second default prep station is rejected'
);
select throws_ok(
  $$ insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
     values ('00000000-0000-4000-8000-00000000a0c1', 1, '20:00', '22:00') $$,
  '23P01', null,
  'overlapping weekly hours are rejected'
);
select throws_ok(
  $$ update public.division_locations set division_id = '00000000-0000-4000-8000-0000000000d2'
     where id = '00000000-0000-4000-8000-00000000a0c1' $$,
  'P0001', 'MAKOLA_IMMUTABLE: division_locations.division_id cannot be changed',
  'an outlet cannot be re-pointed at another division'
);
select throws_ok(
  $$ update public.division_locations set prep_minutes_min = 40, prep_minutes_max = 30
     where id = '00000000-0000-4000-8000-00000000a0c1' $$,
  '23514', null,
  'a prep estimate with min above max is rejected'
);

-- Opening hours, evaluated in America/Chicago (Kitchen: Mon–Sat 9–21, Sun 11–21)
select ok(private.outlet_is_open('00000000-0000-4000-8000-00000000a0c1', '2026-12-16 20:00Z'),
  'open on a Wednesday at 14:00 Houston time');
select ok(not private.outlet_is_open('00000000-0000-4000-8000-00000000a0c1', '2026-12-17 03:30Z'),
  'closed on a Wednesday at 21:30 Houston time');
select ok(not private.outlet_is_open('00000000-0000-4000-8000-00000000a0c1', '2026-12-20 16:00Z'),
  'closed on a Sunday at 10:00 Houston time');

insert into public.division_location_special_hours (division_location_id, date, is_closed, note)
values ('00000000-0000-4000-8000-00000000a0c1', '2026-12-25', true, 'Christmas');
select ok(not private.outlet_is_open('00000000-0000-4000-8000-00000000a0c1', '2026-12-25 18:00Z'),
  'special hours close the outlet for the day');

-- Visibility
set local role anon;
select is((select count(*)::int from public.locations), 1, 'anon can read locations');
select throws_ok(
  $$ select auto_accept_online from public.division_locations $$,
  '42501', null,
  'anon cannot read internal outlet settings'
);
select throws_ok($$ select * from public.prep_stations $$, '42501', null,
  'anon cannot read prep stations');
reset role;

select * from finish();
rollback;
