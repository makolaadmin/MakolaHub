-- Codes belong to what is in use, sizes can swap theirs, and a product both divisions sell gets
-- its new size's price in each (ADR-100, 0090). Runs against the demo seed.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(24);

update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';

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

select pg_temp.add_staff('kmgr', 'division_manager', 'kitchen');
select pg_temp.add_staff('smgr', 'division_manager', 'store');
select pg_temp.add_staff('boss', 'platform_admin', null);

create function pg_temp.new_product(p_name text, p_small text, p_big text) returns jsonb language sql as $$
  select api.save_offering(jsonb_build_object(
    'division_id', (select id from public.divisions where code = 'store'), 'status', 'active',
    'tax_category_id', (select id from public.tax_categories where archived_at is null order by name limit 1),
    'product', jsonb_build_object('name', p_name, 'kind', 'packaged_good', 'variants', jsonb_build_array(
      jsonb_build_object('name', 'Small', 'is_default', true, 'barcode', p_small, 'sku', p_name || '-S'),
      jsonb_build_object('name', 'Big', 'barcode', p_big, 'sku', p_name || '-B'))),
    'prices', '[{"variant_name": "Small", "price_cents": 100}, {"variant_name": "Big", "price_cents": 200}]'::jsonb));
$$;
create function pg_temp.pid(p_name text) returns uuid language sql as $$
  select id from public.products where name = p_name $$;
create function pg_temp.oid(p_name text) returns uuid language sql as $$
  select id from public.division_offerings where product_id = pg_temp.pid(p_name) $$;
create function pg_temp.size(p_name text, p_size text) returns uuid language sql as $$
  select id from public.product_variants where product_id = pg_temp.pid(p_name) and name = p_size and archived_at is null $$;
create function pg_temp.codes(p_name text) returns text language sql as $$
  select string_agg(v.name || '=' || coalesce(v.barcode, '-') || '/' || coalesce(v.sku, '-'), ' ' order by v.name)
  from public.product_variants v where v.product_id = pg_temp.pid(p_name) and v.archived_at is null $$;
create function pg_temp.save(p_name text, p_variants jsonb) returns jsonb language sql as $$
  select api.save_product(jsonb_build_object('id', pg_temp.pid(p_name), 'variants', p_variants)) $$;
create function pg_temp.status(p_name text, p_status text) returns jsonb language sql as $$
  select api.save_offering(jsonb_build_object('id', pg_temp.oid(p_name), 'status', p_status)) $$;

-- Swaps ----------------------------------------------------------------------
select pg_temp.as_user('smgr', 'aal2');
select lives_ok($$ select pg_temp.new_product('T45', '04500000001', '04500000002') $$, 'a product with two packs');
select lives_ok($$ select pg_temp.save('T45', jsonb_build_array(
    jsonb_build_object('id', pg_temp.size('T45', 'Small'), 'name', 'Small', 'barcode', '04500000002', 'sku', 'T45-B'),
    jsonb_build_object('id', pg_temp.size('T45', 'Big'), 'name', 'Big', 'barcode', '04500000001', 'sku', 'T45-S'))) $$,
  'two packs swap barcodes and SKUs in one save');
select is(pg_temp.codes('T45'), 'Big=04500000001/T45-S Small=04500000002/T45-B', 'and have each other''s');
select lives_ok($$ select pg_temp.save('T45', jsonb_build_array(
    jsonb_build_object('id', pg_temp.size('T45', 'Small'), 'name', 'Big'),
    jsonb_build_object('id', pg_temp.size('T45', 'Big'), 'name', 'Small'))) $$, 'two packs swap names');
select is(pg_temp.codes('T45'), 'Big=04500000002/T45-B Small=04500000001/T45-S', 'their codes stay with each pack');
select lives_ok($$ select pg_temp.save('T45', jsonb_build_array(
    jsonb_build_object('id', pg_temp.size('T45', 'Big'), 'name', 'BIG'))) $$, 'a name can change its case');
select lives_ok($$ select pg_temp.save('T45', jsonb_build_array(
    jsonb_build_object('id', pg_temp.size('T45', 'BIG'), 'name', 'Big'))) $$, 'and back');
select throws_like($$ select pg_temp.save('T45', jsonb_build_array(
    jsonb_build_object('id', pg_temp.size('T45', 'Big'), 'name', 'Small'))) $$,
  'MAKOLA_INVALID_INPUT:%already used', 'a name another pack keeps is still refused');
select is(pg_temp.codes('T45'), 'Big=04500000002/T45-B Small=04500000001/T45-S', 'and nothing of that save is kept');

-- Replacing a pack -----------------------------------------------------------
select lives_ok($$ select api.save_product_and_offering(
    jsonb_build_object('id', pg_temp.pid('T45'), 'variants', jsonb_build_array(
      jsonb_build_object('id', pg_temp.size('T45', 'Small'), 'name', 'Small', 'is_default', true),
      jsonb_build_object('name', 'Big', 'is_default', false, 'barcode', '04500000002', 'sku', 'T45-B'),
      jsonb_build_object('id', pg_temp.size('T45', 'Big'), 'archived', true, 'is_default', false))),
    jsonb_build_object('id', pg_temp.oid('T45'), 'prices', '[{"variant_name": "Big", "price_cents": 250}]'::jsonb)) $$,
  'a pack is replaced by one with its name, barcode and SKU');
select lives_ok('set constraints all immediate', 'and the product passes the commit-time checks');
set constraints all deferred;

-- Codes in use ---------------------------------------------------------------
select throws_like($$ select pg_temp.new_product('T45 two', '04500000001', null) $$, '%product_variants_barcode_idx%',
  'a barcode on sale cannot be used again');
select lives_ok($$ select pg_temp.status('T45', 'hidden') $$, 'hiding a product');
select throws_like($$ select pg_temp.new_product('T45 two', '04500000001', null) $$, '%product_variants_barcode_idx%',
  'does not let its barcode go');
select lives_ok($$ select pg_temp.status('T45', 'archived') $$, 'archiving it');
select lives_ok($$ select pg_temp.new_product('T45 two', '04500000001', null) $$, 'does');
select throws_like($$ select pg_temp.status('T45', 'draft') $$, 'MAKOLA_CODE_TAKEN:%',
  'it cannot come back while another product uses its barcode');
select lives_ok($$ select pg_temp.status('T45 two', 'archived'), pg_temp.status('T45', 'draft') $$,
  'and can once that one is archived');

-- A product both divisions sell ----------------------------------------------
create function pg_temp.water(p_other jsonb) returns jsonb language sql as $$
  select api.save_product_and_offering(
    jsonb_build_object('id', p.id, 'variants', jsonb_build_array(jsonb_build_object('name', 'T45 large'))),
    jsonb_build_object('id', k.id, 'status', 'active',
                       'prices', '[{"variant_name": "T45 large", "price_cents": 300}]'::jsonb), p_other)
  from public.products p join public.division_offerings k on k.product_id = p.id
  join public.divisions d on d.id = k.division_id and d.code = 'kitchen' where p.name = 'Bottled Water' $$;
create function pg_temp.store_water(p_prices jsonb) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('id', '00000000-0000-4000-8000-0000000d0003', 'status', 'draft', 'prices', p_prices)) $$;
select pg_temp.as_user('boss', 'aal2');
select lives_ok($$ select pg_temp.water(pg_temp.store_water('[{"variant_name": "T45 large", "price_cents": 275}]')) $$,
  'a new size with a price in each division');
select lives_ok('set constraints all immediate', 'is ready to sell in both');
set constraints all deferred;
select is((select string_agg(d.code || '=' || op.price_cents, ' ' order by d.code) from public.offering_prices op
    join public.product_variants v on v.id = op.variant_id and v.name = 'T45 large'
    join public.division_offerings o on o.id = op.offering_id join public.divisions d on d.id = o.division_id),
  'kitchen=300 store=275', 'each at its own price');
select is((select status::text from public.division_offerings where id = '00000000-0000-4000-8000-0000000d0003'), 'active',
  'only prices of the other division change');
select throws_like($$ select pg_temp.water(
    jsonb_build_array(jsonb_build_object('id', '00000000-0000-4000-8000-0000000d0001', 'prices', '[]'::jsonb))) $$,
  'MAKOLA_INVALID_INPUT:%', 'another product''s offering is refused');
select pg_temp.as_user('kmgr', 'aal2');
select throws_like($$ select pg_temp.water(pg_temp.store_water('[{"variant_name": "T45 large", "price_cents": 1}]')) $$,
  'MAKOLA_FORBIDDEN:%', 'a Kitchen manager cannot do it for the Store');

select * from finish();
rollback;
