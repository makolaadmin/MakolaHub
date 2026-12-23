-- Demo staff accounts for LOCAL DEVELOPMENT AND TESTS ONLY (M1.8).
-- Never applied to any hosted project: production staff are invited through
-- api.invite_staff (M3.3). Every account uses the password below, which is not a
-- credential anywhere else. Staff sign in with the username (SECURITY §2.1); the
-- auth address is synthetic: {staff_member_id}@staff-login.localtest.me.
--
--   username    roles                                         lands on
--   kcashier    cashier (Kitchen)                             POS register (Kitchen)
--   unified     cashier (Kitchen) + cashier (Store)           POS register (Kitchen first)
--   kstaff      division_staff (Kitchen)                      admin /kitchen
--   kshift      division_staff + cashier (Kitchen)            admin /kitchen; app switcher to POS
--   sstaff      division_staff (Store)                        admin /store
--   kmanager    division_manager (Kitchen), MFA required      TOTP enrolment, then admin /kitchen
--   smanager    division_manager (Store), MFA required        TOTP enrolment, then admin /store
--   gmanager    location_manager + division_manager x2, MFA   default: location dashboard
--   psuper      pos_supervisor (whole location)               POS register; voids, cutoff override
--   admin       platform_admin, MFA                           selector
--   nobody      no roles                                      "No workspace assigned"
--   suspended   division_staff (Kitchen), suspended           cannot sign in

create temp table dev_staff (n int, username text, display_name text, status public.staff_status);
insert into dev_staff values
  (1, 'kcashier', 'Kofi Cashier', 'active'),
  (2, 'unified', 'Ama Unified', 'active'),
  (3, 'kstaff', 'Kwame Kitchen', 'active'),
  (4, 'kshift', 'Esi Shift', 'active'),
  (5, 'sstaff', 'Yaw Store', 'active'),
  (6, 'kmanager', 'Akosua Manager', 'active'),
  (7, 'gmanager', 'Nana General', 'active'),
  (8, 'admin', 'Platform Admin', 'active'),
  (9, 'nobody', 'New Starter', 'active'),
  (10, 'suspended', 'Former Staff', 'suspended'),
  (11, 'psuper', 'Abena Supervisor', 'active'),
  (12, 'smanager', 'Efua Store Manager', 'active');

-- Fixed ids: auth users 0000…5a01…, staff members 0000…5b01….
create temp view dev_ids as
select n, username, display_name, status,
       ('00000000-0000-4000-8000-000000' || lpad(to_hex(n), 2, '0') || '5a01')::uuid as auth_id,
       ('00000000-0000-4000-8000-000000' || lpad(to_hex(n), 2, '0') || '5b01')::uuid as staff_id
from dev_staff;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token
)
select auth_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       staff_id || '@staff-login.localtest.me',
       extensions.crypt('makola-dev-password', extensions.gen_salt('bf', 10)), now(),
       '{"provider":"email","providers":["email"],"account_type":"staff"}'::jsonb, '{}'::jsonb, now(), now(),
       '', '', '', '', '', '', '', ''
from dev_ids;

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), auth_id, auth_id::text,
       jsonb_build_object('sub', auth_id::text, 'email', staff_id || '@staff-login.localtest.me', 'email_verified', true),
       'email', now(), now(), now()
from dev_ids;

insert into public.staff_members (id, auth_user_id, username, display_name, status, must_change_password)
select staff_id, auth_id, username, display_name, status, false from dev_ids;

insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
select i.staff_id, r.id, d.id
from (values
  ('kcashier', 'cashier', 'kitchen'),
  ('unified', 'cashier', 'kitchen'),
  ('unified', 'cashier', 'store'),
  ('kstaff', 'division_staff', 'kitchen'),
  ('kshift', 'division_staff', 'kitchen'),
  ('kshift', 'cashier', 'kitchen'),
  ('sstaff', 'division_staff', 'store'),
  ('kmanager', 'division_manager', 'kitchen'),
  ('smanager', 'division_manager', 'store'),
  ('gmanager', 'location_manager', null),
  ('gmanager', 'division_manager', 'kitchen'),
  ('gmanager', 'division_manager', 'store'),
  ('admin', 'platform_admin', null),
  ('suspended', 'division_staff', 'kitchen'),
  ('psuper', 'pos_supervisor', null)
) a(username, role_key, division_code)
join dev_ids i on i.username = a.username
join public.roles r on r.key = a.role_key
left join public.divisions d on d.code = a.division_code;

-- The general manager's default, as a manager would set it with api.set_default_workspace (Q-36).
update public.staff_members
set default_workspace_key = 'admin.dashboard', default_location_id = '00000000-0000-4000-8000-000000000001'
where username = 'gmanager';

-- Work addresses for the managers, so the missed-order alert (ADR-061) has someone to email.
-- Mailpit catches them locally; example.test never delivers.
update public.staff_members set contact_email = username || '@example.test'
where username in ('kmanager', 'smanager', 'gmanager');

drop view dev_ids;
drop table dev_staff;
