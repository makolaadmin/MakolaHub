-- Cancelling after an item was taken out (0157; ADR-141; audit MAK-011): a part gives
-- back what it sold less what was taken out as missing (ADR-090: those were not
-- there), whichever way it is cancelled; a part with nothing taken out gives back all.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(7);

update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- Both outlets open around the clock, online, pickup, no auto-accept.
delete from public.division_location_special_hours where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
delete from public.division_location_hours where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select o, d, '00:00', '24:00' from unnest(array[pg_temp.id('a0c1'), pg_temp.id('a0c2')]) o, generate_series(0, 6) d;
update public.division_locations
set ordering_paused_until = null, online_ordering_enabled = true, pickup_enabled = true, auto_accept_online = false,
    collection_deadline_minutes = 60, require_payment_before_handover = false
where id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));

-- Staff, as in 20_online_payments.
create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_staff(p_name text, p_role text, p_division text) returns void language plpgsql as $$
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
  values (v_auth, 's80-' || p_name, initcap(p_name), 'active', p_name || '@staff.test.invalid') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select v_staff, r.id, pg_temp.id(p_division), pg_temp.id('1') from public.roles r where r.key = p_role;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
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
select pg_temp.add_staff('kstaff', 'division_staff', 'd1');
select pg_temp.add_staff('sstaff', 'division_staff', 'd2');
select pg_temp.add_staff('kmgr', 'division_manager', 'd1');
select pg_temp.add_staff('smgr', 'division_manager', 'd2');

-- A mixed order from the main site: 2 Kitchen items, 3 groceries, pickup as soon as possible.
create function pg_temp.line(p_div text, p_slug text, p_quantity numeric) returns jsonb language sql stable as $$
  select jsonb_build_object('division_id', pg_temp.id(p_div), 'offering_id', o.id, 'variant_id', v.id, 'quantity', p_quantity)
  from public.division_offerings o join public.products p on p.id = o.product_id and p.slug = p_slug
  join public.product_variants v on v.product_id = p.id and v.archived_at is null
  where o.division_id = pg_temp.id(p_div) order by v.id limit 1;
$$;
create temp table t_orders (name text primary key, order_id uuid not null);
create function pg_temp.place(p_name text) returns void language sql as $$
  insert into t_orders
  select p_name, (api.place_order(jsonb_build_object(
    'channel', 'online', 'origin_app', 'landing', 'idempotency_key', gen_random_uuid(),
    'customer', jsonb_build_object('name', 'Ama Parts', 'email', p_name || '.parts@test.invalid'),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup'),
                                jsonb_build_object('division_id', pg_temp.id('d2'), 'method', 'pickup')),
    'lines', jsonb_build_array(pg_temp.line('d1', 'bottled-water', 2), pg_temp.line('d2', 'chin-chin', 3))))
    ->> 'order_id')::uuid;
$$;
create function pg_temp.o(p_name text) returns uuid language sql as $$ select order_id from t_orders where name = p_name; $$;
create function pg_temp.g(p_name text, p_div text) returns public.fulfillment_groups language sql as $$
  select * from public.fulfillment_groups where order_id = pg_temp.o(p_name) and division_id = pg_temp.id(p_div);
$$;
create function pg_temp.item(p_name text, p_div text) returns public.order_items language sql as $$
  select * from public.order_items where fulfillment_group_id = (pg_temp.g(p_name, p_div)).id;
$$;
create function pg_temp.move(p_name text, p_div text, p_to text) returns jsonb language sql volatile as $$
  select api.transition_fulfillment((pg_temp.g(p_name, p_div)).id, p_to::public.fulfillment_status,
                                    (pg_temp.g(p_name, p_div)).version, case when p_to = 'cancelled' then 'Out of stock' end);
$$;
create function pg_temp.to_ready(p_name text, p_div text) returns void language plpgsql as $$
begin
  perform pg_temp.move(p_name, p_div, 'accepted');
  if exists (select 1 from public.order_items i where i.fulfillment_group_id = (pg_temp.g(p_name, p_div)).id
             and i.requires_preparation) then
    perform pg_temp.move(p_name, p_div, 'preparing');
  end if;
  perform pg_temp.move(p_name, p_div, 'ready');
end $$;
create function pg_temp.remove(p_name text, p_quantity numeric, p_version integer default null) returns jsonb
language sql volatile as $$
  select api.remove_order_item((pg_temp.item(p_name, 'd2')).id, p_quantity, 'Out of stock on the shelf',
                               coalesce(p_version, (pg_temp.g(p_name, 'd2')).version));
$$;
create function pg_temp.mail(p_name text, p_kind text) returns integer language sql as $$
  select count(*)::int from public.notification_outbox
  where order_id = pg_temp.o(p_name) and kind = p_kind and status <> 'withdrawn';
$$;

-- Store chin-chin is tracked: what is on the Store shelf it sells from.
create function pg_temp.on_hand() returns numeric language sql stable security definer as $$
  select l.on_hand from public.inventory_levels l
  join public.offering_locations ol on ol.inventory_location_id = l.inventory_location_id
  where ol.division_location_id = pg_temp.id('a0c2') and ol.offering_id = (pg_temp.line('d2', 'chin-chin', 1) ->> 'offering_id')::uuid
    and l.variant_id = (pg_temp.line('d2', 'chin-chin', 1) ->> 'variant_id')::uuid;
$$;
-- Enough on the shelf for the test, whatever the dev data holds.
select private.apply_movement(l.inventory_location_id, l.variant_id, 30, 'adjustment', true, null, 'pgTAP 80')
from public.inventory_levels l
join public.offering_locations ol on ol.inventory_location_id = l.inventory_location_id
where ol.division_location_id = pg_temp.id('a0c2') and ol.offering_id = (pg_temp.line('d2', 'chin-chin', 1) ->> 'offering_id')::uuid
  and l.variant_id = (pg_temp.line('d2', 'chin-chin', 1) ->> 'variant_id')::uuid;
create temp table t_hand (name text primary key, value numeric);

-- ── Staff cancel (transition_fulfillment) ────────────────────────────────────
insert into t_hand values ('a0', pg_temp.on_hand());
select pg_temp.place('a');
select is(pg_temp.on_hand(), (select value from t_hand where name = 'a0') - 3, 'an order for 3 chin-chin takes 3 off the shelf');
select pg_temp.as_user('sstaff');
select pg_temp.remove('a', 2);
select is(pg_temp.on_hand(), (select value from t_hand where name = 'a0') - 3,
          'taking 2 out as missing puts nothing back (they were not there)');
select pg_temp.as_user('smgr');
select pg_temp.move('a', 'd2', 'cancelled');
select is(pg_temp.on_hand(), (select value from t_hand where name = 'a0') - 2,
          'cancelling the part then gives back the 1 that was there, not 3');

-- ── The customer cancels (customer_cancel) ───────────────────────────────────
select pg_temp.as_server();
insert into t_hand values ('b0', pg_temp.on_hand());
select pg_temp.place('b');
select pg_temp.as_user('sstaff');
select pg_temp.remove('b', 1);
select pg_temp.as_server();
select private.customer_cancel(pg_temp.o('b'));
select is(pg_temp.on_hand(), (select value from t_hand where name = 'b0') - 1,
          'a customer''s cancellation gives back 2 of 3 when 1 was taken out');

-- ── An online payment never completed (cancel_unpaid_card_order) ─────────────
insert into t_hand values ('c0', pg_temp.on_hand());
select pg_temp.place('c');
select pg_temp.as_user('sstaff');
select pg_temp.remove('c', 2);
select pg_temp.as_server();
select private.cancel_unpaid_card_order(pg_temp.o('c'), 'Payment not completed');
select is(pg_temp.on_hand(), (select value from t_hand where name = 'c0') - 2,
          'so does an order whose payment never completed');

-- ── Nothing taken out: all of it comes back ──────────────────────────────────
insert into t_hand values ('d0', pg_temp.on_hand());
select pg_temp.place('d');
select pg_temp.as_user('smgr');
select pg_temp.move('d', 'd2', 'cancelled');
select is(pg_temp.on_hand(), (select value from t_hand where name = 'd0'), 'a part with nothing taken out gives back all 3');
select is((select count(*)::int from public.inventory_movements m join public.order_items i on i.id = m.order_item_id
           where i.fulfillment_group_id = (pg_temp.g('d', 'd2')).id and m.reason = 'return'), 1,
          'in one return movement per line');

select * from finish();
rollback;
