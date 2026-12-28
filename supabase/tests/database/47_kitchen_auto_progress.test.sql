-- Kitchen orders that move along by themselves (0093, ADR-103). With the Kitchen's toggle on,
-- a part is accepted, then preparing after 5 minutes, then ready 30 minutes before its pickup
-- time (ASAP: at its quoted time); customers see Ready only from the pickup time. Paying at the
-- till marks it collected; an hour after pickup an uncollected part is Unknown, and only a
-- manager settles it (0095: also through the ordinary buttons), though a till payment still
-- closes it. A staff Undo, or the toggle off, stops the automation.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(46);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- The Kitchen outlet is open around the clock in these tests.
delete from public.division_location_special_hours where division_location_id = pg_temp.id('a0c1');
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '00:00', '24:00' from generate_series(0, 6) d;
update public.division_locations
set ordering_paused_until = null, online_ordering_enabled = true, pickup_enabled = true, auto_accept_online = false
where id = pg_temp.id('a0c1');

-- Staff accounts, as in 46.
create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't47-' || p_name || '@test.invalid', '{"account_type":"staff"}'::jsonb, now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't47-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.assign(p_name text, p_role text, p_division text) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division)
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
create function pg_temp.as_user(p_name text) returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal2',
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
select pg_temp.add_user('kmgr');
select pg_temp.add_user('kstaff');
select pg_temp.add_user('smgr');
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
select pg_temp.assign('smgr', 'division_manager', 'store');
grant select on t_users to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

-- A guest's Kitchen pickup order of one water; returns its group.
create function pg_temp.order_group(p_name text) returns uuid language plpgsql as $$
declare
  v_result jsonb;
begin
  v_result := api.place_order(jsonb_build_object(
    'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'),
    'customer', jsonb_build_object('name', p_name, 'email', lower(p_name) || '@test.invalid', 'phone',
                                 '+1713555' || lpad((abs(hashtext(p_name)) % 10000)::text, 4, '0')),
    'idempotency_key', gen_random_uuid(),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup')),
    'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0002'),
                                                  'variant_id', pg_temp.id('c0021'), 'quantity', 1))));
  return (v_result -> 'groups' -> 0 ->> 'id')::uuid;
end $$;

create temp table t (name text primary key, group_id uuid);
grant select on t to authenticated;
insert into t values
  ('asap', pg_temp.order_group('Asap')), ('sched', pg_temp.order_group('Sched')),
  ('later', pg_temp.order_group('Later')), ('far', pg_temp.order_group('Far')),
  ('paidnow', pg_temp.order_group('Paidnow')), ('paidearly', pg_temp.order_group('Paidearly')),
  ('gone', pg_temp.order_group('Gone')), ('gone2', pg_temp.order_group('Goneagain')),
  ('gonepaid', pg_temp.order_group('Gonepaid')), ('gonebutton', pg_temp.order_group('Gonebutton')),
  ('undo', pg_temp.order_group('Undo'));
create function pg_temp.g(p text) returns public.fulfillment_groups language sql security definer as $$
  select g.* from public.fulfillment_groups g join t on t.group_id = g.id where t.name = p;
$$;
create function pg_temp.status(p text) returns text language sql security definer as $$
  select (pg_temp.g(p)).status::text;
$$;
-- Puts a part in a state directly (the staff steps are covered by 05 and 09).
create function pg_temp.set(p text, p_status text, p_ready_at timestamptz, p_scheduled timestamptz)
returns void language sql as $$
  update public.fulfillment_groups
  set status = p_status::public.fulfillment_status, hold_reason = null, ready_at = p_ready_at,
      scheduled_for = p_scheduled, accepted_at = coalesce(accepted_at, now() - interval '1 hour')
  where id = (select group_id from t where name = p);
$$;

grant execute on all functions in schema pg_temp to authenticated;

-- ── The setting ────────────────────────────────────────────────────────────────────────
select is((select auto_progress from public.division_locations where id = pg_temp.id('a0c1')), false,
          'outlets start with automatic status off');
select ok(not has_function_privilege('anon', 'api.save_auto_progress(uuid, boolean)', 'EXECUTE')
          and not has_function_privilege('anon', 'api.resolve_unknown_order(uuid, text, integer)', 'EXECUTE')
          and has_function_privilege('authenticated', 'api.resolve_unknown_order(uuid, text, integer)', 'EXECUTE'),
          'staff sessions may call the two functions (they check who); visitors may not');
select ok(not has_function_privilege('authenticated', 'private.auto_progress()', 'EXECUTE')
          and not has_function_privilege('authenticated', 'private.auto_step(public.fulfillment_groups, public.fulfillment_status, timestamptz)', 'EXECUTE'),
          'the job and its steps are internal');
select is((select schedule from cron.job where jobname = 'auto_progress'), '* * * * *', 'the job runs every minute');

set local role authenticated;
select pg_temp.as_user('kstaff');
select throws_like($$ select api.save_auto_progress(pg_temp.id('a0c1'), true) $$, '%MAKOLA_FORBIDDEN%',
                   'Kitchen staff without settings.edit cannot turn it on');
select pg_temp.as_user('smgr');
select throws_like($$ select api.save_auto_progress(pg_temp.id('a0c2'), true) $$, '%Kitchen only%',
                   'the Store has no automatic status');
select pg_temp.as_user('kmgr');
select lives_ok($$ select api.save_auto_progress(pg_temp.id('a0c1'), true) $$, 'a Kitchen manager turns it on');
reset role;
select is((select auto_progress from public.division_locations where id = pg_temp.id('a0c1')), true, '… and it is on');
select is((select count(*)::int from public.audit_logs where action = 'outlet.auto_progress_saved'
           and entity_id = pg_temp.id('a0c1')), 1, '… audited');

-- ── Moving on ──────────────────────────────────────────────────────────────────────────
select private.auto_progress();
select is(pg_temp.status('asap'), 'accepted', 'a new order is accepted by the job');
select is((select actor_kind::text || ' ' || note from public.order_events
           where fulfillment_group_id = (pg_temp.g('asap')).id and to_status = 'accepted'),
          'system Automatic', '… by the system, marked automatic');
select private.auto_progress();
select is(pg_temp.status('asap'), 'accepted', 'it waits 5 minutes before Preparing');
update public.fulfillment_groups set accepted_at = now() - interval '6 minutes', prep_estimate_minutes = 20
where id = (pg_temp.g('asap')).id;
select private.auto_progress();
select is(pg_temp.status('asap'), 'preparing', 'after 5 minutes it is preparing');
select private.auto_progress();
select is(pg_temp.status('asap'), 'preparing', 'an ASAP order is not ready before its quoted time');
update public.fulfillment_groups set released_at = now() - interval '21 minutes' where id = (pg_temp.g('asap')).id;
select private.auto_progress();
select is(pg_temp.status('asap'), 'ready', 'at its quoted time it is ready');
select is((pg_temp.g('asap')).announce_at, null, '… and the customer is told at once');
select is((select count(*)::int from public.notification_outbox where kind = 'order_ready'
           and order_id = (pg_temp.g('asap')).order_id), 1, '… with the ready email');

-- A chosen time 20 minutes away: ready now (30 minutes before), shown to the customer at the time.
select pg_temp.set('sched', 'preparing', null, now() + interval '20 minutes');
select private.auto_progress();
select is(pg_temp.status('sched'), 'ready', 'a scheduled order is ready 30 minutes before its time');
select is((pg_temp.g('sched')).announce_at, now() + interval '20 minutes', '… announced at the pickup time');
select is((private.customer_order_view((pg_temp.g('sched')).order_id) -> 'groups' -> 0 ->> 'status'), 'preparing',
          'the customer still sees Preparing');
select isnt(private.customer_order_status((pg_temp.g('sched')).order_id)::text, 'ready',
            '… and the order is not ready for them yet');
select ok((select send_after >= now() + interval '20 minutes' from public.notification_outbox
           where kind = 'order_ready' and order_id = (pg_temp.g('sched')).order_id),
          'the ready email waits for the pickup time');
select is(private.group_json((pg_temp.g('sched')).id, true) ->> 'status', 'ready', 'staff see it ready');
set local role authenticated;
select pg_temp.as_user('kmgr');
select ok((select x.o -> 'collect_by' = 'null'::jsonb and (x.o ->> 'auto_progress')::boolean
           from (select api.outlet_order((pg_temp.g('sched')).id) as o) x),
          'the order page gives no Collect-by deadline there, and says why (0096)');
reset role;

-- ── The board ──────────────────────────────────────────────────────────────────────────
update public.fulfillment_groups set status = 'held', hold_reason = 'scheduled',
  scheduled_for = now() + interval '30 hours', release_at = now() + interval '29 hours'
where id = (pg_temp.g('later')).id;
update public.fulfillment_groups set status = 'held', hold_reason = 'scheduled',
  scheduled_for = now() + interval '6 days', release_at = now() + interval '6 days' - interval '1 hour'
where id = (pg_temp.g('far')).id;
create function pg_temp.on_board(p text) returns boolean language sql security definer as $$
  select exists (select 1 from jsonb_array_elements(private.kds_board(pg_temp.id('a0c1'), null, null) -> 'groups') x
                 where (x ->> 'id')::uuid = (pg_temp.g(p)).id);
$$;
select ok(pg_temp.on_board('later') and not pg_temp.on_board('far'),
          'the board holds orders for the next days (the day tabs), not next week');
select ok(pg_temp.on_board('sched'), 'a ready order stays on the board');

-- ── Collected ──────────────────────────────────────────────────────────────────────────
-- Paid at the till while ready (the payment is newer than Ready): collected at once.
select pg_temp.set('paidnow', 'ready', now() - interval '1 minute', now() + interval '20 minutes');
update public.payments set status = 'succeeded', succeeded_at = now() where order_id = (pg_temp.g('paidnow')).order_id;
select private.refresh_payment_status((pg_temp.g('paidnow')).order_id);
-- Paid before it was ready: collected only when the pickup time comes.
select pg_temp.set('paidearly', 'ready', now() - interval '1 minute', now() + interval '20 minutes');
update public.payments set status = 'succeeded', succeeded_at = now() - interval '10 minutes'
where order_id = (pg_temp.g('paidearly')).order_id;
select private.refresh_payment_status((pg_temp.g('paidearly')).order_id);
select private.auto_progress();
select is(pg_temp.status('paidnow'), 'completed', 'paying at the till while ready marks it collected');
select is(pg_temp.status('paidearly'), 'ready', 'paid earlier, it waits for its pickup time');
update public.fulfillment_groups set scheduled_for = now() - interval '1 minute' where id = (pg_temp.g('paidearly')).id;
select private.auto_progress();
select is(pg_temp.status('paidearly'), 'completed', '… then it is collected');

-- ── Unknown ────────────────────────────────────────────────────────────────────────────
select pg_temp.set('gone', 'ready', now() - interval '90 minutes', now() - interval '61 minutes');
select pg_temp.set('gone2', 'ready', now() - interval '90 minutes', now() - interval '61 minutes');
select pg_temp.set('gonepaid', 'ready', now() - interval '90 minutes', now() - interval '61 minutes');
select pg_temp.set('gonebutton', 'ready', now() - interval '90 minutes', now() - interval '61 minutes');
select private.auto_progress();
select ok((pg_temp.g('gone')).unknown_at is not null and pg_temp.status('gone') = 'ready',
          'an hour after pickup, an uncollected order is Unknown');
select private.expire_uncollected();
select is(pg_temp.status('gone'), 'ready', '… and never cancelled as Not collected by itself');
select ok(not pg_temp.on_board('gone'), '… and it leaves the board');
select is((select count(*)::int from public.order_events where fulfillment_group_id = (pg_temp.g('gone')).id
           and event_type = 'collection_unknown'), 1, '… once: the next run does not mark it again');

-- Paid at the till after it went Unknown: the customer came, so it is collected (0095).
update public.payments set status = 'succeeded', succeeded_at = now()
where order_id = (pg_temp.g('gonepaid')).order_id;
select private.refresh_payment_status((pg_temp.g('gonepaid')).order_id);
select private.auto_progress();
select is(pg_temp.status('gonepaid'), 'completed', 'paid at the till after Unknown: collected by the job');

-- Handing over unpaid is allowed here, so the manager rule is what the button meets.
update public.division_locations set require_payment_before_handover = false where id = pg_temp.id('a0c1');
set local role authenticated;
select pg_temp.as_user('kstaff');
select throws_like(format($$ select api.resolve_unknown_order(%L, 'no_show', %s) $$,
                          (pg_temp.g('gone')).id, (pg_temp.g('gone')).version),
                   '%a manager settles%', 'staff who are not managers cannot settle it');
select throws_like(format($$ select api.transition_fulfillment(%L, 'completed', %s) $$,
                          (pg_temp.g('gonebutton')).id, (pg_temp.g('gonebutton')).version),
                   '%a manager settles%', '… nor with the ordinary Picked up button (0095)');
select pg_temp.as_user('kmgr');
select throws_like(format($$ select api.resolve_unknown_order(%L, 'lost', %s) $$,
                          (pg_temp.g('gone')).id, (pg_temp.g('gone')).version),
                   '%collected or no_show%', 'only the two outcomes');
select lives_ok(format($$ select api.resolve_unknown_order(%L, 'no_show', %s) $$,
                       (pg_temp.g('gone')).id, (pg_temp.g('gone')).version), 'a manager says they did not come');
select lives_ok(format($$ select api.resolve_unknown_order(%L, 'collected', %s) $$,
                       (pg_temp.g('gone2')).id, (pg_temp.g('gone2')).version), '… or that they collected it');
select throws_like(format($$ select api.resolve_unknown_order(%L, 'collected', %s) $$,
                          (pg_temp.g('gone2')).id, (pg_temp.g('gone2')).version),
                   '%not waiting for a decision%', 'a settled order cannot be settled again');
select lives_ok(format($$ select api.transition_fulfillment(%L, 'completed', %s) $$,
                       (pg_temp.g('gonebutton')).id, (pg_temp.g('gonebutton')).version),
                'a manager may use the ordinary button');
reset role;
select is(pg_temp.status('gone') || ' ' || (pg_temp.g('gone')).cancel_reason || ' '
          || (select payment_status::text from public.orders where id = (pg_temp.g('gone')).order_id),
          'cancelled Not collected unpaid', 'did not come: Not collected, and its pending payment is void');
select is(pg_temp.status('gone2') || ' '
          || (select count(*)::text from public.payments where order_id = (pg_temp.g('gone2')).order_id
              and status = 'pending'),
          'completed 1', 'collected: done, and the unpaid amount stays owed');
select ok(pg_temp.status('gonebutton') = 'completed' and (pg_temp.g('gonebutton')).unknown_at is null,
          '… which settles it and clears the mark');

-- ── What stops it ──────────────────────────────────────────────────────────────────────
-- A guest again, to place one more order.
select set_config('request.jwt.claims', '', true);
update public.division_locations set auto_progress = false where id = pg_temp.id('a0c1');
insert into t values ('off', pg_temp.order_group('Off'));
select private.auto_progress();
select is(pg_temp.status('off'), 'pending', 'with the toggle off nothing moves');
update public.division_locations set auto_progress = true where id = pg_temp.id('a0c1');

select pg_temp.set('undo', 'preparing', null, now() - interval '5 minutes');
insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind)
values ((pg_temp.g('undo')).order_id, (pg_temp.g('undo')).id, 'undone', 'ready', 'preparing', 'staff');
select private.auto_progress();
select is(pg_temp.status('undo'), 'preparing', 'after a staff Undo the job leaves the order to the staff');

select * from finish();
rollback;
