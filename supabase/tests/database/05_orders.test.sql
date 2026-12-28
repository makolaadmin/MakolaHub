-- Order core (DATABASE_DESIGN §7–§8; roadmap M1.5 acceptance criteria).
-- Server-side repricing, idempotency, mixed orders, immutable snapshots, the state
-- machine, scheduled release, allocation (10,000-cart property test), division
-- visibility, per-location numbering, counter payments and realtime signals.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(106);

-- Guests order through the server's key since 0137 (ADR-130): this stands in for the server.
create function pg_temp.guest_order(p jsonb, p_client_hash text default null) returns jsonb
language sql security definer as $guest$ select api.place_guest_order(p, p_client_hash) $guest$;
grant execute on function pg_temp.guest_order(jsonb, text) to anon, authenticated;
-- Today's numbers so far (a dev database may already hold today's orders): the next is base + 1.
-- Cloud orders count from 5001 (ADR-076); the counter holds how many were issued.
select 5000 + coalesce((select issued from private.order_counters where location_id = '00000000-0000-4000-8000-000000000001'
                  and business_date = (now() at time zone 'America/Chicago')::date and origin = 'cloud'), 0) as base \gset

-- The local dev seed (supabase/seed/03_dev_staff.sql) uses the same usernames as
-- these fixtures. Rename its accounts inside this transaction (rolled back below).
update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres; rolled back at the end)
-- ---------------------------------------------------------------------------
create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- Both L1 outlets open around the clock, online and at the POS.
delete from public.division_location_hours where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select o, d, '00:00', '24:00' from unnest(array[pg_temp.id('a0c1'), pg_temp.id('a0c2')]) o, generate_series(0, 6) d;
update public.division_locations
set online_ordering_enabled = true, pos_enabled = true, pickup_enabled = true,
    allowed_pos_methods = '{pickup,counter_handover}'
where id = pg_temp.id('a0c2');
-- The Kitchen accepts till orders by itself (the seed's setting; set here so a change in Admin cannot break the run).
update public.division_locations set auto_accept_pos = true where id = pg_temp.id('a0c1');

-- A second location (L2) with a Kitchen outlet selling water.
insert into public.locations (id, code, name, address_line1, city, region, postal_code, timezone, order_prefix,
                              require_registered_pos_terminal)
values (pg_temp.id('2'), 'test-second', 'Second site', '1 Test St', 'Houston', 'TX', '77001', 'America/Chicago',
        'MKB', false);
insert into public.division_locations (id, division_id, location_id, online_ordering_enabled, pos_enabled)
values (pg_temp.id('a0c3'), pg_temp.id('d1'), pg_temp.id('2'), true, true);
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c3'), d, '00:00', '24:00' from generate_series(0, 6) d;
update public.offering_locations set is_listed = true
where offering_id = pg_temp.id('d0002') and division_location_id = pg_temp.id('a0c3');
insert into public.tax_rates (location_id, tax_category_id, rate_bps, effective)
select pg_temp.id('2'), tc.id, 825, tstzrange('2026-01-01', null) from public.tax_categories tc;

-- People
create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);

create function pg_temp.add_user(p_name text, p_type text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@test.invalid',
          case when p_type is null then '{}'::jsonb else jsonb_build_object('account_type', p_type) end,
          jsonb_build_object('full_name', initcap(p_name)), now(), now());
  if p_type = 'staff' then
    insert into public.staff_members (auth_user_id, username, display_name, status)
    values (v_auth, p_name, initcap(p_name), 'active') returning id into v_staff;
  end if;
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  if v_staff is not null then
    with f as (insert into private.staff_session_families (staff_member_id, started_at)
               values (v_staff, now() - interval '0') returning id)
    insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  end if;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;

create function pg_temp.assign(p_name text, p_role text, p_division text) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id('1')
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;

create function pg_temp.as_user(p_name text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
    'app_metadata', case when u.staff_id is null then '{}'::jsonb else '{"account_type":"staff"}'::jsonb end
  )::text, true)
  from t_users u where u.name = p_name;
$$;

create function pg_temp.as_anon() returns void language sql as $$
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
$$;

select pg_temp.add_user(n, 'staff') from unnest(array['kstaff', 'sstaff', 'smgr', 'kcash', 'sup', 'locmgr']) n;
select pg_temp.add_user(n, null) from unnest(array['cust1', 'cust2']) n;
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
select pg_temp.assign('sstaff', 'division_staff', 'store');
select pg_temp.assign('smgr', 'division_manager', 'store');
select pg_temp.assign('kcash', 'cashier', 'kitchen');
select pg_temp.assign('sup', 'pos_supervisor', null);
select pg_temp.assign('locmgr', 'location_manager', null);

-- Payload builders
create temp table t_ids (name text primary key, id uuid not null);
insert into t_ids select 'beef', id from public.modifier_options where name = 'Beef';
insert into t_ids select 'chicken', id from public.modifier_options where name = 'Chicken';

create function pg_temp.grp(p_division text, p_method text default 'pickup', p_extra jsonb default '{}')
returns jsonb language sql as $$
  select jsonb_build_object('division_id', pg_temp.id(p_division), 'method', p_method) || p_extra;
$$;

create function pg_temp.ln(p_division text, p_offering text, p_variant text, p_qty jsonb, p_mods jsonb default '[]')
returns jsonb language sql as $$
  select jsonb_build_object('division_id', pg_temp.id(p_division), 'offering_id', pg_temp.id(p_offering),
                            'variant_id', pg_temp.id(p_variant), 'quantity', p_qty, 'modifier_option_ids', p_mods);
$$;

create function pg_temp.jollof(p_qty integer default 1, p_mod text default 'beef') returns jsonb language sql as $$
  select pg_temp.ln('d1', 'd0001', 'c0011', to_jsonb(p_qty),
                    coalesce((select jsonb_agg(id) from t_ids where name = p_mod), '[]'));
$$;

create function pg_temp.ord(p_channel text, p_groups jsonb, p_lines jsonb, p_extra jsonb default '{}')
returns jsonb language sql volatile as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'channel', p_channel,
    'origin_app', case when p_channel = 'online' then 'kitchen' end,
    'location_id', pg_temp.id('1'),
    'customer', case when p_channel = 'online' then '{"name":"Ama Guest","email":"ama@test.invalid"}'::jsonb end,
    'idempotency_key', gen_random_uuid(),
    'groups', p_groups, 'lines', p_lines)) || p_extra;
$$;

-- The tests switch roles; these helpers stay callable under each of them.
grant select on t_users, t_ids to anon, authenticated, service_role;
grant execute on function pg_temp.id(text), pg_temp.as_user(text, text), pg_temp.as_anon()
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Pure functions: allocation, derived status, 10,000-cart property test
-- ---------------------------------------------------------------------------
select is(private.allocate(100, '{1,1,1}'), '{34,33,33}'::bigint[], 'allocate: largest remainder, ties to the first');
select is(private.allocate(7, '{0,5,0,2}'), '{0,5,0,2}'::bigint[], 'allocate: zero weights get nothing');
select is(private.derive_order_status('{ready,cancelled}', '{null,null}'), 'ready', 'status: ready + cancelled → ready');
select is(private.derive_order_status('{completed,pending}', '{null,null}'), 'in_progress',
          'status: completed + pending → in_progress');
select is(private.derive_order_status('{held,held}', '{scheduled,scheduled}'), 'scheduled', 'status: all scheduled');
select is(private.derive_order_status('{held,pending}', '{scheduled,null}'), 'placed', 'status: held + pending → placed');
select is(private.derive_order_status('{completed,cancelled}', '{null,null}'), 'completed',
          'status: completed + cancelled → completed');

create temp table t_carts as
select c.n,
       floor(random() * 3000)::bigint as discount,
       case when c.n % 3 = 0 then floor(random() * 2500)::integer else 0 end as tip,
       jsonb_build_object(
         'groups', jsonb_build_array(
           jsonb_build_object('index', 1, 'method', 'pickup'),
           jsonb_build_object('index', 2, 'method', 'delivery', 'delivery_fee_cents', 499,
                              'delivery_minimum_cents', 0, 'free_delivery_threshold_cents', 4000,
                              'delivery_fee_taxable', false)),
         'lines', (
           select jsonb_agg(jsonb_build_object(
             'index', l,
             'group_index', case when l = 1 then 2 else 1 + floor(random() * 2)::integer end,
             'unit_price_cents', floor(random() * 4000)::integer,
             'modifiers_unit_cents', floor(random() * 300)::integer,
             'quantity', case when random() < 0.3 then round((0.01 + random() * 4)::numeric, 2)
                              else (1 + floor(random() * 5))::numeric end,
             'tax_category_code', (array['prepared_food', 'grocery_exempt', 'general_merchandise'])[1 + l % 3],
             'tax_rate_bps', (array[825, 0, 700])[1 + l % 3]))
           from generate_series(1, 1 + c.n % 7) l)) as cart
from generate_series(1, 10000) c(n);

create temp table t_priced as select n, discount, tip, private.price_cart(cart, discount, tip) as p from t_carts;

select is((
  select count(*) from t_priced t
  cross join lateral (
    select sum((l ->> 'line_subtotal_cents')::bigint) sub, sum((l ->> 'order_discount_alloc_cents')::bigint) alloc,
           sum((l ->> 'tax_cents')::bigint) tax,
           bool_or((l ->> 'line_total_cents')::bigint
                   <> (l ->> 'taxable_cents')::bigint + (l ->> 'tax_cents')::bigint
                   or (l ->> 'taxable_cents')::bigint < 0) bad_line
    from jsonb_array_elements(t.p -> 'lines') l) ls
  where ls.bad_line
     or (t.p ->> 'discount_cents')::bigint <> least(t.discount, ls.sub)
     or ls.alloc <> (t.p ->> 'discount_cents')::bigint
     or ls.tax <> (t.p ->> 'tax_cents')::bigint
     or (t.p ->> 'total_cents')::bigint <> (t.p ->> 'subtotal_cents')::bigint - (t.p ->> 'discount_cents')::bigint
          + (t.p ->> 'tax_cents')::bigint + (t.p ->> 'fee_cents')::bigint + (t.p ->> 'tip_cents')::bigint
     -- each group's amounts are exactly its lines'
     or exists (
       select 1 from jsonb_array_elements(t.p -> 'groups') g
       where (g ->> 'tax_cents')::bigint <> (
               select coalesce(sum((l ->> 'tax_cents')::bigint), 0) from jsonb_array_elements(t.p -> 'lines') l
               where l ->> 'group_index' = g ->> 'index')
          or (g ->> 'discount_cents')::bigint <> (
               select coalesce(sum((l ->> 'order_discount_alloc_cents')::bigint), 0)
               from jsonb_array_elements(t.p -> 'lines') l where l ->> 'group_index' = g ->> 'index'))
     -- tax per (group, category) is the half-up rounded rate on its taxable sum
     or exists (
       select 1 from jsonb_array_elements(t.p -> 'lines') l
       group by l ->> 'group_index', l ->> 'tax_rate_bps'
       having sum((l ->> 'tax_cents')::bigint)
              <> round(sum((l ->> 'taxable_cents')::bigint)::numeric * (l ->> 'tax_rate_bps')::integer / 10000))
     -- each discount share is within one cent of its exact pro-rata share
     or exists (
       select 1 from jsonb_array_elements(t.p -> 'lines') l
       where ls.sub > 0 and abs((l ->> 'order_discount_alloc_cents')::numeric
               - (t.p ->> 'discount_cents')::numeric * (l ->> 'line_subtotal_cents')::bigint / ls.sub) >= 1)
), 0::bigint, 'property: 10,000 random carts allocate discounts and taxes that sum exactly');

-- ---------------------------------------------------------------------------
-- POS terminal requirement (ADR-031): refused until devices exist
-- ---------------------------------------------------------------------------
select pg_temp.ord('pos', jsonb_build_array(pg_temp.grp('d1')), jsonb_build_array(pg_temp.jollof())) as pos_k \gset
select pg_temp.as_user('sup');
set local role authenticated;
select throws_like(format('select api.place_order(%L::jsonb)', :'pos_k'), '%MAKOLA_DEVICE_UNAUTHORIZED%',
                   'a location that requires a registered terminal refuses POS orders');
reset role;
update public.locations set require_registered_pos_terminal = false where id = pg_temp.id('1');

-- ---------------------------------------------------------------------------
-- A mixed online guest order: one parent, two groups, division prices
-- ---------------------------------------------------------------------------
select pg_temp.ord('online',
  jsonb_build_array(pg_temp.grp('d1'), pg_temp.grp('d2')),
  jsonb_build_array(pg_temp.jollof(2), pg_temp.ln('d1', 'd0002', 'c0021', '1'), pg_temp.ln('d2', 'd0003', 'c0021', '2'))
) as mixed \gset

select pg_temp.as_anon();
set local role anon;
select pg_temp.guest_order(:'mixed') as mixed_result \gset
reset role;
select (:'mixed_result'::jsonb) ->> 'order_id' as mixed_id, (:'mixed_result'::jsonb) ->> 'public_token' as mixed_token \gset
select total_cents as mixed_total from public.orders where id = :'mixed_id' \gset
select id as kgroup from public.fulfillment_groups where order_id = :'mixed_id' and division_id = pg_temp.id('d1') \gset
select id as sgroup from public.fulfillment_groups where order_id = :'mixed_id' and division_id = pg_temp.id('d2') \gset
-- Runs the commit-time totals checks now, then defers them again for later orders.
set constraints all immediate;
set constraints all deferred;

select is((select array_agg(label order by label) from public.fulfillment_groups where order_id = :'mixed_id'),
          array[(:base + 1) || '-K', (:base + 1) || '-S'], 'a mixed order has one group per division under one parent');
select is((select array_agg(i.unit_price_cents order by i.unit_price_cents) from public.order_items i
           join public.fulfillment_groups g on g.id = i.fulfillment_group_id
           where g.order_id = :'mixed_id' and i.variant_id = pg_temp.id('c0021')),
          '{100,150}'::bigint[], 'the same water is priced per division: $1.00 Store, $1.50 Kitchen');
select is((select (i.unit_price_cents, i.modifiers_unit_cents, i.line_subtotal_cents)::text from public.order_items i
           where i.fulfillment_group_id = :'kgroup' and i.variant_id = pg_temp.id('c0011')),
          '(1299,100,2798)', 'jollof with beef: unit, modifier and subtotal snapshots');
select is((select o.total_cents from public.orders o where o.id = :'mixed_id'),
          (select sum(g.total_cents)::bigint from public.fulfillment_groups g where g.order_id = :'mixed_id'),
          'the order total is the sum of its groups');
select is((select sum(i.line_total_cents)::bigint from public.order_items i
           join public.fulfillment_groups g on g.id = i.fulfillment_group_id where g.order_id = :'mixed_id'),
          (select o.total_cents from public.orders o where o.id = :'mixed_id'),
          'line totals sum to the order total (no fees or tips)');
select is((select (status, payment_status, channel, origin_app)::text from public.orders where id = :'mixed_id'),
          '(placed,pending,online,kitchen)', 'a new online order is placed with a pending pay-at-pickup');
select is((select (method, status, amount_cents)::text from public.payments where order_id = :'mixed_id'),
          (select '(pay_at_pickup,pending,' || total_cents || ')' from public.orders where id = :'mixed_id'),
          'one pay-at-pickup payment for the whole order');
select is((select on_hand from public.inventory_levels
           where inventory_location_id = pg_temp.id('1c2') and variant_id = pg_temp.id('c0021')),
          46.000, 'tracked Store water is decremented by the sale');
select is((select count(*) from public.inventory_movements m join public.order_items i on i.id = m.order_item_id
           where i.fulfillment_group_id = :'sgroup' and m.reason = 'sale' and m.quantity = -2), 1::bigint,
          'the sale movement points at the order item');
select is((select count(*) from public.notification_outbox
           where dedupe_key = 'order_confirmation:' || :'mixed_id' and recipient = 'ama@test.invalid'), 1::bigint,
          'a confirmation email is queued in the same transaction');
select is((select count(*) from public.order_events where order_id = :'mixed_id'), 3::bigint,
          'events: placed plus one per group');
select ok((select count(*) from realtime.messages where topic = 'outlet:' || pg_temp.id('a0c1')) > 0,
          'a data-free signal is sent to the Kitchen outlet topic');
select is((select payload from realtime.messages where topic = 'outlet:' || pg_temp.id('a0c2') order by inserted_at desc
           limit 1) - 'group_id' - 'id', '{"kind":"group_changed","v":1}'::jsonb,
          'signals carry only an id and a version');
select ok(:'mixed_token' ~ '^[0-9a-f]{64}$', 'a guest gets a tracking token');

-- Guest tracking
select pg_temp.as_anon();
set local role anon;
select is(api.get_order_by_token(:'mixed_token') ->> 'order_ref',
          (select 'MK-' || to_char(now() at time zone 'America/Chicago', 'YYMMDD') || '-' || (:base + 1)),
          'the token finds the order (ref is prefix-date-number)');
select ok(not (api.get_order_by_token(:'mixed_token') ? 'contact_email'), 'the token view has no contact details');
select throws_like(format('select api.get_order_by_token(%L)', repeat('0', 64)), '%MAKOLA_FORBIDDEN%',
                   'an unknown token finds nothing');

-- Idempotency
select is(pg_temp.guest_order(:'mixed') ->> 'order_id', :'mixed_id', 'the same key and payload return the same order');
select is(pg_temp.guest_order(:'mixed') ->> 'public_token', :'mixed_token', 'a replay returns the same token');
select throws_like(format('select pg_temp.guest_order(%L::jsonb)', jsonb_set(:'mixed'::jsonb, '{customer_note}', '"x"')),
                   '%MAKOLA_IDEMPOTENCY_CONFLICT%', 'the same key with a different payload is a conflict');

-- The server prices; the client cannot
reset role;
select pg_temp.ord('online', jsonb_build_array(pg_temp.grp('d1')),
  jsonb_build_array(pg_temp.ln('d1', 'd0002', 'c0021', '1') || '{"unit_price_cents":1}')) as priced_line \gset
select pg_temp.ord('online', jsonb_build_array(pg_temp.grp('d1')),
  jsonb_build_array(pg_temp.ln('d1', 'd0002', 'c0021', '1')), '{"total_cents":1}') as priced_order \gset
select pg_temp.ord('online', jsonb_build_array(pg_temp.grp('d1')),
  jsonb_build_array(pg_temp.ln('d1', 'd0002', 'c0021', '1')), '{"expected_total_cents":150}') as stale_total \gset
select pg_temp.ord('online', jsonb_build_array(pg_temp.grp('d1')),
  jsonb_build_array(pg_temp.ln('d1', 'd0002', 'c0021', '1')), '{"expected_total_cents":162}') as right_total \gset
select pg_temp.ord('online', jsonb_build_array(pg_temp.grp('d2')),
  jsonb_build_array(pg_temp.ln('d2', 'd0004', 'c0031', '1.25'))) as weighed_online \gset
select pg_temp.ord('online', jsonb_build_array(pg_temp.grp('d2')),
  jsonb_build_array(pg_temp.ln('d2', 'd0003', 'c0021', '50'))) as too_many \gset
select pg_temp.ord('online', jsonb_build_array(pg_temp.grp('d1')),
  jsonb_build_array(pg_temp.jollof(1, 'none'))) as no_protein \gset
select pg_temp.ord('online', jsonb_build_array(pg_temp.grp('d1')),
  jsonb_build_array(pg_temp.ln('d1', 'd0002', 'c0021', '1.5'))) as half_water \gset
select pg_temp.ord('online', jsonb_build_array(pg_temp.grp('d1'), pg_temp.grp('d2')),
  jsonb_build_array(pg_temp.jollof())) as empty_group \gset
select pg_temp.ord('online', jsonb_build_array(pg_temp.grp('d1')),
  jsonb_build_array(pg_temp.ln('d1', 'd0002', 'c0021', '1'))) as water_k \gset
select pg_temp.as_anon();
set local role anon;
select throws_like(format('select pg_temp.guest_order(%L::jsonb)', :'priced_line'), '%MAKOLA_INVALID_INPUT%',
                   'a line carrying a price is rejected');
select throws_like(format('select pg_temp.guest_order(%L::jsonb)', :'priced_order'), '%MAKOLA_INVALID_INPUT%',
                   'an order carrying a total is rejected');
select throws_like(format('select pg_temp.guest_order(%L::jsonb)', :'stale_total'), '%MAKOLA_PRICE_CHANGED%',
                   'a stale expected total is refused with the new total');
select throws_like(format('select pg_temp.guest_order(%L::jsonb)', (:'right_total')::jsonb - 'location_id'),
                   '%MAKOLA_INVALID_INPUT%', 'with two Kitchen locations online, the order must name one');
select is(pg_temp.guest_order(:'right_total') ->> 'total_cents', '162', 'the matching expected total is accepted (150 + 12 tax)');
select throws_like(format('select pg_temp.guest_order(%L::jsonb)', :'weighed_online'), '%MAKOLA_ITEM_UNAVAILABLE%',
                   'weighed items are POS-only');
select throws_like(format('select pg_temp.guest_order(%L::jsonb)', :'too_many'), '%MAKOLA_OUT_OF_STOCK%',
                   'tracked stock cannot go negative');
select throws_like(format('select pg_temp.guest_order(%L::jsonb)', :'no_protein'), '%MAKOLA_INVALID_INPUT%',
                   'a required modifier group must be answered');
select throws_like(format('select pg_temp.guest_order(%L::jsonb)', :'half_water'), '%MAKOLA_INVALID_INPUT%',
                   'quantities follow the variant step');
select throws_like(format('select pg_temp.guest_order(%L::jsonb)', :'empty_group'), '%MAKOLA_INVALID_INPUT%',
                   'every group needs a line');
select is((api.quote_cart(:'mixed') ->> 'total_cents')::bigint, :mixed_total::bigint,
          'quote_cart prices exactly like place_order');
reset role;

-- Outlet state
update public.division_locations set ordering_paused_until = now() + interval '1 hour' where id = pg_temp.id('a0c1');
select pg_temp.as_anon();
set local role anon;
select throws_like(format('select pg_temp.guest_order(%L::jsonb)', :'water_k'), '%MAKOLA_OUTLET_CLOSED%',
                   'a paused outlet refuses online orders');
reset role;
update public.division_locations set ordering_paused_until = null, allow_guest_checkout = false
where id = pg_temp.id('a0c1');
insert into public.outlet_availability (division_location_id, offering_id, is_available)
values (pg_temp.id('a0c2'), pg_temp.id('d0003'), false);
select pg_temp.ord('online', jsonb_build_array(pg_temp.grp('d2')),
  jsonb_build_array(pg_temp.ln('d2', 'd0003', 'c0021', '1'))) as water_s \gset
select pg_temp.as_anon();
set local role anon;
select throws_like(format('select pg_temp.guest_order(%L::jsonb)', :'water_k'), '%MAKOLA_FORBIDDEN%',
                   'guests need allow_guest_checkout on every outlet');
select throws_like(format('select pg_temp.guest_order(%L::jsonb)', :'water_s'),
                   '%MAKOLA_ITEM_UNAVAILABLE%', 'an unavailable item is refused');
reset role;
update public.division_locations set allow_guest_checkout = true where id = pg_temp.id('a0c1');
delete from public.outlet_availability
where offering_id = pg_temp.id('d0003') and division_location_id = pg_temp.id('a0c2');

select pg_temp.as_user('kstaff');
set local role authenticated;
select throws_like(format('select api.place_order(%L::jsonb)', :'water_k'), '%MAKOLA_FORBIDDEN%',
                   'staff accounts cannot place online orders');
reset role;

-- ---------------------------------------------------------------------------
-- Snapshots are immutable, even for service_role
-- ---------------------------------------------------------------------------
set local role service_role;
select throws_like(format('update public.order_items set unit_price_cents = 1 where fulfillment_group_id = %L',
                          :'kgroup'), '%MAKOLA_IMMUTABLE%', 'service_role cannot change an item snapshot');
select throws_like(format('delete from public.order_items where fulfillment_group_id = %L', :'kgroup'),
                   '%MAKOLA_IMMUTABLE%', 'service_role cannot delete an item');
select throws_like('update public.order_item_modifiers set price_delta_cents = 0', '%MAKOLA_IMMUTABLE%',
                   'modifier snapshots are immutable');
select throws_like(format('update public.orders set total_cents = 1 where id = %L', :'mixed_id'),
                   '%MAKOLA_IMMUTABLE%', 'order totals are immutable');
select throws_like(format('update public.fulfillment_groups set division_location_id = %L where id = %L',
                          pg_temp.id('a0c2'), :'kgroup'), '%MAKOLA_IMMUTABLE%', 'a group cannot change outlet');
select throws_like(format('delete from public.orders where id = %L', :'mixed_id'), '%MAKOLA_IMMUTABLE%',
                   'orders cannot be deleted');
reset role;

-- ---------------------------------------------------------------------------
-- Division visibility: Kitchen staff see only Kitchen lines and totals
-- ---------------------------------------------------------------------------
-- Open groups from earlier dev orders would fill division_orders' limit (100,
-- oldest first): close them inside this transaction.
update public.fulfillment_groups set status = 'cancelled', cancelled_at = now(), hold_reason = null
where status not in ('completed', 'cancelled') and created_at < now();
select pg_temp.as_user('kstaff');
set local role authenticated;
select is((select count(*) from public.order_items i join public.fulfillment_groups g on g.id = i.fulfillment_group_id
           where g.order_id = :'mixed_id'), 2::bigint, 'RLS: Kitchen staff read only the Kitchen lines');
select is((select count(*) from public.orders where id = :'mixed_id'), 0::bigint,
          'RLS: Kitchen staff cannot read the whole transaction');
select is((select jsonb_agg(g -> 'label') from jsonb_array_elements(api.division_orders(jsonb_build_object('since', now()))) g
           where g ->> 'order_id' = :'mixed_id'), jsonb_build_array((:base + 1) || '-K'), 'division_orders: only the Kitchen group');
select is((select (g -> 'other_groups')::int || ':' || jsonb_array_length(g -> 'items') || ':' || (g ->> 'total_cents')
           from jsonb_array_elements(api.division_orders(jsonb_build_object('since', now()))) g where g ->> 'order_id' = :'mixed_id'),
          (select '1:2:' || total_cents from public.fulfillment_groups where id = :'kgroup'),
          'division_orders: the other group is a count; lines and total are the Kitchen''s');
-- 0031: past the limit, the oldest finished groups are cut, never the newest open one.
-- Earlier dev orders are older and finished (closed above); the one row kept is open.
select ok((select g ->> 'status' not in ('completed', 'cancelled') from jsonb_array_elements(
             api.division_orders(jsonb_build_object('since', now() - interval '30 days', 'limit', 1))) g),
          'division_orders: at its limit, open and newest groups are kept first');
select throws_like(format('select api.order_detail(%L)', :'mixed_id'), '%MAKOLA_FORBIDDEN%',
                   'division staff cannot open the whole order');
select pg_temp.as_user('locmgr');
select is(jsonb_array_length(api.order_detail(:'mixed_id') -> 'groups'), 2,
          'orders.view.all opens the whole order');
select pg_temp.as_user('cust1');
select is((select count(*) from public.orders where id = :'mixed_id'), 0::bigint,
          'another customer cannot read a guest order');
reset role;

-- ---------------------------------------------------------------------------
-- State machine on the Kitchen group
-- ---------------------------------------------------------------------------
select pg_temp.as_user('kstaff');
set local role authenticated;
select throws_like(format('select api.transition_fulfillment(%L, ''completed'', 1)', :'kgroup'),
                   '%MAKOLA_TRANSITION_NOT_ALLOWED%', 'pending cannot jump to completed');
select pg_temp.as_user('sstaff');
select throws_like(format('select api.transition_fulfillment(%L, ''accepted'', 1)', :'kgroup'),
                   '%MAKOLA_FORBIDDEN%', 'Store staff cannot move a Kitchen group');
select pg_temp.as_user('kstaff');
select is(api.transition_fulfillment(:'kgroup', 'accepted', 1) ->> 'version', '2', 'accept bumps the version');
select throws_like(format('select api.transition_fulfillment(%L, ''preparing'', 1)', :'kgroup'),
                   '%MAKOLA_STALE%', 'a stale expected version is refused');
select throws_like(format('select api.transition_fulfillment(%L, ''ready'', 2)', :'kgroup'),
                   '%MAKOLA_TRANSITION_NOT_ALLOWED%', 'accepted → ready is refused when an item needs preparation');
select is(api.transition_fulfillment(:'kgroup', 'preparing', 2) ->> 'status', 'preparing', 'start preparing');
select is(api.transition_fulfillment(:'kgroup', 'ready', 3) ->> 'status', 'ready', 'bump to ready');
reset role;
select is((select status from public.orders where id = :'mixed_id'), 'in_progress',
          'order status: Kitchen ready + Store pending → in_progress');
-- One "ready" email per order, once every part is ready (ADR-090): 39_order_parts sends it.
select is((select count(*) from public.notification_outbox where order_id = :'mixed_id'
           and kind = 'order_ready' and status = 'queued'), 0::bigint,
          'a mixed order''s ready email waits for its last part');
select pg_temp.as_user('kstaff');
set local role authenticated;
select is(api.transition_fulfillment(:'kgroup', 'preparing', 4) ->> 'status', 'preparing', 'undo within 5 minutes');
reset role;
select is((select count(*) from public.notification_outbox where order_id = :'mixed_id' and kind = 'order_ready'
           and status = 'queued'), 0::bigint, 'after an undo nothing is queued either');
select pg_temp.as_user('kstaff');
set local role authenticated;
select is(api.transition_fulfillment(:'kgroup', 'ready', 5) ->> 'version', '6', 'ready again');
reset role;
update public.fulfillment_groups set ready_at = now() - interval '6 minutes' where id = :'kgroup';
select pg_temp.as_user('kstaff');
set local role authenticated;
select throws_like(format('select api.transition_fulfillment(%L, ''preparing'', 6)', :'kgroup'),
                   '%MAKOLA_UNDO_WINDOW_PASSED%', 'undo is refused after 5 minutes');
select throws_like(format('select api.transition_fulfillment(%L, ''completed'', 6)', :'kgroup'),
                   '%MAKOLA_PAYMENT_REQUIRED%', 'an unpaid pickup cannot be handed over');

-- Counter payment
select pg_temp.as_user('sup');
select throws_like(format('select api.record_counter_payment(%L, ''cash'', 1, 100)', :'mixed_id'),
                   '%MAKOLA_INVALID_INPUT%', 'a counter payment must be the full amount');
select is(api.record_counter_payment(:'mixed_id', 'cash',
            (select total_cents from public.orders where id = :'mixed_id'),
            (select total_cents + 100 from public.orders where id = :'mixed_id')) ->> 'change_cents', '100',
          'cash payment records the change');
reset role;
select is((select payment_status from public.orders where id = :'mixed_id'), 'paid', 'the order is paid');
select is((select status from public.payments where order_id = :'mixed_id' and method = 'pay_at_pickup'), 'cancelled',
          'the pay-at-pickup placeholder is closed');
select pg_temp.as_user('kstaff');
set local role authenticated;
select is(api.transition_fulfillment(:'kgroup', 'completed', 6) ->> 'status', 'completed', 'paid: hand over');

-- Cancellation after acceptance on the Store group
select pg_temp.as_user('sstaff');
select is(api.transition_fulfillment(:'sgroup', 'accepted', 1) ->> 'status', 'accepted', 'Store accepts');
select throws_like(format('select api.transition_fulfillment(%L, ''cancelled'', 2, ''damaged'')', :'sgroup'),
                   '%MAKOLA_FORBIDDEN%', 'staff cannot cancel after acceptance');
select pg_temp.as_user('smgr');
select throws_like(format('select api.transition_fulfillment(%L, ''cancelled'', 2, ''damaged'')', :'sgroup'),
                   '%MAKOLA_FORBIDDEN%', 'a manager needs MFA to cancel after acceptance');
select pg_temp.as_user('smgr', 'aal2');
select throws_like(format('select api.transition_fulfillment(%L, ''cancelled'', 2)', :'sgroup'),
                   '%MAKOLA_INVALID_INPUT%', 'cancelling needs a reason');
select is(api.transition_fulfillment(:'sgroup', 'cancelled', 2, 'damaged stock') ->> 'status', 'cancelled',
          'a manager with MFA cancels with a reason');
reset role;
select is((select on_hand from public.inventory_levels
           where inventory_location_id = pg_temp.id('1c2') and variant_id = pg_temp.id('c0021')),
          48.000, 'cancelling returns the stock');
select is((select status from public.orders where id = :'mixed_id'), 'completed',
          'order status: Kitchen completed + Store cancelled → completed');

-- ---------------------------------------------------------------------------
-- POS: walk-in mixed order, counter handover, weighed line, permissions, cutoff
-- ---------------------------------------------------------------------------
select pg_temp.ord('pos', jsonb_build_array(pg_temp.grp('d1'), pg_temp.grp('d2', 'counter_handover')),
  jsonb_build_array(pg_temp.jollof(1, 'chicken'), pg_temp.ln('d2', 'd0004', 'c0031', '1.25'))) as pos_mixed \gset
select pg_temp.as_user('kcash');
set local role authenticated;
select throws_like(format('select api.place_order(%L::jsonb)', :'pos_mixed'), '%MAKOLA_FORBIDDEN%',
                   'a Kitchen cashier cannot ring up a Store item');
select pg_temp.as_user('sup');
select api.place_order(:'pos_mixed') ->> 'order_id' as pos_id \gset
reset role;
select is((select array_agg(g.status::text order by g.label) from public.fulfillment_groups g where g.order_id = :'pos_id'),
          array['accepted', 'completed'], 'POS: Kitchen auto-accepted, Store handed over at the counter');
select is((select (o.status, o.payment_status, o.channel, o.origin_app, o.assisted_by_staff_id = u.staff_id)::text
           from public.orders o, t_users u where o.id = :'pos_id' and u.name = 'sup'),
          '(in_progress,unpaid,pos,pos,t)', 'POS order: unpaid walk-in, assisted by the supervisor');
select is((select line_subtotal_cents from public.order_items where variant_id = pg_temp.id('c0031')
           and fulfillment_group_id in (select id from public.fulfillment_groups where order_id = :'pos_id')),
          1124::bigint, 'weighed line: 1.25 lb × 899 rounds half-up to 1124');
select is((select on_hand from public.inventory_levels
           where inventory_location_id = pg_temp.id('1c2') and variant_id = pg_temp.id('c0031')),
          19.250, 'weighed stock is decremented by the weight');
select is((select jsonb_agg(jsonb_build_array(i ->> 'unit', (i ->> 'quantity')::numeric::float) order by i ->> 'unit' desc)
           from jsonb_array_elements(private.pos_order_json(:'pos_id') -> 'groups') g, jsonb_array_elements(g -> 'items') i
           where i ->> 'unit' = 'lb'),
          '[["lb", 1.25]]'::jsonb, 'the till is told the weight is in lb (0074)');
select is((select display_number from public.orders where id = :'pos_id'), (:base + 3)::text,
          'POS and online share the location''s daily sequence');

delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
select pg_temp.ord('pos', jsonb_build_array(pg_temp.grp('d1')), jsonb_build_array(pg_temp.jollof()),
                   '{"confirm_after_cutoff":true}') as late_pos \gset
select pg_temp.as_user('sup');
set local role authenticated;
select throws_like(format('select api.place_order(%L::jsonb)', :'pos_k'), '%MAKOLA_OUTLET_CLOSED%',
                   'POS after hours needs a confirmed override');
select pg_temp.as_user('kcash');
select throws_like(format('select api.place_order(%L::jsonb)', :'late_pos'), '%MAKOLA_OUTLET_CLOSED%',
                   'a cashier cannot override the cutoff');
select pg_temp.as_user('sup');
select api.place_order(:'late_pos') ->> 'order_id' as late_id \gset
reset role;
select is((select count(*) from public.order_events where order_id = :'late_id' and event_type = 'cutoff_overridden'),
          1::bigint, 'a supervisor override is recorded');
select pg_temp.as_anon();
set local role anon;
select throws_like(format('select pg_temp.guest_order(%L::jsonb)', :'water_k'), '%MAKOLA_OUTLET_CLOSED%',
                   'online orders are refused outside hours');
reset role;
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '00:00', '24:00' from generate_series(0, 6) d;

-- ---------------------------------------------------------------------------
-- Scheduled orders are held and released by the cron job
-- ---------------------------------------------------------------------------
select pg_temp.ord('online',
  jsonb_build_array(pg_temp.grp('d1', 'pickup', jsonb_build_object('scheduled_for',
    -- On the hour: online, only a time on the 15-minute grid is accepted (0158, MAK-009).
    to_char(date_trunc('hour', now() + interval '3 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')))),
  jsonb_build_array(pg_temp.jollof())) as scheduled \gset
select pg_temp.as_anon();
set local role anon;
select pg_temp.guest_order(:'scheduled') ->> 'order_id' as sched_id \gset
reset role;
select is((select (g.status, g.hold_reason, o.status)::text from public.fulfillment_groups g
           join public.orders o on o.id = g.order_id where o.id = :'sched_id'),
          '(held,scheduled,scheduled)', 'a later pickup is held as scheduled');
select is((select scheduled_for - release_at from public.fulfillment_groups where order_id = :'sched_id'),
          (select make_interval(mins => prep_minutes_max) from public.division_locations where id = pg_temp.id('a0c1')),
          'release_at is the scheduled time minus the outlet lead time');
update public.fulfillment_groups set release_at = now() - interval '1 minute' where order_id = :'sched_id';
select ok(private.release_due_groups() >= 1, 'release_due_groups releases due holds');
select is((select (g.status, g.hold_reason is null, g.released_at is not null, o.status)::text
           from public.fulfillment_groups g join public.orders o on o.id = g.order_id where o.id = :'sched_id'),
          '(pending,t,t,placed)', 'the released group is pending and the order placed');
select is((select count(*) from cron.job where jobname in ('release_due_groups', 'purge_order_requests')), 2::bigint,
          'the release and purge jobs are scheduled');

-- ---------------------------------------------------------------------------
-- Signed-in customers; per-location numbering
-- ---------------------------------------------------------------------------
select pg_temp.ord('online', jsonb_build_array(pg_temp.grp('d1')),
  jsonb_build_array(pg_temp.ln('d1', 'd0002', 'c0021', '1')), '{"customer":null}') as cust_order \gset
select pg_temp.as_user('cust1');
set local role authenticated;
select api.place_order(:'cust_order') as cust_result \gset
select ok(not ((:'cust_result')::jsonb ? 'public_token') or (:'cust_result')::jsonb -> 'public_token' = 'null',
          'a signed-in customer gets no guest token');
select is((select count(*) from public.orders where id = ((:'cust_result')::jsonb ->> 'order_id')::uuid), 1::bigint,
          'RLS: a customer reads their own order');
select pg_temp.as_user('cust2');
select throws_like(format('select api.order_detail(%L)', (:'cust_result')::jsonb ->> 'order_id'), '%MAKOLA_FORBIDDEN%',
                   'another customer cannot open it');
reset role;
select is((select contact_email from public.orders where id = ((:'cust_result')::jsonb ->> 'order_id')::uuid),
          'cust1@test.invalid', 'contact details come from the customer record');

select pg_temp.ord('online', jsonb_build_array(pg_temp.grp('d1')),
  jsonb_build_array(pg_temp.ln('d1', 'd0002', 'c0021', '1')), jsonb_build_object('location_id', pg_temp.id('2')))
  as l2_order \gset
select pg_temp.as_anon();
set local role anon;
select pg_temp.guest_order(:'l2_order') ->> 'order_id' as l2_id \gset
reset role;
select is((select (daily_number, left(order_ref, 4))::text from public.orders where id = :'l2_id'), '(5001,MKB-)',
          'a second location numbers its orders independently');
select is((select count(distinct order_ref) = count(*) from public.orders), true, 'order_ref stays unique');

set constraints all immediate;
select * from finish();
rollback;
