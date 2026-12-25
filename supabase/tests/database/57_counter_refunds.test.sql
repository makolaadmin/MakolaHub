-- Finance → Refunds (0119, ADR-114): every refund in one list; counter refunds recorded by the
-- admin with the authenticator code, the same way the money came or as cash (EBT SNAP only to
-- the card), up to what the payment holds; counted in the takings and the order's status but
-- never due again; a refund Stripe refused given back at the counter; one not answered tried
-- again.
begin;
create extension if not exists pgtap with schema extensions;
select plan(46);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

insert into public.locations (id, code, name, address_line1, city, region, postal_code, timezone, order_prefix)
values (pg_temp.id('57'), 't57', 'Test 57', '1 Test St', 'Houston', 'TX', '77001', 'America/Chicago', 'TG');

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't57-' || p_name || '@test.invalid', '{"account_type":"staff"}'::jsonb, now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't57-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
-- p_totp: whether a code from the authenticator app was entered just now.
create function pg_temp.as_user(p_name text, p_aal text default 'aal2', p_totp boolean default true)
returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'amr', case when p_totp then jsonb_build_array(jsonb_build_object(
                    'method', 'totp', 'timestamp', extract(epoch from now())::bigint))
                  else '[{"method":"password","timestamp":1}]'::jsonb end,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
select pg_temp.add_user(n) from unnest(array['boss', 'mgr']) n;
insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
select u.staff_id, r.id, null, null from t_users u, public.roles r where u.name = 'boss' and r.key = 'platform_admin';
insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
select u.staff_id, r.id, null, pg_temp.id('57') from t_users u, public.roles r
where u.name = 'mgr' and r.key = 'location_manager';

-- Four till orders, paid the day before yesterday; and one paid online by card.
create function pg_temp.day(p_ago integer) returns date language sql stable as $$
  select (now() at time zone 'America/Chicago')::date - p_ago;
$$;
set local session_replication_role = replica;
insert into public.orders (id, order_ref, location_id, business_date, daily_number, display_number, public_token_hash,
                           channel, origin_app, status, payment_status, subtotal_cents, total_cents, placed_at,
                           assisted_by_staff_id)
select pg_temp.id('5700' || n), 'TG-000000-' || n, pg_temp.id('57'), pg_temp.day(2), n, n::text,
       extensions.gen_random_bytes(32), 'pos', 'pos', 'completed', 'paid', 5000, 5000, now() - interval '2 days',
       (select staff_id from t_users where name = 'boss')
from generate_series(1, 5) n;
insert into public.payments (id, order_id, method, status, amount_cents, collected_by_staff_id, succeeded_at)
select v.id, v.order_id, v.method::public.payment_method, 'succeeded', v.amount, (select staff_id from t_users where name = 'boss'),
       now() - interval '2 days'
from (values (pg_temp.id('5710'), pg_temp.id('57001'), 'cash', 3000),
             (pg_temp.id('5711'), pg_temp.id('57001'), 'check', 2000),
             (pg_temp.id('5712'), pg_temp.id('57002'), 'card_present', 5000),
             (pg_temp.id('5713'), pg_temp.id('57003'), 'ebt_snap', 5000)) v(id, order_id, method, amount);
insert into public.payments (id, order_id, method, status, amount_cents, provider, provider_reference, expires_at, succeeded_at)
values (pg_temp.id('5714'), pg_temp.id('57004'), 'card_online', 'succeeded', 5000, 'stripe', 'pi_t57_a', now(), now() - interval '2 days'),
       (pg_temp.id('5715'), pg_temp.id('57005'), 'card_online', 'succeeded', 5000, 'stripe', 'pi_t57_b', now(), now() - interval '2 days');
-- A refund Stripe refused for good, and one it has not answered after three tries.
insert into public.refunds (id, payment_id, order_id, kind, status, amount_cents, reason, failure_message, sent_at)
values (pg_temp.id('5720'), pg_temp.id('5714'), pg_temp.id('57004'), 'order_change', 'failed', 1200,
        'Item out of stock', 'Card closed', now()),
       (pg_temp.id('5721'), pg_temp.id('5715'), pg_temp.id('57005'), 'order_change', 'requested', 800, 'Late', null, null);
insert into private.refund_attempts (refund_id, attempts, next_attempt_at, last_error)
values (pg_temp.id('5720'), 1, 'infinity', 'Card closed'),
       (pg_temp.id('5721'), 3, now() + interval '1 hour', 'Stripe could not be reached');
set local session_replication_role = origin;

create function pg_temp.cash_today() returns bigint language sql as $$
  select coalesce(sum(t.cents), 0)::bigint
  from private.daily_takings(pg_temp.id('57'), pg_temp.day(0), pg_temp.day(0)) t where t.method = 'cash';
$$;
create function pg_temp.refund(p jsonb) returns jsonb language sql as $$
  select api.record_counter_refund(jsonb_build_object('payment_id', pg_temp.id('5710'), 'method', 'cash',
    'amount_cents', 1000, 'reason', 'Cold food') || p);
$$;
create function pg_temp.page(p jsonb default '{}') returns jsonb language sql as $$
  select api.finance_refunds(jsonb_build_object('location_id', pg_temp.id('57')) || p);
$$;

-- 1. The table
select throws_like($$ insert into public.refunds (payment_id, order_id, kind, status, amount_cents, provider,
                        requested_by_staff_id, settled_at)
                      values ('00000000-0000-4000-8000-000000005710', '00000000-0000-4000-8000-000000057001', 'staff',
                              'succeeded', 100, 'counter', (select staff_id from t_users where name = 'boss'), now()) $$,
                   '%refunds_counter_method_check%', 'a counter refund says how the money went back');
select throws_like($$ insert into public.refunds (payment_id, order_id, kind, status, amount_cents, provider, method,
                        requested_by_staff_id)
                      values ('00000000-0000-4000-8000-000000005710', '00000000-0000-4000-8000-000000057001', 'staff',
                              'requested', 100, 'counter', 'cash', (select staff_id from t_users where name = 'boss')) $$,
                   '%refunds_counter_settled_check%', 'and is settled when it is recorded');
select throws_like($$ insert into public.refunds (payment_id, order_id, kind, status, amount_cents, provider, method,
                        settled_at)
                      values ('00000000-0000-4000-8000-000000005710', '00000000-0000-4000-8000-000000057001',
                              'order_change', 'succeeded', 100, 'counter', 'cash', now()) $$,
                   '%refunds_check1%', 'and names who recorded it, whatever its kind');

-- 2. Who may
select pg_temp.as_user('mgr');
select throws_like($$ select pg_temp.page() $$, '%MAKOLA_FORBIDDEN%', 'a location manager sees no refunds here');
select throws_like($$ select pg_temp.refund('{}') $$, '%MAKOLA_FORBIDDEN%', 'nor records one');
select pg_temp.as_user('boss', 'aal1');
select throws_like($$ select pg_temp.page() $$, '%MAKOLA_FORBIDDEN%', 'the admin needs the authenticator sign-in');
select pg_temp.as_user('boss', 'aal2', false);
select lives_ok($$ select pg_temp.page() $$, 'with it the admin sees the list');
select throws_like($$ select pg_temp.refund('{}') $$, '%MAKOLA_STEP_UP_REQUIRED: code:%',
                   'and a refund needs a code entered just now');
select pg_temp.as_user('boss');

-- 3. Finding the order
create function pg_temp.find(p_order text) returns jsonb language sql as $$
  select api.counter_refund_order(jsonb_build_object('location_id', pg_temp.id('57'), 'order', p_order));
$$;
select is(pg_temp.find(' tg-000000-1 ') ->> 'id', pg_temp.id('57001')::text, 'by its reference, in any case');
select is(pg_temp.find('#2') ->> 'id', pg_temp.id('57002')::text, 'or by its number');
select throws_like($$ select pg_temp.find('TG-999') $$, '%MAKOLA_NOT_FOUND: order:%', 'an unknown order');
select is((select array_agg((x ->> 'method') || ':' || (x ->> 'refundable_cents') order by x ->> 'method')
           from jsonb_array_elements(pg_temp.find('1') -> 'payments') x),
          array['cash:3000', 'check:2000'], 'its counter payments, with what each still holds');
select is((pg_temp.find('4') -> 'payments'), '[]'::jsonb, 'a card payment online is not a counter payment');
select is((pg_temp.find('4') ->> 'online_cents')::bigint, 5000::bigint, 'but is shown, to refund from the order');

-- 4. What is refused
select throws_like($$ select pg_temp.refund('{"payment_id": "00000000-0000-4000-8000-000000005714"}') $$,
                   '%MAKOLA_NOT_FOUND: payment:%', 'not against a card payment online');
select throws_like($$ select pg_temp.refund('{"method": "card_present"}') $$,
                   '%method: give it back the way it was paid, or as cash%', 'cash goes back as cash');
select lives_ok($$ select pg_temp.refund('{"payment_id": "00000000-0000-4000-8000-000000005711", "amount_cents": 500}') $$,
                'a check may be given back in cash');
select throws_like($$ select pg_temp.refund('{"payment_id": "00000000-0000-4000-8000-000000005713"}') $$,
                   '%method: EBT SNAP goes back to the card only%', 'EBT SNAP never in cash');
select throws_like($$ select pg_temp.refund('{"amount_cents": 3001}') $$, '%amount_cents: at most $30.00%',
                   'no more than the payment holds');
select throws_like($$ select pg_temp.refund('{"amount_cents": 0}') $$, '%amount_cents:%', 'an amount');
select throws_like($$ select pg_temp.refund('{"reason": " "}') $$, '%reason:%', 'a reason');
select throws_like($$ select pg_temp.refund('{"group_id": "00000000-0000-4000-8000-000000009999"}') $$,
                   '%group_id:%', 'a part of this order only');
select throws_like($$ select pg_temp.refund('{"total": 1}') $$, '%MAKOLA_INVALID_INPUT%', 'no unknown keys');

-- 5. Recording
select is(pg_temp.cash_today(), -500::bigint, 'the check given back in cash comes off today''s cash');
select lives_ok($$ select pg_temp.refund('{}') $$, 'the admin gives $10.00 back in cash');
select is((select (provider, method, kind, status, amount_cents, requested_by_staff_id)::text from public.refunds
           where payment_id = pg_temp.id('5710')),
          ('counter', 'cash', 'staff', 'succeeded', 1000, (select staff_id from t_users where name = 'boss'))::text,
          'a counter refund, settled, with who gave it');
select is(pg_temp.cash_today(), -1500::bigint, 'today''s cash takings are lower by it');
select is((select payment_status::text from public.orders where id = pg_temp.id('57001')), 'partially_refunded',
          'the order shows it');
select is(private.order_due_cents(pg_temp.id('57001')), 0::bigint, 'and owes nothing: a refund given is not due again');
select is((select count(*) from public.order_events where order_id = pg_temp.id('57001') and event_type = 'refund_recorded'),
          2::bigint, 'the order''s history has both');
select is((select count(*) from public.audit_logs where action = 'finance.refund_recorded' and location_id = pg_temp.id('57')),
          2::bigint, 'and the audit log');
select throws_like($$ select pg_temp.refund('{"amount_cents": 2001}') $$, '%at most $20.00%',
                   'what was given back is no longer there to give');
select lives_ok($$ select pg_temp.refund('{"payment_id": "00000000-0000-4000-8000-000000005713", "method": "ebt_snap", "amount_cents": 5000}') $$,
                'EBT SNAP goes back to the card, all of it');
select is((select payment_status::text from public.orders where id = pg_temp.id('57003')), 'refunded',
          'which refunds the order');

-- 6. The list
select is((pg_temp.page() -> 'overview') - 'month',
          jsonb_build_object('attention', 2, 'attention_cents', 2000, 'open', 0, 'open_cents', 0,
                             'online_month_cents', 0, 'counter_month_cents', 6500),
          'the refused and the unanswered need the admin; this month''s counter refunds');
select is((pg_temp.page('{"way": "counter"}') ->> 'total')::int, 3, 'filtered to the counter');
select is((select array_agg(x ->> 'state' order by x ->> 'id')
           from jsonb_array_elements(pg_temp.page('{"way": "online"}') -> 'refunds') x),
          array['attention', 'attention'], 'and to online, where both are stuck');

-- 7. A refund Stripe refused, given back at the counter
create function pg_temp.settle(p_method text) returns jsonb language sql as $$
  select api.settle_refund(jsonb_build_object('id', pg_temp.id('5720'), 'method', p_method));
$$;
select throws_like($$ select pg_temp.settle('card_present') $$, '%method: choose cash, direct pay or a check%',
                   'not on the card machine');
select lives_ok($$ select pg_temp.settle('cash') $$, 'the admin gives it back in cash');
select is((select (r.status, n.provider, n.method, n.kind, n.amount_cents, n.reason)::text
           from public.refunds r join public.refunds n on n.replaces_refund_id = r.id where r.id = pg_temp.id('5720')),
          ('canceled', 'counter', 'cash', 'order_change', 1200, 'Item out of stock')::text,
          'the refused one is cancelled, and the new one keeps its kind and reason');
select is(pg_temp.cash_today(), -2700::bigint, 'the cash handed back comes off the cash');
select throws_like($$ select pg_temp.settle('cash') $$, '%MAKOLA_TRANSITION_NOT_ALLOWED%', 'only once');
select throws_like(format('select api.settle_refund(%L)', jsonb_build_object('id', pg_temp.id('5721'), 'method', 'cash')),
                   '%only a refund Stripe refused%', 'a refund Stripe has not answered is not settled by hand');

-- 8. One not answered, tried again
select lives_ok(format('select api.retry_refund(%L)', jsonb_build_object('id', pg_temp.id('5721'))),
                'it is tried again');
select is((select (a.attempts, a.next_attempt_at <= now(), a.last_error is null)::text
           from private.refund_attempts a where a.refund_id = pg_temp.id('5721')), '(0,t,t)',
          'at once, from the first try');
select is((pg_temp.page() -> 'overview') - 'month',
          jsonb_build_object('attention', 0, 'attention_cents', 0, 'open', 1, 'open_cents', 800,
                             'online_month_cents', 0, 'counter_month_cents', 7700),
          'nothing needs the admin now');

select * from finish();
rollback;
