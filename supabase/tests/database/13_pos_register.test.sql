-- The POS register (0020; roadmap M2.7; ADR-013, ADR-031, ADR-057): registered
-- terminals, one order per transaction with one group per division, payments on
-- the till, the catalogue and order reads, voids and the idle lock.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(63);

update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';
update public.devices set status = 'revoked', revoked_at = now() where status <> 'revoked';

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

delete from public.division_location_special_hours where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
delete from public.division_location_hours where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select o, d, '00:00', '24:00' from unnest(array[pg_temp.id('a0c1'), pg_temp.id('a0c2')]) o, generate_series(0, 6) d;
-- The Kitchen accepts till orders by itself (the seed's setting; set here so a change in Admin cannot break the run).
update public.division_locations set pos_enabled = true, ordering_paused_until = null, auto_accept_pos = true
where id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
update public.division_locations set allowed_pos_methods = '{pickup,counter_handover}' where id = pg_temp.id('a0c2');
update public.locations set require_registered_pos_terminal = true where id = pg_temp.id('1');

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text, p_app text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@test.invalid',
          '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, p_app from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.assign(p_name text, p_role text, p_division text) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id('1')
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
-- A staff request, optionally from a till (the device token header).
create function pg_temp.as_user(p_name text, p_token text default null, p_aal text default 'aal1')
returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('makola.pos_terminal_id', '', true),
         set_config('request.headers', case when p_token is null then '{}'
                                            else json_build_object('x-makola-device-token', p_token)::text end, true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
select pg_temp.add_user('mgr', 'admin');
select pg_temp.add_user('kcash', 'pos');
select pg_temp.add_user('both', 'pos');
select pg_temp.add_user('super', 'pos');
select pg_temp.assign('mgr', 'location_manager', null);
select pg_temp.assign('kcash', 'cashier', 'kitchen');
select pg_temp.assign('both', 'cashier', 'kitchen');
select pg_temp.assign('both', 'cashier', 'store');
select pg_temp.assign('super', 'pos_supervisor', null);

-- Water is sold by both divisions (Kitchen $1.50, Store $1.00); Sobolo by the Kitchen.
create function pg_temp.order_of(p_lines text, p_key uuid default gen_random_uuid()) returns jsonb language sql as $$
  select api.place_order(jsonb_build_object(
    'channel', 'pos', 'origin_app', 'pos', 'location_id', pg_temp.id('1'), 'idempotency_key', p_key,
    'groups', (select jsonb_agg(g) from (
                 select jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup') g where p_lines like '%k%'
                 union all
                 select jsonb_build_object('division_id', pg_temp.id('d2'), 'method', 'counter_handover')
                 where p_lines like '%s%') x),
    'lines', (select jsonb_agg(l) from (
                select jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0016'),
                                          'variant_id', pg_temp.id('c0151'), 'quantity', 2) l where p_lines like '%k%'
                union all
                select jsonb_build_object('division_id', pg_temp.id('d2'), 'offering_id', pg_temp.id('d0003'),
                                          'variant_id', pg_temp.id('c0021'), 'quantity', 1) where p_lines like '%s%') y)));
$$;

create temp table t_dev (name text primary key, device_id uuid, token text);
create temp table t_orders (name text primary key, result jsonb);
grant select on t_users to authenticated, service_role;
grant all on t_dev, t_orders to authenticated, anon;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ── Terminals ────────────────────────────────────────────────────────────────
select pg_temp.as_user('both');
set local role authenticated;
select throws_ok($$ select pg_temp.order_of('k') $$, 'P0001',
                 'MAKOLA_DEVICE_UNAUTHORIZED: this location takes orders only from a registered POS terminal',
                 'without a till, the location refuses POS orders (ADR-031)');
reset role;

select pg_temp.as_user('mgr', null, 'aal2');
set local role authenticated;
select throws_ok($$ select api.create_device('pos_terminal', pg_temp.id('1'), pg_temp.id('a0c1'), 'Counter 1') $$,
                 'P0001', 'MAKOLA_INVALID_INPUT: a POS terminal serves the whole location',
                 'a till belongs to the location, not an outlet');
insert into t_dev (name, device_id, token)
select 'counter', (r ->> 'device_id')::uuid, r ->> 'pairing_code'
from api.create_device('pos_terminal', pg_temp.id('1'), null, 'Counter 1') r;
insert into t_dev (name, device_id, token)
select 'pass', (r ->> 'device_id')::uuid, r ->> 'pairing_code'
from api.create_device('kds_display', pg_temp.id('1'), pg_temp.id('a0c1'), 'Pass') r;
reset role;
select is((select capabilities::text from public.devices where id = (select device_id from t_dev where name = 'counter')),
          '{pos.station}', 'a till''s only capability is pos.station');

select set_config('request.jwt.claims', '', true), set_config('request.headers', '{}', true);
set local role anon;
update t_dev set token = api.device_pair(token) ->> 'token';
reset role;
select is((select count(*)::int from t_dev where char_length(token) = 43), 2, 'both devices pair with their codes');

-- ── Orders on the till ───────────────────────────────────────────────────────
select pg_temp.as_user('kcash', (select token from t_dev where name = 'pass'));
set local role authenticated;
select throws_ok($$ select pg_temp.order_of('k') $$, 'P0001', 'MAKOLA_DEVICE_UNAUTHORIZED: unknown POS terminal',
                 'a Kitchen display is not a till');
select pg_temp.as_user('kcash', (select token from t_dev where name = 'counter'));
select throws_ok($$ select pg_temp.order_of('ks') $$, 'P0001', 'MAKOLA_FORBIDDEN: you cannot take orders for this outlet',
                 'a Kitchen cashier cannot sell Store items, even in a crafted request');
insert into t_orders values ('kitchen', pg_temp.order_of('k'));
reset role;
select is((select pos_device_id from public.orders where id = (select (result ->> 'order_id')::uuid from t_orders
                                                               where name = 'kitchen')),
          (select device_id from t_dev where name = 'counter'), 'the order records its till');
select is((select actor_kind::text || '/' || (device_id = (select device_id from t_dev where name = 'counter'))
           from public.order_events
           where order_id = (select (result ->> 'order_id')::uuid from t_orders where name = 'kitchen')
             and event_type = 'placed'),
          'staff/true', 'the cashier placed it, on the till');

select pg_temp.as_user('both', (select token from t_dev where name = 'counter'));
set local role authenticated;
insert into t_orders values ('mixed', pg_temp.order_of('ks'));
reset role;
create function pg_temp.mixed() returns uuid language sql security definer as $$
  select (result ->> 'order_id')::uuid from t_orders where name = 'mixed';
$$;
create function pg_temp.total(p_order uuid) returns bigint language sql security definer as $$
  select total_cents from public.orders where id = p_order;
$$;
grant execute on function pg_temp.mixed(), pg_temp.total(uuid) to authenticated;
select is((select count(*)::int from public.orders where id = pg_temp.mixed()), 1,
          'a mixed Kitchen + Store sale is one order');
select is((select array_agg(d.code || ':' || g.method || ':' || g.status order by d.code)
           from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
           where g.order_id = pg_temp.mixed()),
          array['kitchen:pickup:accepted', 'store:counter_handover:completed'],
          'with a Kitchen pickup group and a Store group handed over at the counter');
select is((select array_agg(i.unit_price_cents order by d.code)
           from public.order_items i join public.fulfillment_groups g on g.id = i.fulfillment_group_id
           join public.divisions d on d.id = g.division_id
           where g.order_id = pg_temp.mixed() and i.offering_id in (pg_temp.id('d0016'), pg_temp.id('d0003'))),
          (select array_agg(i.unit_price_cents order by d.code)
           from public.order_items i join public.fulfillment_groups g on g.id = i.fulfillment_group_id
           join public.divisions d on d.id = g.division_id
           where g.order_id = pg_temp.mixed()),
          'each division''s lines carry that division''s price');

-- A phone order collects Kitchen and Store items together, later (ADR-094). In a block of its own that
-- is taken back, so the counts below stay those of the walk-in sales.
savepoint phone_order;
create function pg_temp.phone_order(p_store_method text) returns jsonb language sql as $$
  select api.place_order(jsonb_build_object(
    'channel', 'phone', 'origin_app', 'pos', 'location_id', pg_temp.id('1'), 'idempotency_key', gen_random_uuid(),
    'customer', jsonb_build_object('name', 'Ama Caller'),
    'groups', jsonb_build_array(
      jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup',
                         'scheduled_for', date_trunc('hour', now()) + interval '2 days'),
      jsonb_strip_nulls(jsonb_build_object('division_id', pg_temp.id('d2'), 'method', p_store_method,
                         'scheduled_for', case when p_store_method = 'pickup'
                                               then date_trunc('hour', now()) + interval '2 days' end))),
    'lines', jsonb_build_array(
      jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0016'),
                         'variant_id', pg_temp.id('c0151'), 'quantity', 1),
      jsonb_build_object('division_id', pg_temp.id('d2'), 'offering_id', pg_temp.id('d0003'),
                         'variant_id', pg_temp.id('c0021'), 'quantity', 1))));
$$;
grant execute on function pg_temp.phone_order(text) to authenticated;
select pg_temp.as_user('both', (select token from t_dev where name = 'counter'));
set local role authenticated;
select throws_ok($$ select pg_temp.phone_order('counter_handover') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: counter_handover is not offered here',
                 'a phone order cannot be handed over at the counter');
insert into t_orders values ('phone', pg_temp.phone_order('pickup'));
reset role;
select is((select array_agg(d.code || ':' || g.method || ':' || g.status order by d.code)
           from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
           where g.order_id = (select (result ->> 'order_id')::uuid from t_orders where name = 'phone')),
          array['kitchen:pickup:held', 'store:pickup:held'],
          'a phone order holds Kitchen and Store items, both collected later (ADR-094)');
select is((select count(distinct g.scheduled_for)::int from public.fulfillment_groups g
           where g.order_id = (select (result ->> 'order_id')::uuid from t_orders where name = 'phone')), 1,
          'at one pickup time');
select pg_temp.as_user('both', (select token from t_dev where name = 'counter'));
set local role authenticated;
select ok((select jsonb_array_length(o -> 'slots') > 0 from jsonb_array_elements(api.pos_register() -> 'outlets') o
           where o ->> 'division_code' = 'store'), 'the till offers the Store''s pickup times');
reset role;
rollback to savepoint phone_order;

-- ── Payment on the till ──────────────────────────────────────────────────────
select pg_temp.as_user('both');
set local role authenticated;
select throws_ok($$ select api.record_counter_payment(pg_temp.mixed(), 'cash', pg_temp.total(pg_temp.mixed()), 5000) $$,
                 'P0001', 'MAKOLA_DEVICE_UNAUTHORIZED: this location takes orders only from a registered POS terminal',
                 'a cashier takes payment only on a till');
select pg_temp.as_user('both', (select token from t_dev where name = 'counter'));
select is(api.record_counter_payment(pg_temp.mixed(), 'cash', pg_temp.total(pg_temp.mixed()), 5000)
            ->> 'payment_status', 'paid', 'cash on the till pays the order');
reset role;
select is((select collected_on_device_id from public.payments where order_id = pg_temp.mixed() and status = 'succeeded'),
          (select device_id from t_dev where name = 'counter'), 'the payment records its till');

-- ── The register's reads ─────────────────────────────────────────────────────
select pg_temp.as_user('kcash');
set local role authenticated;
select is(api.pos_register() ->> 'terminal_state', 'none', 'without a till the register asks for pairing');
select pg_temp.as_user('kcash', (select token from t_dev where name = 'counter'));
select is(api.pos_register() -> 'terminal' ->> 'name', 'Counter 1', 'on the till the register names it');
select is((select array_agg(o ->> 'division_code') from jsonb_array_elements(api.pos_register() -> 'outlets') o),
          array['kitchen'], 'a Kitchen cashier sells for the Kitchen only');
select ok((select bool_and(i ->> 'division_code' = 'kitchen')
           from jsonb_array_elements(api.pos_catalogue(pg_temp.id('1')) -> 'items') i),
          'and sees only Kitchen items');
select pg_temp.as_user('both', (select token from t_dev where name = 'counter'));
select is((select array_agg(o ->> 'division_code' order by o ->> 'division_code')
           from jsonb_array_elements(api.pos_register() -> 'outlets') o),
          array['kitchen', 'store'], 'a cashier of both divisions sells for both');
select is((select count(*)::int from jsonb_array_elements(api.pos_catalogue(pg_temp.id('1')) -> 'items') i
           where i ->> 'product_id' = (select product_id::text from public.division_offerings
                                       where id = pg_temp.id('d0002'))),
          2, 'a product sold by both divisions appears once per division (ADR-023)');
select is((select array_agg((i -> 'variants' -> 0 ->> 'price_cents')::int order by i ->> 'division_code')
           from jsonb_array_elements(api.pos_catalogue(pg_temp.id('1')) -> 'items') i
           where i ->> 'product_id' = (select product_id::text from public.division_offerings
                                       where id = pg_temp.id('d0002'))),
          array[150, 100], 'each at its own division''s price');
select is((select count(*)::int from jsonb_array_elements(api.pos_catalogue(pg_temp.id('1')) -> 'items') i
           where jsonb_typeof(i -> 'category_ids') <> 'array'
              or exists (select 1 from public.sellable_items s
                         where s.offering_id::text = i ->> 'offering_id' and cardinality(s.category_ids) > 0
                           and jsonb_array_length(i -> 'category_ids') = 0)),
          0, 'every item carries its categories (migration 0022)');
select is(jsonb_array_length(api.pos_orders(jsonb_build_object('location_id', pg_temp.id('1')))), 1,
          'a cashier sees their own orders of today');
select throws_ok($$ select api.pos_orders(jsonb_build_object('location_id', pg_temp.id('1'), 'scope', 'all')) $$,
                 'P0001', 'MAKOLA_FORBIDDEN: only supervisors see every POS order', 'not everyone''s');
select is((select jsonb_array_length(o -> 'groups') from jsonb_array_elements(
             api.pos_orders(jsonb_build_object('location_id', pg_temp.id('1')))) o), 2,
          'the history shows the whole transaction');
select pg_temp.as_user('kcash', (select token from t_dev where name = 'counter'));
select throws_ok(format($$ select api.pos_order(%L) $$, pg_temp.mixed()), 'P0001', 'MAKOLA_FORBIDDEN: no such order',
                 'another cashier''s order stays private');
select pg_temp.as_user('super', (select token from t_dev where name = 'counter'));
select ok(jsonb_array_length(api.pos_orders(jsonb_build_object('location_id', pg_temp.id('1'), 'scope', 'all'))) >= 2,
          'a supervisor sees every POS order of today');
reset role;

-- ── Customers ────────────────────────────────────────────────────────────────
insert into public.customers (full_name, phone_e164, created_via) values ('Efua Mensah', '+17139864231', 'pos');
select pg_temp.as_user('kcash', (select token from t_dev where name = 'counter'));
set local role authenticated;
select ok(api.pos_find_customers(pg_temp.id('1'), '986-4231') @> '[{"name":"Efua Mensah"}]'::jsonb,
          'the cashier finds a customer by phone');
select is(jsonb_array_length(api.pos_find_customers(pg_temp.id('1'), 'x')), 0, 'one character finds nothing');
reset role;

-- ── Voids ────────────────────────────────────────────────────────────────────
select pg_temp.as_user('both', (select token from t_dev where name = 'counter'));
set local role authenticated;
insert into t_orders values ('unpaid', pg_temp.order_of('ks'));
create function pg_temp.unpaid() returns uuid language sql security definer as $$
  select (result ->> 'order_id')::uuid from t_orders where name = 'unpaid';
$$;
grant execute on function pg_temp.unpaid() to authenticated;
select throws_ok(format($$ select api.pos_void_unpaid(%L, 'Customer left') $$, pg_temp.unpaid()), 'P0001', null,
                 'a cashier cannot void');
select is(jsonb_array_length(api.pos_orders(jsonb_build_object('location_id', pg_temp.id('1'), 'unpaid', true))), 1,
          'the unpaid list shows the open, unpaid order');
select pg_temp.as_user('super', (select token from t_dev where name = 'counter'));
select throws_ok(format($$ select api.pos_void_unpaid(%L, 'Wrong') $$, pg_temp.mixed()), 'P0001',
                 'MAKOLA_TRANSITION_NOT_ALLOWED: the order has a payment; it cannot be voided', 'a paid order is not voided');
select is(api.pos_void_unpaid(pg_temp.unpaid(), 'Customer left') ->> 'payment_status', 'voided',
          'a supervisor voids an unpaid order');
reset role;
select is((select array_agg(d.code || ':' || g.status order by d.code)
           from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
           where g.order_id = pg_temp.unpaid()),
          array['kitchen:cancelled', 'store:completed'],
          'its open Kitchen group is cancelled; the Store items already handed over stay so');
select ok(exists (select 1 from public.audit_logs where action = 'order.voided' and entity_id = pg_temp.unpaid()),
          'the void is audited');

-- ── Manager approval on the till (0030, M2.8, ADR-062) ───────────────────────
update auth.users set encrypted_password = extensions.crypt('super-pass', extensions.gen_salt('bf', 4))
where id = (select auth_id from t_users where name = 'super');
create function pg_temp.payload(p_lines text, p_key uuid) returns jsonb language sql as $$
  select jsonb_build_object(
    'channel', 'pos', 'origin_app', 'pos', 'location_id', pg_temp.id('1'), 'idempotency_key', p_key,
    'groups', (select jsonb_agg(g) from (
                 select jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup') g where p_lines like '%k%'
                 union all
                 select jsonb_build_object('division_id', pg_temp.id('d2'), 'method', 'counter_handover')
                 where p_lines like '%s%') x),
    'lines', (select jsonb_agg(l) from (
                select jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0016'),
                                          'variant_id', pg_temp.id('c0151'), 'quantity', 2) l where p_lines like '%k%'
                union all
                select jsonb_build_object('division_id', pg_temp.id('d2'), 'offering_id', pg_temp.id('d0003'),
                                          'variant_id', pg_temp.id('c0021'), 'quantity', 1) where p_lines like '%s%') y));
$$;
create temp table t_ids (name text primary key, id uuid);
grant all on t_ids to authenticated;
create function pg_temp.tid(p text) returns uuid language sql security definer as $$
  select id from t_ids where name = p;
$$;
grant execute on function pg_temp.tid(text), pg_temp.payload(text, uuid) to authenticated;

select pg_temp.as_user('both', (select token from t_dev where name = 'counter'));
set local role authenticated;
insert into t_ids select 'void', (pg_temp.order_of('ks') ->> 'order_id')::uuid;
select throws_ok(format($$ select api.pos_void_unpaid(%L, 'Customer left') $$, pg_temp.tid('void')), 'P0001',
                 'MAKOLA_APPROVAL_REQUIRED: voiding this order needs a manager''s approval',
                 'a cashier''s void asks for a manager');
select is(api.create_approval('pos.order.void_unpaid', 'order', pg_temp.tid('void'), pg_temp.id('a0c1'),
                              'super', 'wrong', 'Customer left') ->> 'reason', 'invalid_credentials',
          'a wrong manager password approves nothing');
insert into t_ids select 'void_ok', (api.create_approval('pos.order.void_unpaid', 'order', pg_temp.tid('void'),
                                                         pg_temp.id('a0c1'), 'super', 'super-pass', 'Customer left')
                                     ->> 'approval_id')::uuid;
select ok(pg_temp.tid('void_ok') is not null, 'the supervisor approves at the till without signing in');
select throws_ok(format($$ select api.pos_void_unpaid(%L, 'Customer left', %L) $$, pg_temp.mixed(), pg_temp.tid('void_ok')),
                 'P0001', null, 'the approval is for that order only');
select is(api.pos_void_unpaid(pg_temp.tid('void'), 'Customer left', pg_temp.tid('void_ok')) ->> 'payment_status',
          'voided', 'with it, the cashier voids the order');
reset role;
select is((select note from public.order_events where order_id = pg_temp.tid('void') and event_type = 'voided'),
          'Customer left (approved by Super)', 'the order history names the approver');
select is((select after ->> 'approved_by' from public.audit_logs where action = 'order.voided' and entity_id = pg_temp.tid('void')),
          (select staff_id::text from t_users where name = 'super'), 'and so does the audit log');
select isnt((select used_at from public.approvals where id = pg_temp.tid('void_ok')), null, 'the approval is used up');

-- Cutoff: the Kitchen is closed now; a cashier's override needs an approval bound to the order's key.
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into t_ids values ('key', gen_random_uuid()), ('key2', gen_random_uuid());
select pg_temp.as_user('both', (select token from t_dev where name = 'counter'));
set local role authenticated;
select throws_ok(format($$ select api.place_order(%L::jsonb || '{"confirm_after_cutoff": true}') $$,
                        pg_temp.payload('k', pg_temp.tid('key'))), 'P0001',
                 'MAKOLA_OUTLET_CLOSED: the outlet is past its cutoff; a manager can approve an override',
                 'past the cutoff, a cashier cannot override alone');
insert into t_ids select 'cut_ok', (api.create_approval('pos.order.override_cutoff', 'order_request', pg_temp.tid('key'),
                                                        pg_temp.id('a0c1'), 'super', 'super-pass', null)
                                    ->> 'approval_id')::uuid;
select throws_ok(format($$ select api.quote_cart(%L::jsonb || jsonb_build_object('confirm_after_cutoff', true,
                          'cutoff_approvals', jsonb_build_object(%L, %L))) $$,
                        pg_temp.payload('k', pg_temp.tid('key2')), pg_temp.id('a0c1'), pg_temp.tid('cut_ok')),
                 'P0001', 'MAKOLA_APPROVAL_INVALID: approval unknown, used, expired or for another action',
                 'an approval does not cover another order');
select ok((api.quote_cart(pg_temp.payload('k', pg_temp.tid('key')) || jsonb_build_object('confirm_after_cutoff', true,
             'cutoff_approvals', jsonb_build_object(pg_temp.id('a0c1'), pg_temp.tid('cut_ok')))) ->> 'total_cents')::int > 0,
          'the quote accepts the approval without using it');
insert into t_ids select 'cut_order', (api.place_order(pg_temp.payload('k', pg_temp.tid('key'))
  || jsonb_build_object('confirm_after_cutoff', true,
                        'cutoff_approvals', jsonb_build_object(pg_temp.id('a0c1'), pg_temp.tid('cut_ok')))) ->> 'order_id')::uuid;
select ok(pg_temp.tid('cut_order') is not null, 'with it, the order is placed past the cutoff');
select throws_ok(format($$ select api.place_order(%L::jsonb || jsonb_build_object('confirm_after_cutoff', true,
                          'cutoff_approvals', jsonb_build_object(%L, %L))) $$,
                        pg_temp.payload('k', pg_temp.tid('key2')), pg_temp.id('a0c1'), pg_temp.tid('cut_ok')),
                 'P0001', 'MAKOLA_APPROVAL_INVALID: approval unknown, used, expired or for another action',
                 'an approval works once');
reset role;
select is((select note from public.order_events where order_id = pg_temp.tid('cut_order') and event_type = 'cutoff_overridden'),
          'Approved by Super', 'the override names the approver');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '00:00', '24:00' from generate_series(0, 6) d;

-- ── Revoked till ─────────────────────────────────────────────────────────────
update public.devices set status = 'revoked', revoked_at = now() where id = (select device_id from t_dev where name = 'pass');
update public.devices set status = 'revoked', revoked_at = now() where id = (select device_id from t_dev where name = 'counter');
select pg_temp.as_user('both', (select token from t_dev where name = 'counter'));
set local role authenticated;
select throws_ok($$ select pg_temp.order_of('k') $$, 'P0001', 'MAKOLA_DEVICE_REVOKED: this till was disconnected by a manager',
                 'a revoked till takes no orders');
select is(api.pos_register() ->> 'terminal_state', 'revoked', 'and the register says so');
reset role;
update public.devices set status = 'active', revoked_at = null where id = (select device_id from t_dev where name = 'counter');

-- ── The idle lock ────────────────────────────────────────────────────────────
select pg_temp.as_user('both', (select token from t_dev where name = 'counter'));
set local role authenticated;
select lives_ok($$ select api.pos_touch() $$, 'activity keeps the register open');
select api.pos_lock();
select is(api.pos_register() ->> 'locked', 'true', 'a locked register says so');
select throws_ok($$ select pg_temp.order_of('k') $$, 'P0001',
                 'MAKOLA_POS_LOCKED: the register is locked; enter your password to continue', 'and takes no orders');
select throws_ok($$ select api.pos_touch() $$, 'P0001', null, 'activity does not unlock it');
select throws_ok($$ select api.pos_unlock((select session_id from t_users where name = 'both')) $$, '42501', null,
                 'only the server unlocks, after checking the password');
reset role;
set local role service_role;
select lives_ok($$ select api.pos_unlock((select session_id from t_users where name = 'both')) $$,
                'the server unlocks the session');
reset role;
select pg_temp.as_user('both', (select token from t_dev where name = 'counter'));
set local role authenticated;
select is(api.pos_register() ->> 'locked', 'false', 'and the register opens again');
select pg_temp.as_user('mgr', null, 'aal2');
select lives_ok($$ select api.my_access() $$, 'an Admin session is never POS-locked');
reset role;

select * from finish();
rollback;
