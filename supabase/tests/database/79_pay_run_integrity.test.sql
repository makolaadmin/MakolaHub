-- The pay run's integrity (0156; ADR-140; audit MAK-016, MAK-017): one invoice written
-- in two letter cases is still listed twice; payments never exceed an invoice's total;
-- the pay run fills in a missing total only, and audits each one, part or no part.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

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
          't79-' || p_name || '@test.invalid', '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't79-' || p_name, initcap(p_name), 'active') returning id into v_staff;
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

insert into public.suppliers (id, name) values (pg_temp.id('7901'), 'T79 Farm');
-- Ingredients by name, so no stock moves; no total yet.
create function pg_temp.del(p_id text) returns jsonb language sql as $$
  select api.receive_delivery(jsonb_build_object('id', pg_temp.id(p_id), 'outlet_id', pg_temp.id('a0c1'),
    'supplier_id', pg_temp.id('7901'), 'files', '[]'::jsonb,
    'items', jsonb_build_array(jsonb_build_object('name', 'Tomatoes', 'quantity', 3))));
$$;
create function pg_temp.pay(p_batch text, p_amount bigint, p_rows jsonb) returns jsonb language sql as $$
  select api.pay_suppliers(jsonb_build_object('id', pg_temp.id(p_batch), 'supplier_id', pg_temp.id('7901'),
    'amount_cents', p_amount, 'method', 'cash', 'paid_on', (now() at time zone 'America/Chicago')::date,
    'deliveries', p_rows));
$$;
create function pg_temp.paid(p_id text) returns bigint language sql security definer as $$
  select private.delivery_paid(pg_temp.id(p_id)) $$;
create function pg_temp.total(p_id text) returns bigint language sql security definer as $$
  select total_cents from public.stock_deliveries where id = pg_temp.id(p_id) $$;
create function pg_temp.entered(p_id text) returns integer language sql security definer as $$
  select count(*)::int from public.audit_logs where action = 'inventory.delivery_checked'
    and entity_id = pg_temp.id(p_id) and (after ->> 'pay_run')::boolean $$;
grant execute on all functions in schema pg_temp to authenticated;
grant select on t_users to authenticated;

set local role authenticated;
select pg_temp.as_staff('kmgr');
select pg_temp.del(n) from unnest(array['b911', 'b912', 'b913', 'b914']) n;
reset role;
-- Two invoices whose totals were entered at Check delivery.
update public.stock_deliveries set total_cents = 5000 where id = pg_temp.id('b911');
update public.stock_deliveries set total_cents = 8000 where id = pg_temp.id('b912');
set local role authenticated;
select pg_temp.as_staff('kmgr');

-- ── MAK-016: the same invoice in two letter cases ────────────────────────────
select throws_like($$ select pg_temp.pay('7951', 10000, jsonb_build_array(
                        jsonb_build_object('id', pg_temp.id('b911'), 'total_cents', 5000),
                        jsonb_build_object('id', upper(pg_temp.id('b911')::text), 'total_cents', 5000))) $$,
                   '%listed twice%', 'one invoice written in lower and upper case is listed twice');
select is(pg_temp.paid('b911'), 0::bigint, 'and nothing is recorded');
select throws_like($$ select pg_temp.pay('7952', 100, jsonb_build_array(jsonb_build_object('id', 'not-an-id', 'total_cents', 100))) $$,
                   '%MAKOLA_INVALID_INPUT%', 'an id that cannot be read is refused');
select is((pg_temp.pay('7953', 5000, jsonb_build_array(jsonb_build_object('id', upper(pg_temp.id('b911')::text),
                                                                           'total_cents', 5000))) ->> 'paid')::int, 1,
          'written in upper case alone, it is paid once');
select is(pg_temp.paid('b911'), 5000::bigint, 'its $50.00, not more');

-- ── MAK-017: totals ──────────────────────────────────────────────────────────
select throws_like($$ select pg_temp.pay('7954', 1000, jsonb_build_array(
                        jsonb_build_object('id', pg_temp.id('b912'), 'total_cents', 0),
                        jsonb_build_object('id', pg_temp.id('b913'), 'total_cents', 1000))) $$,
                   '%changed in Check delivery%', 'a known total cannot be written down in the pay run');
select is(pg_temp.total('b912'), 8000::bigint, 'it stays $80.00');
select is((pg_temp.pay('7955', 3000, jsonb_build_array(
             jsonb_build_object('id', pg_temp.id('b913'), 'total_cents', 3000),
             jsonb_build_object('id', pg_temp.id('b914'), 'total_cents', 2000))) ->> 'paid')::int, 1,
          'a payment that covers only the older of two invoices with no total pays one');
select is(array[pg_temp.total('b913'), pg_temp.total('b914')], array[3000::bigint, 2000::bigint],
          'both missing totals are filled in');
select is(array[pg_temp.entered('b913'), pg_temp.entered('b914')], array[1, 1],
          'and each is audited, the one that got no part too');
reset role;

select * from finish();
rollback;
