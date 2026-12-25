-- Finance → Overview (0124, ADR-117): each figure is the one on the page it links to:
-- Transactions for today, the month, the days and each way of paying; Payouts for what waits;
-- Refunds for what needs the admin; the latest deposits with what was taken on their days.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;
insert into public.locations (id, code, name, address_line1, city, region, postal_code, timezone, order_prefix)
values (pg_temp.id('60'), 't60', 'Test 60', '1 Test St', 'Houston', 'TX', '77001', 'America/Chicago', 'TH');

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't60-' || p_name || '@test.invalid', '{"account_type":"staff"}'::jsonb, now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't60-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.as_user(p_name text) returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal2',
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
select pg_temp.add_user(n) from unnest(array['boss', 'mgr']) n;
insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
select u.staff_id, r.id, null, null from t_users u, public.roles r where u.name = 'boss' and r.key = 'platform_admin';
insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
select u.staff_id, r.id, null, pg_temp.id('60') from t_users u, public.roles r
where u.name = 'mgr' and r.key = 'location_manager';

create function pg_temp.day(p_ago integer) returns date language sql stable as $$
  select (now() at time zone 'America/Chicago')::date - p_ago;
$$;
create function pg_temp.noon(p_ago integer) returns timestamptz language sql stable as $$
  select (pg_temp.day(p_ago) + time '12:00') at time zone 'America/Chicago';
$$;
-- Today: cash $10 and the card machine $20, $3 cash given back. Three days ago: cash $5,
-- deposited as $4. Twenty days ago: $9 by card online, its refund refused by Stripe.
set local session_replication_role = replica;
insert into public.orders (id, order_ref, location_id, business_date, daily_number, display_number, public_token_hash,
                           channel, origin_app, status, payment_status, subtotal_cents, total_cents, placed_at,
                           assisted_by_staff_id)
select pg_temp.id('6000' || n), 'TH-000000-' || n, pg_temp.id('60'), pg_temp.day(0), n, n::text,
       extensions.gen_random_bytes(32), 'pos', 'pos', 'completed', 'paid', 3000, 3000, now(),
       (select staff_id from t_users where name = 'boss')
from generate_series(1, 3) n;
insert into public.payments (id, order_id, method, status, amount_cents, collected_by_staff_id, provider, provider_reference,
                             expires_at, succeeded_at)
values (pg_temp.id('6011'), pg_temp.id('60001'), 'cash', 'succeeded', 1000, (select staff_id from t_users where name = 'boss'),
        null, null, null, now() - interval '1 minute'),
       (pg_temp.id('6012'), pg_temp.id('60001'), 'card_present', 'succeeded', 2000,
        (select staff_id from t_users where name = 'boss'), null, null, null, now() - interval '1 minute'),
       (pg_temp.id('6013'), pg_temp.id('60002'), 'cash', 'succeeded', 500, (select staff_id from t_users where name = 'boss'),
        null, null, null, pg_temp.noon(3)),
       (pg_temp.id('6014'), pg_temp.id('60003'), 'card_online', 'succeeded', 900, null, 'stripe', 'pi_t60',
        pg_temp.noon(20), pg_temp.noon(20));
insert into public.refunds (id, payment_id, order_id, kind, status, amount_cents, reason, provider, method,
                            requested_by_staff_id, sent_at, settled_at, failure_message)
values (pg_temp.id('6021'), pg_temp.id('6011'), pg_temp.id('60001'), 'staff', 'succeeded', 300, 'Cold', 'counter', 'cash',
        (select staff_id from t_users where name = 'boss'), now(), now(), null),
       (pg_temp.id('6022'), pg_temp.id('6014'), pg_temp.id('60003'), 'order_change', 'failed', 900, null, 'stripe', null,
        null, now(), null, 'Card closed');
insert into public.bank_deposits (location_id, method, covers_from, covers_to, deposited_on, amount_cents, recorded_by)
values (pg_temp.id('60'), 'cash', pg_temp.day(3), pg_temp.day(3), pg_temp.day(2), 400,
        (select staff_id from t_users where name = 'boss'));
set local session_replication_role = origin;

create function pg_temp.o() returns jsonb language sql as $$
  select api.finance_overview(jsonb_build_object('location_id', pg_temp.id('60')));
$$;
create function pg_temp.tx(p jsonb) returns jsonb language sql as $$
  select api.finance_transactions(jsonb_build_object('location_id', pg_temp.id('60')) || p) -> 'summary';
$$;

-- 1. Who may
select pg_temp.as_user('mgr');
select throws_like($$ select pg_temp.o() $$, '%MAKOLA_FORBIDDEN%', 'a location manager sees no overview');
select pg_temp.as_user('boss');
select throws_like($$ select api.finance_overview('{"range": "7d"}') $$, '%MAKOLA_INVALID_INPUT%', 'no unknown keys');

-- 2. Takings, as Transactions has them
select is(pg_temp.o() -> 'today_summary',
          jsonb_build_object('payments', 2, 'payments_cents', 3000, 'refunds', 1, 'refunds_cents', 300, 'net_cents', 2700),
          'today: taken, given back and net');
select is(pg_temp.o() -> 'today_summary', pg_temp.tx(jsonb_build_object('from', pg_temp.day(0), 'to', pg_temp.day(0))),
          'the same as Transactions for today');
select is(pg_temp.o() -> 'month_summary',
          pg_temp.tx(jsonb_build_object('from', date_trunc('month', pg_temp.day(0))::date, 'to', pg_temp.day(0))),
          'and for the month');
select is(jsonb_array_length(pg_temp.o() -> 'days'), 14, 'fourteen days for the chart');
select is((pg_temp.o() -> 'days' -> 13), jsonb_build_object('date', pg_temp.day(0), 'net_cents', 2700, 'payments', 2),
          'ending today');
select is((select sum((d ->> 'net_cents')::bigint) from jsonb_array_elements(pg_temp.o() -> 'days') d),
          (pg_temp.tx(jsonb_build_object('from', pg_temp.day(13), 'to', pg_temp.day(0))) ->> 'net_cents')::numeric,
          'which add up to Transactions for the fourteen days');
select is((select count(*) from jsonb_array_elements(pg_temp.o() -> 'methods') m
           where (m ->> 'taken_cents')::bigint is distinct from (pg_temp.tx(jsonb_build_object(
                   'from', date_trunc('month', pg_temp.day(0))::date, 'to', pg_temp.day(0), 'method', m ->> 'method'))
                   ->> 'payments_cents')::bigint
              or (m ->> 'back_cents')::bigint is distinct from (pg_temp.tx(jsonb_build_object(
                   'from', date_trunc('month', pg_temp.day(0))::date, 'to', pg_temp.day(0), 'method', m ->> 'method'))
                   ->> 'refunds_cents')::bigint), 0::bigint,
          'each way of paying this month is Transactions filtered to it');
select is((select m ->> 'net_cents' from jsonb_array_elements(pg_temp.o() -> 'methods') m where m ->> 'method' = 'card_present'),
          '2000', 'the card machine took $20.00');

-- 3. Payouts and Refunds
select is(pg_temp.o() -> 'waiting',
          api.finance_payouts(jsonb_build_object('location_id', pg_temp.id('60'))) -> 'methods',
          'what waits for the bank is Payouts''');
select is((select m ->> 'waiting_cents' from jsonb_array_elements(pg_temp.o() -> 'waiting') m where m ->> 'method' = 'cash'),
          '700', 'cash: today''s $10 less $3 given back; the deposited day is not waiting');
select is((pg_temp.o() -> 'refunds' ->> 'attention')::int, 1, 'the refused refund needs the admin, as on Refunds');
select is((select (d ->> 'amount_cents') || '/' || (d ->> 'expected_cents') from jsonb_array_elements(pg_temp.o() -> 'deposits') d),
          '400/500', 'the latest deposit, set against what was taken on its day');

select * from finish();
rollback;
