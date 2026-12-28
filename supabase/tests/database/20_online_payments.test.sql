-- Online card payments (0044; roadmap M3.6; ADR-074; FR-C-21): Pay now holds the
-- order until paid, one event function applies each event once and checks it
-- against the order, out-of-order events, expiry through the payments job, late
-- payments refunded through a queue that retries, refunds as a ledger (several
-- made at Stripe, then a staff refund of the rest), chargebacks, and the switch.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(81);

update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';
-- No Vault secrets for the payments job unless a test adds them.
delete from vault.secrets where name like 'payments_sweep_%';

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- The Kitchen outlet: open around the clock, online, pickup, no auto-accept, card on.
delete from public.division_location_special_hours where division_location_id = pg_temp.id('a0c1');
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '00:00', '24:00' from generate_series(0, 6) d;
update public.division_locations
set online_ordering_enabled = true, pickup_enabled = true, auto_accept_online = false, ordering_paused_until = null,
    card_payments_enabled = true, card_payment_minutes = 30
where id = pg_temp.id('a0c1');

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_staff(p_name text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@test.invalid',
          '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status, contact_email)
  values (v_auth, 's20-' || p_name, initcap(p_name), 'active', p_name || '@staff.test.invalid') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.assign(p_name text, p_role text) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select u.staff_id, r.id, pg_temp.id('d1'), pg_temp.id('1')
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
-- A staff session; p_totp_ago: seconds since an authenticator code was verified (null: none).
create function pg_temp.as_user(p_name text, p_aal text default 'aal1', p_totp_ago integer default null)
returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'amr', case when p_totp_ago is null then '[{"method":"password","timestamp":1}]'::jsonb
                       else jsonb_build_array(jsonb_build_object(
                              'method', 'totp', 'timestamp', extract(epoch from now())::bigint - p_totp_ago)) end,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.as_server() returns void language sql as $$
  select set_config('request.jwt.claims', '', true), set_config('request.headers', '{}', true);
$$;
select pg_temp.add_staff('kstaff');
select pg_temp.add_staff('kmgr');
select pg_temp.assign('kstaff', 'division_staff');
select pg_temp.assign('kmgr', 'division_manager');
insert into public.kitchen_alert_recipients (division_location_id, staff_member_id)
select pg_temp.id('a0c1'), staff_id from t_users where name = 'kmgr';

-- Orders, placed by a guest on the Kitchen site.
create function pg_temp.place(p_payment text) returns jsonb language sql volatile as $$
  select api.place_order(jsonb_build_object(
    'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'),
    'customer', '{"name":"Ama Guest","email":"ama@test.invalid","phone":"+17135550100"}'::jsonb,
    'idempotency_key', gen_random_uuid(),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup')),
    'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0002'),
                                                  'variant_id', pg_temp.id('c0021'), 'quantity', 2)))
    || case when p_payment is null then '{}'::jsonb else jsonb_build_object('payment', p_payment) end);
$$;
create temp table t_orders (name text primary key, order_id uuid not null);
create function pg_temp.o(p_name text) returns uuid language sql as $$ select order_id from t_orders where name = p_name; $$;
create function pg_temp.pay(p_name text) returns public.payments language sql as $$
  select * from public.payments where order_id = pg_temp.o(p_name) order by created_at desc limit 1;
$$;
create function pg_temp.grp(p_name text) returns public.fulfillment_groups language sql as $$
  select * from public.fulfillment_groups where order_id = pg_temp.o(p_name);
$$;
create function pg_temp.total(p_name text) returns bigint language sql as $$
  select total_cents from public.orders where id = pg_temp.o(p_name);
$$;
-- A translated Stripe event (stripe-events.ts) about an order's PaymentIntent.
create function pg_temp.ev(p_id text, p_name text, p_object text, p_extra jsonb) returns jsonb language sql volatile as $$
  select api.apply_payment_event(jsonb_build_object(
    'id', p_id, 'type', p_object || '.event', 'object', p_object, 'livemode', false, 'currency', 'usd',
    'intent_id', 'pi_test' || p_name || '00000', 'amount', pg_temp.total(p_name),
    'payment_id', (pg_temp.pay(p_name)).id, 'order_id', pg_temp.o(p_name)) || p_extra);
$$;
create function pg_temp.at(p_minutes integer) returns text language sql as $$
  select to_char((now() + make_interval(mins => p_minutes)) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
$$;
create function pg_temp.attach(p_name text) returns jsonb language sql volatile as $$
  select api.attach_payment_intent((pg_temp.pay(p_name)).id, 'pi_test' || p_name || '00000', false,
                                   pg_temp.total(p_name), 'usd');
$$;
-- Payments cannot change expires_at; the test moves time instead.
create function pg_temp.expire(p_name text, p_minutes integer default 1) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.payments set expires_at = now() - make_interval(mins => p_minutes) where id = (pg_temp.pay(p_name)).id;
  set local session_replication_role = origin;
  update private.card_payment_checks set next_check_at = now() - make_interval(mins => p_minutes)
  where payment_id = (pg_temp.pay(p_name)).id;
end $$;

-- ---------------------------------------------------------------------------
-- Pay at pickup is unchanged; Pay now holds the order
-- ---------------------------------------------------------------------------
insert into t_orders values ('pickup', (pg_temp.place(null) ->> 'order_id')::uuid);
select is((pg_temp.pay('pickup')).method, 'pay_at_pickup'::public.payment_method, 'pay at pickup stays the default');
select is((pg_temp.grp('pickup')).status, 'pending'::public.fulfillment_status, 'a pay-at-pickup order reaches the Kitchen');

insert into t_orders values ('a', (pg_temp.place('card') ->> 'order_id')::uuid);
select is((select status from public.orders where id = pg_temp.o('a')), 'awaiting_payment'::public.order_status,
          'Pay now: the order awaits payment');
select is((pg_temp.grp('a')).hold_reason, 'awaiting_payment'::public.hold_reason, 'its group is held for payment');
select ok((pg_temp.pay('a')).method = 'card_online' and (pg_temp.pay('a')).status = 'pending'
          and (pg_temp.pay('a')).amount_cents = pg_temp.total('a')
          and (pg_temp.pay('a')).expires_at between now() + interval '29 minutes' and now() + interval '31 minutes',
          'a pending card payment for the database total, due in 30 minutes');
select is((select count(*)::int from public.notification_outbox where order_id = pg_temp.o('a')), 0,
          'no confirmation email before payment');

select pg_temp.as_user('kstaff');
select ok(not coalesce(api.division_orders(jsonb_build_object('division_location_id', pg_temp.id('a0c1')))
                       @> jsonb_build_array(jsonb_build_object('id', (pg_temp.grp('a')).id)), false),
          'the Orders board does not show an unpaid Pay now order');
select pg_temp.as_server();
select ok(not private.kds_board(pg_temp.id('a0c1'), null, null) -> 'groups'
              @> jsonb_build_array(jsonb_build_object('id', (pg_temp.grp('a')).id)),
          'nor do the kitchen screens');
select is(api.card_payments_offered('kitchen') ->> 'enabled', 'true', 'checkout sees that the Kitchen takes cards');
select ok(private.customer_order_view(pg_temp.o('a')) -> 'payment' ? 'expires_at', 'the customer sees the time to pay');

update public.division_locations set card_payments_enabled = false where id = pg_temp.id('a0c1');
select throws_ok($$ select pg_temp.place('card') $$, 'P0001', 'MAKOLA_FORBIDDEN: card payment is not available here',
                 'Pay now is refused where card payment is off');
update public.division_locations set card_payments_enabled = true where id = pg_temp.id('a0c1');
select throws_ok($$ select api.place_order(jsonb_build_object('channel', 'online', 'payment', 'cash')) $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: payment is pay_at_pickup or card', 'only two payment choices');

-- ---------------------------------------------------------------------------
-- The PaymentIntent, checked against the payment
-- ---------------------------------------------------------------------------
select throws_ok(format($$ select api.attach_payment_intent(%L, 'pi_testa00000', false, 1, 'usd') $$, (pg_temp.pay('a')).id),
                 'P0001', 'MAKOLA_INVALID_INPUT: the PaymentIntent amount or currency differs from the order',
                 'an intent for another amount is refused');
select is(pg_temp.attach('a') ->> 'intent_id', 'pi_testa00000', 'the intent is recorded');
select lives_ok($$ select pg_temp.attach('a') $$, 'recording the same intent again is harmless');
select throws_ok(format($$ select api.attach_payment_intent(%L, 'pi_testother000', false, %s, 'usd') $$,
                        (pg_temp.pay('a')).id, pg_temp.total('a')),
                 'P0001', 'MAKOLA_IDEMPOTENCY_CONFLICT: this payment already has another PaymentIntent',
                 'a second intent for the same payment is refused');

-- ---------------------------------------------------------------------------
-- Events: checked, ordered, applied once
-- ---------------------------------------------------------------------------
select is(pg_temp.ev('evt_amt', 'a', 'payment_intent', jsonb_build_object('status', 'succeeded', 'amount', 1,
                                                                          'amount_received', 1)) ->> 'outcome',
          'rejected', 'an amount mismatch is rejected');
select is(pg_temp.ev('evt_cur', 'a', 'payment_intent', '{"status":"succeeded","currency":"eur"}') ->> 'outcome',
          'rejected', 'a currency mismatch is rejected');
select is(pg_temp.ev('evt_live', 'a', 'payment_intent', '{"status":"succeeded","livemode":true}') ->> 'outcome',
          'rejected', 'a live event for a test payment is rejected');
select is((pg_temp.pay('a')).status, 'pending'::public.payment_status, 'rejected events change nothing');

select is(pg_temp.ev('evt_proc', 'a', 'payment_intent',
                     jsonb_build_object('status', 'processing', 'created', pg_temp.at(1))) ->> 'outcome',
          'applied', 'processing is recorded');
select is(pg_temp.ev('evt_fail_old', 'a', 'payment_intent',
                     jsonb_build_object('status', 'requires_payment_method', 'created', pg_temp.at(0),
                                        'failure_message', 'Your card was declined.')) ->> 'detail',
          'stale', 'an older "failed" does not replace processing');
select is((pg_temp.pay('a')).provider_state, 'processing', 'still processing');

select is(pg_temp.ev('evt_paid', 'a', 'payment_intent',
                     jsonb_build_object('status', 'succeeded', 'amount_received', pg_temp.total('a'),
                                        'created', pg_temp.at(2), 'card_brand', 'visa', 'card_last4', '4242'))
          ->> 'outcome', 'applied', 'success is applied');
select ok((pg_temp.pay('a')).status = 'succeeded' and (pg_temp.pay('a')).card_last4 = '4242',
          'the payment succeeded, with brand and last 4');
select is((select payment_status from public.orders where id = pg_temp.o('a')), 'paid'::public.order_payment_status,
          'the order is paid');
select is((pg_temp.grp('a')).status, 'pending'::public.fulfillment_status, 'the hold is released to the Kitchen');
select is((select count(*)::int from public.notification_outbox
           where order_id = pg_temp.o('a') and kind = 'order_confirmation'), 1, 'the confirmation is sent once paid');
select pg_temp.as_user('kstaff');
select ok(api.division_orders(jsonb_build_object('division_location_id', pg_temp.id('a0c1')))
            @> jsonb_build_array(jsonb_build_object('id', (pg_temp.grp('a')).id)),
          'the paid order is on the Orders board');
select pg_temp.as_server();
select ok(private.kds_board(pg_temp.id('a0c1'), null, null) -> 'groups'
            @> jsonb_build_array(jsonb_build_object('id', (pg_temp.grp('a')).id)), 'and on the kitchen screens');

create temp table t_before as
  select (select count(*) from public.payment_events) as events, (select count(*) from public.order_events) as order_events,
         (select version from public.fulfillment_groups where id = (pg_temp.grp('a')).id) as version;
select is(pg_temp.ev('evt_paid', 'a', 'payment_intent',
                     jsonb_build_object('status', 'succeeded', 'amount_received', pg_temp.total('a'))) ->> 'outcome',
          'duplicate', 'replaying the webhook is recognised');
select ok((select events from t_before) = (select count(*) from public.payment_events)
          and (select order_events from t_before) = (select count(*) from public.order_events)
          and (select version from t_before) = (pg_temp.grp('a')).version,
          'a replay changes nothing');
select is(pg_temp.ev('evt_fail_late', 'a', 'payment_intent',
                     jsonb_build_object('status', 'requires_payment_method', 'created', pg_temp.at(5))) ->> 'outcome',
          'ignored', 'nothing replaces succeeded');
select is(pg_temp.ev('evt_other', 'a', 'other', '{}') ->> 'outcome', 'ignored', 'unknown event types are recorded and ignored');

-- ---------------------------------------------------------------------------
-- Expiry (defect B): scheduled, Stripe first
-- ---------------------------------------------------------------------------
select is((select schedule from cron.job where jobname = 'payments_sweep'), '* * * * *',
          'the payments job is scheduled every minute');

insert into t_orders values ('b', (pg_temp.place('card') ->> 'order_id')::uuid);
select pg_temp.attach('b');
insert into t_orders values ('c', (pg_temp.place('card') ->> 'order_id')::uuid);
select ok(not private.payment_work_due(), 'nothing is due while there is time to pay');
select pg_temp.expire('b');
select pg_temp.expire('c');
select ok(private.payment_work_due(), 'an abandoned payment makes work due');
select ok(not private.payment_work_late(), 'due for a minute: the job may still come');
select pg_temp.expire('c', 6);
select ok(private.payment_work_late(), 'due for six minutes: the job has stopped (0130)');
select pg_temp.expire('c');

create temp table t_work as select api.claim_payment_work(20) as w;
select ok((select w -> 'payments' @> jsonb_build_array(jsonb_build_object('payment_id', (pg_temp.pay('b')).id,
                                                                           'intent_id', 'pi_testb00000'))
           from t_work), 'the job is handed the expired payment and its intent, to ask Stripe');
select ok((select w -> 'payments' @> jsonb_build_array(jsonb_build_object('payment_id', (pg_temp.pay('c')).id))
           from t_work), 'and the one that never reached Stripe');
select is(jsonb_array_length(api.claim_payment_work(20) -> 'payments'), 0, 'claimed work is leased, not handed out twice');

-- Stripe said it was never paid; the job cancelled it there and reports back.
select is(pg_temp.ev('sync:pi_testb00000:canceled', 'b', 'payment_intent', '{"status":"canceled"}') ->> 'outcome',
          'applied', 'the cancelled intent is applied');
select ok((pg_temp.grp('b')).status = 'cancelled' and (pg_temp.grp('b')).cancel_reason = 'Payment not completed'
          and (pg_temp.pay('b')).status = 'cancelled',
          'an abandoned payment expires: the order is cancelled, nothing owed');
select is(api.expire_card_payment((pg_temp.pay('c')).id) ->> 'expired', 'true', 'no intent: expired directly');
select is((pg_temp.grp('c')).status, 'cancelled'::public.fulfillment_status, 'that order is cancelled too');
select is(api.expire_card_payment((pg_temp.pay('a')).id) ->> 'expired', 'false', 'a paid order never expires');

-- ---------------------------------------------------------------------------
-- A late payment is refunded through the queue (defect A)
-- ---------------------------------------------------------------------------
insert into t_orders values ('d', (pg_temp.place('card') ->> 'order_id')::uuid);
select pg_temp.attach('d');
select private.customer_cancel(pg_temp.o('d'));
select ok((select w -> 'payments' @> jsonb_build_array(jsonb_build_object('payment_id', (pg_temp.pay('d')).id))
           from (select api.claim_payment_work(20) as w) x),
          'a cancelled order''s open intent is handed to the job, to cancel at Stripe');
select is(pg_temp.ev('evt_late', 'd', 'payment_intent',
                     jsonb_build_object('status', 'succeeded', 'amount_received', pg_temp.total('d'))) ->> 'outcome',
          'refund_required', 'a late success after cancellation needs a refund');
select ok((select r.kind = 'late_payment' and r.status = 'requested' and r.amount_cents = pg_temp.total('d')
           from public.refunds r where r.order_id = pg_temp.o('d')), 'a full refund is queued with the event');
select is((pg_temp.grp('d')).status, 'cancelled'::public.fulfillment_status, 'the order stays cancelled');

create temp table t_refund as
  select r.id, r.idempotency_key from public.refunds r where r.order_id = pg_temp.o('d');
select ok((select w -> 'refunds' @> jsonb_build_array(jsonb_build_object(
             'refund_id', (select id from t_refund), 'idempotency_key', (select idempotency_key from t_refund)))
           from (select api.claim_payment_work(20) as w) x), 'the job sends the refund with its idempotency key');
select is(api.record_refund_attempt((select id from t_refund), '{"ok":false,"error":"Stripe timed out"}') ->> 'status',
          'requested', 'a failed refund call leaves the refund queued');
select ok((select next_attempt_at > now() and last_error = 'Stripe timed out' from private.refund_attempts
           where refund_id = (select id from t_refund)), 'with a retry time and the error');
update private.refund_attempts set next_attempt_at = now() - interval '1 second' where refund_id = (select id from t_refund);
select ok((select w -> 'refunds' @> jsonb_build_array(jsonb_build_object(
             'refund_id', (select id from t_refund), 'idempotency_key', (select idempotency_key from t_refund),
             'attempts', 1))
           from (select api.claim_payment_work(20) as w) x), 'it is retried later with the same idempotency key');
select is(api.record_refund_attempt((select id from t_refund),
                                    jsonb_build_object('ok', true, 'status', 'succeeded', 'provider_reference', 're_testd0',
                                                       'amount', pg_temp.total('d'))) ->> 'status',
          'succeeded', 'until Stripe confirms it');
select is((select payment_status from public.orders where id = pg_temp.o('d')), 'refunded'::public.order_payment_status,
          'the late payment is refunded');

-- ---------------------------------------------------------------------------
-- Refunds as a ledger (defect C): several made at Stripe, then the rest by staff
-- ---------------------------------------------------------------------------
select is(pg_temp.ev('evt_re1', 'a', 'refund', '{"refund_id":"re_test1","refund_amount":100,"refund_status":"succeeded"}')
          ->> 'outcome', 'applied', 'a partial refund made at Stripe is recorded');
select is(pg_temp.ev('evt_re2', 'a', 'refund', '{"refund_id":"re_test2","refund_amount":50,"refund_status":"pending"}')
          ->> 'outcome', 'applied', 'a second one too');
select is(pg_temp.ev('evt_re2b', 'a', 'refund', '{"refund_id":"re_test2","refund_amount":50,"refund_status":"succeeded"}')
          ->> 'outcome', 'applied', 'its update is applied to the same refund');
select is((select count(*)::int from public.refunds where order_id = pg_temp.o('a')), 2, 'two refunds, no duplicates');
select is((select payment_status from public.orders where id = pg_temp.o('a')),
          'partially_refunded'::public.order_payment_status, 'the order is partially refunded');
select is(pg_temp.ev('evt_re_big', 'a', 'refund',
                     jsonb_build_object('refund_id', 're_testbig', 'refund_amount', pg_temp.total('a'),
                                        'refund_status', 'succeeded')) ->> 'outcome',
          'rejected', 'refunds never exceed the payment');

select pg_temp.as_user('kstaff', 'aal2', 10);
select throws_ok(format($$ select api.request_refund(%L, 'Customer asked') $$, pg_temp.o('a')), 'P0001',
                 'MAKOLA_FORBIDDEN: refunds need payments.refund for this order', 'Kitchen staff cannot refund');
select pg_temp.as_user('kmgr', 'aal2', null);
select throws_ok(format($$ select api.request_refund(%L, 'Customer asked') $$, pg_temp.o('a')), 'P0001',
                 'MAKOLA_STEP_UP_REQUIRED: enter a code from your authenticator app',
                 'a refund needs an authenticator code just now');
select pg_temp.as_user('kmgr', 'aal2', 600);
select throws_ok(format($$ select api.request_refund(%L, 'Customer asked') $$, pg_temp.o('a')), 'P0001',
                 'MAKOLA_STEP_UP_REQUIRED: enter a code from your authenticator app', 'a code from ten minutes ago is too old');
select pg_temp.as_user('kmgr', 'aal2', 30);
select throws_ok(format($$ select api.request_refund(%L, ' ') $$, pg_temp.o('a')), 'P0001',
                 'MAKOLA_INVALID_INPUT: give a reason (3–300 characters)', 'a reason is required');
select is((api.request_refund(pg_temp.o('a'), 'Order was wrong') ->> 'amount_cents')::bigint, pg_temp.total('a') - 150,
          'a staff refund covers what remains');
select throws_ok(format($$ select api.request_refund(%L, 'Again') $$, pg_temp.o('a')), 'P0001',
                 'MAKOLA_TRANSITION_NOT_ALLOWED: this payment is already refunded', 'nothing is left to refund');
select ok((select count(*) = 1 from public.audit_logs where action = 'payment.refund_requested' and occurred_at >= now()),
          'the refund request is audited');
select ok((select (j ->> 'refundable_cents')::int = 0 and jsonb_array_length(j -> 'refunds') = 3
           from (select api.order_payments(pg_temp.o('a')) as j) x),
          'the order page shows three refunds and nothing more to refund');
select pg_temp.as_server();
select is((select status from public.refunds where order_id = pg_temp.o('a') and kind = 'staff'),
          'requested'::public.refund_status, 'the staff refund waits for Stripe');

-- ---------------------------------------------------------------------------
-- Chargebacks
-- ---------------------------------------------------------------------------
select is(pg_temp.ev('evt_dp1', 'a', 'dispute', '{"dispute_id":"dp_test1","dispute_status":"needs_response","dispute_reason":"fraudulent"}')
          ->> 'outcome', 'applied', 'a chargeback is recorded');
select is((select count(*)::int from public.notification_outbox where kind = 'payment_dispute' and order_id = pg_temp.o('a')),
          1, 'the Kitchen''s alert list is emailed');
select pg_temp.as_user('kmgr', 'aal2');
select ok(api.payments_attention(pg_temp.id('a0c1')) -> 'items'
            @> jsonb_build_array(jsonb_build_object('kind', 'dispute', 'order_id', pg_temp.o('a'))),
          'and staff see it on Orders');
select pg_temp.as_server();

-- ---------------------------------------------------------------------------
-- The switch needs the payments job
-- ---------------------------------------------------------------------------
update public.division_locations set card_payments_enabled = false where id = pg_temp.id('a0c1');
select pg_temp.as_user('kmgr', 'aal2');
select throws_ok(format($$ select api.save_card_payments(%L, true, 30) $$, pg_temp.id('a0c1')), 'P0001',
                 'MAKOLA_NOT_CONFIGURED: the payments job is not set up, so unpaid orders could not expire',
                 'card payment cannot be turned on without the payments job');
select pg_temp.as_server();
select vault.create_secret('http://host.docker.internal:3000/api/payments/sweep', 'payments_sweep_url');
select vault.create_secret('test-secret', 'payments_sweep_secret');
select pg_temp.as_user('kmgr', 'aal2');
select is(api.save_card_payments(pg_temp.id('a0c1'), true, 20) ->> 'card_payment_minutes', '20',
          'with it, a manager turns card payment on');
select is((select count(*)::int from public.audit_logs where action = 'outlet.card_payments_saved' and occurred_at >= now()),
          1, 'audited');
select is(api.payments_attention(pg_temp.id('a0c1')) ->> 'job_stalled', 'false', 'nothing waits for the job');
update private.payments_sweep_state set last_run_at = now() - interval '1 day';
select is(api.payments_attention(pg_temp.id('a0c1')) ->> 'job_stalled', 'false', 'nor does a quiet day raise an alarm (0130)');
select pg_temp.as_server();
insert into t_orders values ('e', (pg_temp.place('card') ->> 'order_id')::uuid);
select pg_temp.expire('e');
create temp table t_queue as select count(*) as n from net.http_request_queue;
select private.kick_payments_sweep();
select is((select count(*) from net.http_request_queue) - (select n from t_queue), 1::bigint,
          'with work due, the job calls the web server');

select * from finish();
rollback;
