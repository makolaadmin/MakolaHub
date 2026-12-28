-- Promotions (0053; roadmap M3.5; ADR-079): offers on the menu and on orders, promo
-- codes against offers, points earned and spent, menu banners, and who may change them.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(81);

-- Guests order through the server's key since 0137 (ADR-130): this stands in for the server.
create function pg_temp.guest_order(p jsonb, p_client_hash text default null) returns jsonb
language sql security definer as $guest$ select api.place_guest_order(p, p_client_hash) $guest$;
grant execute on function pg_temp.guest_order(jsonb, text) to anon, authenticated;

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;
-- The Beef category as the seed has it, whatever the owner's menu is grouped by now.
update public.categories set archived_at = null where id = pg_temp.id('e0005');
insert into public.category_assignments (category_id, offering_id)
select pg_temp.id('e0005'), o.id from public.division_offerings o join public.products p on p.id = o.product_id
where o.division_id = pg_temp.id('d1') and p.slug in ('beef-stew', 'beef-stew-rice', 'suya') on conflict do nothing;

-- The Kitchen outlet (a0c1) opens 09:00–21:00 every day; nothing else is on offer.
delete from public.division_location_special_hours where division_location_id = pg_temp.id('a0c1');
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '09:00', '21:00' from generate_series(0, 6) d;
update public.division_locations set ordering_paused_until = null, customer_cancel_window_minutes = 5
where id = pg_temp.id('a0c1');
delete from public.offer_targets;
delete from public.offers;
delete from public.promo_banners;
update public.reward_programs set is_active = false;
-- Fried Rice is on sale: 12.99, was 14.99.
insert into public.offering_prices (offering_id, variant_id, location_id, price_cents, compare_at_cents, currency, effective)
values (pg_temp.id('d0005'), pg_temp.id('c0041'), pg_temp.id('1'), 1299, 1499, 'USD', tstzrange(now(), null));

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_staff(p_name text, p_role text, p_division text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '-r28@test.invalid',
          '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 'r28-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select v_staff, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id('1')
  from public.roles r where r.key = p_role;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.add_customer(p_name text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '-r28@test.invalid',
          '{}', jsonb_build_object('full_name', initcap(p_name)), now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into t_users values (p_name, v_auth, null, v_session);
end $$;
create function pg_temp.as_staff(p_name text, p_aal text default 'aal2') returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('makola.pos_terminal_id', '', true),
         set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.as_customer(p_name text) returns void language sql as $$
  select set_config('request.headers', '{}', true), set_config('request.jwt.claims', jsonb_build_object(
    'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal1')::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.as_anon() returns void language sql as $$
  select set_config('request.headers', '{}', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
$$;
create function pg_temp.customer(p_name text) returns uuid language sql as $$
  select c.id from public.customers c join t_users u on u.auth_id = c.auth_user_id where u.name = p_name;
$$;
create function pg_temp.balance(p_name text) returns bigint language sql as $$
  select private.reward_balance(pg_temp.customer(p_name));
$$;

-- A Kitchen pickup order. Variants: Suya c0071 (10.99, Grill), Stew c0061 (14.99, Grill),
-- Coconut Rice c0051 (12.99, Rice), Fried Rice c0041 (12.99 on sale, Rice), Water c0021 (1.50).
create function pg_temp.ln(p_offering text, p_variant text, p_qty integer) returns jsonb language sql as $$
  select jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id(p_offering),
                            'variant_id', pg_temp.id(p_variant), 'quantity', p_qty);
$$;
create function pg_temp.cart(p_lines jsonb, p_extra jsonb default '{}') returns jsonb language sql volatile as $$
  select jsonb_build_object(
    'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'),
    'idempotency_key', gen_random_uuid(),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup',
                                                   'scheduled_for', (select min((x #>> '{}')::timestamptz)
                                                     from jsonb_array_elements(api.pickup_times('kitchen') -> 'slots') x))),
    'lines', p_lines) || p_extra;
$$;
create function pg_temp.guest(p_email text) returns jsonb language sql as $$
  select jsonb_build_object('customer', jsonb_build_object('name', 'Guest', 'email', p_email));
$$;
create function pg_temp.coconut(p_qty integer) returns jsonb language sql as $$
  select jsonb_build_array(pg_temp.ln('d0006', 'c0051', p_qty));
$$;
-- Completes (hands over) every group of an order, as the outlet would.
create function pg_temp.complete(p_order_ref text) returns void language sql as $$
  update public.fulfillment_groups g set status = 'completed', hold_reason = null, completed_at = now()
  from public.orders o where o.id = g.order_id and o.order_ref = p_order_ref;
$$;

select pg_temp.add_staff('kmgr', 'division_manager', 'kitchen');
select pg_temp.add_staff('kstaff', 'division_staff', 'kitchen');
select pg_temp.add_staff('smgr', 'division_manager', 'store');
-- Rewards are one programme for the whole business (ADR-135): only a manager of every
-- division changes them.
select pg_temp.add_staff('boss', 'division_manager', 'kitchen');
insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
select (select staff_id from t_users where name = 'boss'), r.id, (select d.id from public.divisions d where d.code = 'store'),
       pg_temp.id('1')
from public.roles r where r.key = 'division_manager';
select pg_temp.add_customer('ama');
select pg_temp.add_customer('kofi');
select pg_temp.add_customer('yaw');

create temp table t_cust as
  select u.name, c.id from public.customers c join t_users u on u.auth_id = c.auth_user_id;
create or replace function pg_temp.customer(p_name text) returns uuid language sql as $$
  select id from t_cust where name = p_name;
$$;
grant select on t_users, t_cust to anon, authenticated;
grant execute on function pg_temp.id(text), pg_temp.ln(text, text, integer), pg_temp.cart(jsonb, jsonb),
  pg_temp.guest(text), pg_temp.coconut(integer), pg_temp.customer(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Who may see and change promotions
-- ---------------------------------------------------------------------------
select pg_temp.as_staff('kstaff', 'aal1');
set local role authenticated;
select is((api.promotions(pg_temp.id('d1')) ->> 'can_manage')::boolean, false, 'staff see promotions read-only');
select throws_like($$select api.save_offer('{"division_id":"00000000-0000-4000-8000-0000000000d1","label":"X","kind":"percent","value":10,"applies_to":"all"}')$$,
                   '%MAKOLA_FORBIDDEN%authenticator code%', 'staff cannot make an offer');
reset role;
select pg_temp.as_staff('kmgr', 'aal1');
set local role authenticated;
select throws_like($$select api.save_offer('{"division_id":"00000000-0000-4000-8000-0000000000d1","label":"X","kind":"percent","value":10,"applies_to":"all"}')$$,
                   '%MAKOLA_FORBIDDEN%', 'a manager needs the authenticator code');
reset role;
select pg_temp.as_staff('smgr');
set local role authenticated;
select throws_like($$select api.promotions(pg_temp.id('d1'))$$, '%MAKOLA_FORBIDDEN%',
                   'the Store manager cannot see Kitchen promotions');
reset role;
select pg_temp.as_anon();
set local role anon;
select throws_like($$select api.promotions(pg_temp.id('d1'))$$, '%permission denied%', 'visitors cannot read promotions');
reset role;

-- ---------------------------------------------------------------------------
-- Offers
-- ---------------------------------------------------------------------------
select pg_temp.as_staff('kmgr');
set local role authenticated;
select is((api.promotions(pg_temp.id('d1')) ->> 'can_manage')::boolean, true, 'a manager with the code can manage');
create temp table t_offer as select api.save_offer(jsonb_build_object(
  'division_id', pg_temp.id('d1'), 'label', 'Grill night', 'kind', 'percent', 'value', 20,
  'applies_to', 'categories', 'category_ids', jsonb_build_array(pg_temp.id('e0005')))) as id;
select api.save_offer(jsonb_build_object('division_id', pg_temp.id('d1'), 'label', 'Water deal', 'kind', 'amount',
                                         'value', 50, 'applies_to', 'dishes',
                                         'offering_ids', jsonb_build_array(pg_temp.id('d0002'))));
select api.save_offer(jsonb_build_object('division_id', pg_temp.id('d1'), 'label', 'Rice week', 'kind', 'percent',
                                         'value', 10, 'applies_to', 'all'));
select throws_like($$select api.save_offer(jsonb_build_object('division_id', pg_temp.id('d1'), 'label', 'Bad',
                       'kind', 'percent', 'value', 95, 'applies_to', 'all'))$$,
                   '%MAKOLA_INVALID_INPUT%', 'an offer is at most 90% off');
select throws_like($$select api.save_offer(jsonb_build_object('division_id', pg_temp.id('d1'), 'label', 'Bad',
                       'kind', 'percent', 'value', 10, 'applies_to', 'categories',
                       'category_ids', jsonb_build_array(pg_temp.id('e0004'))))$$,
                   '%MAKOLA_INVALID_INPUT%categories%', 'an offer cannot target another menu''s category');
select is(jsonb_array_length(api.promotions(pg_temp.id('d1')) -> 'offers'), 3, 'the three offers are listed');
select is(api.promotions(pg_temp.id('d1')) #>> '{offers,2,state}', 'live', 'an offer without dates is live');
reset role;

select pg_temp.as_anon();
set local role anon;
select is((select offer_label || ' ' || offer_unit_discount_cents from public.sellable_items
           where offering_id = pg_temp.id('d0008')), 'Grill night 220', 'Suya: the category offer (20% of 10.99)');
select is((select offer_label || ' ' || offer_unit_discount_cents from public.sellable_items
           where offering_id = pg_temp.id('d0002') and division_location_id = pg_temp.id('a0c1')),
          'Water deal 50', 'Water: $0.50 off beats 10%');
select is((select offer_label || ' ' || offer_unit_discount_cents from public.sellable_items
           where offering_id = pg_temp.id('d0006')), 'Rice week 130', 'Coconut Rice: 10% of everything');
select is((select offer_id from public.sellable_items where offering_id = pg_temp.id('d0005')), null,
          'Fried Rice: a sale bigger than the offer keeps the sale and no offer');

-- Quote: 2 Suya, 1 Water, 1 Coconut Rice = 36.47; offers 4.40 + 0.50 + 1.30 = 6.20;
-- tax 8.25% of 30.27 = 2.50; total 32.77.
create temp table t_q1 as select api.quote_cart(pg_temp.cart(jsonb_build_array(
  pg_temp.ln('d0008', 'c0071', 2), pg_temp.ln('d0002', 'c0021', 1), pg_temp.ln('d0006', 'c0051', 1)),
  pg_temp.guest('g0@test.invalid'))) as q;
select is((select q ->> 'discount_cents' || '/' || (q ->> 'tax_cents') || '/' || (q ->> 'total_cents') from t_q1),
          '620/250/3277', 'quote: offers price the lines');
select is((select q #>> '{lines,0,offer_label}' || ' ' || (q #>> '{lines,0,line_discount_cents}') from t_q1),
          'Grill night 440', 'quote: each line names its offer');
select is((select q #>> '{savings,offers_cents}' from t_q1), '620', 'quote: savings totals the offers');
create temp table t_o1 as select pg_temp.guest_order(pg_temp.cart(jsonb_build_array(
  pg_temp.ln('d0008', 'c0071', 2), pg_temp.ln('d0002', 'c0021', 1), pg_temp.ln('d0006', 'c0051', 1)),
  pg_temp.guest('g0@test.invalid') || jsonb_build_object('expected_total_cents', 3277))) as r;
reset role;
select is((select o.discount_cents || '/' || o.total_cents from public.orders o
           where o.order_ref = (select r ->> 'order_ref' from t_o1)), '620/3277', 'the order is priced the same');
select is((select i.pricing_details #>> '{offer,label}' from public.order_items i
           join public.fulfillment_groups g on g.id = i.fulfillment_group_id
           join public.orders o on o.id = g.order_id
           where o.order_ref = (select r ->> 'order_ref' from t_o1) and i.line_number = 1),
          'Grill night', 'the order line keeps the offer it got');
select is((select sum(i.order_discount_alloc_cents) from public.order_items i
           join public.fulfillment_groups g on g.id = i.fulfillment_group_id
           join public.orders o on o.id = g.order_id where o.order_ref = (select r ->> 'order_ref' from t_o1)),
          0::numeric, 'offers are line discounts, not order discounts');

-- ---------------------------------------------------------------------------
-- Promo codes
-- ---------------------------------------------------------------------------
select pg_temp.as_staff('kmgr');
set local role authenticated;
create temp table t_save5 as select api.save_promo_code(jsonb_build_object(
  'division_id', pg_temp.id('d1'), 'code', ' save5 ', 'kind', 'amount', 'value', 500, 'min_order_cents', 2000,
  'max_uses', 2, 'uses_per_customer', 1)) as id;
select is((select c ->> 'code' from jsonb_array_elements(api.promotions(pg_temp.id('d1')) -> 'codes') c
           where (c ->> 'id')::uuid = (select id from t_save5)), 'SAVE5', 'codes are stored upper case');
select throws_like($$select api.save_promo_code(jsonb_build_object('division_id', pg_temp.id('d1'), 'code', 'Save5',
                       'kind', 'amount', 'value', 100))$$, '%MAKOLA_INVALID_INPUT%already a code%',
                   'codes are unique whatever the case');
select throws_like($$select api.save_promo_code(jsonb_build_object('division_id', pg_temp.id('d1'), 'code', 'AB',
                       'kind', 'amount', 'value', 100))$$, '%MAKOLA_INVALID_INPUT%4–20%', 'a code is 4–20 characters');
select api.save_promo_code(jsonb_build_object('division_id', pg_temp.id('d1'), 'code', 'OLDCODE', 'kind', 'percent',
                                              'value', 50, 'starts_at', now() - interval '2 days',
                                              'ends_at', now() - interval '1 day'));
select api.save_promo_code(jsonb_build_object('division_id', pg_temp.id('d1'), 'code', 'SOONCODE', 'kind', 'percent',
                                              'value', 50, 'starts_at', now() + interval '1 day'));
create temp table t_offcode as select api.save_promo_code(jsonb_build_object(
  'division_id', pg_temp.id('d1'), 'code', 'OFFCODE', 'kind', 'percent', 'value', 50)) as id;
select api.set_promotion_active('code', (select id from t_offcode), false);
reset role;
insert into public.promo_codes (division_id, code, kind, value) values (pg_temp.id('d2'), 'STORE10', 'percent', 10);

select pg_temp.as_anon();
set local role anon;
-- 5.00 off loses to 6.20 of offers: the offers stay.
create temp table t_q2 as select api.quote_cart(pg_temp.cart(jsonb_build_array(
  pg_temp.ln('d0008', 'c0071', 2), pg_temp.ln('d0002', 'c0021', 1), pg_temp.ln('d0006', 'c0051', 1)),
  pg_temp.guest('g1@test.invalid') || '{"coupon_code":"save5"}')) as q;
select is((select q ->> 'discount_cents' || ' ' || (q #>> '{savings,code,status}') from t_q2), '620 offers_better',
          'a code smaller than the offers is not used');
-- 3 Coconut Rice = 38.97: offers 3.90 < code 5.00, so the code replaces them.
-- Tax 8.25% of 33.97 = 2.80; total 36.77.
create temp table t_q3 as select api.quote_cart(pg_temp.cart(pg_temp.coconut(3),
  pg_temp.guest('g1@test.invalid') || '{"coupon_code":"SAVE5"}')) as q;
select is((select q ->> 'discount_cents' || '/' || (q ->> 'tax_cents') || '/' || (q ->> 'total_cents') from t_q3),
          '500/280/3677', 'a bigger code replaces the offers');
select is((select q #>> '{lines,0,line_discount_cents}' from t_q3), '0', 'with the code the line has no offer');
select is((select q #>> '{savings,code,status}' || ' ' || (q #>> '{savings,code,amount_cents}') from t_q3),
          'applied 500', 'quote: savings names the code');
-- 0054: before the guest types an email, the quote prices the code; the order checks the customer.
select is((api.quote_cart(pg_temp.cart(pg_temp.coconut(3), '{"coupon_code":"SAVE5"}')) #>> '{savings,code,status}'),
          'applied', 'quote: a per-customer code is priced before the customer is known');
select throws_like($$select api.quote_cart(pg_temp.cart(pg_temp.coconut(1), '{"coupon_code":"SAVE5"}'))$$,
                   '%MAKOLA_CODE_REJECTED%at least 2000%', 'a code below its minimum order is refused');
select throws_like($$select api.quote_cart(pg_temp.cart(pg_temp.coconut(1), '{"coupon_code":"NOPE1234"}'))$$,
                   '%MAKOLA_CODE_REJECTED%not valid%', 'an unknown code is refused');
select throws_like($$select api.quote_cart(pg_temp.cart(pg_temp.coconut(1), '{"coupon_code":"OLDCODE"}'))$$,
                   '%MAKOLA_CODE_REJECTED%ended%', 'an ended code is refused');
select throws_like($$select api.quote_cart(pg_temp.cart(pg_temp.coconut(1), '{"coupon_code":"SOONCODE"}'))$$,
                   '%MAKOLA_CODE_REJECTED%not valid yet%', 'a code before its start is refused');
select throws_like($$select api.quote_cart(pg_temp.cart(pg_temp.coconut(1), '{"coupon_code":"OFFCODE"}'))$$,
                   '%MAKOLA_CODE_REJECTED%not valid%', 'a code switched off is refused');
select throws_like($$select api.quote_cart(pg_temp.cart(pg_temp.coconut(1), '{"coupon_code":"STORE10"}'))$$,
                   '%MAKOLA_CODE_REJECTED%not for these items%', 'a Store code does nothing for Kitchen dishes');
select throws_like($$select api.quote_cart(pg_temp.cart(pg_temp.coconut(3), '{"coupon_code":"SAVE5","use_reward":true}'))$$,
                   '%MAKOLA_CODE_REJECTED%not both%', 'a code and points cannot be used together');

-- Allocation: 2 Coconut Rice (25.98) and Fried Rice (12.99) with 5.00 off → 3.33 and 1.67.
create temp table t_o2 as select pg_temp.guest_order(pg_temp.cart(jsonb_build_array(
  pg_temp.ln('d0006', 'c0051', 2), pg_temp.ln('d0005', 'c0041', 1)),
  pg_temp.guest('g1@test.invalid') || '{"coupon_code":"SAVE5"}')) as r;
select throws_like($$select pg_temp.guest_order(pg_temp.cart(pg_temp.coconut(3),
                       pg_temp.guest('G1@test.invalid') || '{"coupon_code":"SAVE5"}'))$$,
                   '%MAKOLA_CODE_REJECTED%already used%', 'one use per customer (matched by email)');
create temp table t_o3 as select pg_temp.guest_order(pg_temp.cart(pg_temp.coconut(3),
  pg_temp.guest('g2@test.invalid') || '{"coupon_code":"SAVE5"}')) as r;
select throws_like($$select pg_temp.guest_order(pg_temp.cart(pg_temp.coconut(3),
                       pg_temp.guest('g3@test.invalid') || '{"coupon_code":"SAVE5"}'))$$,
                   '%MAKOLA_CODE_REJECTED%used up%', 'two uses in all');
reset role;
select is((select array_agg(i.order_discount_alloc_cents order by i.line_number) from public.order_items i
           join public.fulfillment_groups g on g.id = i.fulfillment_group_id
           join public.orders o on o.id = g.order_id where o.order_ref = (select r ->> 'order_ref' from t_o2)),
          array[333, 167]::bigint[], 'the code is shared over the lines in proportion');
select is((select s.code || ' ' || s.amount_cents || ' ' || o.discount_cents from public.order_savings s
           join public.orders o on o.id = s.order_id where o.order_ref = (select r ->> 'order_ref' from t_o2)),
          'SAVE5 500 500', 'the order records the code it used');

select pg_temp.as_staff('kmgr');
set local role authenticated;
select is((select c ->> 'uses' || ' ' || (c ->> 'state') || ' ' || (c ->> 'locked')
           from jsonb_array_elements(api.promotions(pg_temp.id('d1')) -> 'codes') c where c ->> 'code' = 'SAVE5'),
          '2 used_up true', 'the manager sees the code used up');
select throws_like(format('select api.save_promo_code(%L)', jsonb_build_object('id', (select id from t_save5),
                     'code', 'SAVE5', 'kind', 'amount', 'value', 600, 'min_order_cents', 2000)),
                   '%MAKOLA_INVALID_INPUT%has been used%', 'a used code keeps its saving');
select lives_ok(format('select api.save_promo_code(%L)', jsonb_build_object('id', (select id from t_save5),
                  'code', 'SAVE5', 'kind', 'amount', 'value', 500, 'min_order_cents', 2000, 'max_uses', 5,
                  'uses_per_customer', 1)), 'its limits can still change');
reset role;

-- A cancelled order gives its use back.
select pg_temp.as_anon();
set local role anon;
select api.cancel_order_by_token((select r ->> 'public_token' from t_o3));
reset role;
select pg_temp.as_staff('kmgr');
set local role authenticated;
select is((select c ->> 'uses' from jsonb_array_elements(api.promotions(pg_temp.id('d1')) -> 'codes') c
           where c ->> 'code' = 'SAVE5'), '1', 'a cancelled order does not count as a use');
reset role;

-- ---------------------------------------------------------------------------
-- Rewards
-- ---------------------------------------------------------------------------
select is((select count(*) from public.reward_programs), 1::bigint, 'there is one rewards programme');
select pg_temp.as_staff('kmgr');
set local role authenticated;
select is((api.reward_program() ->> 'can_manage')::boolean, false, 'one division''s manager sees the programme');
select throws_like($$select api.save_reward_program(
                       '{"is_active":true,"points_per_dollar":1,"reward_points":10,"reward_value_cents":300}')$$,
                   '%MAKOLA_FORBIDDEN%every division%', 'and cannot change it alone');
reset role;
select pg_temp.as_staff('boss');
set local role authenticated;
select throws_like($$select api.save_reward_program(
                       '{"is_active":true,"points_per_dollar":1,"reward_points":5,"reward_value_cents":300}')$$,
                   '%MAKOLA_INVALID_INPUT%', 'a reward costs at least 10 points');
select api.save_reward_program(
  '{"is_active":true,"points_per_dollar":1,"reward_points":10,"reward_value_cents":300}');
reset role;

-- Ama: one Stew = 14.99, less 3.00 Grill night = 11.99 → 11 points when handed over.
select pg_temp.as_customer('ama');
set local role authenticated;
create temp table t_a1 as select api.place_order(pg_temp.cart(jsonb_build_array(pg_temp.ln('d0007', 'c0061', 1)))) as r;
select is(api.my_rewards() #>> '{program,balance}', '0', 'no points before the order is handed over');
reset role;
select pg_temp.complete((select r ->> 'order_ref' from t_a1));
select is(pg_temp.balance('ama'), 11::bigint, 'handing over earns 1 point per $1 after offers');
select pg_temp.complete((select r ->> 'order_ref' from t_o1));
select is((select count(*) from public.reward_ledger l join public.orders o on o.id = l.order_id
           where o.order_ref = (select r ->> 'order_ref' from t_o1)), 0::bigint, 'guests earn no points');

select pg_temp.as_customer('ama');
set local role authenticated;
select ok((api.my_rewards() #>> '{program,expires_at}')::timestamptz between now() + interval '364 days'
                                                                             and now() + interval '366 days',
          'points last 12 months from the last order');
-- 2 Coconut Rice = 25.98, offers 2.60, reward 3.00 → 5.60 off; tax 8.25% of 20.38 = 1.68; total 22.06.
create temp table t_q4 as select api.quote_cart(pg_temp.cart(pg_temp.coconut(2), '{"use_reward":true}')) as q;
select is((select q ->> 'discount_cents' || '/' || (q ->> 'tax_cents') || '/' || (q ->> 'total_cents') from t_q4),
          '560/168/2206', 'a reward comes off on top of the offers');
select is((select q #>> '{savings,reward,points}' || ' ' || (q #>> '{savings,reward,amount_cents}') from t_q4),
          '10 300', 'quote: savings names the reward');
create temp table t_a2 as select api.place_order(pg_temp.cart(pg_temp.coconut(2), '{"use_reward":true}')) as r;
select is(api.my_rewards() #>> '{program,balance}', '1', 'placing the order spends the points');
select throws_like($$select api.quote_cart(pg_temp.cart(pg_temp.coconut(2), '{"use_reward":true}'))$$,
                   '%MAKOLA_CODE_REJECTED%10 points%', 'not enough points for another reward');
select api.cancel_my_order((select r ->> 'order_ref' from t_a2));
select is(api.my_rewards() #>> '{program,balance}', '11', 'cancelling gives the points back');
reset role;
select is((select o.discount_cents from public.orders o where o.order_ref = (select r ->> 'order_ref' from t_a2)),
          560::bigint, 'the reward order recorded its discount');

select pg_temp.as_anon();
set local role anon;
select throws_like($$select api.quote_cart(pg_temp.cart(pg_temp.coconut(2),
                       pg_temp.guest('g4@test.invalid') || '{"use_reward":true}'))$$,
                   '%MAKOLA_CODE_REJECTED%sign in%', 'guests have no points');
reset role;

-- A refund of half the order takes back half its points (11 × 649 / 1298 = 5.5 → 6).
insert into public.refunds (payment_id, order_id, kind, status, amount_cents, reason, requested_by_staff_id,
                            idempotency_key, settled_at)
select p.id, p.order_id, 'staff', 'succeeded', 649, 'Test refund', (select staff_id from t_users where name = 'kmgr'),
       gen_random_uuid(), now()
from public.payments p join public.orders o on o.id = p.order_id
where o.order_ref = (select r ->> 'order_ref' from t_a1);
select is(pg_temp.balance('ama'), 5::bigint, 'a refund takes back its share of the points');

-- Points nobody has used for 12 months lapse.
insert into public.reward_ledger (customer_id, division_id, kind, points, staff_id, reason, created_at)
values (pg_temp.customer('yaw'), pg_temp.id('d1'), 'adjust', 7, (select staff_id from t_users where name = 'kmgr'),
        'Old points', now() - interval '13 months');
select ok(private.expire_reward_points() >= 1, 'the daily job expires old points');
select is(pg_temp.balance('yaw') || ' ' || pg_temp.balance('ama'), '0 5', 'only the lapsed balance is cleared');
select throws_like($$update public.reward_ledger set points = 100$$, '%MAKOLA_IMMUTABLE%', 'the ledger is append-only');

-- One programme for the whole business (ADR-135): a Store order earns into the same balance.
delete from public.division_location_special_hours where division_location_id in
  (select id from public.division_locations where division_id = pg_temp.id('d2') and location_id = pg_temp.id('1'));
delete from public.division_location_hours where division_location_id in
  (select id from public.division_locations where division_id = pg_temp.id('d2') and location_id = pg_temp.id('1'));
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select dl.id, d, '00:00', '23:59' from public.division_locations dl, generate_series(0, 6) d
where dl.division_id = pg_temp.id('d2') and dl.location_id = pg_temp.id('1');
update public.division_locations set ordering_paused_until = null
where division_id = pg_temp.id('d2') and location_id = pg_temp.id('1');
select pg_temp.as_customer('ama');
set local role authenticated;
create temp table t_a3 as select api.place_order(jsonb_build_object(
  'channel', 'online', 'origin_app', 'store', 'location_id', pg_temp.id('1'), 'idempotency_key', gen_random_uuid(),
  'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d2'), 'method', 'pickup',
    'scheduled_for', (select min((x #>> '{}')::timestamptz) from jsonb_array_elements(api.pickup_times('store') -> 'slots') x))),
  'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d2'), 'offering_id', pg_temp.id('d0003'),
                                                'variant_id', pg_temp.id('c0021'), 'quantity', 3)))) as r;
reset role;
select pg_temp.complete((select r ->> 'order_ref' from t_a3));
select is(pg_temp.balance('ama') || ' ' || (select l.division_id = pg_temp.id('d2') from public.reward_ledger l
                                               join public.orders o on o.id = l.order_id
                                               where o.order_ref = (select r ->> 'order_ref' from t_a3)),
          '8 true', 'a Store order earns into the same balance (5 + 3)');

-- Points by hand.
create temp table t_guest_id as
  select o.customer_id as id from public.orders o where o.order_ref = (select r ->> 'order_ref' from t_o1);
grant select on t_guest_id to authenticated;
select pg_temp.as_staff('kmgr');
set local role authenticated;
select is(api.adjust_reward_points(pg_temp.customer('kofi'), 20, 'Sorry about the wait'),
          20::bigint, 'a manager adds points with a reason');
select throws_like(format('select api.adjust_reward_points(%L, -50, %L)', pg_temp.customer('kofi'),
                          'Too many'), '%MAKOLA_INVALID_INPUT%only 20 points%',
                   'a balance never goes below zero');
select throws_like(format('select api.adjust_reward_points(%L, 5, %L)', (select id from t_guest_id),
                          'Guest'),
                   '%MAKOLA_INVALID_INPUT%account%', 'guests have no points to change');
reset role;
select pg_temp.as_staff('kstaff', 'aal1');
set local role authenticated;
select is(api.customer_rewards(pg_temp.customer('kofi')) #>> '{program,balance}', '20', 'staff see a customer''s points');
select throws_like(format('select api.adjust_reward_points(%L, 5, %L)', pg_temp.customer('kofi'),
                          'Nope'), '%MAKOLA_FORBIDDEN%', 'staff cannot change points');
reset role;

-- ---------------------------------------------------------------------------
-- Banners
-- ---------------------------------------------------------------------------
select pg_temp.as_staff('kmgr');
set local role authenticated;
create temp table t_b as
select 1 as n, api.save_banner(jsonb_build_object('division_id', pg_temp.id('d1'), 'title', 'One')) as id
union all
select 2, api.save_banner(jsonb_build_object('division_id', pg_temp.id('d1'), 'title', 'Two', 'link_kind', 'dish',
                                             'link_offering_id', pg_temp.id('d0008'), 'button_label', 'Order now'))
union all
select 3, api.save_banner(jsonb_build_object('division_id', pg_temp.id('d1'), 'title', 'Three', 'body', 'Hot off the grill',
                                             'link_kind', 'category', 'link_category_id', pg_temp.id('e0005'),
                                             'button_label', 'See the grill'));
select throws_like($$select api.save_banner(jsonb_build_object('division_id', pg_temp.id('d1'), 'title', 'Four'))$$,
                   '%MAKOLA_INVALID_INPUT%three banners%', 'at most three banners are on');
select lives_ok($$select api.save_banner(jsonb_build_object('division_id', pg_temp.id('d1'), 'title', 'Four',
                    'is_active', false))$$, 'a fourth can wait switched off');
select throws_like(format('select api.save_banner(%L)', jsonb_build_object('division_id', pg_temp.id('d1'),
                     'title', 'Five', 'is_active', false, 'image_path',
                     'banners/' || pg_temp.id('d2') || '/' || gen_random_uuid() || '.webp')),
                   '%MAKOLA_INVALID_INPUT%photo%', 'a banner photo belongs to its menu');
select throws_like($$select api.save_banner(jsonb_build_object('division_id', pg_temp.id('d1'), 'title', 'Six',
                       'is_active', false, 'link_kind', 'dish', 'link_offering_id', pg_temp.id('d0003'),
                       'button_label', 'Go'))$$,
                   '%MAKOLA_INVALID_INPUT%dishes%', 'a button opens one of this menu''s dishes');
select ok(private.can_write_banner_image('banners/' || pg_temp.id('d1') || '/' || gen_random_uuid() || '.webp'),
          'a manager may upload a Kitchen banner photo');
select ok(not private.can_write_banner_image('banners/' || pg_temp.id('d2') || '/' || gen_random_uuid() || '.webp'),
          'but not a Store one');
select api.move_banner((select id from t_b where n = 2), -1);
reset role;
select pg_temp.as_staff('kmgr', 'aal1');
set local role authenticated;
select ok(not private.can_write_banner_image('banners/' || pg_temp.id('d1') || '/' || gen_random_uuid() || '.webp'),
          'uploading needs the authenticator code');
reset role;

select pg_temp.as_anon();
set local role anon;
select is((select string_agg(b ->> 'title', ',' order by o) from jsonb_array_elements(api.live_banners('kitchen'))
           with ordinality x(b, o)), 'Two,One,Three', 'the menu shows the three banners in order');
select is(api.live_banners('kitchen') #>> '{0,offering_id}', pg_temp.id('d0008')::text, 'a dish button opens the dish');
select is(api.live_banners('kitchen') #>> '{2,category_slug}',
          (select slug from public.categories where id = pg_temp.id('e0005')), 'a category button opens the category');
select is(api.live_banners('kitchen') #> '{1,button_label}', null, 'a banner without a link has no button');
select is(api.live_banners('store'), '[]'::jsonb, 'the Store menu has none');
reset role;

-- Every change is audited.
select ok((select count(distinct action) from public.audit_logs
           where action like 'promotion.%' or action = 'rewards.adjust') >= 8, 'promotion changes are audited');

select * from finish();
rollback;
