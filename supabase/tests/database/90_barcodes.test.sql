-- Barcodes given by scanning, and product codes at the till (0169, ADR-153).
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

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
select pg_temp.add_staff('t90_smgr', 'division_manager', 'store');
select pg_temp.add_staff('t90_sstaff', 'division_staff', 'store');
select pg_temp.add_staff('t90_kmgr', 'division_manager', 'kitchen');

-- Two products of the Store's own, and one that both divisions sell.
create temp table t_items (k text primary key, product uuid, variant uuid);
with p as (
  insert into public.products (slug, name, created_by_division_id)
  select 't90-' || k, 'T90 ' || k, (select id from public.divisions where code = 'store') from unnest(array['a', 'b', 'both']) k
  returning id, slug),
v as (insert into public.product_variants (product_id, name, is_default) select id, 'Regular', true from p returning id, product_id)
insert into t_items select substr(p.slug, 5), p.id, v.id from p join v on v.product_id = p.id;
insert into public.division_offerings (division_id, product_id, status, tax_category_id)
select d.id, i.product, 'draft', (select id from public.tax_categories order by code limit 1)
from t_items i join public.divisions d on d.code = 'store' or (i.k = 'both' and d.code = 'kitchen');
grant all on t_items to authenticated, anon;
create function pg_temp.give(p_k text, p_new text, p_was text) returns void language sql as $$
  select api.set_barcode(jsonb_build_object('variant_id', (select variant from t_items where k = p_k), 'barcode', p_new, 'was', p_was)) $$;
create function pg_temp.has(p_k text) returns text language sql as $$
  select barcode from public.product_variants where id = (select variant from t_items where k = p_k) $$;
grant execute on function pg_temp.give(text, text, text), pg_temp.has(text) to authenticated, anon;

select ok(not has_function_privilege('anon', 'api.set_barcode(jsonb)', 'execute'), 'signed-out visitors cannot call it');
select pg_temp.as_user('t90_sstaff');
set local role authenticated;
select throws_like($$ select pg_temp.give('a', '4006381333931', null) $$, 'MAKOLA_FORBIDDEN:%', 'division staff cannot give a barcode');
reset role;
select pg_temp.as_user('t90_kmgr');
set local role authenticated;
select throws_like($$ select pg_temp.give('a', '4006381333931', null) $$, 'MAKOLA_FORBIDDEN:%', 'nor the Kitchen''s manager');
reset role;

select pg_temp.as_user('t90_smgr');
set local role authenticated;
select lives_ok($$ select pg_temp.give('a', '4006381333931', null) $$, 'the Store''s manager gives one');
select is(pg_temp.has('a'), '4006381333931', 'and it is saved');
select lives_ok($$ select pg_temp.give('a', '4006381333931', null) $$, 'the same sent again is done already');
select throws_like($$ select pg_temp.give('b', '4006381333931', null) $$, 'MAKOLA_CODE_TAKEN:%', 'a barcode is one product''s');
select throws_like($$ select pg_temp.give('a', '0036000291452', null) $$, 'MAKOLA_CONFLICT:%', 'one given meanwhile is not written over');
select throws_like($$ select pg_temp.give('b', '1234567', null) $$, 'MAKOLA_INVALID_INPUT:%', 'too short');
select throws_like($$ select pg_temp.give('b', '40063813339AB', null) $$, 'MAKOLA_INVALID_INPUT:%', 'digits only');
select throws_like($$ select pg_temp.give('none', '0036000291452', null) $$, 'MAKOLA_NOT_FOUND:%', 'a product that is gone is said so');
select throws_like($$ select pg_temp.give('both', '0036000291452', null) $$, 'MAKOLA_FORBIDDEN:%', 'one that both sell needs the right in both');
select lives_ok($$ select pg_temp.give('a', null, '4006381333931') $$, 'undo takes it away');
select is(pg_temp.has('a'), null, 'and it is gone');
reset role;
select is((select count(*)::int from public.audit_logs where action = 'catalogue.barcode_set'
           and entity_id = (select product from t_items where k = 'a')), 2, 'both changes are in the audit log');

-- ── The till's list names the product code ────────────────────────────────────────────────
update public.product_variants set sku = 'T90-4011' where id = '00000000-0000-4000-8000-0000000c0021';
select pg_temp.as_user('t90_smgr');
select ok((select bool_and(v ? 'code') from jsonb_array_elements(
             api.pos_catalogue('00000000-0000-4000-8000-000000000001') -> 'items') i, jsonb_array_elements(i -> 'variants') v),
          'every size has a place for its code');
select is(position('''code'', v.sku' in pg_get_functiondef('api.pos_catalogue(uuid)'::regprocedure)) > 0, true, 'which is its SKU');

select * from finish();
rollback;
