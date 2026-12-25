-- Deleting a supplier that was never used (0131, ADR-126): who may, the supplier anything names
-- kept, the deletion audited, and the no-delete trigger still refusing every other delete.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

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
          't67-' || p_name || '@test.invalid', '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't67-' || p_name, initcap(p_name), 'active') returning id into v_staff;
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

-- Sobolo (d0016 / c0151) tracks stock in the Kitchen.
update public.division_offerings set inventory_mode = 'tracked' where id = pg_temp.id('d0016');

create temp table t_ids (name text primary key, id uuid not null);
create function pg_temp.keep(p_name text, p jsonb) returns void language sql security definer as $$
  insert into t_ids values (p_name, (p ->> 'id')::uuid) on conflict (name) do update set id = excluded.id;
$$;
create function pg_temp.i(p text) returns uuid language sql stable security definer as $$
  select id from t_ids where name = p $$;
create function pg_temp.gone(p text) returns jsonb language sql as $$
  select api.delete_supplier(jsonb_build_object('id', pg_temp.i(p)));
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;
grant select on t_users to anon, authenticated;

set local role authenticated;
select pg_temp.as_staff('kmgr');
select pg_temp.keep('typo', api.save_supplier('{"name":"T67 Tpyo"}'));
select pg_temp.keep('used', api.save_supplier('{"name":"T67 Drinks"}'));
select pg_temp.keep('spare', api.save_supplier('{"name":"T67 Spare"}'));
select lives_ok($$ select api.receive_stock(jsonb_build_object('outlet_id', pg_temp.id('a0c1'),
                     'variant_id', pg_temp.id('c0151'), 'quantity', 6, 'supplier_id', pg_temp.i('used'))) $$,
                'stock is received from one supplier');

-- ── Who may ───────────────────────────────────────────────────────────────────────────────
select pg_temp.as_staff('kstaff');
select throws_like($$ select pg_temp.gone('typo') $$, 'MAKOLA_FORBIDDEN%', 'Kitchen staff may not delete a supplier');

-- ── What may go ───────────────────────────────────────────────────────────────────────────
select pg_temp.as_staff('kmgr');
select throws_like($$ select api.delete_supplier(jsonb_build_object('id', pg_temp.i('typo'), 'force', true)) $$,
                   'MAKOLA_INVALID_INPUT%', 'nothing but the id is taken');
select throws_like($$ select api.delete_supplier(jsonb_build_object('id', gen_random_uuid())) $$,
                   'MAKOLA_NOT_FOUND%', 'an unknown supplier is not found');
select throws_like($$ select pg_temp.gone('used') $$, 'MAKOLA_IN_USE%switch it off instead',
                   'a supplier stock came from is kept');
select is(pg_temp.gone('typo') ->> 'name', 'T67 Tpyo', 'a supplier nothing names is deleted');
select is(current_setting('makola.delete_supplier', true), '', '... and the way through is closed after it');

reset role;
select is((select count(*)::int from public.suppliers where name like 'T67%'), 2, 'only that one is gone');
select is((select a.before ->> 'name' from public.audit_logs a where a.action = 'supplier.deleted'
             and a.entity_id = pg_temp.i('typo')), 'T67 Tpyo', 'the audit log keeps what was deleted');

-- ── The trigger still refuses every other delete ──────────────────────────────────────────
select throws_like($$ delete from public.suppliers where id = pg_temp.i('spare') $$, 'MAKOLA_IMMUTABLE%',
                   'a plain delete is still refused');
select set_config('makola.delete_supplier', pg_temp.i('used')::text, true);
select throws_like($$ delete from public.suppliers where id = pg_temp.i('spare') $$, 'MAKOLA_IMMUTABLE%',
                   'the way through lets only the row it names');
select set_config('makola.delete_supplier', '', true);
select is((select count(*)::int from public.suppliers where id = pg_temp.i('spare')), 1, '... so the spare stays');
select is((select count(*)::int from pg_proc where proname = 'reject_supplier_delete'
             and has_function_privilege('authenticated', oid, 'EXECUTE')), 0, 'nobody calls the trigger function');

select * from finish();
rollback;
