-- Replaced and removed pictures leave the storage (0163, ADR-148): only what nothing uses can go,
-- in every folder; a product's replaced photos come off it, and what is shown stays.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;
create temp table t_users (name text primary key, auth_id uuid not null, session_id uuid not null);
create function pg_temp.add_staff(p_name text, p_role text, p_division text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't86-' || p_name || '@test.invalid', '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't86-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select v_staff, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id('1')
  from public.roles r where r.key = p_role;
  insert into t_users values (p_name, v_auth, v_session);
end $$;
create function pg_temp.as_staff(p_name text) returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal2',
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
select pg_temp.add_staff('kmgr', 'division_manager', 'kitchen');
select pg_temp.add_staff('smgr', 'division_manager', 'store');
select pg_temp.add_staff('kstaff', 'division_staff', 'kitchen');

-- One used and one unused file in each folder.
create temp table f (name text primary key, path text not null);
insert into f values
  ('category', 'categories/' || pg_temp.id('d1') || '/' || pg_temp.id('861') || '.webp'),
  ('old category', 'categories/' || pg_temp.id('d1') || '/' || pg_temp.id('862') || '.webp'),
  ('banner', 'banners/' || pg_temp.id('d1') || '/' || pg_temp.id('863') || '.webp'),
  ('old banner', 'banners/' || pg_temp.id('d1') || '/' || pg_temp.id('864') || '.webp'),
  ('advert', 'adverts/' || pg_temp.id('865') || '.webp'),
  ('advert phone', 'adverts/' || pg_temp.id('866') || '.webp'),
  ('old advert', 'adverts/' || pg_temp.id('867') || '.webp');
insert into storage.objects (bucket_id, name) select 'product-images', path from f;
create function pg_temp.p(n text) returns text language sql stable as $$ select path from f where name = n $$;
insert into public.categories (division_id, name, slug, image_path)
values (pg_temp.id('d1'), 'T86', 't86', pg_temp.p('category'));
insert into public.promo_banners (division_id, title, image_path, is_active) values (pg_temp.id('d1'), 'T86', pg_temp.p('banner'), false);
insert into public.adverts (name, style, placement, alt_text, wide_path, wide_width, wide_height, phone_path, phone_width,
                            phone_height, link_kind, is_active)
values ('T86', 'flyer', 'kitchen', 'T86', pg_temp.p('advert'), 10, 10, pg_temp.p('advert phone'), 10, 10, 'none', false);
-- As the storage service does it: the caller's own rights, and how many files went.
create function pg_temp.remove(n text) returns integer language plpgsql as $$
declare v integer;
begin
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects where bucket_id = 'product-images' and name = pg_temp.p(n);
  get diagnostics v = row_count;
  return v;
end $$;
grant select, insert on f, t_users to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;
select pg_temp.as_staff('kstaff');
select is(pg_temp.remove('old category') + pg_temp.remove('old banner') + pg_temp.remove('old advert'), 0, 'staff remove nothing');
select pg_temp.as_staff('smgr');
select is(pg_temp.remove('old category') + pg_temp.remove('old banner'), 0, 'nor the Store''s manager the Kitchen''s pictures');
select pg_temp.as_staff('kmgr');
select is(pg_temp.remove('category'), 0, 'a category''s photo in use stays');
select is(pg_temp.remove('banner'), 0, 'a banner''s too');
select is(pg_temp.remove('advert') + pg_temp.remove('advert phone'), 0, 'and both of an advert''s');
select is(pg_temp.remove('old category'), 1, 'a category''s old photo goes');
select is(pg_temp.remove('old banner'), 1, 'a banner''s too');
select is(pg_temp.remove('old advert'), 1, 'and an advert''s');

-- ── A product's photos ────────────────────────────────────────────────────────────────────
reset role;
create temp table pr (offering uuid not null, product uuid not null);
grant select, insert on pr to authenticated;
set local role authenticated;
select pg_temp.as_staff('kmgr');
insert into pr select (r ->> 'offering_id')::uuid, (r ->> 'product_id')::uuid from (select api.save_offering(jsonb_build_object(
  'division_id', pg_temp.id('d1'), 'status', 'draft',
  'tax_category_id', (select tax_category_id from public.division_offerings where id = pg_temp.id('d0002')),
  'product', jsonb_build_object('name', 'T86 Dish'))) as r) x;
reset role;
create function pg_temp.photo(n text, p_order integer, p_gallery boolean default false, p_size boolean default false)
returns void language plpgsql as $$
declare v_path text := 'products/' || (select product from pr) || '/' || gen_random_uuid() || '.webp';
begin
  insert into f values (n, v_path);
  insert into storage.objects (bucket_id, name) values ('product-images', v_path);
  insert into public.product_images (product_id, storage_path, width, height, sort_order, in_gallery, variant_id, created_at)
  values ((select product from pr), v_path, 10, 10, p_order, p_gallery,
          case when p_size then (select id from public.product_variants where product_id = (select product from pr)) end,
          now() + make_interval(secs => p_order));
end $$;
create function pg_temp.kept() returns text[] language sql stable security definer as $$
  select array_agg(f.name order by f.name) from public.product_images i join f on f.path = i.storage_path
  where i.product_id = (select product from pr);
$$;
select pg_temp.photo('first', 0);
select pg_temp.photo('second', 1);
select pg_temp.photo('extra', 2, true);
select pg_temp.photo('size old', 3, false, true);
select pg_temp.photo('size new', 4, false, true);
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;

select pg_temp.as_staff('kstaff');
select is(api.remove_replaced_photos((select product from pr)), '{}'::text[], 'staff take no photo off');
select pg_temp.as_staff('kmgr');
select is(pg_temp.remove('second'), 0, 'a file its product still lists cannot be removed');
-- No photo chosen: the first one is what customers see.
select is((select array_agg(f.name order by f.name) from unnest(api.remove_replaced_photos((select product from pr))) x join f on f.path = x),
          array['second', 'size old'], 'with none chosen, the first photo stays, and each size''s newest');
select is(pg_temp.remove('second') + pg_temp.remove('size old'), 2, 'then their files go');
reset role;
select pg_temp.photo('third', 5);
update public.division_offerings set image_id = (select id from public.product_images where storage_path = pg_temp.p('third'))
where id = (select offering from pr);
insert into public.division_offerings (division_id, product_id, status, tax_category_id)
select pg_temp.id('d2'), product, 'draft', tax_category_id from pr, public.division_offerings o where o.id = pr.offering;
set local role authenticated;
select is(api.remove_replaced_photos((select product from pr)), '{}'::text[], 'the Store shows the first photo, so it stays');
reset role;
update public.division_offerings set image_id = (select id from public.product_images where storage_path = pg_temp.p('third'))
where product_id = (select product from pr);
set local role authenticated;
select is(api.remove_replaced_photos((select product from pr)), array[pg_temp.p('first')], 'once both have chosen another, it goes');
select is(pg_temp.kept(), array['extra', 'size new', 'third'], 'the chosen, the extra and the size''s photo are left');
select is(api.remove_replaced_photos((select product from pr)), '{}'::text[], 'asking again finds nothing');
select throws_like($$ select api.remove_replaced_photos(gen_random_uuid()) $$, 'MAKOLA_NOT_FOUND%', 'an unknown product is refused');
reset role;
select is((select count(*)::integer from public.audit_logs where action = 'catalogue.image_removed' and occurred_at = now()), 3,
          'each photo taken off is audited');
set local role anon;
select throws_ok($$ select api.remove_replaced_photos(gen_random_uuid()) $$, '42501', null, 'customers cannot call it');
reset role;
select is((select array_agg(polname::text order by polname) from pg_policy
           where polrelid = 'storage.objects'::regclass and polcmd in ('r', 'd') and pg_get_expr(polqual, polrelid) like '%product-images%'),
          array['unused_pictures_delete', 'unused_pictures_read'], 'one rule for every folder');

select * from finish();
rollback;
