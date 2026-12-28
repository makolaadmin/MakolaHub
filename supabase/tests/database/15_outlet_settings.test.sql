-- Outlet settings in Admin (0035; roadmap M3.1; FR-M-13, FR-S-06; ADR-033, ADR-066):
-- who reads and changes them, validation, hours and special days as the ordering
-- rules see them, and pausing online orders while the till keeps selling.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(69);

-- Guests order through the server's key since 0137 (ADR-130): this stands in for the server.
create function pg_temp.guest_order(p jsonb, p_client_hash text default null) returns jsonb
language sql security definer as $guest$ select api.place_guest_order(p, p_client_hash) $guest$;
grant execute on function pg_temp.guest_order(jsonb, text) to anon, authenticated;

update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;
-- Kitchen (a0c1) sells online and at the till; every day 09:00-21:00 to start with.
delete from public.division_location_special_hours where division_location_id = pg_temp.id('a0c1');
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '09:00', '21:00' from generate_series(0, 6) d;
update public.division_locations
set online_ordering_enabled = true, pos_enabled = true, pickup_enabled = true, ordering_paused_until = null
where id = pg_temp.id('a0c1');

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text) returns void language plpgsql as $$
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
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.assign(p_name text, p_role text, p_division text) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id('1')
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
create function pg_temp.as_user(p_name text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.as_guest() returns void language sql as $$
  select set_config('request.jwt.claims', '', true), set_config('request.headers', '{}', true);
$$;
-- The Kitchen's settings as a JSON object, and its next Monday at a local time.
create function pg_temp.dl() returns public.division_locations language sql security definer as $$
  select * from public.division_locations where id = pg_temp.id('a0c1');
$$;
create function pg_temp.local_ts(p_date date, p_time time) returns timestamptz language sql security definer as $$
  select (p_date + p_time) at time zone l.timezone from public.locations l where l.id = pg_temp.id('1');
$$;
create function pg_temp.next_monday() returns date language sql security definer as $$
  select (now() at time zone l.timezone)::date + (8 - extract(isodow from (now() at time zone l.timezone)::date))::int
  from public.locations l where l.id = pg_temp.id('1');
$$;
create function pg_temp.open_at(p_date date, p_time time) returns boolean language sql security definer as $$
  select private.outlet_is_open(pg_temp.id('a0c1'), pg_temp.local_ts(p_date, p_time));
$$;
create function pg_temp.audits(p_action text) returns integer language sql security definer as $$
  -- Only this test's entries (the transaction's now()); earlier runs leave their own.
  select count(*)::int from public.audit_logs
  where action = p_action and entity_id = pg_temp.id('a0c1') and occurred_at >= now();
$$;
create function pg_temp.online_order() returns jsonb language sql volatile as $$
  select pg_temp.guest_order(jsonb_build_object(
    'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'),
    'customer', '{"name":"Ama Boateng","email":"ama@test.invalid","phone":"+17135550100"}'::jsonb,
    'idempotency_key', gen_random_uuid(),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup')),
    'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0002'),
                                                  'variant_id', pg_temp.id('c0021'), 'quantity', 1))));
$$;
-- A full, valid ordering payload, with one key changed.
create function pg_temp.ordering(p_change jsonb default '{}') returns jsonb language sql immutable as $$
  select '{"online_ordering_enabled": true, "pos_enabled": true, "allow_guest_checkout": true,
           "prep_minutes_min": 15, "prep_minutes_max": 30, "last_order_cutoff_minutes": 15,
           "customer_cancel_window_minutes": 5, "collection_deadline_minutes": 60,
           "require_payment_before_handover": true, "allowed_pos_methods": ["pickup"]}'::jsonb || p_change;
$$;

select pg_temp.add_user('kmgr');
select pg_temp.add_user('kstaff');
select pg_temp.add_user('sstaff');
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
select pg_temp.assign('sstaff', 'division_staff', 'store');
grant select on t_users to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ── Who reads and who changes ───────────────────────────────────────────────
select pg_temp.as_guest();
set local role anon;
select throws_ok(format($$ select api.outlet_settings(%L) $$, pg_temp.id('a0c1')), '42501', null,
                 'customers cannot call it');
reset role;
select pg_temp.as_user('sstaff');
set local role authenticated;
select throws_ok(format($$ select api.outlet_settings(%L) $$, pg_temp.id('a0c1')), 'P0001', null,
                 'Store staff cannot read the Kitchen''s settings');
reset role;
select pg_temp.as_user('kstaff');
set local role authenticated;
select is(api.outlet_settings(pg_temp.id('a0c1')) -> 'can_edit', 'false'::jsonb, 'Kitchen staff read them, view only');
select throws_ok(format($$ select api.save_outlet_ordering(%L, %L) $$, pg_temp.id('a0c1'), pg_temp.ordering()),
                 'P0001', null, 'and cannot change them');
-- 0040 (ADR-069): Kitchen staff pause and reopen online orders, without two-step verification.
select is(api.outlet_settings(pg_temp.id('a0c1')) -> 'can_pause', 'true'::jsonb, 'but they can pause online orders');
select lives_ok(format($$ select api.pause_online_ordering(%L, 15) $$, pg_temp.id('a0c1')),
                'Kitchen staff pause online orders in a rush');
select lives_ok(format($$ select api.resume_online_ordering(%L) $$, pg_temp.id('a0c1')), 'and reopen them');
reset role;
select pg_temp.as_user('sstaff');
set local role authenticated;
select throws_ok(format($$ select api.pause_online_ordering(%L, 15) $$, pg_temp.id('a0c1')),
                 'P0001', 'MAKOLA_FORBIDDEN: pausing online orders needs orders.pause_online at this outlet',
                 'Store staff cannot pause the Kitchen');
reset role;
select pg_temp.as_user('kmgr', 'aal1');
set local role authenticated;
select is(api.outlet_settings(pg_temp.id('a0c1')) -> 'can_edit', 'false'::jsonb,
          'the Kitchen manager without two-step verification reads only');
select throws_ok(format($$ select api.save_outlet_hours(%L, '[]') $$, pg_temp.id('a0c1')),
                 'P0001', null, 'and cannot change the hours');
reset role;

select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select is(api.outlet_settings(pg_temp.id('a0c1')) -> 'can_edit', 'true'::jsonb, 'with it, the Kitchen manager edits');
select is(jsonb_array_length(api.outlet_settings(pg_temp.id('a0c1')) -> 'hours'), 7, 'and sees the week''s hours');

-- ── Ordering ────────────────────────────────────────────────────────────────
select throws_ok(format($$ select api.save_outlet_ordering(%L, %L) $$, pg_temp.id('a0c1'),
                        pg_temp.ordering('{"delivery_fee_cents": 0}')),
                 'P0001', 'MAKOLA_INVALID_INPUT: outlet settings does not accept "delivery_fee_cents"',
                 'delivery is not set here (Q-03)');
select throws_ok(format($$ select api.save_outlet_ordering(%L, %L) $$, pg_temp.id('a0c1'),
                        pg_temp.ordering() - 'pos_enabled'),
                 'P0001', 'MAKOLA_INVALID_INPUT: pos enabled is missing', 'every setting is given');
select throws_ok(format($$ select api.save_outlet_ordering(%L, %L) $$, pg_temp.id('a0c1'),
                        pg_temp.ordering('{"prep_minutes_min": 40}')),
                 'P0001', null, 'the shortest prep time comes first');
select throws_ok(format($$ select api.save_outlet_ordering(%L, %L) $$, pg_temp.id('a0c1'),
                        pg_temp.ordering('{"prep_minutes_max": 12.5}')),
                 'P0001', null, 'minutes are whole');
select throws_ok(format($$ select api.save_outlet_ordering(%L, %L) $$, pg_temp.id('a0c1'),
                        pg_temp.ordering('{"last_order_cutoff_minutes": 300}')),
                 'P0001', null, 'last orders at most 240 minutes before closing');
select throws_ok(format($$ select api.save_outlet_ordering(%L, %L) $$, pg_temp.id('a0c1'),
                        pg_temp.ordering('{"collection_deadline_minutes": 5}')),
                 'P0001', null, 'a ready order waits at least 15 minutes');
select throws_ok(format($$ select api.save_outlet_ordering(%L, %L) $$, pg_temp.id('a0c1'),
                        pg_temp.ordering('{"allowed_pos_methods": ["delivery"]}')),
                 'P0001', null, 'the till does not deliver');
select throws_ok(format($$ select api.save_outlet_ordering(%L, %L) $$, pg_temp.id('a0c1'),
                        pg_temp.ordering('{"allowed_pos_methods": []}')),
                 'P0001', null, 'the till hands orders over somehow');
select lives_ok(format($$ select api.save_outlet_ordering(%L, %L) $$, pg_temp.id('a0c1'),
                       pg_temp.ordering('{"prep_minutes_min": 20, "prep_minutes_max": 35, "last_order_cutoff_minutes": 30,
                                          "allow_guest_checkout": false,
                                          "allowed_pos_methods": ["counter_handover", "pickup", "pickup"]}')),
                'the manager saves the ordering settings');
reset role;
select is((select array[d.prep_minutes_min, d.prep_minutes_max, d.last_order_cutoff_minutes] from pg_temp.dl() d),
          array[20, 35, 30], 'they are stored');
select is((select d.allowed_pos_methods::text from pg_temp.dl() d), '{pickup,counter_handover}',
          'with each till method once');
select is(pg_temp.audits('outlet.ordering_saved'), 1, 'the change is audited');
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select api.save_outlet_ordering(pg_temp.id('a0c1'),
  pg_temp.ordering('{"prep_minutes_min": 20, "prep_minutes_max": 35, "last_order_cutoff_minutes": 30,
                     "allow_guest_checkout": false, "allowed_pos_methods": ["pickup", "counter_handover"]}'));
reset role;
select is(pg_temp.audits('outlet.ordering_saved'), 1, 'saving without a change writes nothing');

-- Online off: the storefront stops; the till keeps selling (ADR-033).
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select api.save_outlet_ordering(pg_temp.id('a0c1'), pg_temp.ordering('{"online_ordering_enabled": false}'));
reset role;
select pg_temp.as_guest();
set local role anon;
select throws_ok($$ select api.pickup_times('kitchen') $$, 'P0001', null, 'online ordering off: no pickup times');
reset role;
select ok((select d.pos_enabled from pg_temp.dl() d), 'the till still sells');
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.pause_online_ordering(%L, 15) $$, pg_temp.id('a0c1')),
                 'P0001', 'MAKOLA_INVALID_INPUT: online ordering is off', 'nothing to pause when online is off');
select api.save_outlet_ordering(pg_temp.id('a0c1'), pg_temp.ordering());
reset role;

-- ── Weekly hours ────────────────────────────────────────────────────────────
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.save_outlet_hours(%L, '[{"weekday":1,"opens_at":"18:00","closes_at":"02:00"}]') $$,
                        pg_temp.id('a0c1')),
                 'P0001', 'MAKOLA_INVALID_INPUT: closing must come after opening; put hours past midnight on the next day',
                 'hours past midnight are refused');
select throws_ok(format($$ select api.save_outlet_hours(%L, '[{"weekday":1,"opens_at":"09:00","closes_at":"14:00"},
                                                              {"weekday":1,"opens_at":"13:00","closes_at":"20:00"}]') $$,
                        pg_temp.id('a0c1')),
                 'P0001', 'MAKOLA_INVALID_INPUT: opening times on one day cannot overlap', 'overlaps are refused');
select throws_ok(format($$ select api.save_outlet_hours(%L, '[{"weekday":7,"opens_at":"09:00","closes_at":"14:00"}]') $$,
                        pg_temp.id('a0c1')),
                 'P0001', null, 'weekdays run 0 to 6');
select throws_ok(format($$ select api.save_outlet_hours(%L, '[{"weekday":2,"opens_at":"9am","closes_at":"14:00"}]') $$,
                        pg_temp.id('a0c1')),
                 'P0001', 'MAKOLA_INVALID_INPUT: give times as HH:MM', 'times are HH:MM');
-- Monday split shift, Tuesday to midnight, Sunday closed; the rest 09:00-21:00.
select lives_ok(format($$ select api.save_outlet_hours(%L, %L) $$, pg_temp.id('a0c1'),
  '[{"weekday":1,"opens_at":"17:00","closes_at":"22:00"},{"weekday":1,"opens_at":"11:00","closes_at":"14:00"},
    {"weekday":2,"opens_at":"10:00","closes_at":"00:00"},
    {"weekday":3,"opens_at":"09:00","closes_at":"21:00"},{"weekday":4,"opens_at":"09:00","closes_at":"21:00"},
    {"weekday":5,"opens_at":"09:00","closes_at":"21:00"},{"weekday":6,"opens_at":"09:00","closes_at":"21:00"}]'),
  'the manager saves the week');
select is(api.outlet_settings(pg_temp.id('a0c1')) -> 'hours' -> 0,
          '{"weekday": 1, "opens_at": "11:00", "closes_at": "14:00"}'::jsonb, 'read back in order');
select is((select h ->> 'closes_at' from jsonb_array_elements(api.outlet_settings(pg_temp.id('a0c1')) -> 'hours') h
           where (h ->> 'weekday')::int = 2), '24:00', 'a close of 00:00 means midnight');
reset role;
select is(array[pg_temp.open_at(pg_temp.next_monday(), '12:00'), pg_temp.open_at(pg_temp.next_monday(), '15:00'),
                pg_temp.open_at(pg_temp.next_monday(), '18:00')],
          array[true, false, true], 'ordering follows the split shift');
select ok(pg_temp.open_at(pg_temp.next_monday() + 1, '23:30'), 'Tuesday runs to midnight');
select ok(not pg_temp.open_at(pg_temp.next_monday() + 6, '12:00'), 'Sunday is closed');
select is(pg_temp.audits('outlet.hours_saved'), 1, 'the week is audited');

-- ── Special days ────────────────────────────────────────────────────────────
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.save_special_day(%L, current_date - 2, true, null, null) $$, pg_temp.id('a0c1')),
                 'P0001', 'MAKOLA_INVALID_INPUT: choose a date from today to a year ahead', 'not in the past');
select throws_ok(format($$ select api.save_special_day(%L, %L, false, '[]', null) $$, pg_temp.id('a0c1'),
                        pg_temp.next_monday()),
                 'P0001', 'MAKOLA_INVALID_INPUT: give the opening times of that day', 'an open day needs its times');
select lives_ok(format($$ select api.save_special_day(%L, %L, true, null, 'Staff training') $$, pg_temp.id('a0c1'),
                       pg_temp.next_monday()), 'the manager closes a Monday');
select lives_ok(format($$ select api.save_special_day(%L, %L, false,
                           '[{"opens_at":"12:00","closes_at":"16:00"}]', 'Short day') $$, pg_temp.id('a0c1'),
                       pg_temp.next_monday() + 1), 'and shortens the Tuesday');
select is((select jsonb_agg(d - 'date') from jsonb_array_elements(api.outlet_settings(pg_temp.id('a0c1')) -> 'special_days') d
           where (d ->> 'date')::date between pg_temp.next_monday() and pg_temp.next_monday() + 1),
          '[{"is_closed": true, "note": "Staff training", "hours": []},
            {"is_closed": false, "note": "Short day", "hours": [{"opens_at": "12:00", "closes_at": "16:00"}]}]'::jsonb,
          'both are listed');
reset role;
select ok(not pg_temp.open_at(pg_temp.next_monday(), '12:00'), 'the closed Monday takes no orders');
select is(array[pg_temp.open_at(pg_temp.next_monday() + 1, '13:00'), pg_temp.open_at(pg_temp.next_monday() + 1, '17:00')],
          array[true, false], 'the Tuesday keeps its own hours');
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select api.delete_special_day(pg_temp.id('a0c1'), pg_temp.next_monday());
reset role;
select ok(pg_temp.open_at(pg_temp.next_monday(), '12:00'), 'removing it brings the weekly hours back');
select is(pg_temp.audits('outlet.special_day_saved') + pg_temp.audits('outlet.special_day_removed'), 3,
          'special days are audited');

-- ── Pause (FR-S-06) ─────────────────────────────────────────────────────────
-- Open all day so a pause is the only reason to refuse.
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '00:00', '24:00' from generate_series(0, 6) d;
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.pause_online_ordering(%L, 2) $$, pg_temp.id('a0c1')),
                 'P0001', null, 'a pause is at least 5 minutes');
select ok((api.pause_online_ordering(pg_temp.id('a0c1'), 30) ->> 'paused_until') is not null, 'the manager pauses for 30 minutes');
reset role;
select pg_temp.as_guest();
set local role anon;
select throws_ok($$ select pg_temp.online_order() $$, 'P0001', 'MAKOLA_OUTLET_CLOSED: ordering is paused',
                 'an online order is refused while paused');
select is(api.pickup_times('kitchen') -> 'paused', 'true'::jsonb, 'and checkout says so');
reset role;
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select api.pause_online_ordering(pg_temp.id('a0c1'), null);
select is(api.outlet_settings(pg_temp.id('a0c1')) - array['division_location_id', 'timezone', 'today', 'hours',
            'special_days', 'can_edit', 'can_pause', 'online_ordering_enabled', 'pos_enabled', 'allow_guest_checkout',
            'prep_minutes_min', 'prep_minutes_max', 'last_order_cutoff_minutes', 'customer_cancel_window_minutes',
            'collection_deadline_minutes', 'require_payment_before_handover', 'allowed_pos_methods', 'delivery_enabled', 'delivery',
            'card_payments_enabled', 'card_payment_minutes',
            -- 0049: auto-accept and the location's till switch
            'auto_accept_online', 'auto_accept_pos', 'location_id', 'require_registered_pos_terminal', 'can_edit_location',
            -- 0093: automatic status
            'auto_progress',
            -- 0101: EBT SNAP
            'ebt_snap'],
          '{"paused": true, "paused_until": null, "open_now": true, "taking_orders_now": true}'::jsonb,
          'paused until reopened: no end time');
select api.resume_online_ordering(pg_temp.id('a0c1'));
reset role;
select pg_temp.as_guest();
set local role anon;
select lives_ok($$ select pg_temp.online_order() $$, 'reopened: online orders come in again');
reset role;
select is(pg_temp.audits('outlet.ordering_paused') * 10 + pg_temp.audits('outlet.ordering_resumed'), 32,
          'pausing and reopening are audited');

-- ── Delivery fees by distance (0041, ADR-070) ───────────────────────────────
-- 1 degree of latitude is about 69.05 miles: points 2, 5 and 12 miles north of the origin.
create function pg_temp.delivery(p jsonb) returns jsonb language sql immutable as $$
  select '{"origin_latitude": 29.65, "origin_longitude": -95.55, "minimum_cents": 1500, "free_from_cents": 3500,
           "tiers": [{"up_to_miles": 6, "fee_cents": 499}, {"up_to_miles": 3, "fee_cents": 299},
                     {"up_to_miles": 10, "fee_cents": 699}]}'::jsonb || p;
$$;
create function pg_temp.fee_at(p_miles numeric) returns bigint language sql security definer as $$
  select (private.delivery_quote(pg_temp.id('a0c1'), 29.65 + p_miles / 69.05, -95.55) ->> 'fee_cents')::bigint;
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;
select pg_temp.as_user('kstaff');
set local role authenticated;
select throws_ok(format($$ select api.save_delivery_settings(%L, %L) $$, pg_temp.id('a0c1'), pg_temp.delivery('{}')),
                 'P0001', null, 'Kitchen staff cannot set delivery fees');
reset role;
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.save_delivery_settings(%L, %L) $$, pg_temp.id('a0c1'),
                        pg_temp.delivery('{"origin_latitude": null, "origin_longitude": null}')),
                 'P0001', 'MAKOLA_INVALID_INPUT: set where deliveries start before adding tiers', 'tiers need a starting point');
select throws_ok(format($$ select api.save_delivery_settings(%L, %L) $$, pg_temp.id('a0c1'),
                        pg_temp.delivery('{"radius_miles": 5}')),
                 'P0001', 'MAKOLA_INVALID_INPUT: delivery settings does not accept "radius_miles"', 'unknown keys are refused');
select throws_ok(format($$ select api.save_delivery_settings(%L, %L) $$, pg_temp.id('a0c1'),
                        pg_temp.delivery('{"tiers": [{"up_to_miles": 3, "fee_cents": 299}, {"up_to_miles": 3, "fee_cents": 399}]}')),
                 'P0001', 'MAKOLA_INVALID_INPUT: two tiers cannot end at the same distance', 'tiers end at different distances');
select lives_ok(format($$ select api.save_delivery_settings(%L, %L) $$, pg_temp.id('a0c1'), pg_temp.delivery('{}')),
                'the manager sets the starting point and three tiers');
select is(api.outlet_settings(pg_temp.id('a0c1')) -> 'delivery',
          '{"origin_latitude": 29.65, "origin_longitude": -95.55, "minimum_cents": 1500, "free_from_cents": 3500,
            "tiers": [{"up_to_miles": 3, "fee_cents": 299}, {"up_to_miles": 6, "fee_cents": 499},
                      {"up_to_miles": 10, "fee_cents": 699}]}'::jsonb, 'read back, nearest tier first');
reset role;
select is(pg_temp.audits('outlet.delivery_saved'), 1, 'the change is audited');
select ok(not (select d.delivery_enabled from pg_temp.dl() d), 'saving the fees does not turn delivery on');
select is(array[pg_temp.fee_at(2), pg_temp.fee_at(5), pg_temp.fee_at(9.9)], array[299, 499, 699]::bigint[],
          'the fee follows the straight-line distance');
select throws_ok($$ select pg_temp.fee_at(12) $$, 'P0001', 'MAKOLA_INVALID_INPUT: that address is outside the delivery area',
                 'beyond the last tier there is no delivery');

-- The map point is the server's: customers cannot write it, and an edited address loses it.
select ok(not has_column_privilege('authenticated', 'public.customer_addresses', 'latitude', 'UPDATE')
          and not has_column_privilege('authenticated', 'public.customer_addresses', 'longitude', 'INSERT'),
          'customers cannot set an address''s map point');
create temp table t_address as
with c as (insert into public.customers (full_name, email, created_via)
           values ('Kofi Mensah', 'kofi@test.invalid', 'online_signup') returning id)
, a as (insert into public.customer_addresses (customer_id, line1, city, region, postal_code, latitude, longitude)
         select c.id, '1 Main St', 'Houston', 'TX', '77071', 29.65 + 5 / 69.05, -95.55 from c
         returning id, customer_id)
select a.customer_id, a.id as address_id from a;
create function pg_temp.resolve_delivery() returns jsonb language sql security definer as $$
  select private.resolve_cart(
    jsonb_build_object(
      'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'delivery',
                                                     'delivery_address_id', (select address_id from t_address))),
      'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0002'),
                                                    'variant_id', pg_temp.id('c0021'), 'quantity', 1))),
    jsonb_build_object('channel', 'online', 'location_id', pg_temp.id('1'),
                       'customer_id', (select customer_id from t_address)));
$$;
update public.division_locations set delivery_enabled = true where id = pg_temp.id('a0c1');
select is((pg_temp.resolve_delivery() -> 'groups' -> 0 ->> 'delivery_fee_cents')::bigint, 499::bigint,
          'a delivery order 5 miles away is priced at the 3-6 mile tier');
update public.customer_addresses set line1 = '9 Other St' where id = (select address_id from t_address);
select ok((select latitude is null and geocoded_at is null from public.customer_addresses
           where id = (select address_id from t_address)), 'editing the address clears its map point');
select throws_ok($$ select pg_temp.resolve_delivery() $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: that address could not be found on the map',
                 'an address without a map point cannot be delivered to');

select * from finish();
rollback;
