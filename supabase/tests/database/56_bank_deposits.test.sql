-- Finance → Payouts (0114, ADR-113): deposits set against what the till took, per way of
-- paying and run of days; the admin only, with the authenticator code; no day counted twice;
-- refunds taken off the takings; voided, never changed or deleted.
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- A location of the test's own, so the shop's own takings do not count.
insert into public.locations (id, code, name, address_line1, city, region, postal_code, timezone, order_prefix)
values (pg_temp.id('56'), 't56', 'Test 56', '1 Test St', 'Houston', 'TX', '77001', 'America/Chicago', 'TF');

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't56-' || p_name || '@test.invalid', '{"account_type":"staff"}'::jsonb, now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't56-' || p_name, initcap(p_name), 'active') returning id into v_staff;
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
select pg_temp.add_user(n) from unnest(array['boss', 'mgr']) n;
-- The admin everywhere; a location manager, who runs the shop but not its finance.
insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
select u.staff_id, r.id, null, null from t_users u, public.roles r where u.name = 'boss' and r.key = 'platform_admin';
insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
select u.staff_id, r.id, null, pg_temp.id('56') from t_users u, public.roles r
where u.name = 'mgr' and r.key = 'location_manager';

-- The till's takings, on the location's days: three days ago, two days ago and yesterday.
create function pg_temp.day(p_ago integer) returns date language sql stable as $$
  select (now() at time zone 'America/Chicago')::date - p_ago;
$$;
create function pg_temp.at(p_ago integer) returns timestamptz language sql stable as $$
  select (pg_temp.day(p_ago) + time '12:00') at time zone 'America/Chicago';
$$;
set local session_replication_role = replica;
insert into public.orders (id, order_ref, location_id, business_date, daily_number, display_number, public_token_hash,
                           channel, origin_app, status, payment_status, subtotal_cents, total_cents, placed_at,
                           assisted_by_staff_id)
select pg_temp.id('5600' || n), 'TF-000000-' || n, pg_temp.id('56'), pg_temp.day(4 - n), n, n::text, extensions.gen_random_bytes(32),
       'pos', 'pos', 'completed', 'paid', 1000, 1000, pg_temp.at(4 - n), (select staff_id from t_users where name = 'boss')
from generate_series(1, 3) n;
insert into public.payments (id, order_id, method, status, amount_cents, collected_by_staff_id, succeeded_at)
values
  (pg_temp.id('5610'), pg_temp.id('56001'), 'cash', 'succeeded', 10000, (select staff_id from t_users where name = 'boss'), pg_temp.at(3)),
  (pg_temp.id('5611'), pg_temp.id('56002'), 'cash', 'succeeded', 5000, (select staff_id from t_users where name = 'boss'), pg_temp.at(2)),
  (pg_temp.id('5612'), pg_temp.id('56003'), 'cash', 'succeeded', 2500, (select staff_id from t_users where name = 'boss'), pg_temp.at(1)),
  (pg_temp.id('5613'), pg_temp.id('56003'), 'check', 'succeeded', 4000, (select staff_id from t_users where name = 'boss'), pg_temp.at(1)),
  -- Not taken: it never went through.
  (pg_temp.id('5614'), pg_temp.id('56002'), 'pay_at_pickup', 'pending', 9900, null, null);
set local session_replication_role = origin;

-- 1. The table and the permission
select ok((select relrowsecurity from pg_class where oid = 'public.bank_deposits'::regclass), 'RLS is on');
select ok(not has_table_privilege('authenticated', 'public.bank_deposits', 'select'), 'staff cannot read it directly');
select ok(not has_table_privilege('authenticated', 'public.bank_deposits', 'insert'), 'nor write it');
select is((select (admin_only, requires_mfa) from public.permissions where key = 'finance.manage'), (true, true),
          'finance.manage is the admin''s, with the authenticator code');
select is((select array_agg(r.key) from public.role_permissions rp join public.roles r on r.id = rp.role_id
           where rp.permission_key = 'finance.manage'), array['platform_admin'], 'only the admin role holds it');

-- 2. Who may look
select pg_temp.as_user('mgr');
select throws_like($$ select api.finance_payouts('{}') $$, '%MAKOLA_FORBIDDEN%', 'a location manager sees no finance');
select throws_like(format('select api.record_deposit(%L)', jsonb_build_object(
  'location_id', pg_temp.id('56'), 'method', 'cash', 'covers_from', pg_temp.day(3), 'covers_to', pg_temp.day(3),
  'deposited_on', pg_temp.day(0), 'amount_cents', 100)), '%MAKOLA_FORBIDDEN%', 'nor records a deposit');
select pg_temp.as_user('boss', 'aal1');
select throws_like($$ select api.finance_payouts('{}') $$, '%MAKOLA_FORBIDDEN%',
                   'the admin without the authenticator code sees none either');
select pg_temp.as_user('boss');

-- 3. What waits to go to the bank
create function pg_temp.payouts(p jsonb default '{}') returns jsonb language sql as $$
  select api.finance_payouts(jsonb_build_object('location_id', pg_temp.id('56')) || p);
$$;
create function pg_temp.waiting(p_method text) returns bigint language sql as $$
  select (m ->> 'waiting_cents')::bigint from jsonb_array_elements(pg_temp.payouts() -> 'methods') m
  where m ->> 'method' = p_method;
$$;
select is(pg_temp.payouts() -> 'location' ->> 'name', 'Test 56', 'the page is about the location asked for');
select is((select array_agg(m ->> 'method') from jsonb_array_elements(pg_temp.payouts() -> 'methods') m),
          array['cash', 'check'], 'only the ways the till took money, in the till''s order');
select is(pg_temp.waiting('cash'), 17500::bigint, 'cash waiting: everything taken, a pending payment left out');
select is(pg_temp.waiting('check'), 4000::bigint, 'checks waiting');
select is((select m ->> 'waiting_from' from jsonb_array_elements(pg_temp.payouts() -> 'methods') m
           where m ->> 'method' = 'cash'), pg_temp.day(3)::text, 'from the first day not deposited');

-- 4. The panel's suggestion
select is(api.deposit_preview(jsonb_build_object('location_id', pg_temp.id('56'), 'method', 'cash'))
            - 'today' - 'clash',
          jsonb_build_object('covers_from', pg_temp.day(3), 'covers_to', pg_temp.day(1), 'expected_cents', 17500),
          'it suggests the days not deposited, up to yesterday, and what was taken on them');
select is((api.deposit_preview(jsonb_build_object('location_id', pg_temp.id('56'), 'method', 'cash',
            'covers_from', pg_temp.day(2), 'covers_to', pg_temp.day(2))) ->> 'expected_cents')::bigint,
          5000::bigint, 'and the takings of the days chosen');

-- 5. Recording: what is refused
create function pg_temp.deposit(p jsonb) returns jsonb language sql as $$
  select api.record_deposit(jsonb_build_object('location_id', pg_temp.id('56'), 'method', 'cash',
    'covers_from', pg_temp.day(3), 'covers_to', pg_temp.day(2), 'deposited_on', pg_temp.day(1),
    'amount_cents', 14800) || p);
$$;
select throws_like($$ select pg_temp.deposit('{"method": "card_online"}') $$, '%method:%',
                   'online card payments are not deposited by hand');
select throws_like(format('select pg_temp.deposit(%L)', jsonb_build_object('covers_to', pg_temp.day(-1))),
                   '%covers_to: it cannot cover days still to come%', 'no days still to come');
select throws_like(format('select pg_temp.deposit(%L)', jsonb_build_object('covers_to', pg_temp.day(4))),
                   '%covers_to: the last day comes after the first%', 'the last day after the first');
select throws_like(format('select pg_temp.deposit(%L)', jsonb_build_object('deposited_on', pg_temp.day(4))),
                   '%deposited_on:%', 'not deposited before the days it covers');
select throws_like($$ select pg_temp.deposit('{"amount_cents": 0}') $$, '%amount_cents:%', 'an amount');
select throws_like($$ select pg_temp.deposit('{"total": 1}') $$, '%MAKOLA_INVALID_INPUT%', 'no unknown keys');

-- 6. Recording
select lives_ok($$ select pg_temp.deposit('{"reference": "Slip 104"}') $$, 'the admin records a deposit');
select is((select (method, covers_from, covers_to, amount_cents, reference, recorded_by)::text
           from public.bank_deposits where location_id = pg_temp.id('56')),
          ('cash', pg_temp.day(3), pg_temp.day(2), 14800, 'Slip 104',
           (select staff_id from t_users where name = 'boss'))::text, 'with who recorded it');
select is((pg_temp.payouts() -> 'deposits' -> 0 ->> 'expected_cents')::bigint, 15000::bigint,
          'set against the $150 taken on its days, so $2 short shows');
select is(pg_temp.waiting('cash'), 2500::bigint, 'only yesterday''s cash still waits');
select is(pg_temp.waiting('check'), 4000::bigint, 'and the checks are untouched');
select is((select count(*) from public.audit_logs where action = 'finance.deposit_recorded'
             and entity_id = (select id from public.bank_deposits where location_id = pg_temp.id('56'))),
          1::bigint, 'the audit log has it');

-- 7. No day counted twice
select throws_like(format('select pg_temp.deposit(%L)', jsonb_build_object(
  'covers_from', pg_temp.day(2), 'covers_to', pg_temp.day(1))), '%MAKOLA_CONFLICT: covers_from:%',
  'a deposit over days already deposited is refused');
select ok((api.deposit_preview(jsonb_build_object('location_id', pg_temp.id('56'), 'method', 'cash',
            'covers_from', pg_temp.day(2), 'covers_to', pg_temp.day(1))) -> 'clash') is not null,
          'the panel names the deposit in the way');
select lives_ok(format('select pg_temp.deposit(%L)', jsonb_build_object(
  'method', 'check', 'covers_from', pg_temp.day(3), 'covers_to', pg_temp.day(1), 'amount_cents', 4000)),
  'the same days of another way of paying are another deposit');
select is(pg_temp.waiting('check'), 0::bigint, 'nothing waits in checks now');
select throws_like(format($$ insert into public.bank_deposits (location_id, method, covers_from, covers_to,
                            deposited_on, amount_cents, recorded_by)
                          values (%L, 'cash', %L, %L, %L, 1, %L) $$,
                          pg_temp.id('56'), pg_temp.day(2), pg_temp.day(2), pg_temp.day(1),
                          (select staff_id from t_users where name = 'boss')),
                   '%bank_deposits_no_overlap%', 'the table itself refuses overlapping days');

-- 8. A refund paid back in cash comes off the takings of its day
set local session_replication_role = replica;
insert into public.refunds (payment_id, order_id, kind, status, amount_cents, requested_by_staff_id, settled_at)
values (pg_temp.id('5611'), pg_temp.id('56002'), 'staff', 'succeeded', 200,
        (select staff_id from t_users where name = 'boss'), pg_temp.at(2));
set local session_replication_role = origin;
select is((pg_temp.payouts('{"method": "cash"}') -> 'deposits' -> 0 ->> 'expected_cents')::bigint, 14800::bigint,
          'the deposit now matches what was kept');
select is((pg_temp.payouts('{"method": "check"}') ->> 'total')::integer, 1, 'the list filters by way of paying');

-- 9. Voiding
create function pg_temp.cash_deposit() returns uuid language sql security definer stable as $$
  select id from public.bank_deposits where location_id = pg_temp.id('56') and method = 'cash' and voided_at is null;
$$;
select throws_like(format('select api.void_deposit(%L)', jsonb_build_object('id', pg_temp.cash_deposit())),
                   '%reason:%', 'a void needs a reason');
select pg_temp.as_user('mgr');
select throws_like(format('select api.void_deposit(%L)', jsonb_build_object('id', pg_temp.cash_deposit(),
                   'reason', 'Wrong slip')), '%MAKOLA_FORBIDDEN%', 'only the admin voids');
select pg_temp.as_user('boss');
select lives_ok(format('select api.void_deposit(%L)', jsonb_build_object('id', pg_temp.cash_deposit(),
                'reason', 'Wrong slip')), 'the admin voids it with a reason');
select is(pg_temp.waiting('cash'), 17300::bigint, 'its days wait again, less the refund');
select lives_ok($$ select pg_temp.deposit('{"amount_cents": 14800}') $$, 'and can be deposited again');
select throws_like(format('select api.void_deposit(%L)', jsonb_build_object(
                     'id', (select id from public.bank_deposits where void_reason = 'Wrong slip'), 'reason', 'Again')),
                   '%MAKOLA_STALE%', 'a voided deposit cannot be voided twice');
reset role;
select throws_like($$ delete from public.bank_deposits $$, '%', 'deposits are never deleted');

select * from finish();
rollback;
