-- Staff details (0071; ADR-086): names, contact and work details for whoever sees the
-- employee, personal details for the admin only, checked and audited without values.
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
-- An employee signed in to admin. (a live session family).
create function pg_temp.add_staff(p_name text) returns void language plpgsql as $$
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
  values (v_auth, 't38-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.assign(p_name text, p_role text, p_division text) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division)
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
create function pg_temp.as_user(p_name text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.sid(p_name text) returns uuid language sql security definer as $$
  select staff_id from t_users where name = p_name;
$$;
create function pg_temp.audits(p_action text) returns integer language sql security definer as $$
  select count(*)::int from public.audit_logs where action = p_action and occurred_at >= now();
$$;
-- The auth user the server makes before create_staff_member (synthetic address).
create function pg_temp.auth_for(p_staff uuid) returns uuid language plpgsql security definer as $$
declare
  v_auth uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_staff || '@staff-login.localtest.me', '{"account_type":"staff"}', now(), now());
  return v_auth;
end $$;
create function pg_temp.kitchen_role(p_role text) returns jsonb language sql immutable as $$
  select jsonb_build_array(jsonb_build_object('role_key', p_role, 'division_id', pg_temp.id('d1'),
                                              'location_id', pg_temp.id('1')));
$$;

select pg_temp.add_staff('admin');
select pg_temp.add_staff('kmgr');
select pg_temp.add_staff('kstaff');
select pg_temp.add_staff('sstaff');
select pg_temp.assign('admin', 'platform_admin', null);
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
select pg_temp.assign('sstaff', 'division_staff', 'store');
update public.staff_members set display_name = 'Kwame Osei Mensah' where id = (select staff_id from t_users where name = 'kstaff');
create temp table t_ids (name text primary key, id uuid);
insert into t_ids values ('new', gen_random_uuid());
insert into t_ids select 'new_auth', pg_temp.auth_for(id) from t_ids where name = 'new';
grant select on t_users to authenticated, service_role;
grant select on t_ids to authenticated;
grant execute on all functions in schema pg_temp to authenticated, service_role;

create function pg_temp.save(p_name text, p_details text) returns void language sql as $$
  select api.save_staff_details(pg_temp.sid(p_name), p_details::jsonb);
$$;
grant execute on function pg_temp.save(text, text) to authenticated;

-- ── Who may change them ─────────────────────────────────────────────────────
select pg_temp.as_user('kstaff');
set local role authenticated;
select throws_ok($$ select pg_temp.save('kstaff', '{"phone":"713 555 0100"}') $$, 'P0001', null,
                 'an employee does not change details, their own included');
select throws_ok('select * from private.staff_details', '42501', null, 'nobody reads the table directly');
reset role;
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select throws_ok($$ select pg_temp.save('kstaff', '{"phone":"713 555 0100"}') $$, 'P0001', null,
                 'a manager does not either');
reset role;
select pg_temp.as_user('admin', 'aal1');
set local role authenticated;
select throws_ok($$ select pg_temp.save('kstaff', '{"phone":"713 555 0100"}') $$, 'P0001', null,
                 'the admin needs two-step verification');
reset role;

-- ── The admin saves them ────────────────────────────────────────────────────
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select is(api.staff_member(pg_temp.sid('kstaff')) -> 'details' ->> 'first_name', 'Kwame Osei',
          'a name given in one box is split for the form');
select is(api.staff_member(pg_temp.sid('kstaff')) -> 'details' ->> 'last_name', 'Mensah', 'at its last word');
select lives_ok($$ select pg_temp.save('kstaff', '{"first_name":" Kwame ","last_name":"Mensah","email":"kwame@example.test",
  "phone":"(713) 555-0100","job_title":"Head cook","start_date":"2026-01-05","employment_type":"full_time",
  "staff_number":"MK-7","emergency_name":"Efua","emergency_phone":"+1 713 555 0101","emergency_relationship":"Sister",
  "date_of_birth":"1990-04-02","address":"1 Test Street","notes":"Nut allergy"}') $$, 'the admin saves every detail');
select is(api.staff_member(pg_temp.sid('kstaff')) ->> 'display_name', 'Kwame Mensah', 'the name shown follows');
select is(api.staff_member(pg_temp.sid('kstaff')) -> 'details',
          '{"first_name":"Kwame","last_name":"Mensah","email":"kwame@example.test","phone":"(713) 555-0100",
            "job_title":"Head cook","start_date":"2026-01-05","employment_type":"full_time","staff_number":"MK-7"}'::jsonb,
          'contact and work details are kept');
select is(api.staff_member(pg_temp.sid('kstaff')) -> 'personal',
          '{"emergency_name":"Efua","emergency_phone":"+1 713 555 0101","emergency_relationship":"Sister",
            "date_of_birth":"1990-04-02","address":"1 Test Street","notes":"Nut allergy"}'::jsonb,
          'and the personal ones');
select lives_ok($$ select pg_temp.save('kstaff', '{"notes":"  ","job_title":"Chef"}') $$, 'some can change alone');
select is(api.staff_member(pg_temp.sid('kstaff')) -> 'personal' ->> 'notes', null, 'a blank one is cleared');
select is(api.staff_member(pg_temp.sid('kstaff')) -> 'details' ->> 'phone', '(713) 555-0100', 'the others stay');
select lives_ok($$ select pg_temp.save('admin', '{"phone":"713 555 0199"}') $$,
                'the admin keeps their own details too: they open nothing');

-- ── Checks ──────────────────────────────────────────────────────────────────
select throws_ok($$ select pg_temp.save('sstaff', '{"staff_number":"mk-7"}') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: that staff number is taken', 'a staff number is used once');
select throws_ok($$ select pg_temp.save('sstaff', '{"email":"nope"}') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: check the email', 'the email looks like one');
select throws_ok($$ select pg_temp.save('sstaff', '{"phone":"call me"}') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: check the phone', 'so does the phone');
select throws_ok($$ select pg_temp.save('sstaff', '{"emergency_phone":"12"}') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: check the emergency phone', 'and the emergency phone');
select throws_ok($$ select pg_temp.save('sstaff', '{"date_of_birth":"2990-01-01"}') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: check the date of birth', 'nobody is born in the future');
select throws_ok($$ select pg_temp.save('sstaff', '{"start_date":"2026-02-30"}') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: check the start date', 'a date exists');
select throws_ok($$ select pg_temp.save('sstaff', '{"employment_type":"boss"}') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: check the employment type', 'the employment type is one of three');
select throws_ok($$ select pg_temp.save('sstaff', '{"first_name":""}') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: give a first name', 'a first name is needed');
select throws_ok(format('select pg_temp.save(%L, %L)', 'sstaff', jsonb_build_object('notes', repeat('x', 1001))),
                 'P0001', 'MAKOLA_INVALID_INPUT: the notes is too long', 'notes have a limit');
select throws_ok($$ select pg_temp.save('sstaff', '{"status":"active"}') $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: check the details', 'nothing else can be set this way');

-- ── Inviting with details ───────────────────────────────────────────────────
select throws_ok($$ select api.check_new_staff('t38-new', 'Ama K', pg_temp.kitchen_role('cashier'), '{"email":"x"}') $$,
                 'P0001', 'MAKOLA_INVALID_INPUT: check the email', 'details are checked before the account is made');
select lives_ok(format($$ select api.create_staff_member(%L, %L, 't38-new', 'Ama K', pg_temp.kitchen_role('cashier'),
                          '{"first_name":"Ama","last_name":"Boateng","email":"ama@example.test","phone":"713 555 0110"}') $$,
                       (select id from t_ids where name = 'new'), (select id from t_ids where name = 'new_auth')),
                'an invitation takes the details');
select is(api.staff_member((select id from t_ids where name = 'new')) ->> 'display_name', 'Ama Boateng',
          'and the name comes from them');
select is(api.staff_member((select id from t_ids where name = 'new')) -> 'details' ->> 'phone', '713 555 0110',
          'with the phone');
reset role;

-- ── Who sees them ───────────────────────────────────────────────────────────
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select is(api.staff_member(pg_temp.sid('kstaff')) -> 'details' ->> 'phone', '(713) 555-0100',
          'a manager sees the contact details of their staff');
select is(api.staff_member(pg_temp.sid('kstaff')) -> 'personal', 'null'::jsonb, 'but never the personal ones');
select throws_ok($$ select api.staff_member(pg_temp.sid('sstaff')) $$, 'P0001',
                 'MAKOLA_NOT_FOUND: no such staff member', 'nor anything about another division''s staff');
reset role;
select pg_temp.as_user('admin', 'aal1');
set local role authenticated;
select is(api.staff_member(pg_temp.sid('kstaff')) -> 'personal', 'null'::jsonb,
          'nor does the admin see the personal ones without the authenticator code');
reset role;

-- ── The audit log ───────────────────────────────────────────────────────────
select is(pg_temp.audits('staff.renamed'), 1, 'a new name is audited');
select is((select after ->> 'changed' from public.audit_logs
           where action = 'staff.details_changed' and entity_id = pg_temp.sid('kstaff') and after ->> 'changed' like '%address%'),
          'address, date of birth, email, emergency name, emergency phone, emergency relationship, employment type, job title, notes, phone, staff number, start date',
          'the log names what changed');
select is((select count(*)::int from public.audit_logs where occurred_at >= now()
           and (coalesce(before::text, '') || coalesce(after::text, '')) ~ 'Test Street|1990-04-02|Nut allergy|555'), 0,
          'and never holds the values');

select * from finish();
rollback;
