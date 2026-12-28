-- Purchase orders (0126, ADR-115): written and changed until something comes, answered by
-- deliveries that count what came, closed or cancelled; costs only for those who order or pay;
-- and each division's own.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(70);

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
          't58-' || p_name || '@test.invalid', '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't58-' || p_name, initcap(p_name), 'active') returning id into v_staff;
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
select pg_temp.add_staff('kstaff', 'division_staff', 'kitchen');
select pg_temp.add_staff('look', 'viewer', 'kitchen');

select pg_temp.add_staff('taker', 'cashier', 'kitchen');
insert into public.staff_permission_grants (staff_member_id, permission_key, division_id, location_id, reason)
select u.staff_id, k, (select id from public.divisions where code = 'kitchen'), pg_temp.id('1'), 'Takes in deliveries'
from t_users u, unnest(array['admin.access', 'inventory.view', 'inventory.receive']) k where u.name = 'taker';

-- Sobolo (d0016 / c0151) tracks stock in the Kitchen; goat meat (d0004 / c0031) in the Store.
update public.division_offerings set inventory_mode = 'tracked' where id = pg_temp.id('d0016');
insert into public.suppliers (id, name) values (pg_temp.id('5801'), 'T58 Accra Foods'), (pg_temp.id('5802'), 'T58 Closed'),
                                               (pg_temp.id('5803'), 'T58 Other');
update public.suppliers set is_active = false where id = pg_temp.id('5802');

-- 24 Sobolo at $1.10 and 3 sacks of onions without a cost.
create function pg_temp.po(p_id text, p jsonb default '{}') returns jsonb language sql as $$
  select api.save_purchase_order(jsonb_build_object('id', pg_temp.id(p_id), 'outlet_id', pg_temp.id('a0c1'),
    'supplier_id', pg_temp.id('5801'), 'items', jsonb_build_array(
      jsonb_build_object('variant_id', pg_temp.id('c0151'), 'quantity', 24, 'unit_cost_cents', 110),
      jsonb_build_object('name', 'Onions, sack', 'quantity', 3))) || p);
$$;
create function pg_temp.came(p_id text, p_order text, p_sobolo numeric, p_onions numeric, p jsonb default '{}')
returns jsonb language sql as $$
  select api.receive_delivery(jsonb_build_object('id', pg_temp.id(p_id), 'outlet_id', pg_temp.id('a0c1'),
    'supplier_id', pg_temp.id('5801'), 'order_id', pg_temp.id(p_order), 'items',
    case when p_sobolo > 0 then jsonb_build_array(jsonb_build_object('variant_id', pg_temp.id('c0151'), 'quantity', p_sobolo)) else '[]' end
    || case when p_onions > 0 then jsonb_build_array(jsonb_build_object('name', 'ONIONS, sack', 'quantity', p_onions)) else '[]' end) || p);
$$;
create function pg_temp.st(p_id text) returns text language sql as $$
  select api.purchase_order(pg_temp.id(p_id)) ->> 'status';
$$;
create function pg_temp.mine(p jsonb) returns jsonb language sql as $$
  select coalesce(jsonb_agg(r), '[]') from jsonb_array_elements(api.purchase_orders(p || '{"q":"t58"}') -> 'rows') r;
$$;

-- ── Who may ───────────────────────────────────────────────────────────────────────────────
select is(array(select r.key from public.role_permissions rp join public.roles r on r.id = rp.role_id
                where rp.permission_key = 'inventory.order' order by 1), array['division_manager', 'platform_admin'],
          'managers and the admin order');
select ok(not has_table_privilege('authenticated', 'public.purchase_orders', 'select')
          and not has_table_privilege('authenticated', 'public.purchase_order_lines', 'select'), 'nobody reads the tables');
grant execute on all functions in schema pg_temp to anon, authenticated;
grant select on t_users to anon, authenticated;
set local role authenticated;
select pg_temp.as_staff('taker');
select throws_like($$ select pg_temp.po('5811') $$, 'MAKOLA_FORBIDDEN%', 'whoever receives does not order');
select pg_temp.as_staff('smgr');
select throws_like($$ select pg_temp.po('5811') $$, 'MAKOLA_FORBIDDEN%', 'nor the Store''s manager for the Kitchen');

-- ── A draft ───────────────────────────────────────────────────────────────────────────────
select pg_temp.as_staff('kmgr');
select matches(pg_temp.po('5811') ->> 'number', '^PO-[0-9]{4,}$', 'an order gets its number');
select is(pg_temp.st('5811'), 'draft', 'it is a draft until it is ordered');
select is(pg_temp.po('5811') ->> 'version', '2', 'a first save sent twice is one order');
select throws_like($$ select pg_temp.po('5811', '{"version":1}') $$, '%someone else changed%', 'an old copy does not overwrite');
select throws_like($$ select pg_temp.po('5812', '{"items":[]}') $$, '%items: add what to order%', 'an order lists something');
select throws_like($$ select pg_temp.po('5812', '{"items":[{"name":"Salt","quantity":0}]}') $$, '%more than 0%', 'and some of it');
select throws_like($$ select pg_temp.po('5812', '{"items":[{"name":"Salt","quantity":1},{"name":" salt ","quantity":2}]}') $$,
                   '%listed twice%', 'each once');
select throws_like($$ select pg_temp.po('5812', '{"items":[{"name":"Salt","quantity":1,"unit_cost_cents":-1}]}') $$,
                   '%between $0%', 'a cost is not below nothing');
select throws_like($$ select pg_temp.po('5812', jsonb_build_object('items', jsonb_build_array(
                     jsonb_build_object('variant_id', pg_temp.id('c0031'), 'quantity', 1)))) $$,
                   'MAKOLA_INVALID_INPUT%', 'nothing the Kitchen does not keep');
select throws_like($$ select pg_temp.po('5812', '{"expected_on":"2020-01-01"}') $$, '%expected: %', 'expected today or later');
select throws_like($$ select pg_temp.po('5812', jsonb_build_object('supplier_id', pg_temp.id('5802'))) $$, '%supplier in use%',
                   'from a supplier in use');
select throws_like($$ select pg_temp.po('5812', '{"price":1}') $$, 'MAKOLA_INVALID_INPUT%', 'unknown fields are refused');
select throws_like($$ select pg_temp.came('5821', '5811', 1, 0) $$, '%order: this order is no longer open%',
                   'a draft is not received');
select pg_temp.as_staff('taker');
select throws_like($$ select api.purchase_order(pg_temp.id('5811')) $$, 'MAKOLA_NOT_FOUND%', 'a draft is for those who order');
select is(jsonb_array_length(pg_temp.mine('{}')), 0, 'and not on the others'' list');

-- ── Ordered ───────────────────────────────────────────────────────────────────────────────
select pg_temp.as_staff('kmgr');
select is(pg_temp.po('5811', '{"version":2,"order":true}') ->> 'version', '3', 'the draft is ordered');
select is(pg_temp.st('5811'), 'ordered', 'and waits for the supplier');
select throws_like($$ select pg_temp.po('5811', jsonb_build_object('version', 3, 'supplier_id', pg_temp.id('5803'))) $$,
                   '%supplier: cancel this order%', 'an order stays with its supplier');
select lives_ok($$ select pg_temp.po('5811', '{"version":3,"note":"Before noon"}') $$, 'it is changed until something comes');
select is(pg_temp.mine('{"show":"open"}') -> 0 ->> 'items', '2', 'the list counts its items');
select is(pg_temp.mine('{}') -> 0 -> 'total_cents', 'null'::jsonb, 'no total while a cost is missing');
select lives_ok($$ select pg_temp.po('5812', '{"order":true,"items":[{"name":"Salt","quantity":2.5,"unit_cost_cents":333}]}') $$,
                'an order is made in one go');
select is(pg_temp.mine('{}') -> 0 ->> 'total_cents', '833', 'and its total is its lines');

-- ── What the receiver sees ────────────────────────────────────────────────────────────────
select pg_temp.as_staff('taker');
select is((select jsonb_agg(l - 'variant_id') from jsonb_array_elements(api.expected_orders(pg_temp.id('a0c1'))) o,
                  jsonb_array_elements(o -> 'lines') l where o ->> 'id' = pg_temp.id('5811')::text),
          '[{"name":"Chilled Sobolo","size":null,"unit":"each","left":24.000},{"name":"Onions, sack","size":null,"unit":"each","left":3.000}]'::jsonb,
          'what is expected, without costs');
select is(array(select distinct jsonb_object_keys(l) from jsonb_array_elements(api.purchase_order(pg_temp.id('5811')) -> 'lines') l
                where l -> 'unit_cost_cents' <> 'null'::jsonb), '{}'::text[], 'nor on the order itself');
select is(api.purchase_order(pg_temp.id('5811')) ->> 'can_order', 'false', 'and cannot change it');
select throws_like($$ select api.end_purchase_order(jsonb_build_object('id', pg_temp.id('5811'), 'to', 'cancelled', 'reason', 'x')) $$,
                   'MAKOLA_FORBIDDEN%', 'nor cancel it');
select throws_like($$ select api.expected_orders(pg_temp.id('a0c2')) $$, 'MAKOLA_FORBIDDEN%', 'the Store''s are not theirs');

-- ── It comes in two parts ─────────────────────────────────────────────────────────────────
select throws_like($$ select pg_temp.came('5821', '5811', 20, 0, jsonb_build_object('supplier_id', pg_temp.id('5803'))) $$,
                   '%order: %', 'another supplier''s delivery does not answer it');
select lives_ok($$ select pg_temp.came('5821', '5811', 20, 0) $$, 'some of it comes');
select is(pg_temp.st('5811'), 'part', 'partly received');
select is((select o -> 'lines' from jsonb_array_elements(api.expected_orders(pg_temp.id('a0c1'))) o
           where o ->> 'id' = pg_temp.id('5811')::text) #>> '{0,left}', '4.000', 'what is left goes down');
select pg_temp.as_staff('kmgr');
select throws_like($$ select pg_temp.po('5811', '{"version":4}') $$, '%no longer be changed%', 'it is fixed once something came');
select throws_like($$ select api.end_purchase_order(jsonb_build_object('id', pg_temp.id('5811'), 'to', 'cancelled', 'reason', 'x')) $$,
                   '%close it instead%', 'and not cancelled');
select lives_ok($$ select api.end_purchase_order(jsonb_build_object('id', pg_temp.id('5811'), 'to', 'closed')) $$, 'the rest is not coming');
select is(pg_temp.st('5811'), 'closed', 'closed');
select throws_like($$ select pg_temp.came('5822', '5811', 4, 3) $$, '%no longer open%', 'a closed order takes no delivery');
select lives_ok($$ select api.end_purchase_order(jsonb_build_object('id', pg_temp.id('5811'), 'to', 'open')) $$, 'opened again');
select lives_ok($$ select pg_temp.came('5822', '5811', 5, 3, jsonb_build_object('total_cents', 3000)) $$, 'the rest comes, one over');
select is(pg_temp.st('5811'), 'received', 'received: names match whatever their capitals');
select is(jsonb_array_length(api.purchase_order(pg_temp.id('5811')) -> 'deliveries'), 2, 'both deliveries are on it');
select is(api.purchase_order(pg_temp.id('5811')) #>> '{lines,0,received}', '25.000', 'with what came in all');
select is(jsonb_array_length(pg_temp.mine('{"show":"open"}')), 1, 'it leaves the open ones');
select is(jsonb_array_length(pg_temp.mine('{"show":"received"}')), 1, 'for the received ones');

-- ── Costs side by side ────────────────────────────────────────────────────────────────────
select is(api.delivery(pg_temp.id('5822')) #>> '{lines,0,ordered_cost_cents}', '110', 'the invoice is checked against the order');
select is(api.delivery(pg_temp.id('5822')) #>> '{order,id}', pg_temp.id('5811')::text, 'which the delivery names');
select lives_ok($$ select api.check_delivery(jsonb_build_object('id', pg_temp.id('5822'), 'total_cents', 3000, 'costs', jsonb_build_array(
  jsonb_build_object('id', api.delivery(pg_temp.id('5822')) #>> '{lines,0,id}', 'unit_cost_cents', 125)))) $$, 'charged more');
select is(api.purchase_order(pg_temp.id('5811')) #>> '{lines,0,invoice_cost_cents}', '125', 'and the order shows it');
select pg_temp.as_staff('taker');
select is(api.delivery(pg_temp.id('5822')) #> '{lines,0,ordered_cost_cents}', 'null'::jsonb, 'not to those who do not pay');

-- ── Taken back, and what came besides ─────────────────────────────────────────────────────
select pg_temp.as_staff('kmgr');
select lives_ok($$ select api.cancel_delivery(jsonb_build_object('id', pg_temp.id('5822'), 'reason', 'Twice')) $$, 'a delivery is taken back');
select is(pg_temp.st('5811'), 'part', 'and the order waits again');
select lives_ok($$ select pg_temp.came('5823', '5812', 6, 0) $$, 'something else comes for the salt');
select is(api.purchase_order(pg_temp.id('5812')) #>> '{others,0,name}', 'Chilled Sobolo', 'it is said beside what was ordered');
select is(pg_temp.st('5812'), 'part', 'and the salt is still waited for');

-- ── Cancelled, discarded, and each division's own ─────────────────────────────────────────
select lives_ok($$ select pg_temp.po('5813', '{"order":true}') $$, 'another order');
select throws_like($$ select api.end_purchase_order(jsonb_build_object('id', pg_temp.id('5813'), 'to', 'cancelled')) $$, '%reason: %',
                   'cancelling says why');
select lives_ok($$ select api.end_purchase_order(jsonb_build_object('id', pg_temp.id('5813'), 'to', 'cancelled', 'reason', 'Too dear')) $$,
                'cancelled');
select is(jsonb_array_length(pg_temp.mine('{"show":"cancelled"}')), 1, 'it stays on record');
select lives_ok($$ select pg_temp.po('5814') $$, 'a draft');
select lives_ok($$ select api.end_purchase_order(jsonb_build_object('id', pg_temp.id('5814'), 'to', 'cancelled')) $$, 'thrown away');
select is(jsonb_array_length(pg_temp.mine('{"show":"cancelled"}')), 1, 'is not');
select pg_temp.as_staff('smgr');
select is(jsonb_array_length(pg_temp.mine('{}')), 0, 'the Store''s manager sees none of the Kitchen''s orders');
select throws_like($$ select api.purchase_order(pg_temp.id('5811')) $$, 'MAKOLA_NOT_FOUND%', 'nor opens one');
select pg_temp.as_staff('kstaff');
select throws_like($$ select api.purchase_orders('{}') $$, 'MAKOLA_FORBIDDEN%', 'Kitchen staff have no stock pages');
reset role;
select is(array(select distinct action from public.audit_logs where entity_type = 'purchase_order'
                  and entity_id in (pg_temp.id('5811'), pg_temp.id('5812'), pg_temp.id('5813'), pg_temp.id('5814')) order by 1),
          array['inventory.order_cancelled', 'inventory.order_changed', 'inventory.order_closed', 'inventory.order_placed',
                'inventory.order_reopened'], 'every step is in the audit log, drafts are not');
select throws_like($$ delete from public.purchase_orders where id = pg_temp.id('5811') $$, '%', 'an order is never deleted');

select * from finish();
rollback;
