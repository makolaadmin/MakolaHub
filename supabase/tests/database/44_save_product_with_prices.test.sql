-- A product and its prices are saved together (ADR-099, 0089). A size added to a product on sale
-- used to be refused for having no price, because the size and its price were two transactions.
-- Runs against the demo seed.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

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

-- Jollof Rice as the editor sends it, with one more size.
create function pg_temp.product(p_new text) returns jsonb language sql as $$
  select jsonb_build_object('id', '00000000-0000-4000-8000-0000000b0001', 'variants',
    (select jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name)) from public.product_variants v
     where v.product_id = '00000000-0000-4000-8000-0000000b0001' and v.archived_at is null)
    || jsonb_build_array(jsonb_build_object('name', p_new)));
$$;
create function pg_temp.offering(p_prices jsonb) returns jsonb language sql as $$
  select jsonb_build_object('id', '00000000-0000-4000-8000-0000000d0001', 'status', 'active') || p_prices;
$$;
create function pg_temp.price_of(p_size text) returns bigint language sql as $$
  select op.price_cents::bigint from public.offering_prices op
  join public.product_variants v on v.id = op.variant_id
  where op.offering_id = '00000000-0000-4000-8000-0000000d0001' and v.name = p_size and op.effective @> now();
$$;

select has_function('api', 'save_product_and_offering', array['jsonb', 'jsonb', 'jsonb'], 'the function exists');
select ok(has_function_privilege('authenticated', 'api.save_product_and_offering(jsonb, jsonb, jsonb)', 'execute'),
  'signed-in staff can call it');
select ok(not has_function_privilege('anon', 'api.save_product_and_offering(jsonb, jsonb, jsonb)', 'execute'),
  'a visitor cannot');

-- The constraint triggers fire at commit; "immediate" stands for the commit here.
select pg_temp.as_user('kmgr', 'aal2');
select lives_ok(
  $$ select api.save_product_and_offering(pg_temp.product('Party tray'),
       pg_temp.offering('{"prices": [{"variant_name": "Party tray", "price_cents": 8999}]}')) $$,
  'a new size is saved with its price');
select lives_ok('set constraints all immediate', 'and the product on sale passes the commit-time price check');
set constraints all deferred;
select is(pg_temp.price_of('Party tray'), 8999::bigint, 'the new size has its price');
select is(pg_temp.price_of('Regular'), 1299::bigint, 'the other sizes keep theirs');

select throws_like(
  $$ select api.save_product_and_offering(pg_temp.product('Bucket'), pg_temp.offering('{}')) $$,
  'MAKOLA_PRICE_MISSING:%Bucket at kitchen/%', 'a size without a price is still refused, and named');
select is((select count(*)::int from public.product_variants where name = 'Bucket'), 0,
  'and nothing of that save is kept');

select throws_like(
  $$ select api.save_product_and_offering(pg_temp.product('Cup'),
       '{"id": "00000000-0000-4000-8000-0000000d0003"}') $$,
  'MAKOLA_INVALID_INPUT:%', 'an offering of another product is refused');

-- Each part keeps its own permission.
select pg_temp.as_user('kmgr', 'aal1');
select throws_like(
  $$ select api.save_product_and_offering(pg_temp.product('Cup'),
       pg_temp.offering('{"prices": [{"variant_name": "Cup", "price_cents": 500}]}')) $$,
  'MAKOLA_%', 'a price still needs two-step verification');
select pg_temp.as_user('smgr', 'aal2');
select throws_like(
  $$ select api.save_product_and_offering(pg_temp.product('Cup'),
       pg_temp.offering('{"prices": [{"variant_name": "Cup", "price_cents": 500}]}')) $$,
  'MAKOLA_FORBIDDEN:%', 'a Store manager cannot change a dish');

select * from finish();
rollback;
