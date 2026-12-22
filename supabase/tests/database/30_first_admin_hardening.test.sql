-- The first admin of a new project (0057) and the pre-deployment fixes (0058):
-- one-time creation with the secret key only, a rewards programme for every division,
-- staff ids hidden from the Data API, and the job-history purge.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;
-- A sign-in account as the Auth admin API makes it for staff: {staff id}@staff-login.<root>.
create function pg_temp.staff_account(p_auth uuid, p_staff uuid, p_type text default 'staff',
                                      p_domain text default 'staff-login.example.test')
returns void language sql as $$
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (p_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_staff || '@' || p_domain, jsonb_build_object('account_type', p_type), now(), now());
$$;

-- ---------------------------------------------------------------------------
-- 1. Who may call it
-- ---------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'api.create_first_admin(uuid, uuid, text, text)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'api.create_first_admin(uuid, uuid, text, text)', 'EXECUTE')
          and has_function_privilege('service_role', 'api.create_first_admin(uuid, uuid, text, text)', 'EXECUTE'),
          'only the secret key can create the first admin');
select ok(not has_function_privilege('anon', 'api.first_admin_needed()', 'EXECUTE')
          and not has_function_privilege('authenticated', 'api.first_admin_needed()', 'EXECUTE')
          and has_function_privilege('service_role', 'api.first_admin_needed()', 'EXECUTE'),
          'only the secret key can ask whether a first admin is needed');

-- ---------------------------------------------------------------------------
-- 2. Refused once staff have signed in (the seed's demo staff are active)
-- ---------------------------------------------------------------------------
select pg_temp.staff_account(pg_temp.id('f1a1'), pg_temp.id('f1b1'));
set local role service_role;
select is(api.first_admin_needed(), false, 'not needed while a staff member is active');
select throws_like(
  $$select api.create_first_admin('00000000-0000-4000-8000-00000000f1b1', '00000000-0000-4000-8000-00000000f1a1',
                                  'owner', 'The Owner')$$,
  'MAKOLA_FORBIDDEN%', 'refused: staff have signed in already');
reset role;

-- ---------------------------------------------------------------------------
-- 3. A new project: no staff, or only invitations nobody has used
-- ---------------------------------------------------------------------------
update public.staff_members set status = 'invited';
update public.staff_members s set username = 'seed-' || s.username;

set local role service_role;
select is(api.first_admin_needed(), true, 'needed when nobody has signed in yet');
select throws_like(
  $$select api.create_first_admin('00000000-0000-4000-8000-00000000f1b1', '00000000-0000-4000-8000-00000000f1a1',
                                  'Ow', 'The Owner')$$,
  'MAKOLA_INVALID_INPUT: a username%', 'the username rules of an invitation apply');
select throws_like(
  $$select api.create_first_admin('00000000-0000-4000-8000-00000000f1b1', '00000000-0000-4000-8000-00000000f1a1',
                                  'owner', '   ')$$,
  'MAKOLA_INVALID_INPUT: a name%', 'a name is required');
select throws_like(
  $$select api.create_first_admin('00000000-0000-4000-8000-00000000f1b1', '00000000-0000-4000-8000-00000000f1a2',
                                  'owner', 'The Owner')$$,
  'MAKOLA_INVALID_INPUT: that sign-in account%', 'an unknown sign-in account is refused');
reset role;

-- A customer account, and a staff account made for another staff id, are refused.
select pg_temp.staff_account(pg_temp.id('f1a3'), pg_temp.id('f1b3'), 'customer');
select pg_temp.staff_account(pg_temp.id('f1a4'), pg_temp.id('f1b9'));
select pg_temp.staff_account(pg_temp.id('f1a5'), pg_temp.id('f1b5'), 'staff', 'example.test');
set local role service_role;
select throws_like(
  $$select api.create_first_admin('00000000-0000-4000-8000-00000000f1b3', '00000000-0000-4000-8000-00000000f1a3',
                                  'owner', 'The Owner')$$,
  'MAKOLA_INVALID_INPUT: that sign-in account%', 'a customer account cannot become the admin');
select throws_like(
  $$select api.create_first_admin('00000000-0000-4000-8000-00000000f1b4', '00000000-0000-4000-8000-00000000f1a4',
                                  'owner', 'The Owner')$$,
  'MAKOLA_INVALID_INPUT: that sign-in account%', 'the account must carry this staff id in its address');
select throws_like(
  $$select api.create_first_admin('00000000-0000-4000-8000-00000000f1b5', '00000000-0000-4000-8000-00000000f1a5',
                                  'owner', 'The Owner')$$,
  'MAKOLA_INVALID_INPUT: that sign-in account%', 'the address must be on the staff-login domain');

select is(
  api.create_first_admin('00000000-0000-4000-8000-00000000f1b1', '00000000-0000-4000-8000-00000000f1a1',
                         '  Owner ', ' The Owner '),
  '00000000-0000-4000-8000-00000000f1b1'::uuid, 'the first admin is created');
reset role;

select results_eq(
  $$select username::text, display_name, status::text, must_change_password
    from public.staff_members where id = '00000000-0000-4000-8000-00000000f1b1'$$,
  $$values ('owner', 'The Owner', 'invited', true)$$,
  'invited, with a temporary password to change at first sign-in');
select results_eq(
  $$select r.key::text, a.division_id, a.location_id
    from public.staff_role_assignments a join public.roles r on r.id = a.role_id
    where a.staff_member_id = '00000000-0000-4000-8000-00000000f1b1' and a.revoked_at is null$$,
  $$values ('platform_admin', null::uuid, null::uuid)$$,
  'with the platform_admin role and nothing else');
select is(
  (select count(*)::int from public.audit_logs
   where action = 'staff.first_admin_created' and entity_id = '00000000-0000-4000-8000-00000000f1b1'
     and actor_kind = 'system'),
  1, 'the creation is in the audit log');

-- The same account or username cannot be used twice; another unused invitation is allowed
-- (a lost temporary password before the first sign-in).
select pg_temp.staff_account(pg_temp.id('f1a6'), pg_temp.id('f1b6'));
set local role service_role;
select throws_like(
  $$select api.create_first_admin('00000000-0000-4000-8000-00000000f1b1', '00000000-0000-4000-8000-00000000f1a1',
                                  'owner2', 'The Owner')$$,
  'MAKOLA_INVALID_INPUT: that sign-in account%', 'an account already in use is refused');
select throws_like(
  $$select api.create_first_admin('00000000-0000-4000-8000-00000000f1b6', '00000000-0000-4000-8000-00000000f1a6',
                                  'owner', 'The Owner')$$,
  'MAKOLA_INVALID_INPUT: that username is taken%', 'a taken username is refused');
select lives_ok(
  $$select api.create_first_admin('00000000-0000-4000-8000-00000000f1b6', '00000000-0000-4000-8000-00000000f1a6',
                                  'owner2', 'The Owner')$$,
  'a second try is allowed while nobody has signed in');
reset role;

-- The admin signs in and chooses a password: from then on it is closed.
set local role service_role;
select api.staff_password_changed('00000000-0000-4000-8000-00000000f1a1');
select is(api.first_admin_needed(), false, 'closed once the admin has chosen a password');
reset role;
select pg_temp.staff_account(pg_temp.id('f1a7'), pg_temp.id('f1b7'));
set local role service_role;
select throws_like(
  $$select api.create_first_admin('00000000-0000-4000-8000-00000000f1b7', '00000000-0000-4000-8000-00000000f1a7',
                                  'owner3', 'The Owner')$$,
  'MAKOLA_FORBIDDEN%', 'and stays closed');
reset role;

-- ---------------------------------------------------------------------------
-- 4. Every division has a rewards programme (0058)
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.divisions d
   where not exists (select 1 from public.reward_programs p where p.division_id = d.id)),
  0, 'every division has its rewards programme row');
select has_trigger('public', 'divisions', 'divisions_reward_program', 'new divisions get one by trigger');
insert into public.divisions (id, code, name, short_label, is_active)
values (pg_temp.id('f1d9'), 'bakery', 'Makola Bakery', 'B', false);
select is(
  (select array[is_active::text, points_per_dollar::text] from public.reward_programs
   where division_id = pg_temp.id('f1d9')),
  array['false', '1'], 'a new division starts with the programme off');

-- ---------------------------------------------------------------------------
-- 5. Staff ids are not readable through the Data API (0058)
-- ---------------------------------------------------------------------------
select ok(not has_column_privilege('anon', 'public.offering_prices', 'created_by', 'SELECT')
          and not has_column_privilege('authenticated', 'public.offering_prices', 'created_by', 'SELECT'),
          'nobody reads who set a price');
select ok(not has_column_privilege('authenticated', 'public.orders', 'assisted_by_staff_id', 'SELECT')
          and not has_column_privilege('authenticated', 'public.order_events', 'actor_id', 'SELECT')
          and not has_column_privilege('authenticated', 'public.payments', 'collected_by_staff_id', 'SELECT'),
          'a customer does not read the ids of the staff who handled their order');
select ok(has_column_privilege('anon', 'public.offering_prices', 'price_cents', 'SELECT')
          and has_column_privilege('authenticated', 'public.orders', 'status', 'SELECT')
          and has_column_privilege('authenticated', 'public.order_events', 'to_status', 'SELECT')
          and has_column_privilege('authenticated', 'public.payments', 'amount_cents', 'SELECT'),
          'the other columns stay readable');
set local role anon;
select lives_ok($$select count(*) from public.sellable_items$$, 'the menu view still works for visitors');
reset role;

-- ---------------------------------------------------------------------------
-- 6. The job history is trimmed (0058)
-- ---------------------------------------------------------------------------
select is(
  (select schedule || ' ' || command from cron.job where jobname = 'purge_cron_history'),
  $$7 4 * * * delete from cron.job_run_details where end_time < now() - interval '7 days'$$,
  'a daily job keeps a week of job history');

select * from finish();
rollback;
