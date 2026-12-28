-- Stock, add-on orders and the audit log (0055; roadmap M3.7; ADR-080): receiving,
-- adjusting and counting with their permissions, sold out at zero on the menu, add-ons made
-- only at the till for an open order, and the audit log for the admin only.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(70);

-- Guests order through the server's key since 0137 (ADR-130): this stands in for the server.
create function pg_temp.guest_order(p jsonb, p_client_hash text default null) returns jsonb
language sql security definer as $guest$ select api.place_guest_order(p, p_client_hash) $guest$;
grant execute on function pg_temp.guest_order(jsonb, text) to anon, authenticated;

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- The Kitchen outlet (a0c1) is open all day; tills need no registered terminal here.
delete from public.division_location_special_hours where division_location_id = pg_temp.id('a0c1');
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '00:00', '24:00' from generate_series(0, 6) d;
update public.division_locations set pos_enabled = true, ordering_paused_until = null where id = pg_temp.id('a0c1');
update public.locations set require_registered_pos_terminal = false where id = pg_temp.id('1');
delete from public.offer_targets;
delete from public.offers;

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_staff(p_name text, p_role text, p_division text, p_app text default 'admin')
returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '-r29@test.invalid',
          '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 'r29-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, p_app from f;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select v_staff, r.id, (select d.id from public.divisions d where d.code = p_division),
         case when p_role = 'platform_admin' then null else pg_temp.id('1') end
  from public.roles r where r.key = p_role;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.as_staff(p_name text, p_aal text default 'aal2') returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('makola.pos_terminal_id', '', true),
         set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;

select pg_temp.add_staff('kmgr', 'division_manager', 'kitchen');
select pg_temp.add_staff('kstaff', 'division_staff', 'kitchen');
select pg_temp.add_staff('smgr', 'division_manager', 'store');
select pg_temp.add_staff('lmgr', 'location_manager', null);
select pg_temp.add_staff('admin', 'platform_admin', null);
select pg_temp.add_staff('kcash', 'cashier', 'kitchen', 'pos');

-- Sobolo (d0016 / c0151) tracks stock and sells out at zero; Coconut Rice (d0006 / c0051) does not.
update public.division_offerings set inventory_mode = 'tracked' where id = pg_temp.id('d0016');
update public.division_offerings set inventory_mode = 'untracked' where id = pg_temp.id('d0006');
update public.inventory_levels l set on_hand = 0, low_stock_at = null
from public.offering_locations ol
where ol.offering_id = pg_temp.id('d0016') and l.inventory_location_id = ol.inventory_location_id
  and l.variant_id = pg_temp.id('c0151');

create function pg_temp.p(p_extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('outlet_id', pg_temp.id('a0c1'), 'variant_id', pg_temp.id('c0151')) || p_extra;
$$;
create function pg_temp.on_hand() returns numeric language sql security definer as $$
  select coalesce((select l.on_hand from public.inventory_levels l join public.offering_locations ol
                   on ol.inventory_location_id = l.inventory_location_id
                   where ol.offering_id = pg_temp.id('d0016') and ol.division_location_id = pg_temp.id('a0c1')
                     and l.variant_id = pg_temp.id('c0151')), 0);
$$;
create function pg_temp.available() returns boolean language sql security definer as $$
  select bool_or(s.is_available) from public.sellable_items s
  where s.offering_id = pg_temp.id('d0016') and s.variant_id = pg_temp.id('c0151')
    and s.division_location_id = pg_temp.id('a0c1');
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;
grant select on t_users to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Who may see and change stock
-- ---------------------------------------------------------------------------
select pg_temp.as_staff('kstaff');
set local role authenticated;
select throws_like($$ select api.stock_levels(pg_temp.id('a0c1')) $$, 'MAKOLA_FORBIDDEN%',
                   'Kitchen staff do not see stock');
select pg_temp.as_staff('kmgr', 'aal1');
select is((api.stock_levels(pg_temp.id('a0c1')) ->> 'can_adjust')::boolean, false,
          'without the authenticator code a manager cannot adjust');
select throws_like($$ select api.adjust_stock(pg_temp.p('{"kind":"waste","quantity":1,"note":"x"}')) $$,
                   'MAKOLA_FORBIDDEN%', 'adjusting needs the authenticator code');
select pg_temp.as_staff('kmgr');
select ok((select bool_and((i ->> 'mode') = 'tracked') and count(*) = 1
           from jsonb_array_elements(api.stock_levels(pg_temp.id('a0c1')) -> 'items') i
           where i ->> 'variant_id' = pg_temp.id('c0151')::text),
          'Stock levels lists the tracked drink');
select ok(not exists (select 1 from jsonb_array_elements(api.stock_levels(pg_temp.id('a0c1')) -> 'items') i
                      where i ->> 'offering_id' = pg_temp.id('d0006')::text),
          'an untracked dish is not listed');
-- Loose weight is stock like any other (0075, ADR-089): goat meat, d0004 / c0031, per lb.
select pg_temp.as_staff('smgr');
select is((select i ->> 'unit' from jsonb_array_elements(api.stock_levels(pg_temp.id('a0c2')) -> 'items') i
           where i ->> 'variant_id' = pg_temp.id('c0031')::text), 'lb', 'an item sold by weight is listed, in lb');
select lives_ok($$ select api.receive_stock(jsonb_build_object('outlet_id', pg_temp.id('a0c2'),
                     'variant_id', pg_temp.id('c0031'), 'quantity', 12.35)) $$, 'its weight is received');
select is((select jsonb_build_array(r ->> 'unit', (r ->> 'quantity')::numeric::float)
           from jsonb_array_elements(api.stock_activity(jsonb_build_object('outlet_id', pg_temp.id('a0c2'),
                  'variant_id', pg_temp.id('c0031'), 'kind', 'receipt')) -> 'rows') r
           order by r ->> 'at' desc limit 1), '["lb", 12.35]'::jsonb, 'and the change says lb');
select pg_temp.as_staff('kmgr');
select is(pg_temp.available(), false, 'a tracked item with nothing on hand is sold out on the menu');
select throws_like($$ select api.receive_stock(jsonb_build_object('outlet_id', pg_temp.id('a0c1'),
                      'variant_id', pg_temp.id('c0051'), 'quantity', 1)) $$,
                   '%does not track stock here%', 'an untracked item cannot be received');

-- ---------------------------------------------------------------------------
-- Receive, adjust, count, low-stock line
-- ---------------------------------------------------------------------------
select throws_like($$ select api.receive_stock(pg_temp.p('{"quantity":0}')) $$, 'MAKOLA_INVALID_INPUT%',
                   'receiving needs a positive quantity');
select throws_like($$ select api.receive_stock(pg_temp.p('{"quantity":100001}')) $$, 'MAKOLA_INVALID_INPUT%',
                   'at most 100,000 at once');
select throws_like($$ select api.receive_stock(pg_temp.p('{"quantity":1.2345}')) $$, 'MAKOLA_INVALID_INPUT%',
                   'up to three decimals');
select throws_like($$ select api.receive_stock(pg_temp.p('{"quantity":1,"price":5}')) $$, 'MAKOLA_INVALID_INPUT%',
                   'unknown keys are refused');
select is((api.receive_stock(pg_temp.p('{"quantity":12,"unit_cost_cents":125,"note":"Morning delivery"}'))
           ->> 'on_hand')::numeric, 12::numeric, 'receiving 12 gives 12 on hand');
select is(pg_temp.available(), true, 'received stock puts the item back on the menu');
select is((select m.unit_cost_cents from public.inventory_movements m
           where m.variant_id = pg_temp.id('c0151') and m.reason = 'receipt' order by m.created_at desc limit 1),
          125::bigint, 'the receipt keeps its cost');
reset role;
select is((select count(*)::int from public.audit_logs a where a.action = 'inventory.received'
             and a.actor_id = (select auth_id from t_users where name = 'kmgr')), 1, 'receiving is audited');
select pg_temp.as_staff('kmgr');
set local role authenticated;

select throws_like($$ select api.adjust_stock(pg_temp.p('{"kind":"waste","quantity":2}')) $$,
                   '%give a reason%', 'an adjustment needs a reason');
select throws_like($$ select api.adjust_stock(pg_temp.p('{"kind":"theft","quantity":2,"note":"x"}')) $$,
                   '%waste or correction%', 'only waste or a correction');
select throws_like($$ select api.adjust_stock(pg_temp.p('{"kind":"waste","quantity":-2,"note":"x"}')) $$,
                   'MAKOLA_INVALID_INPUT%', 'waste is a positive quantity');
select is((api.adjust_stock(pg_temp.p('{"kind":"waste","quantity":2,"note":"Broken bottles"}')) ->> 'on_hand')::numeric,
          10::numeric, 'waste takes stock away');
select is((api.adjust_stock(pg_temp.p('{"kind":"correction","quantity":-3,"note":"Miscount"}')) ->> 'on_hand')::numeric,
          7::numeric, 'a correction can take away');
select is((api.adjust_stock(pg_temp.p('{"kind":"correction","quantity":1,"note":"Found one"}')) ->> 'on_hand')::numeric,
          8::numeric, 'a correction can add');
select throws_like($$ select api.adjust_stock(pg_temp.p('{"kind":"waste","quantity":9,"note":"x"}')) $$,
                   '%only 8 on hand%', 'an item that sells out at zero cannot go below zero');

select is((api.count_stock(pg_temp.p('{"counted":9}')) ->> 'on_hand')::numeric, 9::numeric,
          'a count sets the figure');
select is((select m.quantity from public.inventory_movements m
           where m.variant_id = pg_temp.id('c0151') and m.reason = 'count' order by m.created_at desc, m.id desc limit 1),
          1::numeric, 'the count records the difference');
select api.count_stock(pg_temp.p('{"counted":9}'));
reset role;
select is((select count(*)::int from public.inventory_movements m
           where m.variant_id = pg_temp.id('c0151') and m.reason = 'count'
             and m.actor_id = (select auth_id from t_users where name = 'kmgr')), 1,
          'a count that matches adds no movement');
select is((select count(*)::int from public.audit_logs a where a.action = 'inventory.counted'
             and a.actor_id = (select auth_id from t_users where name = 'kmgr')), 2, 'every count is audited');
select pg_temp.as_staff('kmgr');
set local role authenticated;

select lives_ok($$ select api.set_low_stock(pg_temp.p('{"low_stock_at":10}')) $$, 'a manager sets a low-stock line');
select is((select trim_scale((i ->> 'on_hand')::numeric) || '/' || trim_scale((i ->> 'low_stock_at')::numeric)
           from jsonb_array_elements(api.stock_levels(pg_temp.id('a0c1')) -> 'items') i
           where i ->> 'variant_id' = pg_temp.id('c0151')::text), '9/10', 'Stock levels gives on hand and the line');
select lives_ok($$ select api.set_low_stock(pg_temp.p('{"low_stock_at":null}')) $$, 'and clears it');
select is((select i ->> 'low_stock_at' from jsonb_array_elements(api.stock_levels(pg_temp.id('a0c1')) -> 'items') i
           where i ->> 'variant_id' = pg_temp.id('c0151')::text), null, 'no line after clearing');

select is(jsonb_array_length(api.stock_activity(jsonb_build_object('outlet_id', pg_temp.id('a0c1'),
            'kind', 'adjustment')) -> 'rows') >= 3, true, 'Adjustments lists waste and corrections');
select ok((select bool_and(r ->> 'reason' = 'receipt')
           from jsonb_array_elements(api.stock_activity(jsonb_build_object('outlet_id', pg_temp.id('a0c1'),
             'kind', 'receipt')) -> 'rows') r), 'Receiving lists only receipts');
select is((select r ->> 'who' from jsonb_array_elements(api.stock_activity(jsonb_build_object(
             'outlet_id', pg_temp.id('a0c1'), 'variant_id', pg_temp.id('c0151'), 'kind', 'receipt')) -> 'rows') r
           limit 1), 'Kmgr', 'a change shows who made it');
-- Page numbers (0109): one list over several outlets, each of them checked.
select throws_like($$ select api.stock_activity(jsonb_build_object('page', 1,
             'outlet_ids', jsonb_build_array(pg_temp.id('a0c1'), pg_temp.id('a0c2')))) $$, 'MAKOLA_FORBIDDEN%',
          'a Kitchen manager cannot list the Store''s changes beside their own');

-- Keep selling at zero: the item stays on the menu and can go below zero.
reset role;
update public.division_offerings set inventory_mode = 'tracked_allow_negative' where id = pg_temp.id('d0016');
select pg_temp.as_staff('kmgr');
set local role authenticated;
select is((api.adjust_stock(pg_temp.p('{"kind":"waste","quantity":10,"note":"Spoiled"}')) ->> 'on_hand')::numeric,
          (-1)::numeric, 'an item that keeps selling can go below zero');
select is(pg_temp.available(), true, 'and stays on the menu');
select is((select trim_scale((i ->> 'on_hand')::numeric) || ' ' || (i ->> 'mode')
           from jsonb_array_elements(api.stock_levels(pg_temp.id('a0c1')) -> 'items') i
           where i ->> 'variant_id' = pg_temp.id('c0151')::text), '-1 tracked_allow_negative',
          'Stock levels shows it below zero, keeping selling');
reset role;
update public.division_offerings set inventory_mode = 'untracked' where id = pg_temp.id('d0016');

-- ---------------------------------------------------------------------------
-- Add-on orders: at the till, for an open order of this location
-- ---------------------------------------------------------------------------
create function pg_temp.till(p_extra jsonb default '{}') returns jsonb language sql as $$
  select api.place_order(jsonb_build_object(
    'channel', 'pos', 'origin_app', 'pos', 'location_id', pg_temp.id('1'), 'idempotency_key', gen_random_uuid(),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup')),
    'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0006'),
                                                  'variant_id', pg_temp.id('c0051'), 'quantity', 1))) || p_extra);
$$;
create temp table t_orders (name text primary key, id uuid, number text);
grant all on t_orders to authenticated, anon;
grant execute on function pg_temp.till(jsonb) to authenticated, anon;

select pg_temp.as_staff('kcash', 'aal1');
set local role authenticated;
insert into t_orders select 'first', (r ->> 'order_id')::uuid, null
from pg_temp.till('{"customer":{"name":"Abena"}}') r;
insert into t_orders select 'addon', (r ->> 'order_id')::uuid, null
from pg_temp.till(jsonb_build_object('related_order_id', (select id from t_orders where name = 'first'))) r;
insert into t_orders select 'second', (r ->> 'order_id')::uuid, null
from pg_temp.till(jsonb_build_object('related_order_id', (select id from t_orders where name = 'addon'))) r;
reset role;
update t_orders t set number = o.display_number from public.orders o where o.id = t.id;

select is((select related_order_id from public.orders where id = (select id from t_orders where name = 'addon')),
          (select id from t_orders where name = 'first'), 'an add-on links to its order');
select is((select related_order_id from public.orders where id = (select id from t_orders where name = 'second')),
          (select id from t_orders where name = 'first'), 'an add-on to an add-on links to the first order');
select is((select contact_name from public.orders where id = (select id from t_orders where name = 'addon')),
          'Abena', 'an add-on takes the order''s customer');
select isnt((select display_number from public.orders where id = (select id from t_orders where name = 'addon')),
            (select number from t_orders where name = 'first'), 'an add-on has its own number');
select is(private.pos_order_json((select id from t_orders where name = 'addon')) ->> 'addon_to',
          (select number from t_orders where name = 'first'), 'the till shows "Add-on to" the first order');
-- Both add-ons are placed in this one transaction (the same placed_at), so compare as sets.
select is((select array_agg(x order by x) from jsonb_array_elements_text(
             private.pos_order_json((select id from t_orders where name = 'first')) -> 'addons') x),
          (select array_agg(number order by number) from t_orders where name in ('addon', 'second')),
          'the first order lists its add-ons');
select is(private.kds_ticket((select g from public.fulfillment_groups g
                              where g.order_id = (select id from t_orders where name = 'addon')), null::uuid[]) ->> 'addon_to',
          (select number from t_orders where name = 'first'), 'the kitchen ticket says "Add-on to"');

-- Ready, cancelled or unknown: no add-on.
update public.fulfillment_groups set status = 'ready', ready_at = now()
where order_id = (select id from t_orders where name = 'first');
select pg_temp.as_staff('kcash', 'aal1');
set local role authenticated;
select throws_like($$ select pg_temp.till(jsonb_build_object('related_order_id', (select id from t_orders where name = 'first'))) $$,
                   '%is ready or closed; start a new order%', 'an order the kitchen has finished takes no add-on');
select throws_like($$ select pg_temp.till(jsonb_build_object('related_order_id', gen_random_uuid())) $$,
                   '%that order is not open here%', 'an unknown order takes no add-on');
reset role;
update public.orders set status = 'cancelled' where id = (select id from t_orders where name = 'addon');
select pg_temp.as_staff('kcash', 'aal1');
set local role authenticated;
select throws_like($$ select pg_temp.till(jsonb_build_object('related_order_id', (select id from t_orders where name = 'addon'))) $$,
                   '%that order is not open here%', 'a cancelled order takes no add-on');
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('request.headers', '{}', true);
set local role anon;
select throws_like($$ select pg_temp.guest_order(jsonb_build_object(
    'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'), 'idempotency_key', gen_random_uuid(),
    'customer', jsonb_build_object('name', 'Guest', 'email', 'guest-r29@test.invalid'),
    'related_order_id', (select id from t_orders where name = 'second'),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup',
      'scheduled_for', (select min((x #>> '{}')::timestamptz) from jsonb_array_elements(api.pickup_times('kitchen') -> 'slots') x))),
    'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0006'),
                                                  'variant_id', pg_temp.id('c0051'), 'quantity', 1)))) $$,
                   '%items are added to an order at the till%', 'add-ons are not made online');
reset role;

-- ---------------------------------------------------------------------------
-- The audit log: the admin only, with the authenticator code
-- ---------------------------------------------------------------------------
select is((select array_agg(r.key order by r.key) from public.role_permissions rp
           join public.roles r on r.id = rp.role_id where rp.permission_key = 'audit.view'),
          array['platform_admin']::text[], 'only the admin role holds audit.view');
-- A sign-in is written before the session exists (actor "system"); the log names the person (0056).
select set_config('request.jwt.claims', '', true), set_config('request.headers', '{}', true);
select private.audit('staff.signed_in', 'staff_member', (select staff_id from t_users where name = 'kmgr'));
select pg_temp.as_staff('kmgr');
set local role authenticated;
select throws_like($$ select api.audit_log() $$, 'MAKOLA_FORBIDDEN%', 'a division manager cannot read the audit log');
select pg_temp.as_staff('lmgr');
select throws_like($$ select api.audit_log() $$, 'MAKOLA_FORBIDDEN%', 'a location manager cannot read the audit log');
select pg_temp.as_staff('admin', 'aal1');
select throws_like($$ select api.audit_log() $$, 'MAKOLA_FORBIDDEN%', 'the admin needs the authenticator code');
select pg_temp.as_staff('admin');
select ok(jsonb_array_length(api.audit_log() -> 'entries') > 0, 'the admin reads the audit log');
select ok((select bool_and(e ->> 'action' like 'inventory.%')
           from jsonb_array_elements(api.audit_log('{"area":"inventory"}') -> 'entries') e),
          'the area filter keeps one area');
select ok((select bool_and(e ->> 'who' = 'Kmgr') and count(*) >= 8
           from jsonb_array_elements(api.audit_log(jsonb_build_object(
             'staff_id', (select staff_id from t_users where name = 'kmgr'))) -> 'entries') e),
          'the person filter keeps one person''s changes');
select is((select e ->> 'who' from jsonb_array_elements(api.audit_log(jsonb_build_object(
             'staff_id', (select staff_id from t_users where name = 'kmgr'), 'area', 'staff')) -> 'entries') e
           where e ->> 'action' = 'staff.signed_in' and e ->> 'actor_kind' = 'system'), 'Kmgr',
          'a sign-in names the person and matches the person filter');
select is(jsonb_array_length(api.audit_log(jsonb_build_object(
            'from', (current_date + 2)::text)) -> 'entries'), 0, 'nothing is dated after today');
select ok((select bool_and((e ->> 'at')::timestamptz < (f ->> 'at')::timestamptz
                           or ((e ->> 'at') = (f ->> 'at') and (e ->> 'id') < (f ->> 'id')))
           from (select api.audit_log('{"area":"inventory"}') -> 'entries' -> 0 as f) first,
                jsonb_array_elements(api.audit_log(jsonb_build_object('area', 'inventory',
                  'before_at', (api.audit_log('{"area":"inventory"}') -> 'entries' -> 0 ->> 'at'),
                  'before_id', (api.audit_log('{"area":"inventory"}') -> 'entries' -> 0 ->> 'id'))) -> 'entries') e),
          'the next page starts after the last entry shown');
select throws_like($$ select api.audit_log('{"area":"inventory.received"}') $$, '%unknown area%',
                   'an area is one word');
select throws_like($$ select api.audit_log('{"from":"22/12/2026"}') $$, '%YYYY-MM-DD%', 'dates are YYYY-MM-DD');
select throws_like($$ select api.audit_log('{"before_at":"2026-12-22T00:00:00Z"}') $$, '%go together%',
                   'paging needs both the time and the id');
select throws_like($$ select api.audit_log('{"who":"x"}') $$, 'MAKOLA_INVALID_INPUT%', 'unknown filters are refused');
select is((api.audit_log('{"area":"inventory","page":1}') ->> 'total')::int,
          (select count(*)::int from generate_series(1, 200) n,
                  jsonb_array_elements(api.audit_log(jsonb_build_object('area', 'inventory', 'page', n)) -> 'entries')),
          'the total is what all the pages hold (0109)');
select is(api.audit_log() -> 'total', 'null'::jsonb, 'nothing is counted for a caller that does not page');
select throws_like($$ select api.audit_log('{"page":0}') $$, '%a number from 1%', 'pages start at 1');
select is((api.stock_activity(jsonb_build_object('page', 1,
             'outlet_ids', jsonb_build_array(pg_temp.id('a0c1'), pg_temp.id('a0c2')))) ->> 'total')::int,
          (api.stock_activity(jsonb_build_object('page', 1, 'outlet_id', pg_temp.id('a0c1'))) ->> 'total')::int
          + (api.stock_activity(jsonb_build_object('page', 1, 'outlet_id', pg_temp.id('a0c2'))) ->> 'total')::int,
          'both outlets'' changes are one list with one count');
select throws_like($$ select api.stock_activity('{"page":1,"outlet_ids":["x"]}') $$, '%outlet_ids are ids%',
                   'an outlet is an id');
reset role;

select * from finish();
rollback;
