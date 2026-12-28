-- Catalogue (DATABASE_DESIGN §4; ADR-005, ADR-024, ADR-035). M1.4 acceptance criteria:
-- overlapping prices rejected; no active offering without prices; availability per
-- outlet; location override wins; Kitchen staff cannot edit Store offerings; shared
-- product edits need catalogue.shared.edit. Runs against the demo seed.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(49);

-- The local dev seed (supabase/seed/03_dev_staff.sql) uses the same usernames as
-- these fixtures. Rename its accounts inside this transaction (rolled back below).
update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';

-- The demo catalogue turns the Store's online catalogue on (ADR-049). These tests
-- cover the production rule, Store offline until Phase 5 (ADR-033).
update public.division_locations set online_ordering_enabled = false
where id = '00000000-0000-4000-8000-00000000a0c2';

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
-- Ids from the seed
create temp table ids (k text primary key, id uuid not null);
insert into ids values
  ('kitchen', '00000000-0000-4000-8000-0000000000d1'), ('store', '00000000-0000-4000-8000-0000000000d2'),
  ('L1', '00000000-0000-4000-8000-000000000001'), ('L2', '00000000-0000-4000-8000-000000000002'),
  ('K1', '00000000-0000-4000-8000-00000000a0c1'), ('S1', '00000000-0000-4000-8000-00000000a0c2'),
  ('K2', '00000000-0000-4000-8000-00000000a0c3'),
  ('jollof', '00000000-0000-4000-8000-0000000b0001'), ('water', '00000000-0000-4000-8000-0000000b0002'),
  ('jollof_reg', '00000000-0000-4000-8000-0000000c0011'), ('jollof_lg', '00000000-0000-4000-8000-0000000c0012'),
  ('water_reg', '00000000-0000-4000-8000-0000000c0021'),
  ('k_jollof', '00000000-0000-4000-8000-0000000d0001'), ('k_water', '00000000-0000-4000-8000-0000000d0002'),
  ('s_water', '00000000-0000-4000-8000-0000000d0003'),
  ('k_rice', '00000000-0000-4000-8000-0000000e0001'), ('s_meat', '00000000-0000-4000-8000-0000000e0003');
create function pg_temp.id(p_k text) returns uuid language sql as $$ select id from ids where k = p_k $$;
-- Visibility checks switch to the API roles, which need the lookup too.
grant select on ids to anon, authenticated;
grant execute on function pg_temp.id(text) to anon, authenticated;

-- A second location with a Kitchen outlet (listed explicitly below).
insert into public.locations (id, code, name, address_line1, city, region, postal_code, timezone, order_prefix)
values (pg_temp.id('L2'), 'test-second', 'Second site', '1 Test St', 'Houston', 'TX', '77001', 'America/Chicago', 'MKB');
insert into public.division_locations (id, division_id, location_id, online_ordering_enabled, pos_enabled)
values (pg_temp.id('K2'), pg_temp.id('kitchen'), pg_temp.id('L2'), true, true);
update public.offering_locations set is_listed = true where division_location_id = pg_temp.id('K2');

create temp table t_users (name text primary key, auth_id uuid not null, session_id uuid not null);

create function pg_temp.add_staff(p_name text, p_role text, p_division text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_session uuid := gen_random_uuid();
  v_staff uuid;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', v_auth || '@test.invalid',
          '{"account_type":"staff"}', '{}', now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, p_name, p_name, 'active') returning id into v_staff;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
  select v_staff, r.id, (select d.id from public.divisions d where d.code = p_division)
  from public.roles r where r.key = p_role;
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  if v_staff is not null then
    with f as (insert into private.staff_session_families (staff_member_id, started_at)
               values (v_staff, now() - interval '0') returning id)
    insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  end if;
  insert into t_users values (p_name, v_auth, v_session);
end $$;

create function pg_temp.as_user(p_name text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
    'app_metadata', jsonb_build_object('account_type', 'staff'))::text, true)
  from t_users u where u.name = p_name;
$$;

create function pg_temp.as_anon() returns void language sql as $$
  select set_config('request.jwt.claims', '{"role":"anon"}', true);
$$;

select pg_temp.add_staff('kmgr', 'division_manager', 'kitchen');
select pg_temp.add_staff('smgr', 'division_manager', 'store');
select pg_temp.add_staff('kstaff', 'division_staff', 'kitchen');
select pg_temp.add_staff('kcash', 'cashier', 'kitchen');
select pg_temp.add_staff('admin', 'platform_admin', null);

-- ---------------------------------------------------------------------------
-- Prices: effective-dated, never overlapping, never edited in place
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ insert into public.offering_prices (offering_id, variant_id, price_cents, effective)
     values (pg_temp.id('k_water'), pg_temp.id('water_reg'), 200, tstzrange('2026-06-01', null)) $$,
  '23P01', null, 'an overlapping division price is rejected');
select lives_ok(
  $$ insert into public.offering_prices (offering_id, variant_id, location_id, price_cents, effective)
     values (pg_temp.id('k_water'), pg_temp.id('water_reg'), pg_temp.id('L1'), 175, tstzrange(now() - interval '1 hour', null)) $$,
  'a location override may coexist with the division price');
select throws_ok(
  $$ insert into public.offering_prices (offering_id, variant_id, location_id, price_cents, effective)
     values (pg_temp.id('k_water'), pg_temp.id('water_reg'), pg_temp.id('L1'), 180, tstzrange(now(), null)) $$,
  '23P01', null, 'an overlapping location override is rejected');
select throws_like(
  $$ update public.offering_prices set price_cents = 1 where offering_id = pg_temp.id('k_water') $$,
  'MAKOLA_IMMUTABLE:%', 'a price cannot be edited in place');
select throws_like(
  $$ delete from public.offering_prices where offering_id = pg_temp.id('k_water') $$,
  'MAKOLA_IMMUTABLE:%', 'a price cannot be deleted');
select throws_ok(
  $$ insert into public.offering_prices (offering_id, variant_id, price_cents, effective)
     values (pg_temp.id('k_water'), pg_temp.id('jollof_reg'), 1, tstzrange('2030-01-01', null)) $$,
  'P0001', 'MAKOLA_INVALID_INPUT: the variant belongs to another product',
  'a price must be for a variant of the offering''s product');

-- Location override wins over the division price (ADR-024)
select is((private.current_price(pg_temp.id('k_water'), pg_temp.id('water_reg'), pg_temp.id('L1'))).price_cents,
  175::bigint, 'at L1 the location override applies');
select is((private.current_price(pg_temp.id('k_water'), pg_temp.id('water_reg'), pg_temp.id('L2'))).price_cents,
  150::bigint, 'at L2 the division price applies');
select is((private.current_price(pg_temp.id('s_water'), pg_temp.id('water_reg'), pg_temp.id('L1'))).price_cents,
  100::bigint, 'the same product costs $1.00 at the Store');
select is(
  (select array_agg(price_cents order by division_location_id) from public.sellable_items
   where offering_id = pg_temp.id('k_water')),
  array[175, 150]::bigint[], 'sellable_items resolves the price per outlet');

-- ---------------------------------------------------------------------------
-- api.set_offering_price
-- ---------------------------------------------------------------------------
select pg_temp.as_user('kmgr');
select throws_ok(
  $$ select api.set_offering_price(pg_temp.id('k_jollof'), pg_temp.id('jollof_reg'), 1399) $$,
  'P0001', 'MAKOLA_FORBIDDEN: catalogue.price is required at every outlet of the division',
  'pricing needs an MFA session');
select pg_temp.as_user('kmgr', 'aal2');
select lives_ok($$ select api.set_offering_price(pg_temp.id('k_jollof'), pg_temp.id('jollof_reg'), 1399) $$,
  'a Kitchen manager at aal2 sets a Kitchen price');
select is((private.current_price(pg_temp.id('k_jollof'), pg_temp.id('jollof_reg'), pg_temp.id('L1'))).price_cents,
  1399::bigint, 'the new price is current');
select is(
  (select count(*)::int from public.offering_prices
   where offering_id = pg_temp.id('k_jollof') and variant_id = pg_temp.id('jollof_reg')),
  2, 'the old price is kept as history');
select lives_ok(
  $$ select api.set_offering_price(pg_temp.id('k_jollof'), pg_temp.id('jollof_reg'), 1499, null, now() + interval '7 days') $$,
  'a price can be scheduled');
select is((private.current_price(pg_temp.id('k_jollof'), pg_temp.id('jollof_reg'), pg_temp.id('L1'))).price_cents,
  1399::bigint, 'a scheduled price does not apply yet');
select is((private.current_price(pg_temp.id('k_jollof'), pg_temp.id('jollof_reg'), pg_temp.id('L1'), now() + interval '8 days')).price_cents,
  1499::bigint, 'a scheduled price applies from its start');
select throws_ok(
  $$ select api.set_offering_price(pg_temp.id('k_jollof'), pg_temp.id('jollof_reg'), 1, null, now() - interval '1 day') $$,
  'P0001', 'MAKOLA_INVALID_INPUT: prices cannot be backdated', 'prices cannot be backdated');
select ok(exists (select 1 from public.audit_logs where action = 'catalogue.price_changed'),
  'price changes are audited');

-- ---------------------------------------------------------------------------
-- Division separation
-- ---------------------------------------------------------------------------
select throws_like(
  $$ select api.set_offering_price(pg_temp.id('s_water'), pg_temp.id('water_reg'), 90) $$,
  'MAKOLA_FORBIDDEN:%', 'a Kitchen manager cannot price a Store offering');
select throws_ok(
  $$ select api.save_offering(jsonb_build_object('id', pg_temp.id('s_water'), 'display_name', 'Kitchen water')) $$,
  'P0001', 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division',
  'a Kitchen manager cannot edit a Store offering');
select throws_ok(
  $$ select api.set_offering_availability(pg_temp.id('s_water'), pg_temp.id('S1'), false) $$,
  'P0001', 'MAKOLA_FORBIDDEN: catalogue.availability is required at this outlet',
  'a Kitchen manager cannot 86 a Store item');

-- ---------------------------------------------------------------------------
-- Shared products (FR-M-04): water is offered by both divisions
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ select api.save_product(jsonb_build_object('id', pg_temp.id('water'), 'name', 'Kitchen Water')) $$,
  'P0001', 'MAKOLA_FORBIDDEN: catalogue.shared.edit is required for every division offering this product',
  'a Kitchen manager cannot rename a product the Store also sells');
select pg_temp.as_user('kmgr', 'aal1');
select lives_ok(
  $$ select api.save_product(jsonb_build_object('id', pg_temp.id('jollof'), 'description', 'Smoky party jollof.')) $$,
  'a Kitchen manager edits a Kitchen-only product');
select pg_temp.as_user('admin', 'aal2');
select lives_ok(
  $$ select api.save_product(jsonb_build_object('id', pg_temp.id('water'), 'name', 'Still Water')) $$,
  'a platform admin at aal2 edits a shared product');
select is((select name from public.products where id = pg_temp.id('water')), 'Still Water', 'the shared product was renamed');

-- ---------------------------------------------------------------------------
-- FR-M-01: one call creates the product, variants, offering and prices
-- ---------------------------------------------------------------------------
select pg_temp.as_user('kmgr', 'aal2');
create temp table created as
select api.save_offering(jsonb_build_object(
  'division_id', pg_temp.id('kitchen'),
  'tax_category_id', (select id from public.tax_categories where code = 'prepared_food'),
  'product', jsonb_build_object('name', 'Egusi Soup', 'kind', 'prepared_food',
    'variants', jsonb_build_array(jsonb_build_object('name', 'Bowl', 'is_default', true),
                                  jsonb_build_object('name', 'Family'))),
  'prices', jsonb_build_array(jsonb_build_object('variant_name', 'Bowl', 'price_cents', 1450),
                              jsonb_build_object('variant_name', 'Family', 'price_cents', 3900)),
  'category_ids', jsonb_build_array(pg_temp.id('k_rice')),
  'kitchen', jsonb_build_object('kitchen_name', 'EGUSI', 'prep_minutes', 15),
  'status', 'active')) as r;
select is((select count(*)::int from public.sellable_items s join created c on s.offering_id = (c.r ->> 'offering_id')::uuid),
  4, 'the new offering is sellable for both variants at both Kitchen outlets');
select is((select slug from public.products where id = (select (r ->> 'product_id')::uuid from created)),
  'egusi-soup', 'the slug is generated from the name');
select is((select kitchen_name from public.kitchen_offering_settings where offering_id = (select (r ->> 'offering_id')::uuid from created)),
  'EGUSI', 'Kitchen settings are saved with the offering');

-- An offering cannot go active without prices
select throws_like(
  $$ select api.save_offering(jsonb_build_object(
       'division_id', pg_temp.id('kitchen'),
       'tax_category_id', (select id from public.tax_categories where code = 'prepared_food'),
       'product', jsonb_build_object('name', 'Unpriced Stew'), 'status', 'active')) $$,
  'MAKOLA_PRICE_MISSING:%', 'an offering cannot be created active without prices');
select lives_ok(
  $$ select api.save_offering(jsonb_build_object(
       'division_id', pg_temp.id('kitchen'),
       'tax_category_id', (select id from public.tax_categories where code = 'prepared_food'),
       'product', jsonb_build_object('name', 'Draft Stew'))) $$,
  'a draft offering needs no prices');
set constraints all immediate;
select throws_like(
  $$ update public.division_offerings o set status = 'active'
     from public.products p where p.id = o.product_id and p.slug = 'draft-stew' $$,
  'MAKOLA_PRICE_MISSING:%', 'the commit-time check also stops a direct activation');
select throws_like(
  $$ insert into public.product_variants (product_id, name) values (pg_temp.id('jollof'), 'Party tray') $$,
  'MAKOLA_PRICE_MISSING:%', 'a new variant without a price makes an active offering unsellable');
select throws_ok(
  $$ update public.product_variants set is_default = false where product_id = pg_temp.id('jollof') $$,
  'P0001', 'MAKOLA_INVALID_INPUT: a product needs exactly one default variant',
  'a product keeps exactly one default variant');
set constraints all deferred;

-- FR-M-03: the Store offers the existing jollof product with its own price (every size it
-- has now: sizes may have been added in Admin)
select pg_temp.as_user('smgr', 'aal2');
select lives_ok(
  $$ select api.save_offering(jsonb_build_object(
       'division_id', pg_temp.id('store'), 'product_id', pg_temp.id('jollof'),
       'tax_category_id', (select id from public.tax_categories where code = 'prepared_food'),
       'prices', (select jsonb_agg(jsonb_build_object('variant_name', v.name, 'price_cents', 1100))
                  from public.product_variants v
                  where v.product_id = pg_temp.id('jollof') and v.archived_at is null),
       'status', 'active')) $$,
  'the Store offers an existing product with its own prices');
select throws_ok(
  $$ select api.save_offering(jsonb_build_object(
       'division_id', pg_temp.id('store'), 'product_id', pg_temp.id('jollof'),
       'tax_category_id', (select id from public.tax_categories where code = 'prepared_food'))) $$,
  'P0001', 'MAKOLA_INVALID_INPUT: this division already offers the product', 'one offering per product per division');
select throws_ok(
  $$ select api.save_offering(jsonb_build_object('id', pg_temp.id('s_water'), 'kitchen', jsonb_build_object('prep_minutes', 3))) $$,
  'P0001', 'MAKOLA_INVALID_SCOPE: kitchen settings apply only to Kitchen offerings', 'Store offerings have no Kitchen settings');
select throws_ok(
  $$ select api.save_offering(jsonb_build_object('id', pg_temp.id('s_water'), 'category_ids', jsonb_build_array(pg_temp.id('k_rice')))) $$,
  'P0001', 'MAKOLA_INVALID_SCOPE: category_assignments must stay within one division',
  'a Store offering cannot join a Kitchen category');
select throws_ok(
  $$ select api.save_offering(jsonb_build_object('id', pg_temp.id('s_water'), 'sort_order', 'first')) $$,
  'P0001', 'MAKOLA_INVALID_INPUT: sort_order must be a whole number', 'payload types are validated');

-- ---------------------------------------------------------------------------
-- Availability per outlet ("86")
-- ---------------------------------------------------------------------------
select pg_temp.as_user('kstaff');
select lives_ok($$ select api.set_offering_availability(pg_temp.id('k_water'), pg_temp.id('K1'), false) $$,
  'Kitchen staff 86 the Kitchen water at K1');
select ok(not (select is_available from public.sellable_items where offering_id = pg_temp.id('k_water')
               and division_location_id = pg_temp.id('K1')), 'Kitchen water is unavailable at K1');
select ok((select is_available from public.sellable_items where offering_id = pg_temp.id('k_water')
           and division_location_id = pg_temp.id('K2')), 'Kitchen water is still available at K2');
select ok((select is_available from public.sellable_items where offering_id = pg_temp.id('s_water')
           and division_location_id = pg_temp.id('S1')), 'Store water is still available');
select throws_like($$ select api.set_offering_price(pg_temp.id('k_water'), pg_temp.id('water_reg'), 1) $$,
  'MAKOLA_FORBIDDEN:%', 'Kitchen staff cannot change prices');

-- ---------------------------------------------------------------------------
-- Visibility
-- ---------------------------------------------------------------------------
select pg_temp.as_anon();
set local role anon;
select is(
  (select array_agg(distinct division_code) from public.sellable_items), array['kitchen'],
  'anonymous visitors see only divisions that sell online (the Store is offline until Phase 5)');
select is((select count(*)::int from public.products where slug = 'draft-stew'), 0, 'drafts are not public');
select is(
  (select count(*)::int from public.offering_prices where offering_id = pg_temp.id('k_jollof') and not effective @> now()),
  0, 'the public sees only current prices, not history or scheduled prices');
reset role;

select pg_temp.as_user('kcash');
set local role authenticated;
select is((select array_agg(distinct division_code) from public.sellable_items where available_pos), array['kitchen'],
  'a Kitchen cashier sees only Kitchen items for the POS');
reset role;
select pg_temp.as_user('smgr');
set local role authenticated;
select ok(exists (select 1 from public.division_offerings where id = pg_temp.id('s_water')),
  'a Store manager sees Store offerings although the Store is not online');
reset role;

select * from finish();
rollback;
