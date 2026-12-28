-- Receiving a delivery (0111, ADR-112): one record with its supplier, its invoice and everything
-- that arrived; all or nothing, once however often it is sent; what is owed and paid, seen only
-- by those who pay; taken back when it was recorded wrongly; and each division's own.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(74);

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
          't55-' || p_name || '@test.invalid', '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't55-' || p_name, initcap(p_name), 'active') returning id into v_staff;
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


select pg_temp.add_staff('taker', 'cashier', 'kitchen');
insert into public.staff_permission_grants (staff_member_id, permission_key, division_id, location_id, reason)
select u.staff_id, k, (select id from public.divisions where code = 'kitchen'), pg_temp.id('1'), 'Takes in deliveries'
from t_users u, unnest(array['admin.access', 'inventory.view', 'inventory.receive']) k where u.name = 'taker';

-- Sobolo (d0016 / c0151) and Bottled Water track stock in the Kitchen; goat meat (d0004 / c0031) in the Store.
update public.division_offerings set inventory_mode = 'tracked' where id = pg_temp.id('d0016');
create temp table t_water as
  select v.id as variant_id, o.id as offering_id from public.division_offerings o
  join public.products p on p.id = o.product_id
  join public.divisions d on d.id = o.division_id and d.code = 'kitchen'
  join public.product_variants v on v.product_id = p.id and v.archived_at is null
  where p.name = 'Bottled Water' limit 1;
update public.division_offerings set inventory_mode = 'tracked' where id = (select offering_id from t_water);
insert into public.suppliers (id, name) values (pg_temp.id('5501'), 'T55 Accra Foods'), (pg_temp.id('5502'), 'T55 Closed');
update public.suppliers set is_active = false where id = pg_temp.id('5502');

create function pg_temp.del(p_id text, p jsonb default '{}') returns jsonb language sql as $$
  select api.receive_delivery(jsonb_build_object('id', pg_temp.id(p_id), 'outlet_id', pg_temp.id('a0c1'),
    'supplier_id', pg_temp.id('5501'), 'items', jsonb_build_array(
      jsonb_build_object('variant_id', pg_temp.id('c0151'), 'quantity', 24, 'unit_cost_cents', 110),
      jsonb_build_object('variant_id', (select variant_id from t_water), 'quantity', 12))) || p);
$$;
create function pg_temp.pay(p_id text, p_delivery text, p jsonb) returns jsonb language sql as $$
  select api.pay_delivery(jsonb_build_object('id', pg_temp.id(p_id), 'delivery_id', pg_temp.id(p_delivery),
    'total_cents', 5000, 'amount_cents', 2000, 'method', 'check', 'paid_on', (now() at time zone 'America/Chicago')::date) || p);
$$;
create function pg_temp.on_hand(p_variant uuid) returns numeric language sql stable security definer as $$
  select coalesce(sum(l.on_hand), 0) from public.inventory_levels l
  join public.inventory_locations il on il.id = l.inventory_location_id
  where l.variant_id = p_variant and il.division_location_id = pg_temp.id('a0c1');
$$;
create temp table t_before as
  select pg_temp.on_hand(pg_temp.id('c0151')) as sobolo, pg_temp.on_hand((select variant_id from t_water)) as water;
create function pg_temp.path(p_outlet text, p_n text) returns text language sql immutable as $$
  select 'deliveries/' || pg_temp.id(p_outlet) || '/' || pg_temp.id(p_n) || '.webp' $$;
create function pg_temp.listed() returns jsonb language sql as $$
  select s from jsonb_array_elements(api.suppliers() -> 'suppliers') s where s ->> 'id' = pg_temp.id('5501')::text $$;
create function pg_temp.audited(p_action text, p_id text) returns integer language sql security definer as $$
  select count(*)::int from public.audit_logs where action = p_action and entity_id = pg_temp.id(p_id) $$;
create function pg_temp.line(p_id text, p_name text) returns uuid language sql as $$
  select (x ->> 'id')::uuid from jsonb_array_elements(api.delivery(pg_temp.id(p_id)) -> 'lines') x where x ->> 'name' = p_name $$;
create function pg_temp.lines(p_id text) returns integer language sql security definer as $$
  select count(*)::int from public.stock_delivery_lines where delivery_id = pg_temp.id(p_id) $$;
grant execute on all functions in schema pg_temp to anon, authenticated;
grant select on t_users, t_water, t_before to anon, authenticated;

-- ── The permission ────────────────────────────────────────────────────────────────────────
select is((select requires_mfa from public.permissions where key = 'inventory.pay'), true, 'paying needs the authenticator code');
select is((select array_agg(r.key order by r.key) from public.roles r join public.role_permissions rp on rp.role_id = r.id
           where rp.permission_key = 'inventory.pay'), array['division_manager', 'platform_admin'], 'managers and the admin pay');

-- ── Receiving ─────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.as_staff('kstaff');
select throws_like($$ select pg_temp.del('5510') $$, 'MAKOLA_FORBIDDEN%', 'Kitchen staff do not receive stock');
select pg_temp.as_staff('smgr');
select throws_like($$ select pg_temp.del('5510') $$, 'MAKOLA_FORBIDDEN%', 'nor does the Store manager, in the Kitchen');

select pg_temp.as_staff('taker');
select throws_like($$ select pg_temp.del('5510', '{"items":[]}') $$, '%items: add what arrived%', 'something arrived');
select throws_like($$ select pg_temp.del('5510', '{"supplier_id":null}') $$, '%supplier: choose a supplier', 'from someone');
select throws_like($$ select pg_temp.del('5510', jsonb_build_object('supplier_id', pg_temp.id('5502'))) $$,
  '%supplier: choose a supplier in use', 'who is still in use');
select throws_like($$ select pg_temp.del('5510', '{"price":1}') $$, 'MAKOLA_INVALID_INPUT%', 'unknown fields are refused');
select throws_like($$ select pg_temp.del('5510', jsonb_build_object('items', jsonb_build_array(
    jsonb_build_object('variant_id', pg_temp.id('c0151'), 'quantity', 1),
    jsonb_build_object('variant_id', pg_temp.id('c0151'), 'quantity', 2)))) $$, '%listed twice%', 'an item is listed once');
select throws_like($$ select pg_temp.del('5510', jsonb_build_object('items', jsonb_build_array(
    jsonb_build_object('variant_id', pg_temp.id('c0151'), 'quantity', 5),
    jsonb_build_object('variant_id', pg_temp.id('c0031'), 'quantity', 2)))) $$, '%does not track stock here%',
  'an item the Kitchen does not track is refused');
select is(pg_temp.on_hand(pg_temp.id('c0151')), (select sobolo from t_before), 'and nothing of that delivery went in');
select throws_like($$ select pg_temp.del('5510', jsonb_build_object('files', jsonb_build_array(pg_temp.path('a0c1', '5590')))) $$,
  '%the invoice was not uploaded%', 'an invoice that was never uploaded is refused');

-- ── The invoice's pages ───────────────────────────────────────────────────────────────────
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('stock-invoices', pg_temp.path('a0c1', '5591')) $$,
  'whoever receives adds an invoice');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('stock-invoices', pg_temp.path('a0c2', '5592')) $$,
  '42501', null, 'not at another outlet');
select is((select count(*)::int from storage.objects where bucket_id = 'stock-invoices' and name = pg_temp.path('a0c1', '5591')),
  0, 'and it opens only once it is a delivery''s');

select is(pg_temp.del('5510', jsonb_build_object('invoice_number', 'INV-7', 'note', 'Side door',
    'files', jsonb_build_array(pg_temp.path('a0c1', '5591')))) ->> 'id', pg_temp.id('5510')::text, 'a delivery is recorded');
select is(pg_temp.on_hand(pg_temp.id('c0151')), (select sobolo + 24 from t_before), 'its first item is on the shelf');
select is(pg_temp.on_hand((select variant_id from t_water)), (select water + 12 from t_before), 'and its second');
select is(pg_temp.lines('5510'), 2, 'two lines');
select is(pg_temp.audited('inventory.delivery_received', '5510'), 1, 'in the audit log, once');
select lives_ok($$ select pg_temp.del('5510') $$, 'sent again, it is the same delivery');
select is(pg_temp.on_hand(pg_temp.id('c0151')), (select sobolo + 24 from t_before), 'and nothing goes in twice');
select throws_like($$ select pg_temp.del('5511', '{"invoice_number":"inv-7"}') $$, '%invoice: this invoice was received already',
  'the same invoice is not received twice');
select is((select count(*)::int from storage.objects where bucket_id = 'stock-invoices' and name = pg_temp.path('a0c1', '5591')),
  1, 'its invoice opens now');
select is((select x ->> 'supplier' from jsonb_array_elements(api.stock_activity(jsonb_build_object('outlet_id',
    pg_temp.id('a0c1'), 'variant_id', pg_temp.id('c0151'))) -> 'rows') x limit 1), 'T55 Accra Foods', 'the history says who it came from');

-- A supplier not listed yet, by name.
select isnt(pg_temp.del('5512', '{"supplier_id":null,"supplier_name":"T55 New Farm","total_cents":0}') ->> 'supplier_id', null,
  'a new supplier is added with its first delivery');
select throws_like($$ select pg_temp.del('5513', '{"supplier_id":null,"supplier_name":"t55 new farm"}') $$,
  '%supplier: there is already a supplier%', 'not twice');

-- Ingredients and supplies, by name: on the record, not in the stock.
select throws_like($$ select pg_temp.del('5515', '{"items":[{"quantity":3}]}') $$, '%items: say what arrived', 'something not tracked needs a name');
select lives_ok($$ select pg_temp.del('5515', jsonb_build_object('supplier_id', pg_temp.id('5501'), 'invoice_number', 'INV-8',
    'total_cents', 0, 'items', jsonb_build_array(
      jsonb_build_object('name', 'Tomatoes', 'quantity', 3, 'unit_cost_cents', 1800),
      jsonb_build_object('variant_id', pg_temp.id('c0151'), 'quantity', 1),
      jsonb_build_object('name', 'Palm oil', 'quantity', 2)))) $$, 'ingredients arrive with a drink');
select is(pg_temp.lines('5515'), 1, 'only the drink moved stock');
select is((select string_agg(x ->> 'name', ', ') from jsonb_array_elements(api.delivery(pg_temp.id('5515')) -> 'lines') x),
  'Tomatoes, Chilled Sobolo, Palm oil', 'all three are listed, as they were entered');
select is((select (x ->> 'items')::int from jsonb_array_elements(api.deliveries(jsonb_build_object('supplier_id', pg_temp.id('5501'))) -> 'rows') x
           where x ->> 'id' = pg_temp.id('5515')::text), 3, 'and counted');

-- ── What a receiver sees ──────────────────────────────────────────────────────────────────
select is(api.delivery(pg_temp.id('5510')) - 'lines' - 'files' @> '{"invoice_number":"INV-7","note":"Side door","can_pay":false,
  "can_cancel":false,"status":null,"total_cents":null,"payments":[]}', true, 'the delivery without the money');
select is(jsonb_array_length(api.delivery(pg_temp.id('5510')) -> 'files'), 1, 'with its invoice');
select is((pg_temp.listed() ->> 'owing_cents')::int, 0, 'nothing is said of what is owed');
select throws_like($$ select pg_temp.pay('5520', '5510', '{}') $$, 'MAKOLA_FORBIDDEN%', 'a receiver does not pay');
select throws_like($$ select api.cancel_delivery(jsonb_build_object('id', pg_temp.id('5510'), 'reason', 'x')) $$,
  'MAKOLA_FORBIDDEN%', 'nor take a delivery back');
select throws_like($$ select api.check_delivery(jsonb_build_object('id', pg_temp.id('5515'))) $$, 'MAKOLA_FORBIDDEN%', 'nor read the invoice off');
select throws_ok($$ select 1 from public.stock_deliveries $$, '42501', null, 'the table is not read directly');

-- ── Reading the invoice off its scan ──────────────────────────────────────────────────────
select pg_temp.as_staff('kmgr');
select throws_like($$ select api.check_delivery(jsonb_build_object('id', pg_temp.id('5515'), 'invoice_number', 'INV-7')) $$,
  '%invoice: this invoice was received already', 'another delivery''s number is refused');
select throws_like($$ select api.check_delivery(jsonb_build_object('id', pg_temp.id('5515'), 'costs', jsonb_build_array(
    jsonb_build_object('id', pg_temp.line('5510', 'Chilled Sobolo'), 'unit_cost_cents', 5)))) $$, '%not in this delivery', 'and another''s item');
select lives_ok($$ select api.check_delivery(jsonb_build_object('id', pg_temp.id('5515'), 'invoice_number', 'INV-9', 'total_cents', 0,
    'costs', jsonb_build_array(
      jsonb_build_object('id', pg_temp.line('5515', 'Chilled Sobolo'), 'unit_cost_cents', 130),
      jsonb_build_object('id', pg_temp.line('5515', 'Palm oil'), 'unit_cost_cents', 2400)))) $$, 'the number, total and costs are entered');
select is(api.delivery(pg_temp.id('5515')) ->> 'invoice_number', 'INV-9', 'the number is kept');
select is((select string_agg(x ->> 'unit_cost_cents', ',') from jsonb_array_elements(api.delivery(pg_temp.id('5515')) -> 'lines') x),
  '1800,130,2400', 'with each cost');
select is((select count(*)::int from jsonb_array_elements(api.stock_activity(jsonb_build_object('outlet_id', pg_temp.id('a0c1'),
    'variant_id', pg_temp.id('c0151'))) -> 'rows') x where (x ->> 'unit_cost_cents')::int = 130), 1, 'the history knows it too');
select is(pg_temp.audited('inventory.delivery_checked', '5515'), 1, 'and the audit log');

-- ── Paying ────────────────────────────────────────────────────────────────────────────────
select pg_temp.as_staff('kmgr');
select is((pg_temp.listed() ->> 'without_total')::int, 1, 'a manager sees a delivery waiting for its total');
select is(api.deliveries(jsonb_build_object('supplier_id', pg_temp.id('5501'), 'to_pay', true)) #>> '{rows,0,status}', 'unpaid',
  'and that it is not paid');
select throws_like($$ select pg_temp.pay('5520', '5510', '{"total_cents":null}') $$, '%total: enter the invoice total', 'a payment needs the total');
select throws_like($$ select pg_temp.pay('5520', '5510', '{"amount_cents":5001}') $$, '%amount: this is more than is owed', 'at most what is owed');
select throws_like($$ select pg_temp.pay('5520', '5510', '{"method":"barter"}') $$, '%method: say how%', 'a known way');
select throws_like($$ select pg_temp.pay('5520', '5510', '{"paid_on":"2999-01-01"}') $$, '%paid_on:%', 'not in the future');
select is(pg_temp.pay('5520', '5510', '{"reference":"Check 101"}') ->> 'status', 'part_paid', 'part of it is paid');
select throws_like($$ select api.check_delivery(jsonb_build_object('id', pg_temp.id('5510'), 'total_cents', 100)) $$,
  '%total: more than this was paid already', 'the total stays above what was paid');
select is(pg_temp.pay('5520', '5510', '{}') ->> 'status', 'part_paid', 'sent again, it counts once');
select is((pg_temp.listed() ->> 'owing_cents')::int, 3000, 'the rest is owed');
select throws_like($$ select api.cancel_delivery(jsonb_build_object('id', pg_temp.id('5510'), 'reason', 'x')) $$,
  '%remove its payments first', 'a paid delivery is not taken back');
select is(pg_temp.pay('5521', '5510', '{"amount_cents":3000,"method":"zelle"}') ->> 'status', 'paid', 'then all of it');
select is((api.deliveries(jsonb_build_object('supplier_id', pg_temp.id('5501'), 'to_pay', true)) ->> 'total')::int, 0, 'nothing left to pay');
select throws_like($$ select api.remove_delivery_payment(jsonb_build_object('id', pg_temp.id('5521'))) $$, '%reason: say why', 'removing a payment needs a reason');
select lives_ok($$ select api.remove_delivery_payment(jsonb_build_object('id', pg_temp.id('5521'), 'reason', 'Wrong day')),
                          api.remove_delivery_payment(jsonb_build_object('id', pg_temp.id('5520'), 'reason', 'Wrong day')) $$, 'payments are removed');
select is(api.delivery(pg_temp.id('5510')) @> '{"status":"unpaid","paid_cents":0,"payments":[]}', true, 'and it is owed again');

-- ── Taking a delivery back ────────────────────────────────────────────────────────────────
select lives_ok($$ select api.cancel_delivery(jsonb_build_object('id', pg_temp.id('5510'), 'reason', 'Wrong supplier')) $$, 'a manager takes it back');
select is(pg_temp.on_hand(pg_temp.id('c0151')), (select sobolo + 25 from t_before), 'its stock comes off (the other delivery''s stays)');
select is(pg_temp.listed() @> '{"items":1,"owing_cents":0,"without_total":0}', true, 'nothing of it counts any more');
select throws_like($$ select pg_temp.pay('5522', '5510', '{}') $$, '%was taken back', 'and it cannot be paid');
select lives_ok($$ select pg_temp.del('5514', '{"invoice_number":"INV-7"}') $$, 'the invoice can be received again, rightly');

-- ── The other division ────────────────────────────────────────────────────────────────────
select pg_temp.as_staff('smgr');
select throws_like($$ select api.delivery(pg_temp.id('5514')) $$, 'MAKOLA_NOT_FOUND%', 'the Store manager does not open the Kitchen''s delivery');
select is((api.deliveries(jsonb_build_object('supplier_id', pg_temp.id('5501'))) ->> 'total')::int, 0, 'nor sees it listed');

reset role;
select throws_like($$ delete from public.stock_deliveries where id = pg_temp.id('5514') $$, 'MAKOLA_IMMUTABLE%', 'a delivery is never deleted');

-- ── Pages of 50 ───────────────────────────────────────────────────────────────────────────
-- All received at the same moment, so only the id keeps a row from showing on both pages or on none.
insert into public.suppliers (id, name) values (pg_temp.id('5503'), 'T55 Many');
insert into public.stock_deliveries (id, division_location_id, supplier_id, total_cents, received_by)
select pg_temp.id((556000 + n)::text), pg_temp.id('a0c1'), pg_temp.id('5503'), 1000, (select staff_id from t_users where name = 'kmgr')
from generate_series(1, 53) n;
select pg_temp.as_staff('kmgr');
create function pg_temp.many(p_page integer, p_to_pay boolean default false) returns jsonb language sql as $$
  select api.deliveries(jsonb_build_object('supplier_id', pg_temp.id('5503'), 'page', p_page, 'to_pay', p_to_pay));
$$;
select is(array[jsonb_array_length(pg_temp.many(1) -> 'rows'), jsonb_array_length(pg_temp.many(2) -> 'rows'),
                jsonb_array_length(pg_temp.many(3) -> 'rows')], array[50, 3, 0], 'fifty to a page, then the rest');
select is((select count(distinct x ->> 'id')::int from jsonb_array_elements((pg_temp.many(1) -> 'rows') || (pg_temp.many(2) -> 'rows')) x),
          53, 'each delivery is on one page');
select is((pg_temp.many(2) ->> 'total')::int, 53, 'every page has the whole count');
select is(array[jsonb_array_length(pg_temp.many(2, true) -> 'rows'), (pg_temp.many(2, true) ->> 'total')::int], array[3, 53],
          'those to pay have pages too');
reset role;

select * from finish();
rollback;
