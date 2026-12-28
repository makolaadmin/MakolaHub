-- Phase L security (0153; ADR-137; audit MAK-001, MAK-002, MAK-014): the staff
-- accounts a shop server receives are its location's active staff only, without
-- platform admins and without tokens; and what a site uploads may change only
-- rows it owns, at its location, within the rules the tables keep outside sync.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(38);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- Earlier sites (dev data) and devices are out of the way; the Kitchen is open all day.
update public.sites set status = 'retired';
update public.devices set status = 'revoked', revoked_at = now() where status <> 'revoked';
delete from public.division_location_special_hours where division_location_id = pg_temp.id('a0c1');
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '00:00', '24:00' from generate_series(0, 6) d;
update public.division_locations
set online_ordering_enabled = true, pickup_enabled = true, auto_accept_online = false, ordering_paused_until = null,
    allow_guest_checkout = true
where id = pg_temp.id('a0c1');
delete from public.outlet_availability where division_location_id = pg_temp.id('a0c1');

-- A second location, with its own Kitchen.
insert into public.locations (id, code, name, address_line1, city, region, postal_code, timezone, order_prefix)
values (pg_temp.id('2'), 'other-t', 'Other shop', '1 Main St', 'Houston', 'TX', '77001', 'America/Chicago', 'OT');
insert into public.division_locations (division_id, location_id) values (pg_temp.id('d1'), pg_temp.id('2'));

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text) returns void language plpgsql as $$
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
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.assign(p_name text, p_role text, p_division text, p_location uuid) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division), p_location
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
create function pg_temp.as_user(p_name text) returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal2',
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.as_device(p_token text) returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.jwt.claims', '', true),
         set_config('request.headers', json_build_object('x-makola-device-token', p_token)::text, true);
$$;
create function pg_temp.online_order() returns jsonb language sql volatile security definer as $$
  select set_config('request.jwt.claims', '', true), set_config('request.headers', '{}', true);
  select api.place_guest_order(jsonb_build_object(
    'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'),
    'customer', jsonb_build_object('name', 'Efua Mensah', 'email', 'efua-' || gen_random_uuid() || '@test.invalid'),
    'idempotency_key', gen_random_uuid(),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup')),
    'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0002'),
                                                  'variant_id', pg_temp.id('c0021'), 'quantity', 1))));
$$;
create temp table t (name text primary key, value jsonb);
create function pg_temp.v(p_name text) returns jsonb language sql stable as $$
  select value from t where name = p_name;
$$;
create function pg_temp.site() returns uuid language sql stable as $$
  select (value ->> 'site_id')::uuid from t where name = 'site';
$$;
-- One event, uploaded by the site's server; the result for it.
create function pg_temp.send(p_table text, p_op text, p_row jsonb, p_id uuid default gen_random_uuid())
returns jsonb language plpgsql as $$
begin
  perform pg_temp.as_device(pg_temp.v('pair') ->> 'token');
  return api.sync_ingest(jsonb_build_object('events', jsonb_build_array(jsonb_build_object(
    'event_id', p_id, 'seq', 1, 'aggregate_type', p_table, 'aggregate_id', p_row -> 'id', 'aggregate_version', 1,
    'event_type', p_op, 'payload', p_row,
    'payload_hash', encode(extensions.digest(p_row::text, 'sha256'), 'hex'))))) -> 'results' -> 0;
end $$;

-- Staff: a manager and a cook here, a cook at the other shop, a suspended cook
-- here, and a platform admin.
select pg_temp.add_user('secmgr');
select pg_temp.add_user('seccook');
select pg_temp.add_user('secother');
select pg_temp.add_user('secgone');
select pg_temp.add_user('secboss');
select pg_temp.assign('secmgr', 'location_manager', null, pg_temp.id('1'));
select pg_temp.assign('seccook', 'division_staff', 'kitchen', pg_temp.id('1'));
select pg_temp.assign('secother', 'division_staff', 'kitchen', pg_temp.id('2'));
select pg_temp.assign('secgone', 'division_staff', 'kitchen', pg_temp.id('1'));
select pg_temp.assign('secboss', 'platform_admin', null, null);
update public.staff_members set status = 'suspended' where id = (select staff_id from t_users where name = 'secgone');
update auth.users
set encrypted_password = '$2a$10$abcdefghijklmnopqrstuv0123456789012345678901234567890',
    recovery_token = 'recovery-secret', confirmation_token = 'confirm-secret', reauthentication_token = 'reauth-secret',
    email_change_token_new = 'change-secret', email_change = 'new@test.invalid'
where id = (select auth_id from t_users where name = 'seccook');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
select gen_random_uuid(), auth_id, 'phone', 'totp'::auth.factor_type, 'verified'::auth.factor_status, now(), now(), 'VERIFIEDSECRET'
from t_users where name = 'seccook'
union all
select gen_random_uuid(), auth_id, 'tablet', 'totp'::auth.factor_type, 'unverified'::auth.factor_status, now(), now(), 'HALFDONESECRET'
from t_users where name = 'seccook';

-- The admin registers a site here (only the admin: 0160, D-5); its server pairs.
select pg_temp.as_user('secboss');
insert into t select 'site', api.create_site(jsonb_build_object('location_id', pg_temp.id('1'), 'code', 'secsite-t'));
select pg_temp.as_device('');
insert into t select 'pair', api.device_pair(pg_temp.v('site') ->> 'pairing_code', '{}', 'site_server');
select pg_temp.as_device(pg_temp.v('pair') ->> 'token');
insert into t select 'auth', api.sync_staff_auth('{}');
insert into t select 'hello', api.sync_hello('{"software_version":"0.1.0"}');

-- ── Staff accounts (MAK-001) ─────────────────────────────────────────────────
create function pg_temp.sent(p_name text) returns boolean language sql stable as $$
  select exists (select 1 from jsonb_array_elements(pg_temp.v('auth') -> 'users') u
                 where (u ->> 'id')::uuid = (select auth_id from t_users where name = p_name));
$$;
select ok(pg_temp.sent('seccook') and pg_temp.sent('secmgr'), 'the site receives its location''s staff');
select ok(not pg_temp.sent('secother'), 'not staff who work only at another location');
select ok(not pg_temp.sent('secgone'), 'not suspended staff');
select ok(not pg_temp.sent('secboss'), 'not a platform admin (they sign in through the cloud)');
select is((select count(*)::int from jsonb_array_elements(pg_temp.v('auth') -> 'users') u
           join public.staff_members sm on sm.auth_user_id = (u ->> 'id')::uuid
           where exists (select 1 from private.staff_member_grants(sm.id) g where g.permission_key = 'staff.manage')),
          0, 'nobody who manages staff and authenticators, dev staff included');
select is((select count(*)::int from jsonb_array_elements(pg_temp.v('auth') -> 'users') u, jsonb_each_text(u) k
           where (k.key like '%token%' or k.key in ('email_change', 'phone_change')) and k.value <> ''), 0,
          'no recovery, confirmation, re-authentication or change token travels');
select ok((select u ->> 'encrypted_password' like '$2a$%' from jsonb_array_elements(pg_temp.v('auth') -> 'users') u
           where (u ->> 'id')::uuid = (select auth_id from t_users where name = 'seccook')),
          'the password hash does (staff sign in at the shop, Q-29)');
select is((select array_agg(f ->> 'status') from jsonb_array_elements(pg_temp.v('auth') -> 'factors') f
           where (f ->> 'user_id')::uuid = (select auth_id from t_users where name = 'seccook')),
          array['verified'], 'only verified authenticators travel');
select is((select count(*)::int from jsonb_array_elements(pg_temp.v('auth') -> 'identities') i
           where (i ->> 'user_id') not in (select u ->> 'id' from jsonb_array_elements(pg_temp.v('auth') -> 'users') u)),
          0, 'identities only of the accounts sent');
select is(pg_temp.v('hello') ->> 'staff_auth_hash', pg_temp.v('auth') ->> 'hash',
          'hello announces the hash of exactly what the site receives');

-- ── What a site may write (MAK-002) ──────────────────────────────────────────
-- A customer the cloud holds, an audit row the cloud wrote, an order the cloud
-- holds and one handed to the site.
with c as (
  insert into public.customers (full_name, email, created_via)
  values ('Cloud Customer', 'cloud-' || gen_random_uuid() || '@test.invalid', 'online_signup') returning *)
insert into t select 'cust', to_jsonb(c) from c;
with a as (
  insert into public.audit_logs (actor_kind, action, entity_type) values ('system', 'pgtap.cloud_row', 'test')
  returning *)
insert into t select 'audit', to_jsonb(a) from a;
insert into t select 'cloud_order', pg_temp.online_order();
insert into t select 'site_order', pg_temp.online_order();
select set_config('makola.sync_apply', 'on', true);
update public.orders set owner_site_id = pg_temp.site() where id = (pg_temp.v('site_order') ->> 'order_id')::uuid;
select set_config('makola.sync_apply', '', true);
insert into t select 'site_order_row', to_jsonb(o) from public.orders o where id = (pg_temp.v('site_order') ->> 'order_id')::uuid;

insert into t select 'r1', pg_temp.send('customers', 'update',
  pg_temp.v('cust') || jsonb_build_object('owner_site_id', pg_temp.site(), 'full_name', 'Taken Over'));
select is(pg_temp.v('r1') ->> 'result', 'rejected', 'a site cannot change a customer the cloud holds');
select is((select full_name from public.customers where id = (pg_temp.v('cust') ->> 'id')::uuid), 'Cloud Customer',
          'and the customer is as the cloud wrote them');
insert into t select 'r2', pg_temp.send('customers', 'delete',
  pg_temp.v('cust') || jsonb_build_object('owner_site_id', pg_temp.site()));
select is(pg_temp.v('r2') ->> 'result', 'rejected', 'nor remove one');
insert into t select 'r3', pg_temp.send('customers', 'insert',
  pg_temp.v('cust') || jsonb_build_object('id', gen_random_uuid(), 'email', 'till-' || gen_random_uuid() || '@test.invalid',
                                          'owner_site_id', pg_temp.site(), 'origin', 'site',
                                          'auth_user_id', (select auth_id from t_users where name = 'seccook')));
select is(pg_temp.v('r3') ->> 'result', 'rejected', 'nor make a customer linked to someone''s sign-in');
insert into t select 'r4', pg_temp.send('customers', 'insert',
  pg_temp.v('cust') || jsonb_build_object('id', gen_random_uuid(), 'email', 'till-' || gen_random_uuid() || '@test.invalid',
                                          'owner_site_id', pg_temp.site(), 'origin', 'site', 'created_via', 'pos'));
select is(pg_temp.v('r4') ->> 'result', 'applied', 'a customer made at the till is taken');

insert into t select 'r5', pg_temp.send('audit_logs', 'delete',
  pg_temp.v('audit') || jsonb_build_object('owner_site_id', pg_temp.site()));
select is(pg_temp.v('r5') ->> 'result', 'rejected', 'a site cannot remove the cloud''s audit history');
select ok(exists (select 1 from public.audit_logs where id = (pg_temp.v('audit') ->> 'id')::uuid), 'which stays');
insert into t select 'site_audit', pg_temp.v('audit') || jsonb_build_object(
  'id', gen_random_uuid(), 'action', 'pgtap.site_row', 'owner_site_id', pg_temp.site(), 'origin', 'site',
  'location_id', pg_temp.id('1'));
select is(pg_temp.send('audit_logs', 'insert', pg_temp.v('site_audit')) ->> 'result', 'applied',
          'the site''s own audit rows are taken');
select is(pg_temp.send('audit_logs', 'delete', pg_temp.v('site_audit')) ->> 'result', 'rejected',
          'but never removed, not even its own');
select is(pg_temp.send('audit_logs', 'update', pg_temp.v('site_audit') || '{"action":"pgtap.rewritten"}') ->> 'result',
          'rejected', 'nor rewritten');

select is(pg_temp.send('order_events', 'delete',
            (select to_jsonb(e) from public.order_events e
             where e.order_id = (pg_temp.v('cloud_order') ->> 'order_id')::uuid limit 1)
            || jsonb_build_object('owner_site_id', pg_temp.site())) ->> 'result',
          'rejected', 'a site cannot remove an order''s history');
select is(pg_temp.send('orders', 'update', (pg_temp.v('site_order_row') - 'location_id')) ->> 'error',
          'the row does not name its location', 'a row that leaves its location out is refused');
select is(pg_temp.send('orders', 'update', pg_temp.v('site_order_row') || jsonb_build_object('location_id', pg_temp.id('2')))
            ->> 'error', 'the row belongs to another location', 'and so is one for another location');
select is(pg_temp.send('orders', 'update', pg_temp.v('site_order_row') || jsonb_build_object('customer_note', 'pgTAP 76'))
            ->> 'result', 'applied', 'the site changes an order it holds');

-- A row another site holds.
select pg_temp.as_user('secboss');
insert into t select 'site2', api.create_site(jsonb_build_object('location_id', pg_temp.id('2'), 'code', 'secsite-two'));
select set_config('makola.sync_apply', 'on', true);
with a as (
  insert into public.outlet_availability (division_location_id, offering_id, is_available, reason, owner_site_id, origin)
  values (pg_temp.id('a0c1'), pg_temp.id('d0016'), false, 'Planted', (pg_temp.v('site2') ->> 'site_id')::uuid, 'site')
  returning *)
insert into t select 'other_row', to_jsonb(a) from a;
select set_config('makola.sync_apply', '', true);
select is(pg_temp.send('outlet_availability', 'update',
            pg_temp.v('other_row') || jsonb_build_object('owner_site_id', pg_temp.site(), 'is_available', true)) ->> 'error',
          'the row the cloud holds is not this site''s', 'a site cannot take over a row another site holds');
insert into t select 'own_row', jsonb_build_object(
  'id', public.uuid_v7(), 'division_location_id', pg_temp.id('a0c1'), 'offering_id', pg_temp.id('d0002'),
  'variant_id', null, 'is_available', false, 'unavailable_until', null, 'reason', 'Sold out at the site',
  'updated_at', now(), 'owner_site_id', pg_temp.site(), 'origin', 'site');
select is(pg_temp.send('outlet_availability', 'insert', pg_temp.v('own_row')) ->> 'result', 'applied',
          'its own rows are taken');
select is(pg_temp.send('outlet_availability', 'update', pg_temp.v('own_row') || '{"is_available":true}') ->> 'result',
          'applied', 'and changed');

-- Emails.
create function pg_temp.email(p_kind text, p_order jsonb, p_recipient text) returns jsonb language sql volatile as $$
  select jsonb_build_object('kind', p_kind, 'recipient', p_recipient, 'payload', jsonb_build_object('order_id', p_order ->> 'id'),
                            'dedupe_key', p_kind || ':pgtap76:' || gen_random_uuid(), 'order_id', p_order ->> 'id',
                            'status', 'queued');
$$;
select is(pg_temp.send('notification_outbox', 'insert',
            pg_temp.email('order_ready', (select to_jsonb(o) from public.orders o
                                          where id = (pg_temp.v('cloud_order') ->> 'order_id')::uuid),
                          (select contact_email from public.orders where id = (pg_temp.v('cloud_order') ->> 'order_id')::uuid)))
            ->> 'error', 'the email is not for an order of this site', 'a site sends no email for an order it does not hold');
select is(pg_temp.send('notification_outbox', 'insert',
            pg_temp.email('payment_dispute', pg_temp.v('site_order_row'), pg_temp.v('site_order_row') ->> 'contact_email'))
            ->> 'error', 'not an email a site sends', 'nor a kind of email only the cloud sends');
select is(pg_temp.send('notification_outbox', 'insert',
            pg_temp.email('order_ready', pg_temp.v('site_order_row'), 'someone@else.invalid')) ->> 'error',
          'the email does not go to the order''s contact', 'nor an email to anyone but the order''s contact');
insert into t select 'mail', pg_temp.email('order_ready', pg_temp.v('site_order_row'),
                                           pg_temp.v('site_order_row') ->> 'contact_email');
select is(pg_temp.send('notification_outbox', 'insert', pg_temp.v('mail')) ->> 'result', 'applied',
          'its order-ready email to the order''s contact is queued');
select ok(exists (select 1 from public.notification_outbox where dedupe_key = pg_temp.v('mail') ->> 'dedupe_key'),
          'in the cloud''s outbox');

select is(pg_temp.send('reward_ledger', 'insert', jsonb_build_object(
            'id', gen_random_uuid(), 'customer_id', pg_temp.v('cust') ->> 'id', 'division_id', pg_temp.id('d1'),
            'kind', 'adjust', 'points', 5000, 'staff_id', (select staff_id from t_users where name = 'secmgr'),
            'reason', 'gift', 'created_at', now(), 'owner_site_id', pg_temp.site(), 'origin', 'site')) ->> 'result',
          'rejected', 'a site gives no points outside its own orders');

-- ── Stock movements are counted once (MAK-014) ───────────────────────────────
insert into t select 'template_id', to_jsonb(private.apply_movement(
  (select id from public.inventory_locations where location_id = pg_temp.id('1') order by is_default desc, id limit 1),
  pg_temp.id('c0021'), 1, 'adjustment', false, null, 'pgTAP 76'));
insert into t select 'template', to_jsonb(m) from public.inventory_movements m
where m.id = (pg_temp.v('template_id') #>> '{}')::uuid;
insert into t select 'move', pg_temp.v('template') || jsonb_build_object(
  'id', gen_random_uuid(), 'quantity', 2, 'owner_site_id', pg_temp.site(), 'origin', 'site');
create function pg_temp.on_hand() returns numeric language sql stable as $$
  select on_hand from public.inventory_levels
  where inventory_location_id = (pg_temp.v('move') ->> 'inventory_location_id')::uuid and variant_id = pg_temp.id('c0021');
$$;
insert into t select 'before', to_jsonb(pg_temp.on_hand());
select is(pg_temp.send('inventory_movements', 'insert', pg_temp.v('move')) ->> 'result', 'applied',
          'the site''s stock movement is taken');
select is(pg_temp.send('inventory_movements', 'insert', pg_temp.v('move')) ->> 'result', 'duplicate',
          'the same movement under a new event id is a duplicate');
select is(pg_temp.on_hand() - (pg_temp.v('before') #>> '{}')::numeric, 2::numeric, 'and stock moves once');
select is(pg_temp.send('inventory_movements', 'update', pg_temp.v('move') || '{"quantity":200}') ->> 'result', 'rejected',
          'a movement is never changed');
select is(pg_temp.send('inventory_movements', 'delete', pg_temp.v('move')) ->> 'result', 'rejected',
          'nor removed');

select * from finish();
rollback;
