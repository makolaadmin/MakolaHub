-- Collection deadline and pickup reminder (0014; ADR-052): a ready pickup order
-- gets one reminder halfway, and is cancelled as "Not collected" after the
-- outlet's deadline. Payment status is kept apart from the order status.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(17);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- The Kitchen outlet is open around the clock in these tests.
delete from public.division_location_special_hours where division_location_id = pg_temp.id('a0c1');
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '00:00', '24:00' from generate_series(0, 6) d;
update public.division_locations
set ordering_paused_until = null, online_ordering_enabled = true, pickup_enabled = true
where id = pg_temp.id('a0c1');

-- A guest's Kitchen pickup order of one water; returns its group.
create function pg_temp.order_group(p_name text) returns uuid language plpgsql as $$
declare
  v_result jsonb;
begin
  v_result := api.place_order(jsonb_build_object(
    'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'),
    'customer', jsonb_build_object('name', p_name, 'email', lower(p_name) || '@test.invalid', 'phone', '+17135550100'),
    'idempotency_key', gen_random_uuid(),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup')),
    'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0002'),
                                                  'variant_id', pg_temp.id('c0021'), 'quantity', 1))));
  return (v_result -> 'groups' -> 0 ->> 'id')::uuid;
end $$;

-- Ready since `p_minutes` ago (the staff steps are covered by 05 and 09).
create function pg_temp.ready_since(p_group uuid, p_minutes integer, p_scheduled timestamptz default null)
returns void language sql as $$
  update public.fulfillment_groups
  set status = 'ready', hold_reason = null, ready_at = now() - make_interval(mins => p_minutes),
      scheduled_for = p_scheduled
  where id = p_group;
$$;

create temp table t (name text primary key, group_id uuid);
insert into t values
  ('fresh', pg_temp.order_group('Fresh')),
  ('half', pg_temp.order_group('Half')),
  ('late', pg_temp.order_group('Late')),
  ('paid', pg_temp.order_group('Paid')),
  ('later', pg_temp.order_group('Later'));
create function pg_temp.g(p text) returns public.fulfillment_groups language sql as $$
  select g.* from public.fulfillment_groups g join t on t.group_id = g.id where t.name = p;
$$;

select is((select collection_deadline_minutes from public.division_locations where id = pg_temp.id('a0c1')), 60,
          'outlets wait 60 minutes by default');

select pg_temp.ready_since((select group_id from t where name = 'fresh'), 10);
select pg_temp.ready_since((select group_id from t where name = 'half'), 31);
select pg_temp.ready_since((select group_id from t where name = 'late'), 61);
select pg_temp.ready_since((select group_id from t where name = 'paid'), 61);
-- Ready 61 minutes ago, but the customer chose a pickup time 10 minutes ago: the wait counts from then.
select pg_temp.ready_since((select group_id from t where name = 'later'), 61, now() - interval '10 minutes');

select is(private.collect_by(pg_temp.g('fresh')), (pg_temp.g('fresh')).ready_at + interval '60 minutes',
          'collect by = ready time + the deadline');
select is(private.collect_by(pg_temp.g('later')), now() + interval '50 minutes',
          'a later pickup time moves the deadline');

-- The paid order: a recorded payment at the counter.
update public.payments set status = 'succeeded', succeeded_at = now()
where order_id = (pg_temp.g('paid')).order_id;
select private.refresh_payment_status((pg_temp.g('paid')).order_id);

select is(private.expire_uncollected(), 2, 'two groups were past their deadline');

select is((pg_temp.g('late')).status::text, 'cancelled', 'an uncollected order is cancelled');
select is((pg_temp.g('late')).cancel_reason, 'Not collected', '… as not collected');
select is((select note from public.order_events
           where fulfillment_group_id = (pg_temp.g('late')).id and to_status = 'cancelled'),
          'Not collected', 'the history says why');
select is((select actor_kind::text from public.order_events
           where fulfillment_group_id = (pg_temp.g('late')).id and to_status = 'cancelled'),
          'system', '… done by the system');
select is((select payment_status::text from public.orders where id = (pg_temp.g('late')).order_id), 'unpaid',
          'an unpaid order stays unpaid; its pending payment is void');
select is((select count(*)::int from public.payments where order_id = (pg_temp.g('late')).order_id and status = 'pending'),
          0, 'no pending payment is left');
select ok(exists (select 1 from public.audit_logs where action = 'order.not_collected'
                  and entity_id = (pg_temp.g('late')).id), 'the cancellation is audited');

select is((pg_temp.g('paid')).status::text, 'cancelled', 'a paid order is cancelled too');
select is((select payment_status::text from public.orders where id = (pg_temp.g('paid')).order_id), 'paid',
          '… and its payment stays paid (staff decide on a refund)');

select is((pg_temp.g('fresh')).status::text, 'ready', 'an order within its deadline still waits');
select is((pg_temp.g('later')).status::text, 'ready', 'so does one whose pickup time was later');

select is((select count(*)::int from public.notification_outbox
           where kind = 'pickup_reminder' and order_id = (pg_temp.g('half')).order_id),
          1, 'halfway through, one reminder is queued');
select private.expire_uncollected();
select is((select count(*)::int from public.notification_outbox where kind = 'pickup_reminder'
           and order_id in (select g.order_id from public.fulfillment_groups g
                            where g.id in (select group_id from t where name in ('half', 'fresh')))),
          1, 'never twice, and not before halfway');

select * from finish();
rollback;
