-- Admin → Customers' Type filter (0047): api.staff_customers(p_kind) returns only the
-- customers of that type, as Admin labels them; an unknown type is refused.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;
create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_staff(p_name text, p_app text default 'admin') returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@test.invalid',
          '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 'c23-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, p_app from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
-- A customer account; confirmed now or later (FR-C-43 links on confirmation).
create function pg_temp.assign(p_name text, p_role text, p_division text) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id('1')
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
create function pg_temp.as_staff(p_name text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('makola.pos_terminal_id', '', true),
         set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;

select pg_temp.add_staff('kmgr');
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');

-- One of each type, all named "Typefilter …" so the search finds only these.
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
values (pg_temp.id('c23a'), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'typefilter-c23@test.invalid', '{}', now(), now());
insert into public.customers (full_name, created_via, auth_user_id) values
  ('Typefilter Account', 'online_signup', pg_temp.id('c23a')),
  ('Typefilter Guest', 'guest_checkout', null),
  ('Typefilter Signup', 'online_signup', null),
  ('Typefilter Till', 'pos', null),
  ('Typefilter Partner', 'integration', null)
on conflict do nothing;
-- The account trigger may have made the account's row already: name it.
update public.customers set full_name = 'Typefilter Account' where auth_user_id = pg_temp.id('c23a');

create function pg_temp.names(p_kind text) returns text language sql as $$
  select string_agg(e ->> 'name', ', ' order by e ->> 'name')
  from jsonb_array_elements(api.staff_customers('Typefilter', false, 0, p_kind) -> 'customers') e;
$$;

grant select on t_users to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

select pg_temp.as_staff('kmgr');
set local role authenticated;
select is(pg_temp.names(null), 'Typefilter Account, Typefilter Guest, Typefilter Partner, Typefilter Signup, Typefilter Till',
          'no type lists every customer');
select is(pg_temp.names('account'), 'Typefilter Account', 'Account: customers who signed up');
select is(pg_temp.names('guest'), 'Typefilter Guest, Typefilter Signup', 'Guest: online records with no account');
select is(pg_temp.names('till'), 'Typefilter Till', 'Till: records the till made');
select is(pg_temp.names('partner'), 'Typefilter Partner', 'Partner: records from an integration');
select is((api.staff_customers('Typefilter') -> 'total')::int, 5, 'the total counts every match (0108)');
select is((api.staff_customers('Typefilter', false, 50, 'guest') -> 'total')::int, 2,
          'and follows the filters, also past the last page');
select throws_ok($$ select api.staff_customers(null, false, 0, 'staff') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: unknown customer type', 'an unknown type is refused');
reset role;
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'api' and p.proname = 'staff_customers'), 1, 'one staff_customers, no overload');

select * from finish();
rollback;
