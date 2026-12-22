-- Product images recorded after upload (0011, FR-M-07, SECURITY §7).
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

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

select pg_temp.add_user('t_kmgr', 'staff', 'division_manager', 'kitchen');
select pg_temp.add_user('t_kstaff', 'staff', 'division_staff', 'kitchen');


select pg_temp.as_user('t_kmgr');
set local role authenticated;
select throws_like($$ select api.add_product_image('00000000-0000-4000-8000-0000000b0001', 'products/00000000-0000-4000-8000-0000000b0001/0f8fad5b-d9cb-469f-a165-70867728950e.webp', 900, 900) $$,
  'MAKOLA_INVALID_INPUT: upload the file%', 'a photo is recorded only after its file is stored');
reset role;

insert into storage.objects (bucket_id, name) values ('product-images', 'products/00000000-0000-4000-8000-0000000b0001/0f8fad5b-d9cb-469f-a165-70867728950e.webp');

select pg_temp.as_user('t_kstaff');
set local role authenticated;
select throws_like($$ select api.add_product_image('00000000-0000-4000-8000-0000000b0001', 'products/00000000-0000-4000-8000-0000000b0001/0f8fad5b-d9cb-469f-a165-70867728950e.webp', 900, 900) $$,
  'MAKOLA_FORBIDDEN:%', 'staff without catalogue.edit cannot add photos');
reset role;

select pg_temp.as_user('t_kmgr');
set local role authenticated;
select throws_like(
  $$ select api.add_product_image('00000000-0000-4000-8000-0000000b0002', 'products/00000000-0000-4000-8000-0000000b0001/0f8fad5b-d9cb-469f-a165-70867728950e.webp', 900, 900) $$,
  'MAKOLA_INVALID_INPUT: the image path%', 'the file must sit in the product''s own folder');
select throws_like($$ select api.add_product_image('00000000-0000-4000-8000-0000000b0001', 'products/00000000-0000-4000-8000-0000000b0001/0f8fad5b-d9cb-469f-a165-70867728950e.webp', 0, 900) $$,
  'MAKOLA_INVALID_INPUT: width%', 'sizes are checked');
select isnt(api.add_product_image('00000000-0000-4000-8000-0000000b0001', 'products/00000000-0000-4000-8000-0000000b0001/0f8fad5b-d9cb-469f-a165-70867728950e.webp', 900, 900, '  Jollof on a plate  '), null,
  'a Kitchen manager records an uploaded photo');
reset role;
select is((select alt_text from public.product_images where storage_path = 'products/00000000-0000-4000-8000-0000000b0001/0f8fad5b-d9cb-469f-a165-70867728950e.webp'), 'Jollof on a plate',
  'alt text is trimmed');
select is((select count(*)::int from public.audit_logs a join public.product_images i on i.id = a.entity_id where a.action = 'catalogue.image_added' and i.storage_path = 'products/00000000-0000-4000-8000-0000000b0001/0f8fad5b-d9cb-469f-a165-70867728950e.webp'), 1,
  'the addition is audited');

-- 0034: a photo for one size.
insert into storage.objects (bucket_id, name) values
  ('product-images', 'products/00000000-0000-4000-8000-0000000b0001/1b4e28ba-2fa1-11d2-883f-0016d3cca427.webp');
select pg_temp.as_user('t_kmgr');
set local role authenticated;
select throws_like($$ select api.add_product_image('00000000-0000-4000-8000-0000000b0001', 'products/00000000-0000-4000-8000-0000000b0001/1b4e28ba-2fa1-11d2-883f-0016d3cca427.webp', 900, 900, null, '00000000-0000-4000-8000-0000000c0021') $$,
  'MAKOLA_INVALID_INPUT: the size belongs to another product', 'a size photo must use one of the product''s own sizes');
select isnt(api.add_product_image('00000000-0000-4000-8000-0000000b0001', 'products/00000000-0000-4000-8000-0000000b0001/1b4e28ba-2fa1-11d2-883f-0016d3cca427.webp', 900, 900, 'Large jollof', '00000000-0000-4000-8000-0000000c0012'), null,
  'a Kitchen manager records a photo for the Large size');
reset role;
select is((select variant_image_path from public.sellable_items where variant_id = '00000000-0000-4000-8000-0000000c0012' limit 1),
  'products/00000000-0000-4000-8000-0000000b0001/1b4e28ba-2fa1-11d2-883f-0016d3cca427.webp', 'the menu sees the Large size''s photo');
select is((select variant_image_path from public.sellable_items where variant_id = '00000000-0000-4000-8000-0000000c0011' limit 1),
  null, 'the Regular size has none and shows the product''s photo');
select isnt((select image_path from public.sellable_items where variant_id = '00000000-0000-4000-8000-0000000c0011' limit 1),
  'products/00000000-0000-4000-8000-0000000b0001/1b4e28ba-2fa1-11d2-883f-0016d3cca427.webp', 'a size photo never becomes the product''s photo');

select * from finish();
rollback;
