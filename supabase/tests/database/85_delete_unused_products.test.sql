-- Archived products that nothing ever used can be deleted (0162, ADR-147): several in one call;
-- what goes with them; why the others are kept; who may; the audit; the photos' files; and
-- prices still refusing every other delete.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(31);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;
create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_staff(p_name text, p_roles text[], p_divisions text[]) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't85-' || p_name || '@test.invalid', '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't85-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select v_staff, r.id, d.id, pg_temp.id('1')
  from public.roles r, public.divisions d where r.key = any (p_roles) and d.code = any (p_divisions);
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.as_staff(p_name text, p_aal text default 'aal2') returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
select pg_temp.add_staff('kmgr', array['division_manager'], array['kitchen']);
select pg_temp.add_staff('both', array['division_manager'], array['kitchen', 'store']);
select pg_temp.add_staff('kstaff', array['division_staff'], array['kitchen']);

create temp table t (name text primary key, offering uuid not null, product uuid not null);
create function pg_temp.make(p text, p_extra jsonb default '{}') returns void language plpgsql security definer as $$
declare v jsonb;
begin
  v := api.save_offering(jsonb_build_object(
    'division_id', pg_temp.id('d1'), 'status', 'active', 'category_ids', jsonb_build_array(
      (select id from public.categories where division_id = pg_temp.id('d1') and archived_at is null order by id limit 1)),
    'tax_category_id', (select tax_category_id from public.division_offerings where id = pg_temp.id('d0002')),
    'product', jsonb_build_object('name', 'T85 ' || p),
    'prices', jsonb_build_array(jsonb_build_object('price_cents', 1200))) || p_extra);
  insert into t values (p, (v ->> 'offering_id')::uuid, (v ->> 'product_id')::uuid);
end $$;
create function pg_temp.o(p text) returns uuid language sql stable security definer as $$ select offering from t where name = p $$;
create function pg_temp.pr(p text) returns uuid language sql stable security definer as $$ select product from t where name = p $$;
create function pg_temp.v(p text) returns uuid language sql stable security definer as $$
  select id from public.product_variants where product_id = pg_temp.pr(p) order by id limit 1;
$$;
create function pg_temp.del(variadic p text[]) returns jsonb language sql as $$
  select api.delete_products(jsonb_build_object('ids', (select jsonb_agg(pg_temp.o(n)) from unnest(p) n)));
$$;
create function pg_temp.why(p text) returns text language sql as $$
  select pg_temp.del(p) -> 'kept' -> 0 ->> 'why';
$$;
-- How many rows of the product are left, everywhere it had some.
create function pg_temp.left_of(p text) returns integer language sql stable security definer as $$
  select ((select count(*) from public.products where id = pg_temp.pr(p))
        + (select count(*) from public.product_variants where product_id = pg_temp.pr(p))
        + (select count(*) from public.product_images where product_id = pg_temp.pr(p))
        + (select count(*) from public.division_offerings where product_id = pg_temp.pr(p))
        + (select count(*) from public.offering_prices where offering_id = pg_temp.o(p))
        + (select count(*) from public.offering_locations where offering_id = pg_temp.o(p))
        + (select count(*) from public.outlet_availability where offering_id = pg_temp.o(p))
        + (select count(*) from public.category_assignments where offering_id = pg_temp.o(p))
        + (select count(*) from public.kitchen_offering_settings where offering_id = pg_temp.o(p)))::integer;
$$;
create function pg_temp.remove_file(p text) returns integer language plpgsql as $$
declare v integer;
begin
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects
  where bucket_id = 'product-images' and name = 'products/' || pg_temp.pr(p) || '/' || pg_temp.id('85') || '.webp';
  get diagnostics v = row_count;
  return v;
end $$;
grant select on t, t_users to authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

-- No shop server yet, whatever this database has registered.
update public.sites set status = 'provisioning', last_pull_at = null;

set local role authenticated;
select pg_temp.as_staff('both');
select pg_temp.make(n) from unnest(array['typo', 'second', 'live', 'ordered', 'counted', 'bought', 'promoted', 'shared', 'raced']) n;
select api.set_offering_availability(pg_temp.o('typo'), pg_temp.id('a0c1'), false);
reset role;
with i as (insert into public.product_images (product_id, storage_path, width, height)
           select pg_temp.pr('typo'), 'products/' || pg_temp.pr('typo') || '/' || pg_temp.id('85') || '.webp', 10, 10
           returning id)
update public.division_offerings set image_id = (select id from i) where id = pg_temp.o('typo');

insert into storage.objects (bucket_id, name)
values ('product-images', 'products/' || pg_temp.pr('typo') || '/' || pg_temp.id('85') || '.webp');

-- What makes a record: an order, a stock movement, a purchase order, a promotion.
delete from public.division_location_special_hours where division_location_id = pg_temp.id('a0c1');
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '00:00', '24:00' from generate_series(0, 6) d;
update public.division_locations set ordering_paused_until = null, allow_guest_checkout = true where id = pg_temp.id('a0c1');
update private.order_limits set online_per_contact_per_hour = 1000;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select isnt(api.place_guest_order(jsonb_build_object(
    'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'),
    'customer', jsonb_build_object('name', 'Ama Guest', 'email', 'g-' || gen_random_uuid() || '@test.invalid'),
    'idempotency_key', gen_random_uuid(),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup')),
    'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.o('ordered'),
                                                  'variant_id', pg_temp.v('ordered'), 'quantity', 1))), null) ->> 'order_ref',
  null, 'one of them is ordered');
reset role;
insert into public.inventory_movements (inventory_location_id, variant_id, quantity, reason, actor_kind)
select id, pg_temp.v('counted'), 0.5, 'count', 'system' from public.inventory_locations
where division_location_id = pg_temp.id('a0c1') and is_default;
with s as (insert into public.suppliers (name) values ('T85 Supplier') returning id),
     po as (insert into public.purchase_orders (id, division_location_id, supplier_id)
            select gen_random_uuid(), pg_temp.id('a0c1'), s.id from s returning id)
insert into public.purchase_order_lines (order_id, position, variant_id, quantity) select id, 1, pg_temp.v('bought'), 1 from po;
insert into public.promo_banners (division_id, title, link_kind, link_offering_id, button_label, is_active, archived_at)
values (pg_temp.id('d1'), 'T85', 'dish', pg_temp.o('promoted'), 'See it', false, now());
insert into public.division_offerings (division_id, product_id, status, tax_category_id)
select pg_temp.id('d2'), pg_temp.pr('shared'), 'draft', tax_category_id from public.division_offerings where id = pg_temp.o('shared');

set local role authenticated;
select pg_temp.as_staff('both');
select is(pg_temp.why('typo'), 'not_archived', 'a product on sale is kept: archive it first');
select api.set_offerings_status(jsonb_build_object('status', 'archived', 'ids',
  (select jsonb_agg(offering) from t where name <> 'live')));

-- ── Who may ───────────────────────────────────────────────────────────────────────────────
select pg_temp.as_staff('kstaff');
select throws_like($$ select pg_temp.del('typo') $$, 'MAKOLA_FORBIDDEN%', 'staff cannot delete a product');
select pg_temp.as_staff('kmgr', 'aal1');
select throws_like($$ select pg_temp.del('typo') $$, 'MAKOLA_FORBIDDEN%', 'nor a manager without two-step sign-in');
select pg_temp.as_staff('kmgr');
select throws_like($$ select api.delete_products(jsonb_build_object('ids', jsonb_build_array(pg_temp.o('typo'), pg_temp.id('d0004')))) $$,
                   'MAKOLA_FORBIDDEN%', 'nor the Kitchen''s manager one of the Store''s');
select throws_like($$ select api.delete_products('{"ids":[]}') $$, 'MAKOLA_INVALID_INPUT: ids%', 'no product is refused');
select throws_like($$ select api.delete_products('{"ids":["nope"]}') $$, 'MAKOLA_INVALID_INPUT: ids%', 'so is an id that is not one');
select throws_like($$ select api.delete_products('{"ids":[],"force":true}') $$, 'MAKOLA_INVALID_INPUT%', 'nothing else is taken');

-- ── Kept ──────────────────────────────────────────────────────────────────────────────────
select is(pg_temp.why('ordered'), 'ordered', 'one that was ordered is kept');
select is(pg_temp.why('counted'), 'stock', 'one whose stock was counted is kept');
select is(pg_temp.why('bought'), 'purchase_order', 'one on a purchase order is kept');
select is(pg_temp.why('promoted'), 'promotion', 'one a promotion names is kept, an archived one too');
select is(pg_temp.why('shared'), 'not_archived', 'one the Store has not archived is kept');
reset role;
update public.division_offerings set status = 'archived', archived_at = now()
where product_id = pg_temp.pr('shared') and division_id = pg_temp.id('d2');
set local role authenticated;
select is(pg_temp.why('shared'), 'other_division', 'and one of both divisions needs someone who manages both');

-- ── Deleted, several at once ──────────────────────────────────────────────────────────────
reset role;
select ok(pg_temp.left_of('typo') >= 8, 'the product has its rows before');
set local role authenticated;
create temp table t_result as select pg_temp.del('typo', 'second', 'ordered', 'live') as r;
select is((select array_agg(d ->> 'name' order by d ->> 'name') from t_result, jsonb_array_elements(r -> 'deleted') d),
          array['T85 second', 'T85 typo'], 'the unused ones are deleted');
select is((select jsonb_object_agg(k ->> 'name', k ->> 'why') from t_result, jsonb_array_elements(r -> 'kept') k),
          '{"T85 ordered":"ordered","T85 live":"not_archived"}'::jsonb, 'the others are kept, each with the reason');
select is((select d -> 'photos' ->> 0 from t_result, jsonb_array_elements(r -> 'deleted') d where d ->> 'name' = 'T85 typo'),
          'products/' || pg_temp.pr('typo') || '/' || pg_temp.id('85') || '.webp', 'its photo files are named, to be removed');
reset role;
select is(pg_temp.left_of('typo') + pg_temp.left_of('second'), 0, 'nothing of them is left');
select ok(pg_temp.left_of('ordered') >= 6, 'nothing of a kept one is touched');
select lives_ok('set constraints all immediate', 'and every rule still holds');
set constraints all deferred;
set local role authenticated;
select is(pg_temp.del('typo'), '{"deleted":[],"kept":[]}'::jsonb, 'deleting it again does nothing');
select pg_temp.as_staff('both');
select is(jsonb_array_length(pg_temp.del('shared') -> 'deleted'), 1, 'someone who manages both deletes a shared one');
reset role;
select is((select count(*)::integer from public.division_offerings where product_id = pg_temp.pr('shared')), 0,
          'from both divisions');

-- ── The audit, the files, and what stays refused ──────────────────────────────────────────
select is((select array_agg((a.before ->> 'name') || ':' || (a.before ->> 'sizes') || ':' || d.code
                            order by a.before ->> 'name', d.code)
           from public.audit_logs a join public.divisions d on d.id = a.division_id
           where a.action = 'catalogue.product_deleted' and a.occurred_at = now()),
          array['T85 second:Regular:kitchen', 'T85 shared:Regular:kitchen', 'T85 shared:Regular:store', 'T85 typo:Regular:kitchen'],
          'each division finds its deletion in the log, with what it was');
set local role authenticated;
select pg_temp.as_staff('kmgr');
select ok(private.can_delete_product_image('products/' || pg_temp.pr('typo') || '/' || pg_temp.id('85') || '.webp')
          and not private.can_delete_product_image('products/' || (select product_id from public.division_offerings
                    where id = pg_temp.id('d0004')) || '/' || pg_temp.id('85') || '.webp'),
          'the manager may remove a deleted product''s files, not those of the Store''s products');
select is(pg_temp.remove_file('typo'), 1, 'and the file does go from the storage');
select pg_temp.as_staff('kstaff');
select ok(not private.can_delete_product_image('products/' || pg_temp.pr('typo') || '/' || pg_temp.id('85') || '.webp'),
          'staff may not');
reset role;
select throws_like($$ delete from public.offering_prices where offering_id = pg_temp.o('raced') $$, 'MAKOLA_IMMUTABLE%',
                   'a plain delete of a price is still refused');

-- ── Once a shop server is in use ──────────────────────────────────────────────────────────
insert into public.sites (location_id, code) select pg_temp.id('1'), 't85-shop'
where not exists (select 1 from public.sites where location_id = pg_temp.id('1'));
update public.sites set last_pull_at = now() where location_id = pg_temp.id('1');
set local role authenticated;
select pg_temp.as_staff('kmgr');
select throws_like($$ select pg_temp.del('raced') $$, 'MAKOLA_IN_USE: products are only archived%',
                   'products are only archived once a shop server is in use');
reset role;
update public.sites set last_pull_at = null, status = 'retired' where location_id = pg_temp.id('1');
set local role authenticated;
select is(jsonb_array_length(pg_temp.del('raced') -> 'deleted'), 1, 'one that never copied anything does not matter');

select * from finish();
rollback;
