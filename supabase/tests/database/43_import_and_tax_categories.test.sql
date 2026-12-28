-- The Store's opening (0087, ADR-098). Tax categories: only the admin adds, renames and
-- deletes them; a deleted one is archived, its products move to another category with a
-- rate, and no offering may use it again. The import: Store products through the same
-- checks as Admin's form, a dry run that writes nothing, all or nothing for real, and
-- products already in the Store skipped.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(46);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;
create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't43-' || p_name || '@test.invalid', '{"account_type":"staff"}'::jsonb, now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't43-' || p_name, initcap(p_name), 'active') returning id into v_staff;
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
create function pg_temp.as_user(p_name text, p_aal text default 'aal2') returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.cat(p_code text) returns uuid language sql security definer as $$
  select id from public.tax_categories where code = p_code;
$$;
create function pg_temp.listed(p_name text) returns jsonb language sql as $$
  select c from jsonb_array_elements(api.tax_rates_admin() -> 'categories') c where c ->> 'name' = p_name;
$$;
create function pg_temp.audits(p_action text) returns integer language sql security definer as $$
  select count(*)::int from public.audit_logs where action = p_action and occurred_at >= now();
$$;
-- A Store product by name: its offering, with stock and category, as the database holds it.
create function pg_temp.store(p_name text) returns jsonb language sql security definer as $$
  select jsonb_build_object(
    'status', o.status, 'mode', o.inventory_mode, 'tax', tc.code,
    'category', (select c.name from public.category_assignments ca join public.categories c on c.id = ca.category_id
                 where ca.offering_id = o.id limit 1),
    'packs', (select jsonb_agg(jsonb_build_object(
                'name', v.name, 'barcode', v.barcode,
                'price', (select pp.price_cents from public.offering_prices pp
                          where pp.offering_id = o.id and pp.variant_id = v.id and pp.location_id is null
                            and pp.effective @> now()),
                'on_hand', (select il.on_hand from public.inventory_levels il where il.variant_id = v.id))
              order by v.sort_order)
              from public.product_variants v where v.product_id = p.id and v.archived_at is null))
  from public.division_offerings o
  join public.products p on p.id = o.product_id
  join public.tax_categories tc on tc.id = o.tax_category_id
  where o.division_id = pg_temp.id('d2') and p.name = p_name and o.status <> 'archived';
$$;
create function pg_temp.import(p_products jsonb, p_dry boolean, p_division text default 'd2') returns jsonb
language sql as $$
  select api.import_products(jsonb_build_object('division_id', pg_temp.id(p_division), 'status', 'draft',
                                                'dry_run', p_dry, 'products', p_products));
$$;
create function pg_temp.outcome(p_result jsonb, p_name text) returns text language sql immutable as $$
  select r ->> 'outcome' || coalesce(': ' || (r ->> 'message'), '')
  from jsonb_array_elements(p_result -> 'products') r where r ->> 'name' = p_name;
$$;

select pg_temp.add_user('admin');
select pg_temp.add_user('smgr');
select pg_temp.add_user('kmgr');
select pg_temp.assign('admin', 'platform_admin', null);
select pg_temp.assign('smgr', 'division_manager', 'store');
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');
grant select on t_users to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- A category with no rate, for the move that is refused.
insert into public.tax_categories (code, name) values ('t43_no_rate', 'T43 no rate');

-- ── Grants ──────────────────────────────────────────────────────────────────────────────
select ok(not has_function_privilege('anon', 'api.create_tax_category(text, text, integer, boolean, text)', 'EXECUTE')
          and not has_function_privilege('anon', 'api.rename_tax_category(uuid, text, text)', 'EXECUTE')
          and not has_function_privilege('anon', 'api.delete_tax_category(uuid, uuid)', 'EXECUTE')
          and not has_function_privilege('anon', 'api.import_products(jsonb)', 'EXECUTE'),
          'visitors hold no grant on the new functions');
select ok(has_function_privilege('authenticated', 'api.create_tax_category(text, text, integer, boolean, text)', 'EXECUTE')
          and has_function_privilege('authenticated', 'api.import_products(jsonb)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'private.tax_category_text(text, text, uuid)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'private.refuse_archived_tax_category()', 'EXECUTE'),
          'staff sessions may call them (the functions check who); the helpers are closed');

-- ── Tax categories: who ─────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.as_user('smgr');
select throws_like($$ select api.create_tax_category('T43 Soft drinks', null, 825, false, null) $$,
                   'MAKOLA_FORBIDDEN%', 'a Store manager cannot add a tax category');
select throws_like(format($$ select api.delete_tax_category(%L, null) $$, pg_temp.cat('general_merchandise')),
                   'MAKOLA_FORBIDDEN%', '... nor delete one');
select pg_temp.as_user('admin', 'aal1');
select throws_like($$ select api.create_tax_category('T43 Soft drinks', null, 825, false, null) $$,
                   'MAKOLA_FORBIDDEN%', 'the admin needs two-step verification');

-- ── Adding one ──────────────────────────────────────────────────────────────────────────
select pg_temp.as_user('admin');
create temp table t_new as select api.create_tax_category('  T43 Soft drinks & candy ', 'Sodas, sweets', 825, true,
                                                          'Texas taxes these') as id;
select is(pg_temp.listed('T43 Soft drinks & candy') ->> 'rate_bps', '825', 'the admin adds a category with its rate');
select ok((pg_temp.listed('T43 Soft drinks & candy') ->> 'is_confirmed')::boolean
          and pg_temp.listed('T43 Soft drinks & candy') ->> 'products' = '0'
          and pg_temp.listed('T43 Soft drinks & candy') ->> 'description' = 'Sodas, sweets',
          'confirmed, described, and used by no product yet');
select is(pg_temp.listed('T43 Soft drinks & candy') ->> 'code', 't43_soft_drinks_candy', 'its code comes from the name');
select is(pg_temp.audits('tax.category_created') + pg_temp.audits('tax.rate_changed'), 2,
          'adding it and its rate are both audited');
select throws_like($$ select api.create_tax_category('t43 SOFT drinks & candy', null, 0, false, null) $$,
                   '%another tax category has that name%', 'two categories never share a name');
select throws_like($$ select api.create_tax_category('T43 Other', null, 10001, false, null) $$,
                   '%rate from 0%', 'the rate is checked');
select throws_like($$ select api.create_tax_category('   ', null, 0, false, null) $$,
                   '%give the category a name%', 'and the name');

-- ── Renaming ────────────────────────────────────────────────────────────────────────────
select lives_ok(format($$ select api.rename_tax_category(%L, 'T43 Candy and soda', null) $$, (select id from t_new)),
                'the admin renames a category');
select ok(pg_temp.listed('T43 Candy and soda') ->> 'code' = 't43_soft_drinks_candy'
          and pg_temp.listed('T43 Candy and soda') ->> 'description' is null,
          'the code stays; the description can be cleared');
select throws_like(format($$ select api.rename_tax_category(%L, 'General merchandise', null) $$, (select id from t_new)),
                   '%another tax category has that name%', 'a rename cannot take another category''s name');
select is(pg_temp.audits('tax.category_renamed'), 1, 'a rename is audited');

-- ── Deleting ────────────────────────────────────────────────────────────────────────────
reset role;
update public.division_offerings set tax_category_id = (select id from t_new) where id = pg_temp.id('d000b');
set local role authenticated;
select pg_temp.as_user('admin');
select is(pg_temp.listed('T43 Candy and soda') ->> 'products', '1', 'the list says how many products use it');
select throws_like(format($$ select api.delete_tax_category(%L, null) $$, (select id from t_new)),
                   '%choose the tax category its 1 products move to%', 'a category in use asks where its products go');
select throws_like(format($$ select api.delete_tax_category(%L, %L) $$, (select id from t_new), pg_temp.cat('t43_no_rate')),
                   '%give T43 no rate a rate before moving products to it%', '... and only to a category with a rate');
select throws_like(format($$ select api.delete_tax_category(%L, %L) $$, (select id from t_new), (select id from t_new)),
                   '%choose another tax category%', '... not to itself');
select is(api.delete_tax_category((select id from t_new), pg_temp.cat('general_merchandise')), 1,
          'the admin deletes it, moving its product');
reset role;
select is((select tc.code from public.division_offerings o join public.tax_categories tc on tc.id = o.tax_category_id
           where o.id = pg_temp.id('d000b')), 'general_merchandise', 'the product is now in the chosen category');
select ok((select archived_at is not null from public.tax_categories where id = (select id from t_new))
          and exists (select 1 from public.tax_rates where tax_category_id = (select id from t_new)),
          'the category is archived, not erased, and its rate history stays');
select throws_like(format($$ update public.division_offerings set tax_category_id = %L where id = %L $$,
                          (select id from t_new), pg_temp.id('d000b')),
                   '%that tax category was deleted%', 'no offering can be put in a deleted category');
set local role authenticated;
select pg_temp.as_user('admin');
select ok(pg_temp.listed('T43 Candy and soda') is null, 'a deleted category leaves the list');
select is(pg_temp.audits('tax.category_deleted'), 1, 'deleting is audited');
select throws_like(format($$ select api.delete_tax_category(%L, null) $$, (select id from t_new)),
                   'MAKOLA_NOT_FOUND%', 'a category is deleted once');
select lives_ok($$ select api.create_tax_category('T43 Candy and soda', null, 825, false, null) $$,
                'the name of a deleted category can be used again');

-- ── The import: who ─────────────────────────────────────────────────────────────────────
create temp table t_file as select jsonb_build_array(
  jsonb_build_object('row', 2, 'name', 'T43 Plantain Chips', 'description', 'Salted', 'category', 'T43 Crisps',
                     'tax', 'General merchandise', 'packs', jsonb_build_array(
    jsonb_build_object('row', 2, 'name', 'Small', 'price_cents', 349, 'barcode', '0430000000017', 'stock', 12),
    jsonb_build_object('row', 3, 'name', 'Large', 'price_cents', 599, 'barcode', '0430000000024', 'stock', 6))),
  jsonb_build_object('row', 4, 'name', 'bottled water', 'packs', jsonb_build_array(
    jsonb_build_object('row', 4, 'name', 'Regular', 'price_cents', 100))),
  jsonb_build_object('row', 5, 'name', 'T43 Mystery', 'tax', 'Luxury', 'packs', jsonb_build_array(
    jsonb_build_object('row', 5, 'name', 'Regular', 'price_cents', 100)))) as products;
grant select on t_file to authenticated;

select pg_temp.as_user('kmgr');
select throws_like($$ select pg_temp.import((select products from t_file), true) $$, 'MAKOLA_FORBIDDEN%',
                   'a Kitchen manager cannot import Store products');
select pg_temp.as_user('smgr', 'aal1');
select throws_like($$ select pg_temp.import((select products from t_file) - 2 - 1, false) $$, 'MAKOLA_%',
                   'prices need two-step verification: the whole import stops');
select pg_temp.as_user('admin');
select throws_like($$ select pg_temp.import((select products from t_file), true, 'd1') $$,
                   '%only Store products are imported%', 'only the Store imports from a spreadsheet');

-- ── Dry run, then for real ──────────────────────────────────────────────────────────────
select pg_temp.as_user('smgr');
create temp table t_dry as select pg_temp.import((select products from t_file), true) as r;
select is((select r -> 'counts' from t_dry), '{"new": 1, "skipped": 1, "problems": 1}'::jsonb,
          'a dry run says what each product would do');
select is(pg_temp.outcome((select r from t_dry), 'bottled water'), 'skipped: Already in the Store',
          'a product the Store already sells is skipped (name, case ignored)');
select is(pg_temp.outcome((select r from t_dry), 'T43 Mystery'), 'problem: there is no tax category named Luxury',
          'a row with a problem says what to fix');
select is((select r -> 'new_categories' from t_dry), '["T43 Crisps"]'::jsonb, 'and which categories it would add');
reset role;
select ok(pg_temp.store('T43 Plantain Chips') is null
          and not exists (select 1 from public.categories where name = 'T43 Crisps'),
          'a dry run writes nothing');
set local role authenticated;
select pg_temp.as_user('smgr');
select is(pg_temp.import((select products from t_file), false) ->> 'imported', 'false',
          'for real, one problem means nothing is imported');
reset role;
select ok(pg_temp.store('T43 Plantain Chips') is null, '... not even the good rows');
set local role authenticated;
select pg_temp.as_user('smgr');
select is(pg_temp.import((select products from t_file) - 2, false) -> 'counts', '{"new": 1, "skipped": 1, "problems": 0}'::jsonb,
          'without it, the file is imported');
reset role;
select is(pg_temp.store('T43 Plantain Chips'), jsonb_build_object(
  'status', 'draft', 'mode', 'tracked', 'tax', 'general_merchandise', 'category', 'T43 Crisps',
  'packs', jsonb_build_array(
    jsonb_build_object('name', 'Small', 'barcode', '0430000000017', 'price', 349, 'on_hand', 12),
    jsonb_build_object('name', 'Large', 'barcode', '0430000000024', 'price', 599, 'on_hand', 6))),
  'the product is a draft with its packs, prices, barcodes, category, tax and stock');
select is(pg_temp.audits('catalogue.imported'), 1, 'the import is audited');
set local role authenticated;
select pg_temp.as_user('smgr');
select is(pg_temp.import((select products from t_file) - 2, false) -> 'counts', '{"new": 0, "skipped": 2, "problems": 0}'::jsonb,
          'the same file again adds nothing');
select is(pg_temp.outcome(pg_temp.import(jsonb_build_array(jsonb_build_object('row', 9, 'name', 'T43 Other chips',
            'packs', jsonb_build_array(jsonb_build_object('row', 9, 'name', 'Regular', 'price_cents', 349,
                                                          'barcode', '0430000000017')))), true), 'T43 Other chips'),
          'skipped: Already in the Store (barcode 0430000000017)', 'a barcode the Store sells is skipped too');
-- A pack without a count (0088): tracked like every Store product, with nothing on hand yet.
select is(pg_temp.import(jsonb_build_array(jsonb_build_object('row', 10, 'name', 'T43 Half counted',
            'packs', jsonb_build_array(jsonb_build_object('row', 10, 'name', 'Small', 'price_cents', 100, 'stock', 3),
                                       jsonb_build_object('row', 11, 'name', 'Large', 'price_cents', 200)))), false)
            -> 'counts', '{"new": 1, "skipped": 0, "problems": 0}'::jsonb, 'a pack may leave its stock empty');
reset role;
select is(pg_temp.store('T43 Half counted') -> 'mode', '"tracked"'::jsonb, 'the product tracks stock all the same');
select is((select jsonb_agg(k -> 'on_hand') from jsonb_array_elements(pg_temp.store('T43 Half counted') -> 'packs') k),
          '[3, null]'::jsonb, 'the counted pack has its stock; the other has none on hand');

select * from finish();
rollback;
