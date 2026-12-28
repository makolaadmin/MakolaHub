-- Outlet orders (0013; roadmap M2.5): one group as its outlet's staff see it
-- (ADR-036), "Start now" for a scheduled group, and pickup time / phone changes
-- before Ready (FR-S-02, FR-S-03, FR-S-08).
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(32);

-- The dev seed's staff use the fixture usernames; rename them inside this transaction.
update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- Both outlets open around the clock, online with pickup; no auto-accept.
delete from public.division_location_special_hours where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
delete from public.division_location_hours where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select o, d, '00:00', '24:00' from unnest(array[pg_temp.id('a0c1'), pg_temp.id('a0c2')]) o, generate_series(0, 6) d;
update public.division_locations
set online_ordering_enabled = true, pickup_enabled = true, auto_accept_online = false, ordering_paused_until = null
where id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text, p_staff boolean) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@test.invalid',
          case when p_staff then '{"account_type":"staff"}'::jsonb else '{}'::jsonb end,
          jsonb_build_object('full_name', initcap(p_name)), now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  if p_staff then
    insert into public.staff_members (auth_user_id, username, display_name, status)
    values (v_auth, p_name, initcap(p_name), 'active') returning id into v_staff;
    with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
               returning id)
    insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  end if;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.assign(p_name text, p_role text, p_division text) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id('1')
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
create function pg_temp.as_user(p_name text) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal1',
    'app_metadata', case when u.staff_id is null then '{}'::jsonb else '{"account_type":"staff"}'::jsonb end
  )::text, true)
  from t_users u where u.name = p_name;
$$;
select pg_temp.add_user('kstaff', true);
select pg_temp.add_user('sstaff', true);
select pg_temp.add_user('cust', false);
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
select pg_temp.assign('sstaff', 'division_staff', 'store');

-- Orders (as a guest): a mixed Kitchen + Store order, a Kitchen-only order, and a
-- Kitchen order scheduled two days ahead.
create function pg_temp.order_of(p_groups jsonb, p_lines jsonb) returns jsonb language sql volatile as $$
  select api.place_order(jsonb_build_object(
    'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'),
    'customer', '{"name":"Ama Guest","email":"ama@test.invalid","phone":"+17135550100"}'::jsonb,
    'idempotency_key', gen_random_uuid(), 'groups', p_groups, 'lines', p_lines));
$$;
create function pg_temp.water(p_division text, p_offering text) returns jsonb language sql as $$
  select jsonb_build_object('division_id', pg_temp.id(p_division), 'offering_id', pg_temp.id(p_offering),
                            'variant_id', pg_temp.id('c0021'), 'quantity', 1);
$$;
create temp table t_orders (name text primary key, result jsonb);
insert into t_orders values
  ('mixed', pg_temp.order_of(
     jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup'),
                       jsonb_build_object('division_id', pg_temp.id('d2'), 'method', 'pickup')),
     jsonb_build_array(pg_temp.water('d1', 'd0002'), pg_temp.water('d2', 'd0003'), pg_temp.water('d2', 'd0003')))),
  ('kitchen', pg_temp.order_of(jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup')),
                               jsonb_build_array(pg_temp.water('d1', 'd0002')))),
  ('later', pg_temp.order_of(
     jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup',
                                          'scheduled_for', date_trunc('hour', now() + interval '2 days'))),
     jsonb_build_array(pg_temp.water('d1', 'd0002'))));

create function pg_temp.kgroup(p_order text) returns uuid language sql as $$
  select g.id from public.fulfillment_groups g
  where g.order_id = (select (result ->> 'order_id')::uuid from t_orders where name = p_order)
    and g.division_id = pg_temp.id('d1');
$$;
create function pg_temp.version(p_order text) returns integer language sql as $$
  select version from public.fulfillment_groups where id = pg_temp.kgroup(p_order);
$$;

grant select on t_users, t_orders to authenticated;
grant execute on function pg_temp.id(text), pg_temp.as_user(text), pg_temp.kgroup(text), pg_temp.version(text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- api.outlet_order: what Kitchen staff see of a mixed order
-- ---------------------------------------------------------------------------
select pg_temp.as_user('kstaff');
set local role authenticated;
create temp table t_view as select api.outlet_order(pg_temp.kgroup('mixed')) as v;
select is((select jsonb_array_length(v -> 'items') from t_view), 1, 'Kitchen staff see only the Kitchen item');
select is((select (v ->> 'other_items')::integer from t_view), 2, 'and the count of the Store''s items');
select is((select v ->> 'division_code' from t_view), 'kitchen', 'the group shown is the Kitchen''s');
select ok(not ((select v from t_view) ? 'contact_email'), 'no customer email');
select is((select v ->> 'contact_phone' from t_view), '+17135550100', 'the contact phone (ADR-036)');
select is((select v ->> 'total_cents' from t_view)::bigint,
          (select total_cents from public.fulfillment_groups where id = pg_temp.kgroup('mixed')),
          'amounts are the Kitchen group''s own');
select is((select (v ->> 'can_take_payment')::boolean from t_view), false,
          'Kitchen staff cannot take payment for a mixed order');
select ok((select v ->> 'amount_due_cents' from t_view) is null, 'nor see its amount due');
select is((select v #>> '{events,0,type}' from t_view), 'placed', 'the history starts with the order');
select is((select (api.outlet_order(pg_temp.kgroup('kitchen')) ->> 'can_take_payment')::boolean), true,
          'they can take payment for a Kitchen-only order');
select is((select (api.outlet_order(pg_temp.kgroup('kitchen')) #>> '{can,fulfill}')::boolean), true,
          'the view says what the caller may do');
reset role;

select pg_temp.as_user('sstaff');
set local role authenticated;
select throws_like(format('select api.outlet_order(%L)', pg_temp.kgroup('mixed')), '%MAKOLA_FORBIDDEN%',
                   'Store staff cannot open a Kitchen group');
reset role;
select pg_temp.as_user('cust');
set local role authenticated;
select throws_like(format('select api.outlet_order(%L)', pg_temp.kgroup('mixed')), '%MAKOLA_FORBIDDEN%',
                   'customers cannot use the staff view');
reset role;

-- ---------------------------------------------------------------------------
-- api.release_group_now: "Start now"
-- ---------------------------------------------------------------------------
select is((select status::text from public.fulfillment_groups where id = pg_temp.kgroup('later')), 'held',
          'a pickup two days ahead is held');
select pg_temp.as_user('sstaff');
set local role authenticated;
-- (Store staff cannot read the group's version; the permission check comes first anyway.)
select throws_like(format('select api.release_group_now(%L, 1)', pg_temp.kgroup('later')),
                   '%MAKOLA_FORBIDDEN%', 'Store staff cannot start it');
reset role;
select pg_temp.as_user('kstaff');
set local role authenticated;
select throws_like(format('select api.release_group_now(%L, %s)', pg_temp.kgroup('later'), pg_temp.version('later') + 5),
                   '%MAKOLA_STALE%', 'a stale version is refused');
select is(api.release_group_now(pg_temp.kgroup('later'), pg_temp.version('later')) ->> 'status', 'pending',
          'Start now releases it to the Kitchen');
select throws_like(format('select api.release_group_now(%L, %s)', pg_temp.kgroup('later'), pg_temp.version('later')),
                   '%MAKOLA_TRANSITION_NOT_ALLOWED%', 'a released group cannot be started again');
select throws_like(format('select api.release_group_now(%L, %s)', pg_temp.kgroup('kitchen'), pg_temp.version('kitchen')),
                   '%MAKOLA_TRANSITION_NOT_ALLOWED%', 'an ASAP group is not scheduled');
select is(api.outlet_order(pg_temp.kgroup('later')) -> 'events' -> -1 ->> 'note', 'Started early',
          'the release is in the history, by the staff member');
select is(api.outlet_order(pg_temp.kgroup('later')) -> 'events' -> -1 ->> 'actor', 'Kstaff', 'with their name');
reset role;

-- ---------------------------------------------------------------------------
-- api.update_group_pickup: pickup time and phone before Ready
-- ---------------------------------------------------------------------------
-- The Kitchen is closed all day three days from now.
insert into public.division_location_special_hours (division_location_id, date, is_closed)
values (pg_temp.id('a0c1'), ((now() at time zone 'America/Chicago') + interval '3 days')::date, true);

select pg_temp.as_user('kstaff');
set local role authenticated;
select throws_like(format('select api.update_group_pickup(%L, %s, null, %L)', pg_temp.kgroup('kitchen'),
                          pg_temp.version('kitchen'), '713-555-0199'),
                   '%MAKOLA_INVALID_INPUT%', 'a phone must be in E.164 form');
select throws_like(format('select api.update_group_pickup(%L, %s, %L)', pg_temp.kgroup('kitchen'), pg_temp.version('kitchen'),
                          (((now() at time zone 'America/Chicago') + interval '3 days')::date + time '12:00')
                            at time zone 'America/Chicago'),
                   '%MAKOLA_OUTLET_CLOSED%', 'a time when the Kitchen is closed is refused');
select throws_like(format('select api.update_group_pickup(%L, %s, %L)', pg_temp.kgroup('kitchen'), pg_temp.version('kitchen'),
                          now() - interval '1 hour'),
                   '%MAKOLA_INVALID_INPUT%', 'a time in the past is refused');
select is(api.update_group_pickup(pg_temp.kgroup('kitchen'), pg_temp.version('kitchen'), now() + interval '1 day',
                                  '+17135550199') ->> 'status', 'pending', 'time and phone change together');
reset role;
select is((select contact_phone_e164 from public.orders o join public.fulfillment_groups g on g.order_id = o.id
           where g.id = pg_temp.kgroup('kitchen')), '+17135550199', 'the contact phone is updated');
select ok((select scheduled_for > now() + interval '23 hours' from public.fulfillment_groups
           where id = pg_temp.kgroup('kitchen')), 'the pickup time is updated');
select is((select count(*) from public.audit_logs
           where action in ('order.pickup_time_changed', 'order.contact_phone_changed')
             and actor_kind = 'staff' and occurred_at >= now()), 2::bigint,
          'both changes are audited');
select is((select note from public.order_events where fulfillment_group_id = pg_temp.kgroup('kitchen')
           and event_type = 'details_changed'), 'Pickup time changed to ' ||
          to_char((select scheduled_for from public.fulfillment_groups where id = pg_temp.kgroup('kitchen'))
                    at time zone 'America/Chicago', 'Dy DD Mon, HH12:MI AM') || '; Contact phone changed',
          'and recorded in the history');

-- Held groups move their release with the new time.
update public.fulfillment_groups set status = 'held', hold_reason = 'scheduled', version = version + 1
where id = pg_temp.kgroup('mixed');
select pg_temp.as_user('kstaff');
set local role authenticated;
select lives_ok(format('select api.update_group_pickup(%L, %s, %L)', pg_temp.kgroup('mixed'), pg_temp.version('mixed'),
                       now() + interval '2 days'), 'a held group can be rescheduled');
reset role;
select ok((select release_at between now() + interval '47 hours' and now() + interval '48 hours'
           from public.fulfillment_groups where id = pg_temp.kgroup('mixed')),
          'its release moves to the prep time before the new pickup time');

-- After Ready nothing changes.
update public.fulfillment_groups set status = 'ready', ready_at = now(), version = version + 1
where id = pg_temp.kgroup('later');
select pg_temp.as_user('kstaff');
set local role authenticated;
select throws_like(format('select api.update_group_pickup(%L, %s, null, %L)', pg_temp.kgroup('later'),
                          pg_temp.version('later'), '+17135550111'),
                   '%MAKOLA_TRANSITION_NOT_ALLOWED%', 'a ready group cannot be changed');
reset role;

select * from finish();
rollback;
