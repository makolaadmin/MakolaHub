-- Suppliers (0106, ADR-110): one list for the assets and the stock; who sees and changes it;
-- stock received from a supplier, in the history, on the item and on the supplier's own page;
-- and what came from a supplier shown only for the caller's own outlets.
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_staff(p_name text, p_role text, p_division text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't54-' || p_name || '@test.invalid', '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't54-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select v_staff, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id('1')
  from public.roles r where r.key = p_role;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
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
select pg_temp.add_staff('lmgr', 'location_manager', null);
select pg_temp.add_staff('kstaff', 'division_staff', 'kitchen');
select pg_temp.add_staff('look', 'viewer', 'kitchen');

-- Sobolo (d0016 / c0151) tracks stock in the Kitchen; goat meat (d0004 / c0031) in the Store.
update public.division_offerings set inventory_mode = 'tracked' where id = pg_temp.id('d0016');

create temp table t_ids (name text primary key, id uuid not null);
create function pg_temp.keep(p_name text, p jsonb) returns void language sql security definer as $$
  insert into t_ids values (p_name, (p ->> 'id')::uuid) on conflict (name) do update set id = excluded.id;
$$;
create function pg_temp.i(p text) returns uuid language sql stable security definer as $$
  select id from t_ids where name = p $$;
create function pg_temp.receive(p_outlet text, p_variant text, p_extra jsonb) returns jsonb language sql as $$
  select api.receive_stock(jsonb_build_object('outlet_id', pg_temp.id(p_outlet), 'variant_id', pg_temp.id(p_variant))
                           || p_extra);
$$;
create function pg_temp.listed(p_name text) returns jsonb language sql as $$
  select s from jsonb_array_elements(api.suppliers() -> 'suppliers') s where s ->> 'id' = pg_temp.i(p_name)::text;
$$;
-- Receipts of one test share now(): put them in order, as separate deliveries.
create function pg_temp.space_out() returns void language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.inventory_movements m set created_at = now() - interval '1 day'
  where m.supplier_id is not null and m.created_at = now();
  set local session_replication_role = origin;
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;
grant select on t_users to anon, authenticated;

-- ── Who sees and changes suppliers ────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.as_staff('kstaff');
select throws_like($$ select api.suppliers() $$, 'MAKOLA_FORBIDDEN%', 'Kitchen staff do not see suppliers');
select throws_like($$ select api.save_supplier('{"name":"T54 Nope"}') $$, 'MAKOLA_FORBIDDEN%', '... nor add one');
select pg_temp.as_staff('look');
select throws_like($$ select api.suppliers() $$, 'MAKOLA_FORBIDDEN%', 'nor does a viewer');
select pg_temp.as_staff('lmgr');
select is((api.suppliers() ->> 'can_edit')::boolean, true, 'the location manager keeps the assets, so may change them');
select is((api.suppliers() ->> 'sees_stock')::boolean, false, '... without seeing stock');
select pg_temp.as_staff('kmgr');
select pg_temp.keep('drinks', api.save_supplier('{"name":"T54 Drinks","phone":"713 555 0100"}'));
select pg_temp.keep('old', api.save_supplier('{"name":"T54 Old","is_active":false}'));
select is(pg_temp.listed('drinks') - 'id',
          '{"name":"T54 Drinks","contact_name":null,"phone":"713 555 0100","email":null,"is_active":true,
            "items":0,"last_received_at":null,"owing_cents":0,"without_total":0}'::jsonb, 'a new supplier is listed, with nothing received');
select throws_like($$ select api.save_supplier('{"name":"t54 DRINKS"}') $$,
                   'MAKOLA_INVALID_INPUT: name: there is already%', 'names are unique in any case');
select throws_ok($$ select * from public.suppliers $$, '42501', null, 'the table is read only through the API');

-- inventory.receive alone is enough to add one (a cashier who takes deliveries).
reset role;
delete from public.staff_role_assignments a using t_users u where a.staff_member_id = u.staff_id and u.name = 'kstaff';
insert into public.roles (key, name, scope, is_system)
select 't54_receiver', 'T54 Receiver', scope, false from public.roles where key = 'division_staff';
insert into public.role_permissions (role_id, permission_key)
select r.id, k from public.roles r, unnest(array['admin.access', 'inventory.view', 'inventory.receive']) k
where r.key = 't54_receiver';
insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
select u.staff_id, r.id, pg_temp.id('d1'), pg_temp.id('1') from t_users u, public.roles r
where u.name = 'kstaff' and r.key = 't54_receiver';
set local role authenticated;
select pg_temp.as_staff('kstaff');
select lives_ok($$ select api.save_supplier('{"name":"T54 Back door"}') $$, 'whoever receives stock may add a supplier');

-- ── Receiving from a supplier ─────────────────────────────────────────────────────────────
select pg_temp.as_staff('kmgr');
select throws_like($$ select pg_temp.receive('a0c1', 'c0151', jsonb_build_object('quantity', 6, 'supplier_id', pg_temp.i('old'))) $$,
                   '%choose a supplier in use%', 'a supplier switched off is refused');
select throws_like($$ select pg_temp.receive('a0c1', 'c0151', jsonb_build_object('quantity', 6, 'supplier_id', gen_random_uuid())) $$,
                   '%choose a supplier in use%', '... and one that does not exist');
select lives_ok($$ select pg_temp.receive('a0c1', 'c0151', jsonb_build_object('quantity', 24, 'unit_cost_cents', 110,
                     'supplier_id', pg_temp.i('drinks'))) $$, 'stock is received from a supplier');
select pg_temp.space_out();
select lives_ok($$ select pg_temp.receive('a0c1', 'c0151', jsonb_build_object('quantity', 12,
                     'supplier_id', pg_temp.i('drinks'))) $$, '... again, without a cost');
select lives_ok($$ select pg_temp.receive('a0c1', 'c0151', '{"quantity":1}') $$, '... and without a supplier');
select is((select count(*)::int from jsonb_array_elements(api.stock_activity(jsonb_build_object(
             'outlet_id', pg_temp.id('a0c1'), 'supplier_id', pg_temp.i('drinks'))) -> 'rows') r
           where r ->> 'supplier' = 'T54 Drinks'), 2, 'the history lists what came from one supplier, by name');
select is((select i ->> 'supplier_id' from jsonb_array_elements(api.stock_levels(pg_temp.id('a0c1')) -> 'items') i
           where i ->> 'variant_id' = pg_temp.id('c0151')::text), pg_temp.i('drinks')::text,
          'the item remembers its last supplier');
select is(pg_temp.listed('drinks') ->> 'items', '1', 'the list counts the item once');
select ok((pg_temp.listed('drinks') ->> 'last_received_at')::timestamptz = now(), '... with its last delivery');

-- ── One supplier ──────────────────────────────────────────────────────────────────────────
select is((api.supplier(pg_temp.i('drinks')) -> 'items') #- '{0,last_received_at}',
          jsonb_build_array(jsonb_build_object('variant_id', pg_temp.id('c0151'), 'division', 'kitchen',
            'name', 'Chilled Sobolo', 'size', null, 'unit', 'each', 'last_quantity', 12, 'last_cost_cents', 110)),
          'one line an item: the last quantity, and the last cost there was');
select is(api.supplier(pg_temp.i('drinks')) ->> 'phone', '713 555 0100', '... beside the contact');
select throws_like($$ select api.supplier(gen_random_uuid()) $$, 'MAKOLA_NOT_FOUND%', 'an unknown supplier is not found');

-- The Store's manager sees the same supplier, and only what the Store received.
select pg_temp.as_staff('smgr');
select is(api.supplier(pg_temp.i('drinks')) -> 'items', '[]'::jsonb, 'the Store manager sees none of the Kitchen''s receipts');
select is(pg_temp.listed('drinks') ->> 'items', '0', '... nor their count');
select is(pg_temp.listed('drinks') -> 'last_received_at', 'null'::jsonb, '... nor their day');
select throws_like($$ select api.stock_activity(jsonb_build_object('outlet_id', pg_temp.id('a0c1'),
                      'supplier_id', pg_temp.i('drinks'))) $$, 'MAKOLA_FORBIDDEN%', '... nor their history');
select lives_ok($$ select pg_temp.receive('a0c2', 'c0031', jsonb_build_object('quantity', 2.5, 'unit_cost_cents', 599,
                     'supplier_id', pg_temp.i('drinks'))) $$, 'the Store receives from it too');
select is(api.supplier(pg_temp.i('drinks')) #>> '{items,0,unit}', 'lb', '... by weight');
select pg_temp.as_staff('lmgr');
select is(api.supplier(pg_temp.i('drinks')) -> 'items', '[]'::jsonb, 'the location manager sees no stock on it');
select pg_temp.as_staff('kstaff');
select is(api.supplier(pg_temp.i('drinks')) ->> 'assets', '0', 'no assets are counted for those who do not see them');

-- ── What is kept ──────────────────────────────────────────────────────────────────────────
reset role;
select is((select count(*)::int from public.audit_logs a where a.action = 'inventory.received'
             and a.after ->> 'supplier' = 'T54 Drinks' and a.occurred_at >= now()), 3, 'the audit log names the supplier');
select is((select count(*)::int from public.audit_logs a where a.action = 'supplier.saved'
             and a.after ->> 'name' like 'T54%' and a.occurred_at >= now()), 3, 'and keeps each supplier saved');
select throws_ok($$ insert into public.inventory_movements (inventory_location_id, variant_id, quantity, reason, actor_kind, supplier_id)
                    select inventory_location_id, variant_id, 1, 'count', 'system', supplier_id
                    from public.inventory_movements where supplier_id is not null limit 1 $$, '23514', null,
                 'only stock received has a supplier');
select throws_like($$ delete from public.suppliers where name = 'T54 Drinks' $$, '%', 'a supplier is never deleted');
select is((select count(*)::int from pg_proc where proname = 'apply_movement'
             and has_function_privilege('authenticated', oid, 'EXECUTE')), 0, 'nobody writes stock directly');

select * from finish();
rollback;
