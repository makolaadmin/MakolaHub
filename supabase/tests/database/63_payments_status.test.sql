-- How online card payment stands (0130; ADR-074): seen by the admin only, with nothing secret in it;
-- and the payments job has stopped only when due work waits, not when there is none.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';
delete from vault.secrets where name like 'payments_sweep_%';

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;
create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text, p_app text, p_role text, p_division text) returns void language plpgsql as $$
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
  values (v_auth, p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, p_app from f;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select v_staff, r.id, (select d.id from public.divisions d where d.code = p_division),
         case when p_role = 'platform_admin' then null else pg_temp.id('1') end
  from public.roles r where r.key = p_role;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.as_user(p_name text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
select pg_temp.add_user('boss', 'admin', 'platform_admin', null);
select pg_temp.add_user('manager', 'admin', 'division_manager', 'kitchen');
insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
select u.staff_id, r.id, d.id, pg_temp.id('1') from t_users u, public.roles r, public.divisions d
where u.name = 'manager' and r.key = 'division_manager' and d.code = 'store';
select pg_temp.add_user('cash', 'pos', 'cashier', 'kitchen');
grant select on t_users to authenticated;
grant execute on all functions in schema pg_temp to authenticated, anon;
update public.division_locations set card_payments_enabled = (id = pg_temp.id('a0c1'));
update private.payments_sweep_state set last_run_at = now() - interval '1 day';

select ok(not has_function_privilege('anon', 'api.payments_status()', 'execute'), 'staff only');
select ok(not has_function_privilege('authenticated', 'private.payment_work_late()', 'execute'), 'the check itself is private');

select pg_temp.as_user('cash');
select throws_like($$select api.payments_status()$$, 'MAKOLA_FORBIDDEN%', 'not a cashier');
select pg_temp.as_user('manager', 'aal2');
select throws_like($$select api.payments_status()$$, 'MAKOLA_FORBIDDEN%', 'not a manager');
select is((api.payments_attention(pg_temp.id('a0c1')) ->> 'job_stalled')::boolean, false,
          'card payment on and nothing due for a day: no alarm');
select pg_temp.as_user('boss');
select throws_like($$select api.payments_status()$$, 'MAKOLA_%', 'not the admin without the authenticator code');

select pg_temp.as_user('boss', 'aal2');
select is(api.payments_status(), '{"last_message_at":null,"job":"missing",
          "divisions":[{"code":"kitchen","on":true},{"code":"store","on":false}]}'::jsonb,
          'nothing heard yet, no job, on in the Kitchen only');
select ok(vault.create_secret('https://example.test/sweep', 'payments_sweep_url') is not null
          and vault.create_secret('hidden-value', 'payments_sweep_secret') is not null, 'the job gets its settings');
select is(api.payments_status() ->> 'job', 'ready', 'ready, though it had nothing to do for a day');
select ok(api.payments_status()::text not like '%hidden-value%' and api.payments_status()::text not like '%example.test%',
          'its settings are never shown');
insert into public.payment_events (provider, provider_event_id, event_type, livemode, occurred_at, outcome, received_at)
values ('stripe', 'evt_63', 'payment_intent.succeeded', false, now(), 'ignored', now() - interval '2 hours'),
       ('stripe', 'sync:pi_63:succeeded', 'sync', false, now(), 'ignored', now());
select is((api.payments_status() ->> 'last_message_at')::timestamptz, now() - interval '2 hours',
          'the last message is one Stripe sent, not one the server asked for');
select is((select count(*)::int from jsonb_object_keys(api.payments_status())), 3, 'and nothing else is told');

select * from finish();
rollback;
