-- Brands (0167, ADR-150): made from a product's brand text, kept in Admin, seen in the Store.
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

create temp table t_users (name text primary key, auth_id uuid not null, session_id uuid not null);
create function pg_temp.add_staff(p_name text, p_role text, p_division text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_session uuid := gen_random_uuid();
  v_staff uuid;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@test.invalid',
          '{"account_type":"staff"}', now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, p_name, p_name, 'active') returning id into v_staff;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
  select v_staff, r.id, (select d.id from public.divisions d where d.code = p_division)
  from public.roles r where r.key = p_role;
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now()) returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into t_users values (p_name, v_auth, v_session);
end $$;
create function pg_temp.as_user(p_name text) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal2',
    'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true) from t_users u where u.name = p_name;
$$;
select pg_temp.add_staff('t88_smgr', 'division_manager', 'store');
select pg_temp.add_staff('t88_sstaff', 'division_staff', 'store');
select pg_temp.add_staff('t88_kmgr', 'division_manager', 'kitchen');

create temp table t_store as select id from public.divisions where code = 'store';
create temp table t_items as
  select p.id, row_number() over (order by p.id) n from public.products p
  where p.created_by_division_id = (select id from t_store) limit 3;
create temp table t_ids (k text primary key, id uuid);
grant all on t_store, t_items, t_ids to authenticated, anon;
create function pg_temp.item(p integer) returns uuid language sql as $$ select id from t_items where n = p $$;
create function pg_temp.logo(p text) returns text language sql as $$
  select 'brands/' || (select id from t_store) || '/00000000-0000-4000-8000-000000000' || p || '.webp' $$;
create function pg_temp.remove(p text) returns integer language plpgsql as $$
declare v integer;
begin
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects where bucket_id = 'product-images' and name = p;
  get diagnostics v = row_count;
  return v;
end $$;
grant execute on function pg_temp.item(integer), pg_temp.logo(text), pg_temp.remove(text) to authenticated;

-- ── A product's brand text joins the list ─────────────────────────────────────────────────
update public.products set brand = '  Zz  Crème d''Or ' where id = pg_temp.item(1);
select is((select b.name || '/' || b.slug || '/' || b.is_visible from public.brands b join public.products p on p.brand_id = b.id
           where p.id = pg_temp.item(1)), 'Zz Crème d''Or/zz-creme-dor/true', 'a new brand is made, with an address of plain letters');
select is((select brand from public.products where id = pg_temp.item(1)), 'Zz Crème d''Or', 'and the product keeps its name, tidied');
update public.products set brand = 'ZZ CRÈME D''OR' where id = pg_temp.item(2);
select is((select count(*)::int from public.brands where lower(name) = lower('Zz Crème d''Or')), 1, 'other capitals are the same brand');
select is((select brand from public.products where id = pg_temp.item(2)), 'Zz Crème d''Or', 'written the brand''s way');
update public.products set brand = 'Zz Creme dOr' where id = pg_temp.item(3);
select is((select b.slug from public.brands b join public.products p on p.brand_id = b.id where p.id = pg_temp.item(3)),
          'zz-creme-dor-2', 'another name with the same letters gets an address of its own');
update public.products set brand = ' ' where id = pg_temp.item(3);
select is((select brand is null and brand_id is null from public.products where id = pg_temp.item(3)), true, 'no text, no brand');
select is((select count(*)::int from public.products p left join public.brands b on b.id = p.brand_id
           where p.brand is distinct from b.name and p.created_by_division_id is not null), 0, 'every product''s text is its brand''s name');
insert into t_ids select 'zz', id from public.brands where slug = 'zz-creme-dor' and division_id = (select id from t_store);
insert into t_ids select 'free', id from public.brands where slug = 'zz-creme-dor-2' and division_id = (select id from t_store);

-- ── Who may change it ─────────────────────────────────────────────────────────────────────
select ok(not has_table_privilege('authenticated', 'public.brands', 'INSERT, UPDATE, DELETE')
          and not has_table_privilege('anon', 'public.brands', 'INSERT, UPDATE, DELETE'), 'brands change only through api functions');
select pg_temp.as_user('t88_sstaff');
set local role authenticated;
select throws_like(format($$ select api.save_brand('{"division_id": "%s", "name": "Zz New"}') $$, (select id from t_store)),
  'MAKOLA_FORBIDDEN:%', 'division staff cannot add a brand');
reset role;
select pg_temp.as_user('t88_kmgr');
set local role authenticated;
select throws_like(format($$ select api.save_brand('{"id": "%s", "name": "Zz New"}') $$, (select id from t_ids where k = 'zz')),
  'MAKOLA_FORBIDDEN:%', 'nor the Kitchen''s manager change the Store''s');
select throws_like(format($$ select api.delete_brand('%s') $$, (select id from t_ids where k = 'free')), 'MAKOLA_FORBIDDEN:%', 'or delete it');
select throws_like(format($$ select api.set_brand_image('%s', null) $$, (select id from t_ids where k = 'zz')), 'MAKOLA_FORBIDDEN:%', 'or its logo');
select throws_like($$ insert into storage.objects (bucket_id, name) values ('product-images', pg_temp.logo('881')) $$,
  '%row-level security%', 'or upload to the Store''s folder');
reset role;

-- ── Adding and changing ───────────────────────────────────────────────────────────────────
select pg_temp.as_user('t88_smgr');
set local role authenticated;
insert into t_ids select 'new', api.save_brand(jsonb_build_object('division_id', (select id from t_store), 'name', ' Zz  New '));
select is((select name || '/' || slug from public.brands where id = (select id from t_ids where k = 'new')), 'Zz New/zz-new', 'the manager adds one');
select throws_like(format($$ select api.save_brand('{"division_id": "%s", "name": "zz new"}') $$, (select id from t_store)),
  '%already a brand with that name', 'a name once, whatever its capitals');
select throws_like(format($$ select api.save_brand('{"division_id": "%s", "name": "  "}') $$, (select id from t_store)), '%give the brand a name', 'with a name');
select throws_like(format($$ select api.save_brand('{"division_id": "%s", "name": "Zz", "slug": "x"}') $$, (select id from t_store)),
  'MAKOLA_INVALID_INPUT%', 'and only known fields');
select throws_like(format($$ select api.save_brand('{"id": "%s", "name": "Zz New"}') $$, (select id from t_ids where k = 'zz')),
  '%already a brand with that name', 'a new name must be free too');
select lives_ok(format($$ select api.save_brand('{"id": "%s", "name": "Zz Gold", "is_visible": false}') $$, (select id from t_ids where k = 'zz')),
  'a brand takes a new name');
select is((select array_agg(distinct brand) from public.products where id in (pg_temp.item(1), pg_temp.item(2))), array['Zz Gold'], 'and so do its products');
select is((select slug from public.brands where id = (select id from t_ids where k = 'zz')), 'zz-creme-dor', 'its address stays, so links keep working');
select throws_like($$ select api.save_brand('{"id": "00000000-0000-4000-8000-000000000880", "name": "Zz"}') $$, 'MAKOLA_NOT_FOUND%', 'one that is gone is said so');

-- ── The logo ──────────────────────────────────────────────────────────────────────────────
select throws_like(format($$ select api.set_brand_image('%s', pg_temp.logo('881')) $$, (select id from t_ids where k = 'zz')), '%upload the logo again', 'a logo must be stored');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('product-images', pg_temp.logo('881')), ('product-images', pg_temp.logo('882')) $$, 'the manager uploads two');
select is(api.set_brand_image((select id from t_ids where k = 'zz'), pg_temp.logo('881')), null, 'the first replaces nothing');
select is(pg_temp.remove(pg_temp.logo('881')), 0, 'one in use cannot be removed');
select is(api.set_brand_image((select id from t_ids where k = 'zz'), pg_temp.logo('882')), pg_temp.logo('881'), 'a replaced one is named');
select is(pg_temp.remove(pg_temp.logo('881')), 1, 'and can then go');

-- ── Hiding and deleting ───────────────────────────────────────────────────────────────────
select is((select count(*)::int from public.brands where id = (select id from t_ids where k = 'zz')), 1, 'staff still see a hidden brand');
select throws_like(format($$ select api.delete_brand('%s') $$, (select id from t_ids where k = 'zz')), 'MAKOLA_IN_USE:%hide it instead', 'a brand with products stays');
select is(api.delete_brand((select id from t_ids where k = 'free')), null, 'one with none goes');
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select is((select count(*)::int from public.brands where id in (select id from t_ids)), 1, 'customers see only what is shown: not the hidden, not the deleted');
select ok((select count(*) from public.brands) > 0, 'and see the others');
reset role;
select is((select array_agg(distinct action order by action) from public.audit_logs where action like 'catalogue.brand%' and occurred_at = now()),
  array['catalogue.brand_created', 'catalogue.brand_deleted', 'catalogue.brand_logo_set', 'catalogue.brand_saved'], 'each change is audited');

select * from finish();
rollback;
