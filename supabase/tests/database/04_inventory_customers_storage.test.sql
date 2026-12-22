-- Inventory (§9, ADR-035), customers (§6, ADR-040) and product image storage.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
create temp table t_users (name text primary key, auth_id uuid not null, session_id uuid not null);

create function pg_temp.add_user(p_name text, p_type text, p_role text default null, p_division text default null)
returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_session uuid := gen_random_uuid();
  v_staff uuid;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@test.invalid',
          case when p_type = 'staff' then '{"account_type":"staff"}'::jsonb else '{}'::jsonb end,
          jsonb_build_object('full_name', initcap(p_name)), now(), now());
  if p_type = 'staff' then
    insert into public.staff_members (auth_user_id, username, display_name, status)
    values (v_auth, p_name, p_name, 'active') returning id into v_staff;
    insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
    select v_staff, r.id, (select d.id from public.divisions d where d.code = p_division)
    from public.roles r where r.key = p_role;
  end if;
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  if v_staff is not null then
    with f as (insert into private.staff_session_families (staff_member_id, started_at)
               values (v_staff, now() - interval '0') returning id)
    insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  end if;
  insert into t_users values (p_name, v_auth, v_session);
end $$;

create function pg_temp.as_user(p_name text, p_type text default 'staff') returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal1',
    'app_metadata', case when p_type is null then '{}'::jsonb else jsonb_build_object('account_type', p_type) end)::text, true)
  from t_users u where u.name = p_name;
$$;

select pg_temp.add_user('ada', null);
select pg_temp.add_user('bayo', null);
select pg_temp.add_user('kmgr', 'staff', 'division_manager', 'kitchen');
select pg_temp.add_user('smgr', 'staff', 'division_manager', 'store');

-- Seed ids
-- water variant (each, step 1), goat variant (lb, step 0.01), Store shelf, Kitchen stores
\set water '00000000-0000-4000-8000-0000000c0021'
\set goat '00000000-0000-4000-8000-0000000c0031'
\set shelf '00000000-0000-4000-8000-0000000001c2'
\set kstores '00000000-0000-4000-8000-0000000001c1'

-- ---------------------------------------------------------------------------
-- Quantities (ADR-035)
-- ---------------------------------------------------------------------------
select lives_ok($$ select private.check_quantity('00000000-0000-4000-8000-0000000c0021', 3) $$, 'whole units are accepted');
select throws_like($$ select private.check_quantity('00000000-0000-4000-8000-0000000c0021', 1.5) $$,
  'MAKOLA_INVALID_INPUT: quantity 1.5 is not a multiple of 1%', 'half a bottle of water is rejected');
select lives_ok($$ select private.check_quantity('00000000-0000-4000-8000-0000000c0031', 1.25) $$, 'weight in 0.01 lb steps is accepted');
select throws_like($$ select private.check_quantity('00000000-0000-4000-8000-0000000c0031', 1.255) $$,
  'MAKOLA_INVALID_INPUT: quantity 1.255 is not a multiple of 0.010 lb', 'weight off the 0.01 lb step is rejected');
select throws_like($$ select private.check_quantity('00000000-0000-4000-8000-0000000c0031', 0) $$,
  'MAKOLA_INVALID_INPUT: quantity must be more than zero', 'zero is rejected');

-- ---------------------------------------------------------------------------
-- Movements and levels
-- ---------------------------------------------------------------------------
select private.apply_movement(:'shelf', :'water', -5, 'sale');
select is((select on_hand from public.inventory_levels where inventory_location_id = :'shelf' and variant_id = :'water'),
  43.000, 'a sale reduces on-hand stock');
select throws_like(format($$ select private.apply_movement(%L, %L, -100, 'sale') $$, :'shelf', :'water'),
  'MAKOLA_OUT_OF_STOCK:%', 'selling more than is in stock is refused');
select lives_ok(format($$ select private.apply_movement(%L, %L, -100, 'sale', true) $$, :'shelf', :'water'),
  'tracked_allow_negative may go below zero');
select throws_like(format($$ select private.apply_movement(%L, %L, -0.005, 'waste') $$, :'shelf', :'goat'),
  'MAKOLA_INVALID_INPUT:%', 'movements respect the quantity step');
select throws_ok(format($$ insert into public.inventory_movements (inventory_location_id, variant_id, quantity, reason, actor_kind)
                          values (%L, %L, 5, 'sale', 'system') $$, :'shelf', :'water'),
  '23514', null, 'a sale is always a negative movement');
select throws_like($$ update public.inventory_movements set note = 'edited' $$, 'MAKOLA_IMMUTABLE:%', 'movements are append-only');
select is((select count(*)::int from public.inventory_movements where actor_kind = 'system'
            and variant_id in ('00000000-0000-4000-8000-0000000c0021', '00000000-0000-4000-8000-0000000c0031')), 4,
  'movements record their actor');

-- Stock belongs to an outlet
select throws_like(
  format($$ update public.offering_locations set inventory_location_id = %L
            where offering_id = '00000000-0000-4000-8000-0000000d0003' $$, :'kstores'),
  'MAKOLA_INVALID_SCOPE:%', 'a Store offering cannot draw on Kitchen stock');
-- A Kitchen outlet at a second location with no stock location yet
insert into public.locations (id, code, name, address_line1, city, region, postal_code, timezone, order_prefix)
values ('00000000-0000-4000-8000-000000000002', 'test-second', 'Second site', '1 Test St',
        'Houston', 'TX', '77001', 'America/Chicago', 'MKB');
insert into public.division_locations (id, division_id, location_id)
values ('00000000-0000-4000-8000-00000000a0c3', '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-000000000002');
update public.offering_locations set is_listed = true
where offering_id = '00000000-0000-4000-8000-0000000d0002' and division_location_id = '00000000-0000-4000-8000-00000000a0c3';
insert into public.offering_prices (offering_id, variant_id, price_cents, location_id, effective)
values ('00000000-0000-4000-8000-0000000d0002', :'water', 150, '00000000-0000-4000-8000-000000000002', tstzrange(now(), null));
set constraints all immediate;
select throws_like(
  $$ update public.division_offerings set inventory_mode = 'tracked' where id = '00000000-0000-4000-8000-0000000d0002' $$,
  'MAKOLA_INVALID_INPUT: a tracked offering needs an inventory location at every listed outlet',
  'tracking stock needs a stock location at every listed outlet');
set constraints all deferred;

-- ---------------------------------------------------------------------------
-- Customers (ADR-040)
-- ---------------------------------------------------------------------------
select is((select count(*)::int from public.customers c join t_users u on u.auth_id = c.auth_user_id where u.name = 'ada'),
  1, 'a customer sign-up creates a customer row');
select is((select full_name from public.customers c join t_users u on u.auth_id = c.auth_user_id where u.name = 'ada'),
  'Ada', 'the customer row takes the name from sign-up');
select is((select count(*)::int from public.customers c join t_users u on u.auth_id = c.auth_user_id where u.name = 'kmgr'),
  0, 'a staff account gets no customer row');
select throws_like(
  $$ update public.customers set auth_user_id = (select auth_id from t_users where name = 'kmgr')
     where auth_user_id = (select auth_id from t_users where name = 'ada') $$,
  'MAKOLA_INVALID_INPUT: a staff account cannot be linked to a customer', 'a customer cannot be linked to a staff account');

select c.id as ada_customer from public.customers c join t_users u on u.auth_id = c.auth_user_id
where u.name = 'ada' \gset

select pg_temp.as_user('ada', null);
set local role authenticated;
select is((select count(*)::int from public.customers), 1, 'a customer sees only their own row');
select lives_ok(
  $$ insert into public.customer_addresses (customer_id, line1, city, region, postal_code)
     values ((select id from public.customers), '1 Main St', 'Houston', 'TX', '77031') $$,
  'a customer saves their own address');
reset role;
select pg_temp.as_user('bayo', null);
set local role authenticated;
select is((select count(*)::int from public.customer_addresses), 0, 'another customer cannot see it');
select throws_ok(
  format($$ insert into public.customer_addresses (customer_id, line1, city, region, postal_code)
            values (%L, '2 Main St', 'Houston', 'TX', '77031') $$, :'ada_customer'),
  '42501', null, 'nobody can add an address to someone else''s account');
update public.customer_addresses set line1 = 'Hijacked' where customer_id = :'ada_customer';
reset role;
select is((select line1 from public.customer_addresses where customer_id = :'ada_customer'), '1 Main St',
  'nobody can change someone else''s address');
select pg_temp.as_user('kmgr');
set local role authenticated;
select is((select count(*)::int from public.customers c join public.customer_addresses a on a.customer_id = c.id), 1,
  'staff with customers.view can look customers up');
reset role;

-- ---------------------------------------------------------------------------
-- Product image storage (SECURITY §7)
-- ---------------------------------------------------------------------------
select pg_temp.as_user('kmgr');
select ok(private.can_write_product_image('products/00000000-0000-4000-8000-0000000b0001/0f8fad5b-d9cb-469f-a165-70867728950e.webp'),
  'a Kitchen manager may upload an image for a Kitchen product');
select ok(not private.can_write_product_image('products/00000000-0000-4000-8000-0000000b0003/0f8fad5b-d9cb-469f-a165-70867728950e.webp'),
  'but not for a Store-only product');
select ok(not private.can_write_product_image('products/00000000-0000-4000-8000-0000000b0001/../../evil.svg'),
  'only generated paths are accepted');
select pg_temp.as_user('ada', null);
select ok(not private.can_write_product_image('products/00000000-0000-4000-8000-0000000b0001/0f8fad5b-d9cb-469f-a165-70867728950e.webp'),
  'customers cannot upload product images');

select * from finish();
rollback;
