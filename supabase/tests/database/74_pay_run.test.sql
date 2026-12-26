-- The pay run (0147, ADR-134): what is owed by supplier, oldest first; deliveries with no invoice,
-- whose invoice is added later; one check for several invoices, spread oldest first; and checks
-- waiting at the shop until someone says who took them. Money only for those who pay.
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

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
          't74-' || p_name || '@test.invalid', '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't74-' || p_name, initcap(p_name), 'active') returning id into v_staff;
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
select pg_temp.add_staff('kstaff', 'division_staff', 'kitchen');
-- A cashier who takes deliveries in, as at the shop: no money.
select pg_temp.add_staff('taker', 'cashier', 'kitchen');
insert into public.staff_permission_grants (staff_member_id, permission_key, division_id, location_id, reason)
select u.staff_id, k, (select id from public.divisions where code = 'kitchen'), pg_temp.id('1'), 'Takes in deliveries'
from t_users u, unnest(array['admin.access', 'inventory.receive']) k where u.name = 'taker';

insert into public.suppliers (id, name) values (pg_temp.id('7401'), 'T74 Farm'), (pg_temp.id('7402'), 'T74 Bakery');

create function pg_temp.path(p_n text) returns text language sql immutable as $$
  select 'deliveries/' || pg_temp.id('a0c1') || '/' || pg_temp.id(p_n) || '.webp' $$;
-- Ingredients by name, so no stock moves.
create function pg_temp.del(p_id text, p_supplier text, p_files jsonb default '[]') returns jsonb language sql as $$
  select api.receive_delivery(jsonb_build_object('id', pg_temp.id(p_id), 'outlet_id', pg_temp.id('a0c1'),
    'supplier_id', pg_temp.id(p_supplier), 'files', p_files,
    'items', jsonb_build_array(jsonb_build_object('name', 'Tomatoes', 'quantity', 3))));
$$;
create function pg_temp.pay(p jsonb) returns jsonb language sql as $$
  select api.pay_suppliers(jsonb_build_object('id', pg_temp.id('7490'), 'supplier_id', pg_temp.id('7401'),
    'amount_cents', 4000, 'method', 'check', 'reference', '1001', 'paid_on', (now() at time zone 'America/Chicago')::date,
    'deliveries', jsonb_build_array(jsonb_build_object('id', pg_temp.id('7412'), 'total_cents', 2000),
                                    jsonb_build_object('id', pg_temp.id('7411'), 'total_cents', 3000))) || p);
$$;
create function pg_temp.run() returns jsonb language sql as $$ select api.pay_run() $$;
create function pg_temp.supplier(p_id text) returns jsonb language sql as $$
  select s from jsonb_array_elements(api.pay_run() -> 'suppliers') s where s ->> 'id' = pg_temp.id(p_id)::text $$;
create function pg_temp.audited(p_action text, p_id text) returns integer language sql security definer as $$
  select count(*)::int from public.audit_logs where action = p_action and entity_id = pg_temp.id(p_id) $$;
create function pg_temp.payments(p_id text) returns setof public.stock_delivery_payments language sql security definer as $$
  select * from public.stock_delivery_payments where delivery_id = pg_temp.id(p_id) and removed_at is null $$;
create function pg_temp.files(p_id text) returns integer language sql security definer as $$
  select count(*)::int from public.stock_delivery_files where delivery_id = pg_temp.id(p_id) $$;

grant execute on all functions in schema pg_temp to anon, authenticated;
grant select on t_users to anon, authenticated;

set local role authenticated;

-- ── Three deliveries taken in by the cashier: two from the farm, one with its invoice ──────
select pg_temp.as_staff('taker');
insert into storage.objects (bucket_id, name) values ('stock-invoices', pg_temp.path('7481'));
select pg_temp.del('7411', '7401');
select pg_temp.del('7412', '7401', jsonb_build_array(pg_temp.path('7481')));
select pg_temp.del('7413', '7402');
reset role;
-- The first came a day earlier (received_at never changes, so with triggers off).
set local session_replication_role = replica;
update public.stock_deliveries set received_at = now() - interval '1 day' where id = pg_temp.id('7411');
set local session_replication_role = origin;

set local role authenticated;

select pg_temp.as_staff('kstaff');
select throws_like($$ select pg_temp.run() $$, 'MAKOLA_FORBIDDEN%', 'Kitchen staff have no pay run');

select pg_temp.as_staff('taker');
select is((pg_temp.run() ->> 'can_pay')::boolean, false, 'the cashier does not pay');
select is(jsonb_array_length(pg_temp.run() -> 'suppliers'), 0, 'and sees nothing owed');
select is((pg_temp.run() -> 'counts' ->> 'missing')::int, 2, 'two deliveries have no invoice');
select is((select string_agg(x ->> 'supplier', ', ') from jsonb_array_elements(pg_temp.run() -> 'missing') x),
  'T74 Bakery, T74 Farm', 'newest first, with their suppliers');

select pg_temp.as_staff('kmgr');
select is((pg_temp.run() ->> 'can_pay')::boolean, true, 'the manager pays');
select is((pg_temp.run() -> 'counts' ->> 'to_pay')::int, 2, 'two suppliers are owed');
select is((pg_temp.run() -> 'suppliers' -> 0 ->> 'name'), 'T74 Farm', 'the one waiting longest first');
select is((select string_agg(x ->> 'id', ',') from jsonb_array_elements(pg_temp.supplier('7401') -> 'deliveries') x),
  pg_temp.id('7411') || ',' || pg_temp.id('7412'), 'its invoices oldest first');
select is((pg_temp.supplier('7401') ->> 'unknown')::int, 2, 'no totals are known yet');
select is((pg_temp.supplier('7401') ->> 'missing')::int, 1, 'one has no invoice');

-- ── The invoice comes later ───────────────────────────────────────────────────────────────
select pg_temp.as_staff('kstaff');
select throws_like($$ select api.add_delivery_invoice(jsonb_build_object('delivery_id', pg_temp.id('7411'),
    'files', jsonb_build_array(pg_temp.path('7482')))) $$, 'MAKOLA_NOT_FOUND%', 'Kitchen staff cannot add one');
select pg_temp.as_staff('taker');
select throws_like($$ select api.add_delivery_invoice(jsonb_build_object('delivery_id', pg_temp.id('7411'),
    'files', jsonb_build_array(pg_temp.path('7482')))) $$, '%the invoice was not uploaded%', 'a page never uploaded is refused');
select throws_like($$ select api.add_delivery_invoice(jsonb_build_object('delivery_id', pg_temp.id('7411'),
    'files', '[]'::jsonb)) $$, '%files: scan the invoice%', 'something is scanned');
insert into storage.objects (bucket_id, name) values ('stock-invoices', pg_temp.path('7482'));
select lives_ok($$ select api.add_delivery_invoice(jsonb_build_object('delivery_id', pg_temp.id('7411'),
    'files', jsonb_build_array(pg_temp.path('7482')))) $$, 'the cashier adds the invoice that came later');
select lives_ok($$ select api.add_delivery_invoice(jsonb_build_object('delivery_id', pg_temp.id('7411'),
    'files', jsonb_build_array(pg_temp.path('7482')))) $$, 'sent again');
select is(pg_temp.files('7411'), 1, 'it is on the delivery once');
select is(pg_temp.audited('inventory.delivery_invoice_added', '7411'), 1, 'in the audit log, once');
select is((pg_temp.run() -> 'counts' ->> 'missing')::int, 1, 'one invoice is still missing');
select throws_like($$ select api.add_delivery_invoice(jsonb_build_object('delivery_id', pg_temp.id('7412'),
    'files', jsonb_build_array(pg_temp.path('7482')))) $$, '%the invoice was not uploaded%',
  'a page is one delivery''s only');

-- ── One check for two invoices ────────────────────────────────────────────────────────────
select pg_temp.as_staff('taker');
select throws_like($$ select pg_temp.pay('{}') $$, 'MAKOLA_NOT_FOUND%', 'the cashier cannot pay (nor see the invoices)');
select pg_temp.as_staff('kmgr');
select throws_like($$ select pg_temp.pay('{"reference":null}') $$, '%reference: enter the check number', 'a check has its number');
select throws_like($$ select pg_temp.pay('{"amount_cents":5001}') $$, '%amount: this is more than is owed', 'no more than is owed');
select throws_like($$ select pg_temp.pay(jsonb_build_object('deliveries', jsonb_build_array(
    jsonb_build_object('id', pg_temp.id('7411'), 'total_cents', 3000),
    jsonb_build_object('id', pg_temp.id('7413'), 'total_cents', 1000)))) $$, '%not all from this supplier', 'one supplier''s invoices');
select throws_like($$ select pg_temp.pay(jsonb_build_object('deliveries', jsonb_build_array(
    jsonb_build_object('id', pg_temp.id('7411'))))) $$, '%total: enter each invoice''s total', 'each with its total');
select is((pg_temp.pay('{}') ->> 'paid')::int, 2, 'one check pays two invoices');
select is((select sum(amount_cents)::int from pg_temp.payments('7411')), 3000, 'the older is paid in full');
select is((select sum(amount_cents)::int from pg_temp.payments('7412')), 1000, 'the newer gets the rest');
select is((api.delivery(pg_temp.id('7412')) ->> 'status'), 'part_paid', 'and is part paid');
select is((select bool_and(waiting_pickup and batch_id = pg_temp.id('7490'))
           from (select * from pg_temp.payments('7411') union all select * from pg_temp.payments('7412')) x),
  true, 'both parts are one check, waiting for pickup');
select is((pg_temp.pay('{}') ->> 'paid')::int, 2, 'sent again, it is the same payment');
select is((select count(*)::int from pg_temp.payments('7412')), 1, 'and nothing is paid twice');
select is(pg_temp.audited('inventory.delivery_paid', '7412'), 1, 'each invoice''s part is in the audit log');
select is((pg_temp.supplier('7401') ->> 'owed_cents')::int, 1000, 'the farm is owed what is left');

-- ── Waiting for pickup ────────────────────────────────────────────────────────────────────
select is((pg_temp.run() -> 'checks' -> 0 ->> 'invoices')::int, 2, 'the check waits, for two invoices');
select is((pg_temp.run() -> 'checks' -> 0 ->> 'amount_cents')::int, 4000, 'the manager sees its amount');
select is((select (x ->> 'invoices')::int from jsonb_array_elements(api.delivery(pg_temp.id('7411')) -> 'payments') x),
  2, 'the delivery says its payment was one check for two invoices');
select pg_temp.as_staff('taker');
select is((pg_temp.run() -> 'checks' -> 0 ->> 'reference'), '1001', 'the cashier sees its number');
select is((pg_temp.run() -> 'checks' -> 0 ->> 'amount_cents'), null, 'but not its amount');
select throws_like($$ select api.check_picked_up(jsonb_build_object('id', pg_temp.id('7490'))) $$, '%name: say who took it',
  'whoever hands it over says who took it');
select lives_ok($$ select api.check_picked_up(jsonb_build_object('id', pg_temp.id('7490'), 'name', 'Kofi (driver)')) $$,
  'the supplier''s driver collects it');
select is((select string_agg(distinct picked_up_name, ',') from
           (select * from pg_temp.payments('7411') union all select * from pg_temp.payments('7412')) x
           where not waiting_pickup and picked_up_at is not null), 'Kofi (driver)', 'both parts are picked up');
select is((pg_temp.run() -> 'counts' ->> 'checks')::int, 0, 'nothing waits now');
select lives_ok($$ select api.check_picked_up(jsonb_build_object('id', pg_temp.id('7490'), 'name', 'Kofi')) $$, 'said again');
select is(pg_temp.audited('inventory.check_picked_up', '7411'), 1, 'it is in the audit log once');
select pg_temp.as_staff('kstaff');
select throws_like($$ select api.check_picked_up(jsonb_build_object('id', pg_temp.id('7490'), 'name', 'X')) $$,
  'MAKOLA_NOT_FOUND%', 'Kitchen staff see no checks');

-- ── Other ways of paying do not wait ──────────────────────────────────────────────────────
select pg_temp.as_staff('kmgr');
select api.pay_delivery(jsonb_build_object('id', pg_temp.id('7491'), 'delivery_id', pg_temp.id('7413'), 'total_cents', 900,
  'amount_cents', 400, 'method', 'cash', 'paid_on', (now() at time zone 'America/Chicago')::date));
select is((select waiting_pickup from pg_temp.payments('7413')), false, 'cash is handed over when it is paid');

reset role;
select * from finish();
rollback;
