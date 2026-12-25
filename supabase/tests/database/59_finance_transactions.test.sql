-- Finance → Transactions (0123, ADR-116): every payment and refund as one ledger, by the moment
-- the money moved; filters by days, type, way of paying, division and person; pages, or the
-- whole range for CSV; the admin only. It adds up to Payouts' takings and to Reports' refunds
-- for the same days. Two days in 2020 at the shop's own location, so nothing real is in range.
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;
create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't59-' || p_name || '@test.invalid', '{"account_type":"staff"}'::jsonb, now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't59-' || p_name, 'T59 ' || initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.as_user(p_name text, p_aal text default 'aal2') returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.staff(p_name text) returns uuid language sql as $$
  select staff_id from t_users where name = p_name;
$$;
select pg_temp.add_user(n) from unnest(array['boss', 'mgr', 'cash']) n;
insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
select u.staff_id, r.id, null, null from t_users u, public.roles r where u.name = 'boss' and r.key = 'platform_admin';
insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
select u.staff_id, r.id, null, pg_temp.id('1') from t_users u, public.roles r
where u.name = 'mgr' and r.key = 'location_manager';

-- 2020-01-01 and 02, local noon-ish. o1 Kitchen cash; o2 Store card machine; o3 both parts,
-- paid online by card; o4 Kitchen check, the next day. A cash refund on o1, a Stripe one on o3.
create function pg_temp.at(p_day integer, p_hour integer) returns timestamptz language sql immutable as $$
  select (date '2020-01-01' + p_day - 1 + make_time(p_hour, 0, 0)) at time zone 'America/Chicago';
$$;
set local session_replication_role = replica;
insert into public.orders (id, order_ref, location_id, business_date, daily_number, display_number, public_token_hash,
                           channel, origin_app, status, payment_status, subtotal_cents, total_cents, placed_at,
                           assisted_by_staff_id)
select pg_temp.id('5900' || n), 'MK-200101-99059' || n, pg_temp.id('1'), date '2020-01-01', 990590 + n,
       (990590 + n)::text, extensions.gen_random_bytes(32),
       case when n = 3 then 'online' else 'pos' end::public.order_channel,
       case when n = 3 then 'kitchen' else 'pos' end::public.origin_app,
       'completed', 'paid', t, t, pg_temp.at(1, 8),
       case when n = 3 then null else pg_temp.staff('cash') end
from (values (1, 1000), (2, 2000), (3, 3000), (4, 1500)) v(n, t);
insert into public.fulfillment_groups (id, order_id, division_location_id, division_id, label, method, status, release_at,
                                       subtotal_cents, total_cents)
select pg_temp.id(g), pg_temp.id(o), dl.id, dl.division_id, l, 'pickup', 'completed', pg_temp.at(1, 8), t, t
from (values ('59101', '59001', 'kitchen', 'A', 1000), ('59102', '59002', 'store', 'A', 2000),
             ('59103', '59003', 'kitchen', 'A', 1500), ('59104', '59003', 'store', 'B', 1500),
             ('59105', '59004', 'kitchen', 'A', 1500)) v(g, o, code, l, t)
join public.divisions d on d.code = v.code
join public.division_locations dl on dl.division_id = d.id and dl.location_id = pg_temp.id('1');
insert into public.payments (id, order_id, method, status, amount_cents, collected_by_staff_id, provider,
                             provider_reference, expires_at, succeeded_at, reference)
values (pg_temp.id('5911'), pg_temp.id('59001'), 'cash', 'succeeded', 1000, pg_temp.staff('cash'), null, null, null, pg_temp.at(1, 12), null),
       (pg_temp.id('5912'), pg_temp.id('59002'), 'card_present', 'succeeded', 2000, pg_temp.staff('cash'), null, null, null, pg_temp.at(1, 13), null),
       (pg_temp.id('5913'), pg_temp.id('59003'), 'card_online', 'succeeded', 3000, null, 'stripe', 'pi_t59', pg_temp.at(1, 9), pg_temp.at(1, 9), null),
       (pg_temp.id('5914'), pg_temp.id('59004'), 'check', 'succeeded', 1500, pg_temp.staff('cash'), null, null, null, pg_temp.at(2, 10), '1043'),
       -- Not money: a placeholder, and one that never went through.
       (pg_temp.id('5915'), pg_temp.id('59001'), 'pay_at_pickup', 'cancelled', 1000, null, null, null, null, null, null),
       (pg_temp.id('5916'), pg_temp.id('59002'), 'cash', 'failed', 2000, pg_temp.staff('cash'), null, null, null, null, null);
insert into public.refunds (id, payment_id, order_id, kind, status, amount_cents, reason, provider, method,
                            requested_by_staff_id, sent_at, settled_at)
values (pg_temp.id('5921'), pg_temp.id('5911'), pg_temp.id('59001'), 'staff', 'succeeded', 400, 'Cold', 'counter', 'cash',
        pg_temp.staff('boss'), pg_temp.at(1, 15), pg_temp.at(1, 15)),
       (pg_temp.id('5922'), pg_temp.id('5913'), pg_temp.id('59003'), 'staff', 'succeeded', 500, 'Late', 'stripe', null,
        pg_temp.staff('boss'), pg_temp.at(1, 16), pg_temp.at(1, 16)),
       (pg_temp.id('5923'), pg_temp.id('5913'), pg_temp.id('59003'), 'order_change', 'failed', 700, null, 'stripe', null,
        null, pg_temp.at(1, 17), null);
set local session_replication_role = origin;

create function pg_temp.tx(p jsonb default '{}') returns jsonb language sql as $$
  select api.finance_transactions(jsonb_build_object('location_id', pg_temp.id('1'), 'from', '2020-01-01',
                                                     'to', '2020-01-01') || p);
$$;
create function pg_temp.summary(p jsonb default '{}') returns jsonb language sql as $$
  select pg_temp.tx(p) -> 'summary';
$$;

-- 1. Who may
select pg_temp.as_user('mgr');
select throws_like($$ select pg_temp.tx() $$, '%MAKOLA_FORBIDDEN%', 'a location manager sees no transactions');
select pg_temp.as_user('boss', 'aal1');
select throws_like($$ select pg_temp.tx() $$, '%MAKOLA_FORBIDDEN%', 'nor the admin without the authenticator sign-in');
select pg_temp.as_user('boss');

-- 2. The days
select is((select (r ->> 'from') || '/' || (r ->> 'to') from (select api.finance_transactions(
             jsonb_build_object('location_id', pg_temp.id('1'))) r) x),
          private.location_today(pg_temp.id('1')) || '/' || private.location_today(pg_temp.id('1')),
          'with no days asked for, today');
select throws_like($$ select pg_temp.tx('{"to": "2019-12-31"}') $$, '%to: the last day comes after the first%',
                   'the last day after the first');
select throws_like($$ select pg_temp.tx('{"to": "2021-01-02"}') $$, '%from: choose at most a year of days%',
                   'at most a year');

-- 3. The ledger of a day
select is(pg_temp.summary(), jsonb_build_object('payments', 3, 'payments_cents', 6000, 'refunds', 2,
                                                'refunds_cents', 900, 'net_cents', 5100),
          'money that went through and went back; no placeholder, nothing failed');
select is((pg_temp.tx() ->> 'total')::int, 5, 'five movements');
select is((select array_agg((t ->> 'kind') || ':' || (t ->> 'method') || ':' || (t ->> 'amount_cents'))
           from jsonb_array_elements(pg_temp.tx() -> 'transactions') t),
          array['refund:card_online:-500', 'refund:cash:-400', 'payment:card_present:2000', 'payment:cash:1000',
                'payment:card_online:3000'],
          'newest first, refunds negative, each on the way it went');
select is((pg_temp.tx() -> 'transactions' -> 1) - 'id' - 'order_id' - 'group_id',
          jsonb_build_object('kind', 'refund', 'order_ref', 'MK-200101-990591', 'display_number', '990591',
                             'divisions', '["kitchen"]'::jsonb, 'channel', 'pos', 'method', 'cash', 'amount_cents', -400,
                             'at', '2020-01-01T15:00:00', 'by', 'T59 Boss', 'reason', 'Cold', 'reference', null),
          'each with its order, division, local time, who and why');
select is((select t -> 'divisions' from jsonb_array_elements(pg_temp.tx() -> 'transactions') t
           where t ->> 'kind' = 'payment' and t ->> 'method' = 'card_online'), '["kitchen", "store"]'::jsonb,
          'an order of two parts names both');
select is((pg_temp.tx() -> 'transactions' -> 1 ->> 'group_id')::uuid, pg_temp.id('59101'), 'and links its first part');

-- 4. Filters
select is((pg_temp.tx('{"type": "refund"}') ->> 'total')::int, 2, 'refunds only');
select is(pg_temp.summary('{"type": "refund"}'), pg_temp.summary(), 'the cards keep their figures under the type filter');
select is(pg_temp.summary('{"method": "cash"}') ->> 'net_cents', '600', 'cash only: taken less given back');
select is(pg_temp.summary('{"division": "store"}'),
          jsonb_build_object('payments', 2, 'payments_cents', 5000, 'refunds', 1, 'refunds_cents', 500, 'net_cents', 4500),
          'the Store: its own order and the one it shares');
select is(pg_temp.summary('{"division": "kitchen"}') ->> 'payments_cents', '4000', 'the Kitchen likewise');
select is((pg_temp.tx(jsonb_build_object('staff_id', pg_temp.staff('cash'))) ->> 'total')::int, 2,
          'one cashier''s');
select is((pg_temp.tx(jsonb_build_object('staff_id', pg_temp.staff('boss'))) ->> 'total')::int, 2,
          'who gave money back, or asked Stripe to');
select ok((select bool_or(s ->> 'name' = 'T59 Cash') and bool_or(s ->> 'name' = 'T59 Boss')
           from jsonb_array_elements(pg_temp.tx() -> 'staff') s), 'the people filter lists who took or gave back money');
select is((select array_agg(d ->> 'code') from jsonb_array_elements(pg_temp.tx() -> 'divisions') d),
          array['kitchen', 'store'], 'and the divisions of the location');
select is((pg_temp.tx('{"to": "2020-01-02"}') ->> 'total')::int, 6, 'two days');
select is((pg_temp.tx('{"to": "2020-01-02", "method": "check"}') -> 'transactions' -> 0 ->> 'reference'), '1043',
          'a check with its number');

-- 5. Pages, and the whole range for CSV
select is(jsonb_array_length(pg_temp.tx('{"per_page": 2, "page": 3}') -> 'transactions'), 1, 'the last page');
select is(jsonb_array_length(pg_temp.tx('{"per_page": 2, "page": 3, "all": true}') -> 'transactions'), 5,
          'all of it, for CSV');

-- 6. Refused
select throws_like($$ select pg_temp.tx('{"type": "fee"}') $$, '%type:%', 'payments or refunds');
select throws_like($$ select pg_temp.tx('{"method": "pay_at_pickup"}') $$, '%method:%', 'not the placeholder');
select throws_like($$ select pg_temp.tx('{"division": "bakery"}') $$, '%division:%', 'a division that is there');
select throws_like($$ select pg_temp.tx('{"page": 0}') $$, '%page is a number from 1%', 'a page from 1');
select throws_like($$ select pg_temp.tx('{"sort": "amount"}') $$, '%MAKOLA_INVALID_INPUT%', 'no unknown keys');

-- 6b. The search (0125)
select is((pg_temp.tx('{"q": "990591"}') ->> 'total')::int, 2, 'an order by its number: its payment and its refund');
select is((pg_temp.tx('{"q": "#990593"}') -> 'summary' ->> 'net_cents'), '2500', 'with #, and the cards follow it');
select is((pg_temp.tx('{"to": "2020-01-02", "q": "1043"}') -> 'transactions' -> 0 ->> 'method'), 'check',
          'a check by its number');
select is((pg_temp.tx('{"q": "cold"}') ->> 'total')::int, 1, 'a refund by its reason');
select is((pg_temp.tx('{"q": "t59 cash"}') ->> 'total')::int, 2, 'the person, in any case');

-- 7. What it adds up to
select is((select coalesce(sum((t ->> 'amount_cents')::bigint), 0)
           from jsonb_array_elements(pg_temp.tx('{"to": "2020-01-02", "all": true}') -> 'transactions') t
           where t ->> 'method' <> 'card_online'),
          (select sum(cents)::numeric from private.daily_takings(pg_temp.id('1'), date '2020-01-01', date '2020-01-02')),
          'the counter''s payments and refunds are Payouts'' takings for the same days');
select is((pg_temp.summary() ->> 'refunds_cents')::bigint,
          (select (r ->> 'completed_cents')::bigint + (r ->> 'other_cents')::bigint + (r ->> 'taken_out_cents')::bigint
           from (select private.sales_report_for(
                   (select array_agg(dl.id) from public.division_locations dl where dl.location_id = pg_temp.id('1')),
                   date '2020-01-01', date '2020-01-01') -> 'refunds' as r) x),
          'and its refunds are Reports'' refunds for the same days');

select * from finish();
rollback;
