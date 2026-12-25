-- The Store's own shop (0091, ADR-101). A category's photo: only staff who edit that
-- division's catalogue may store or record one, in that division's folder. A product's
-- extra photos: at most eight, recorded after their file, never the main photo, and
-- removed only by those who may edit the product. Visitors read both columns.
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't46-' || p_name || '@test.invalid', '{"account_type":"staff"}'::jsonb, now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't46-' || p_name, initcap(p_name), 'active') returning id into v_staff;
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
create function pg_temp.as_user(p_name text) returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal2',
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.division(p_code text) returns uuid language sql security definer as $$
  select id from public.divisions where code = p_code;
$$;
create function pg_temp.audits(p_action text) returns integer language sql security definer as $$
  select count(*)::int from public.audit_logs where action = p_action and occurred_at >= now();
$$;
-- A file in the bucket, as an upload leaves it.
create function pg_temp.put(p_name text) returns text language sql security definer as $$
  insert into storage.objects (bucket_id, name) values ('product-images', p_name) returning name;
$$;
create function pg_temp.category_photo(p_id uuid) returns text language sql security definer as $$
  select image_path from public.categories where id = p_id;
$$;
create function pg_temp.gallery(p_product uuid) returns integer language sql security definer as $$
  select count(*)::int from public.product_images where product_id = p_product and in_gallery;
$$;

select pg_temp.add_user('smgr');
select pg_temp.add_user('kmgr');
select pg_temp.add_user('sstaff');
select pg_temp.assign('smgr', 'division_manager', 'store');
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');
select pg_temp.assign('sstaff', 'division_staff', 'store');
grant select on t_users to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- A Store category and a Store product with its main photo.
create temp table t_fix as
with c as (
  insert into public.categories (division_id, slug, name) values (pg_temp.division('store'), 't46-pantry', 'T46 Pantry')
  returning id
), p as (
  insert into public.products (slug, name, kind, created_by_division_id)
  values ('t46-garri', 'T46 Garri', 'packaged_good', pg_temp.division('store')) returning id
)
select c.id as category_id, p.id as product_id from c, p;
grant select on t_fix to anon, authenticated;
create function pg_temp.fix_category() returns uuid language sql as $$ select category_id from t_fix $$;
create function pg_temp.fix_product() returns uuid language sql as $$ select product_id from t_fix $$;
-- A path in the product's folder, the n-th.
create function pg_temp.pic(p_n integer) returns text language sql as $$
  select 'products/' || pg_temp.fix_product() || '/00000000-0000-4000-8000-' || lpad(p_n::text, 12, '0') || '.webp';
$$;
-- A path in a division's categories folder, the n-th.
create function pg_temp.tile(p_division text, p_n integer) returns text language sql as $$
  select 'categories/' || pg_temp.division(p_division) || '/00000000-0000-4000-8000-' || lpad(p_n::text, 12, '0')
         || '.webp';
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;

insert into public.product_images (product_id, storage_path, width, height)
values (pg_temp.fix_product(), pg_temp.put(pg_temp.pic(1)), 900, 900);
insert into public.division_offerings (division_id, product_id, status, tax_category_id, image_id)
select pg_temp.division('store'), pg_temp.fix_product(), 'draft',
       (select id from public.tax_categories where code = 'general_merchandise'),
       (select id from public.product_images where storage_path = pg_temp.pic(1));
-- A main photo that was replaced: its row stays, outside the gallery.
insert into public.product_images (product_id, storage_path, width, height, sort_order)
values (pg_temp.fix_product(), pg_temp.put(pg_temp.pic(2)), 900, 900, 1);

-- ── Columns and grants ──────────────────────────────────────────────────────────────────
select ok(has_column_privilege('anon', 'public.categories', 'image_path', 'SELECT')
          and has_column_privilege('anon', 'public.product_images', 'in_gallery', 'SELECT'),
          'visitors read a category''s photo and which photos are extra');
select ok(not has_function_privilege('anon', 'api.set_category_image(uuid, text)', 'EXECUTE')
          and not has_function_privilege('anon', 'api.add_product_photo(uuid, text, integer, integer, text)', 'EXECUTE')
          and not has_function_privilege('anon', 'api.remove_product_photo(uuid)', 'EXECUTE'),
          'visitors hold no grant on the new functions');
select ok(has_function_privilege('authenticated', 'api.set_category_image(uuid, text)', 'EXECUTE')
          and has_function_privilege('authenticated', 'api.remove_product_photo(uuid)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'private.gallery_limit()', 'EXECUTE'),
          'staff sessions may call them (the functions check who); the limit is internal');
select throws_ok(format($$ update public.categories set image_path = %L where id = %L $$,
                        pg_temp.tile('kitchen', 1), pg_temp.fix_category()),
                 '23514', null, 'a category''s photo sits in its own division''s folder');
select throws_ok(format($$ with v as (insert into public.product_variants (product_id, name) values (%L, %L)
                                      returning product_id, id)
                          insert into public.product_images (product_id, variant_id, storage_path, width, height,
                                                           in_gallery)
                          select v.product_id, v.id, %L, 9, 9, true from v $$,
                        pg_temp.fix_product(), '1 kg', pg_temp.pic(90)),
                 '23514', null, 'a size''s photo is never an extra photo');

-- ── Category photos: the folder ─────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.as_user('smgr');
select lives_ok(format($$ insert into storage.objects (bucket_id, name) values ('product-images', %L) $$,
                       pg_temp.tile('store', 1)),
                'a Store manager uploads to the Store''s categories folder');
select throws_ok(format($$ insert into storage.objects (bucket_id, name) values ('product-images', %L) $$,
                        pg_temp.tile('kitchen', 2)),
                 '42501', null, '... not to the Kitchen''s');
select pg_temp.as_user('kmgr');
select throws_ok(format($$ insert into storage.objects (bucket_id, name) values ('product-images', %L) $$,
                        pg_temp.tile('store', 3)),
                 '42501', null, 'a Kitchen manager cannot upload a Store category photo');
select pg_temp.as_user('sstaff');
select throws_ok(format($$ insert into storage.objects (bucket_id, name) values ('product-images', %L) $$,
                        pg_temp.tile('store', 4)),
                 '42501', null, 'nor can Store staff without catalogue.edit');

-- ── Category photos: recording one ──────────────────────────────────────────────────────
select pg_temp.as_user('kmgr');
select throws_like(format($$ select api.set_category_image(%L, %L) $$, pg_temp.fix_category(), pg_temp.tile('store', 1)),
                   'MAKOLA_FORBIDDEN%', 'a Kitchen manager cannot set a Store category''s photo');
select pg_temp.as_user('smgr');
select throws_like(format($$ select api.set_category_image(%L, %L) $$, pg_temp.fix_category(), pg_temp.tile('kitchen', 1)),
                   'MAKOLA_INVALID_INPUT: upload the category photo again%', 'the photo must be in the Store''s folder');
select throws_like(format($$ select api.set_category_image(%L, %L) $$, pg_temp.fix_category(), pg_temp.tile('store', 5)),
                   'MAKOLA_INVALID_INPUT: upload the file before recording it%', '... and stored already');
select throws_like(format($$ select api.set_category_image(%L, %L) $$, gen_random_uuid(), pg_temp.tile('store', 1)),
                   'MAKOLA_NOT_FOUND%', 'an unknown category is refused');
select is(api.set_category_image(pg_temp.fix_category(), pg_temp.tile('store', 1)), null,
          'a Store manager sets the photo; there was none before');
select is(pg_temp.category_photo(pg_temp.fix_category()), pg_temp.tile('store', 1), 'the category has its photo');
reset role;
select pg_temp.put(pg_temp.tile('store', 6));
set local role authenticated;
select pg_temp.as_user('smgr');
select is(api.set_category_image(pg_temp.fix_category(), pg_temp.tile('store', 6)), pg_temp.tile('store', 1),
          'a new photo returns the one it replaced, for the app to delete');
select is(api.set_category_image(pg_temp.fix_category(), null), pg_temp.tile('store', 6), 'null takes the photo away');
select is(pg_temp.category_photo(pg_temp.fix_category()), null, '... and the category has none');
select is(pg_temp.audits('catalogue.category_photo_set'), 3, 'each change is audited');

-- ── More photos of a product ────────────────────────────────────────────────────────────
reset role;
select pg_temp.put(pg_temp.pic(n)) from generate_series(10, 19) n;
set local role authenticated;
select pg_temp.as_user('kmgr');
select throws_like(format($$ select api.add_product_photo(%L, %L, 900, 900) $$, pg_temp.fix_product(), pg_temp.pic(10)),
                   'MAKOLA_FORBIDDEN%', 'a Kitchen manager cannot add photos to a Store product');
select pg_temp.as_user('smgr');
select throws_like(format($$ select api.add_product_photo(%L, %L, 900, 900) $$, pg_temp.fix_product(), pg_temp.pic(30)),
                   'MAKOLA_INVALID_INPUT: upload the file%', 'an extra photo is recorded only after its file');
select isnt(api.add_product_photo(pg_temp.fix_product(), pg_temp.pic(10), 900, 900, ' Back of the pack '), null,
            'a Store manager adds an extra photo');
select is(pg_temp.gallery(pg_temp.fix_product()), 1, '... marked as an extra photo; the replaced main photo is not');
select lives_ok($$ select count(api.add_product_photo(pg_temp.fix_product(), pg_temp.pic(n), 900, 900))
                  from generate_series(11, 17) n $$,
                'seven more fit');
select throws_like(format($$ select api.add_product_photo(%L, %L, 900, 900) $$, pg_temp.fix_product(), pg_temp.pic(19)),
                   'MAKOLA_INVALID_INPUT: a product has at most 8 extra photos%', 'a ninth is refused');

-- ── Removing one ────────────────────────────────────────────────────────────────────────
select throws_like(format($$ select api.remove_product_photo(%L) $$,
                          (select id from public.product_images where storage_path = pg_temp.pic(1))),
                   'MAKOLA_INVALID_INPUT: that is the main photo%', 'the main photo is not removed here');
select throws_like(format($$ select api.remove_product_photo(%L) $$,
                          (select id from public.product_images where storage_path = pg_temp.pic(2))),
                   'MAKOLA_INVALID_INPUT: that is the main photo%', '... nor a replaced one, which is not extra');
select pg_temp.as_user('kmgr');
select throws_like(format($$ select api.remove_product_photo(%L) $$,
                          (select id from public.product_images where storage_path = pg_temp.pic(10))),
                   'MAKOLA_FORBIDDEN%', 'a Kitchen manager cannot remove a Store product''s photo');
select pg_temp.as_user('smgr');
select is(api.remove_product_photo((select id from public.product_images where storage_path = pg_temp.pic(10))),
          pg_temp.pic(10), 'a Store manager removes it; the file''s path comes back to delete');
select is(pg_temp.gallery(pg_temp.fix_product()), 7, 'one fewer extra photo');
reset role;

select * from finish();
rollback;
