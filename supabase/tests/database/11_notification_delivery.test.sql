-- Notification delivery (0015; ADR-053): the notify-outbox Edge Function claims due
-- outbox rows, sends them, and reports back. Only service_role may do either.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(22);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- Rows left by earlier dev orders are out of the way.
update public.notification_outbox set status = 'withdrawn' where status in ('queued', 'sending');

-- The Kitchen outlet is open around the clock in these tests.
delete from public.division_location_special_hours where division_location_id = pg_temp.id('a0c1');
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '00:00', '24:00' from generate_series(0, 6) d;
update public.division_locations
set ordering_paused_until = null, online_ordering_enabled = true, pickup_enabled = true
where id = pg_temp.id('a0c1');

select (api.place_order(jsonb_build_object(
  'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'),
  'customer', jsonb_build_object('name', 'Ama Mensah', 'email', 'ama@test.invalid', 'phone', '+17135550100'),
  'idempotency_key', gen_random_uuid(),
  'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup')),
  'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0002'),
                                                'variant_id', pg_temp.id('c0021'), 'quantity', 2))))
  ->> 'order_id')::uuid as order_id \gset
select id as note_id from public.notification_outbox where order_id = :'order_id' and kind = 'order_confirmation' \gset
select id as group_id from public.fulfillment_groups where order_id = :'order_id' \gset

-- Access: browsers never claim or complete.
set local role anon;
select throws_ok($$ select api.claim_notifications() $$, '42501', null, 'anon cannot claim');
select throws_ok(format($$ select api.complete_notification(%L) $$, :'note_id'), '42501', null, 'anon cannot complete');
reset role;
set local role authenticated;
select throws_ok($$ select api.claim_notifications() $$, '42501', null, 'authenticated cannot claim');
reset role;

set local role service_role;
select throws_ok($$ select api.claim_notifications(0) $$, 'P0001', null, 'the limit is checked');

create temp table claimed as select api.claim_notifications(20) as rows;
select is((select jsonb_array_length(rows) from claimed), 1, 'the due confirmation is claimed');
select is((select rows -> 0 ->> 'kind' from claimed), 'order_confirmation', 'with its kind');
select is((select rows -> 0 ->> 'recipient' from claimed), 'ama@test.invalid', 'and recipient');
select ok((select rows -> 0 -> 'order' ->> 'display_number' from claimed) is not null, 'rendered with the order number');
select is((select rows -> 0 -> 'location' ->> 'timezone' from claimed), 'America/Chicago', 'and the location');
select is((select (rows -> 0 -> 'groups' -> 0 ->> 'collection_deadline_minutes')::int from claimed), 60,
          'and the collection deadline');
select is((select (rows -> 0 -> 'groups' -> 0 -> 'items' -> 0 ->> 'quantity')::numeric from claimed), 2::numeric, 'and its items');
select ok((select rows::text from claimed) not like '%token%', 'no tracking token is handed out');

select is((select status::text || '/' || attempts from public.notification_outbox where id = :'note_id'), 'sending/1',
          'a claimed row is sending, attempt 1');
select is(api.claim_notifications(20), '[]'::jsonb, 'a row being sent is not claimed twice');

-- A failure is retried with backoff.
select api.complete_notification(:'note_id', 'smtp down');
select is((select status::text || '/' || last_error from public.notification_outbox where id = :'note_id'),
          'queued/smtp down', 'a failed send goes back to the queue with its error');
select is((select next_attempt_at from public.notification_outbox where id = :'note_id'), now() + interval '1 minute',
          'after one minute');
select is(api.claim_notifications(20), '[]'::jsonb, 'and is not claimed before then');

reset role;
update public.notification_outbox set next_attempt_at = now() - interval '1 second' where id = :'note_id';
set local role service_role;
select is(jsonb_array_length(api.claim_notifications(20)), 1, 'it is claimed again once due');
select api.complete_notification(:'note_id');
select is((select status::text || '/' || attempts || '/' || (sent_at is not null) from public.notification_outbox
           where id = :'note_id'), 'sent/2/true', 'a delivered row is sent');

-- A sender that died mid-send: the row is claimed again after its lease.
reset role;
update public.notification_outbox set status = 'sending', attempts = 6, next_attempt_at = now() - interval '1 second',
                                      sent_at = null
where id = :'note_id';
set local role service_role;
select is(jsonb_array_length(api.claim_notifications(20)), 1, 'a stuck row is reclaimed after its lease');
select api.complete_notification(:'note_id', 'still down');
select is((select status::text from public.notification_outbox where id = :'note_id'), 'failed',
          'after six attempts it fails for good');

-- A ready notice for a group that is no longer ready is withdrawn, not sent.
reset role;
insert into public.notification_outbox (kind, recipient, payload, dedupe_key, order_id, fulfillment_group_id)
values ('order_ready', 'ama@test.invalid', jsonb_build_object('order_id', :'order_id'), 'test-ready:' || :'group_id',
        :'order_id', :'group_id');
set local role service_role;
select api.claim_notifications(20);
select is((select status::text from public.notification_outbox where dedupe_key = 'test-ready:' || :'group_id'),
          'withdrawn', 'a stale ready notice is withdrawn');

select * from finish();
rollback;
