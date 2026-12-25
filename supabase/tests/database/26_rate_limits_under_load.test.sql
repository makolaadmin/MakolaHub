-- Rate limits under parallel requests (0050) and order rate limits (0051); roadmap M3.8, ADR-077.
-- A single session cannot race itself, so the bursts live in scripts/load-rate-limits.mjs
-- (CI step "Rate limits hold under parallel bursts"). Here: every check takes its lock
-- before counting, in PL/pgSQL so the count runs after the lock is granted, and the
-- limits still count as before. Then the order limits on public.orders (0051).
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

-- Guests order through the server's key since 0137 (ADR-130): this stands in for the server.
create function pg_temp.guest_order(p jsonb, p_client_hash text default null) returns jsonb
language sql security definer as $guest$ select api.place_guest_order(p, p_client_hash) $guest$;
grant execute on function pg_temp.guest_order(jsonb, text) to anon, authenticated;

select is(
  (select array_agg(p.oid::regprocedure::text order by p.oid::regprocedure::text) from pg_proc p
   where p.oid in ('private.customer_auth_throttled(text, text, text)'::regprocedure,
                   'private.login_throttled(extensions.citext, text)'::regprocedure,
                   'api.device_pair(text, jsonb, public.device_kind)'::regprocedure)
     and p.prolang = (select oid from pg_language where lanname = 'plpgsql')
     and p.provolatile = 'v'
     and p.prosrc like '%pg_advisory_xact_lock(%'),
  array['api.device_pair(text,jsonb,device_kind)',
        'private.customer_auth_throttled(text,text,text)',
        'private.login_throttled(citext,text)'],
  'every rate-limit check is volatile PL/pgSQL and locks before it counts'
);
select ok(
  position('pg_advisory_xact_lock' in (select prosrc from pg_proc where oid = 'api.device_pair(text, jsonb, public.device_kind)'::regprocedure))
  < position('device_pairing_failures where failed_at > now()' in (select prosrc from pg_proc where oid = 'api.device_pair(text, jsonb, public.device_kind)'::regprocedure)),
  'pairing locks before it counts the failures'
);
select is(
  (select array_agg(r order by r) from (
     select grantee::text as r from information_schema.routine_privileges
     where routine_schema = 'private' and routine_name in ('customer_auth_throttled', 'login_throttled')
       and grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC')) g),
  null,
  'the checks stay private to their callers'
);

-- Sequential behaviour is unchanged: the 6th sign-in failure for one email is refused.
set local role service_role;
create temp table t_attempts (n int, allowed boolean);
do $$
declare
  v jsonb;
begin
  for i in 1..6 loop
    v := api.customer_auth_begin('sign_in', repeat('a', 64), repeat('b', 64));
    perform api.customer_auth_finish((v ->> 'attempt_id')::bigint, false);
    insert into t_attempts values (i, (v ->> 'allowed')::boolean);
  end loop;
end $$;
select is((select allowed from t_attempts where n = 5), true, 'the 5th sign-in try for an email is checked');
select is((select allowed from t_attempts where n = 6), false, 'the 6th is refused');

-- A success clears that email's failures.
do $$
declare
  v jsonb;
begin
  delete from t_attempts;
  v := api.customer_auth_begin('sign_up', repeat('c', 64), repeat('d', 64));
  insert into t_attempts values (1, (v ->> 'allowed')::boolean);
  v := api.customer_auth_begin('sign_up', repeat('c', 64), repeat('d', 64));
  v := api.customer_auth_begin('sign_up', repeat('c', 64), repeat('d', 64));
  v := api.customer_auth_begin('sign_up', repeat('c', 64), repeat('d', 64));
  insert into t_attempts values (4, (v ->> 'allowed')::boolean);
end $$;
select is((select allowed from t_attempts where n = 1), true, 'a first sign-up is allowed');
select is((select allowed from t_attempts where n = 4), false, 'the 4th sign-up for one email in an hour is refused');

-- Staff sign-in: the 6th failure for one username is refused.
do $$
declare
  v jsonb;
begin
  delete from t_attempts;
  for i in 1..6 loop
    v := api.staff_sign_in_begin('load-test-user', repeat('e', 64));
    perform api.staff_sign_in_finish((v ->> 'attempt_id')::bigint, false);
    insert into t_attempts values (i, (v ->> 'allowed')::boolean);
  end loop;
end $$;
select is((select allowed from t_attempts where n = 5), true, 'the 5th staff sign-in try is checked');
select is((select allowed from t_attempts where n = 6), false, 'the 6th is refused');
reset role;

-- Pairing: with 30 recent failures, the next code is not even looked up.
insert into private.device_pairing_failures (failed_at) select now() from generate_series(1, 30);
set local role anon;
select is(api.device_pair('ABCDEFGH') ->> 'error', 'rate_limited', 'pairing stops after 30 wrong codes in 10 minutes');
reset role;

-- ── Order limits (0051) ─────────────────────────────────────────────────────
create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;
-- The Kitchen takes guest orders around the clock; two orders an hour per contact, for a short test.
delete from public.division_location_special_hours where division_location_id = pg_temp.id('a0c1');
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '00:00', '24:00' from generate_series(0, 6) d;
update public.division_locations
set online_ordering_enabled = true, pickup_enabled = true, allow_guest_checkout = true,
    ordering_paused_until = null, last_order_cutoff_minutes = 0
where id = pg_temp.id('a0c1');
update private.order_limits set online_per_contact_per_hour = 2;

-- One water, online, as a guest with this email and phone.
create function pg_temp.water(p_email text, p_phone text default null) returns jsonb language sql volatile as $$
  select pg_temp.guest_order(jsonb_strip_nulls(jsonb_build_object(
    'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'),
    'customer', jsonb_strip_nulls(jsonb_build_object('name', 'A Guest', 'email', p_email, 'phone', p_phone)),
    'idempotency_key', gen_random_uuid(),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup',
                                                   'scheduled_for', (select min((x #>> '{}')::timestamptz)
                                                     from jsonb_array_elements(api.pickup_times('kitchen') -> 'slots') x))),
    'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0016'),
                                                  'variant_id', pg_temp.id('c0151'), 'quantity', 1)))));
$$;
grant execute on all functions in schema pg_temp to anon;

set local role anon;
select lives_ok($$ select pg_temp.water('limit-a@test.invalid') $$, 'a guest''s first online order goes through');
select lives_ok($$ select pg_temp.water('LIMIT-A@test.invalid') $$, 'and the second (the email is compared without case)');
select throws_like($$ select pg_temp.water('limit-a@test.invalid') $$, '%MAKOLA_RATE_LIMITED%',
                   'the third in the hour for the same email is refused');
select lives_ok($$ select pg_temp.water('limit-b@test.invalid', '+17135550101') $$, 'another email still orders');
select lives_ok($$ select pg_temp.water('limit-c@test.invalid', '+17135550101') $$, 'once more with the same phone');
select throws_like($$ select pg_temp.water('limit-d@test.invalid', '+17135550101') $$, '%MAKOLA_RATE_LIMITED%',
                   'a third with the same phone is refused, whatever the email');
reset role;
select is((select count(*)::int from public.orders where contact_email ilike 'limit-%@test.invalid'), 4,
          'refused orders leave nothing behind');

select * from finish();
rollback;
