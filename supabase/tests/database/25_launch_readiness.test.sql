-- Security and launch readiness (0049; roadmap M3.8; ADR-077).
--   1. The access matrix: exactly which tables and functions each API role reaches. A
--      new table or function must be added here on purpose, never by accident.
--   2. What a signed-in customer and an anonymous visitor can actually read.
--   3. The customer auth throttle (R-38), the health check, contact corrections,
--      auto-accept, the till switch (R-46) and pairing by kind (R-50).
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(52);

-- Guests order through the server's key since 0137 (ADR-130): this stands in for the server.
create function pg_temp.guest_order(p jsonb, p_client_hash text default null) returns jsonb
language sql security definer as $guest$ select api.place_guest_order(p, p_client_hash) $guest$;
grant execute on function pg_temp.guest_order(jsonb, text) to anon, authenticated;

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- ---------------------------------------------------------------------------
-- 1. The access matrix (SECURITY §4, §5)
-- ---------------------------------------------------------------------------
-- "Reads" means at least one column: division_locations, offering_prices, orders,
-- order_events and payments are granted column by column (0058 hides the staff ids).
select is(
  (select array_agg(c.relname::text order by c.relname)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'v', 'm') and has_any_column_privilege('anon', c.oid, 'SELECT')),
  array['brands', 'categories', 'category_assignments', 'delivery_fee_tiers', 'division_location_hours',
        'division_location_special_hours', 'division_locations', 'division_offerings', 'divisions',
        'kitchen_offering_settings',
        'locations', 'modifier_groups', 'modifier_options', 'offering_locations', 'offering_modifier_groups',
        'offering_prices', 'outlet_availability', 'platform_settings', 'product_images', 'product_variants',
        'products', 'sellable_items', 'tax_categories', 'tax_rates'],
  'anonymous visitors read only the public catalogue, hours, fees, taxes and the business');

select is(
  (select array_agg(c.relname::text order by c.relname)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'v', 'm')
     and has_any_column_privilege('authenticated', c.oid, 'SELECT') and not has_any_column_privilege('anon', c.oid, 'SELECT')),
  array['approvals', 'audit_logs', 'customer_addresses', 'customers', 'fulfillment_groups', 'inventory_levels',
        'inventory_locations', 'inventory_movements', 'order_events', 'order_item_modifiers', 'order_items',
        'orders', 'payments', 'permissions', 'prep_stations', 'profiles', 'role_permissions', 'roles',
        'staff_members', 'staff_permission_grants', 'staff_role_assignments', 'workspaces'],
  'signed-in users also read these, each under its row policy');

select is(
  (select array_agg(c.relname::text order by c.relname)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'v', 'm') and not has_any_column_privilege('authenticated', c.oid, 'SELECT')),
  array['adverts', 'allocation_reservations', 'asset_categories', 'asset_check_codes', 'asset_check_lines', 'asset_check_scans',
        'asset_checks', 'asset_files', 'asset_moves', 'assets', 'bank_deposits', 'customer_notes', 'devices', 'kds_hidden_groups',
        'kds_item_picks', 'kds_screens', 'kitchen_alert_recipients', 'landing_sections', 'location_pay_codes', 'maintenance_plans', 'maintenance_records',
        'notification_outbox', 'offer_targets', 'offers', 'order_item_removals', 'order_savings',
        'payment_disputes', 'payment_events', 'places', 'promo_banners', 'promo_codes', 'purchase_order_lines', 'purchase_orders', 'refunds', 'review_flags',
        'reward_ledger', 'reward_programs', 'site_request_results', 'site_requests', 'sites', 'stock_allocations',
        'stock_count_lines', 'stock_counts', 'stock_deliveries', 'stock_delivery_extras', 'stock_delivery_files', 'stock_delivery_lines', 'stock_delivery_payments', 'stock_transfer_lines',
        'stock_transfers', 'suppliers'],
  'these are reached only through api functions');

select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'api' and has_function_privilege('anon', p.oid, 'EXECUTE')),
  array['cancel_order_by_token', 'card_payments_offered', 'device_pair', 'device_rotate_token', 'get_order_by_token',
        'health', 'kds_board', 'kds_pick', 'kds_start', 'kds_transition', 'landing_page', 'live_adverts', 'live_banners', 'my_access', 'pickup_times', 'quote_cart',
        -- site servers, with their device token (0140, ADR-133)
        'sync_hello', 'sync_ingest', 'sync_pull', 'sync_staff_auth',
        -- the stock tablet, with its device token (0172, ADR-156)
        'tablet_call', 'tablet_lock', 'tablet_state', 'tablet_unlock'],
  'anonymous visitors call only ordering, guest tracking, menu banners, adverts and the landing page, device, tablet, sync and health functions');

select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'api' and not has_function_privilege('authenticated', p.oid, 'EXECUTE')
     and not has_function_privilege('anon', p.oid, 'EXECUTE')),
  array['apply_payment_event', 'attach_payment_intent', 'card_payment', 'claim_notifications', 'claim_payment_work',
        'complete_notification', 'create_first_admin', 'customer_auth_begin', 'customer_auth_finish',
        'expire_card_payment', 'first_admin_needed', 'place_guest_order', 'pos_unlock',
        'record_refund_attempt', 'redeem_workspace_handoff', 'set_tablet_pin', 'staff_password_changed', 'staff_session_join',
        'staff_session_start', 'staff_sign_in_begin', 'staff_sign_in_finish'],
  'these run only on the server, with the secret key');

select is(
  (select count(*)::int from information_schema.role_table_grants
   where table_schema in ('private', 'sync', 'api') and grantee in ('anon', 'authenticated')),
  0, 'no API role holds a privilege on a private, sync or api table');

select ok(not has_schema_privilege('anon', 'sync', 'USAGE') and not has_schema_privilege('authenticated', 'sync', 'USAGE'),
          'the sync schema is closed to the API roles');

select is(
  (select array_agg(c.relname::text) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'v'
     and not coalesce(c.reloptions @> array['security_invoker=true'], false)),
  null, 'every public view runs with the caller''s rights, so RLS applies');

-- ---------------------------------------------------------------------------
-- 2. What callers actually see
-- ---------------------------------------------------------------------------
create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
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
  values (v_auth, 'c25-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.add_customer(p_name text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_name || '-c25@test.invalid', '{}', jsonb_build_object('full_name', initcap(p_name)), now(), now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into t_users values (p_name, v_auth, null, v_session);
end $$;
create function pg_temp.assign(p_name text, p_role text, p_division text) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id('1')
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
create function pg_temp.as_staff(p_name text, p_aal text default 'aal2') returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('makola.pos_terminal_id', '', true),
         set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.as_customer(p_name text) returns void language sql as $$
  select set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal1')::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.as_anon() returns void language sql as $$
  select set_config('request.headers', '{}', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
$$;

-- The Kitchen takes online orders around the clock for these tests.
delete from public.division_location_special_hours where division_location_id = pg_temp.id('a0c1');
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '00:00', '24:00' from generate_series(0, 6) d;
update public.division_locations
set online_ordering_enabled = true, pickup_enabled = true, allow_guest_checkout = true, ordering_paused_until = null,
    card_payments_enabled = false
where id = pg_temp.id('a0c1');
delete from public.outlet_availability where division_location_id = pg_temp.id('a0c1');

-- A guest's order (with an email) goes through the server since 0137 (ADR-130); the signed-in
-- customer's (null) with their session. Runs as the test owner, so the role check does not
-- refuse the branch it does not take; who orders still comes from the claims.
create function pg_temp.water(p_email text) returns jsonb language sql volatile security definer as $$
  select case when p_email is not null then pg_temp.guest_order(x.p) else api.place_order(x.p) end
  from (select jsonb_strip_nulls(jsonb_build_object(
    'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'),
    'customer', case when p_email is not null then jsonb_build_object('name', 'Guest C25', 'email', p_email,
                                                                       'phone', '+17135550125') end,
    'idempotency_key', gen_random_uuid(),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup')),
    'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0002'),
                                                  'variant_id', pg_temp.id('c0021'), 'quantity', 1)))) as p) x;
$$;

grant select on t_users to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
select pg_temp.add_customer('ama');
select pg_temp.add_customer('kofi');
select pg_temp.as_customer('ama');
set local role authenticated;
select pg_temp.water(null) ->> 'order_id' as ama_order \gset
reset role;
select pg_temp.as_customer('kofi');
set local role authenticated;
select pg_temp.water(null);
reset role;
select pg_temp.as_anon();
set local role anon;
select pg_temp.water('guest-c25@test.invalid') ->> 'order_id' as guest_order \gset
reset role;

select pg_temp.as_customer('ama');
set local role authenticated;
select is((select array_agg(id) from public.orders), array[:'ama_order'::uuid],
          'a customer sees their own order and no one else''s');
select is((select count(*)::int from public.customers), 1, 'and only their own customer record');
select is((select count(*)::int from public.staff_members), 0, 'and no staff');
select is((select count(*)::int from public.audit_logs), 0, 'and no audit log');
select is((select count(*)::int from public.payments where order_id <> :'ama_order'), 0, 'and no one else''s payments');
reset role;
select pg_temp.as_anon();
set local role anon;
select throws_ok($$ select count(*) from public.orders $$, '42501', null, 'an anonymous visitor cannot read orders');
select throws_ok($$ select count(*) from public.customers $$, '42501', null, 'nor customers');
reset role;

-- ---------------------------------------------------------------------------
-- 3a. Customer auth throttle (R-38)
-- ---------------------------------------------------------------------------
create function pg_temp.h(p text) returns text language sql immutable as $$
  select encode(extensions.digest(p, 'sha256'), 'hex');
$$;
grant execute on function pg_temp.h(text) to anon, authenticated, service_role;
delete from private.customer_auth_attempts;
set local role authenticated;
select throws_ok($$ select api.customer_auth_begin('sign_in', pg_temp.h('a'), null) $$, '42501', null,
                 'a browser session cannot call the throttle');
reset role;
set local role anon;
select throws_ok($$ select api.customer_auth_begin('sign_in', pg_temp.h('a'), null) $$, '42501', null,
                 'nor can an anonymous one');
reset role;
set local role service_role;
select throws_ok($$ select api.customer_auth_begin('sign_in', 'not-a-hash', null) $$, 'P0001',
                 'MAKOLA_INVALID_INPUT: email_hash is a SHA-256 hex digest', 'only hashes are accepted');
select api.customer_auth_finish((api.customer_auth_begin('sign_in', pg_temp.h('ama'), pg_temp.h('ip1')) ->> 'attempt_id')::bigint, false)
from generate_series(1, 5);
select is(api.customer_auth_begin('sign_in', pg_temp.h('ama'), pg_temp.h('ip2')) ->> 'allowed', 'false',
          'five failed sign-ins lock that email for 15 minutes, from any address');
select is(api.customer_auth_begin('sign_in', pg_temp.h('kofi'), pg_temp.h('ip1')) ->> 'allowed', 'true',
          'another email from the same address still may');
reset role;
update private.customer_auth_attempts set created_at = created_at - interval '16 minutes';
set local role service_role;
select is(api.customer_auth_begin('sign_in', pg_temp.h('ama'), pg_temp.h('ip2')) ->> 'allowed', 'true',
          'after 15 minutes the email may try again');
reset role;
delete from private.customer_auth_attempts;
set local role service_role;
select api.customer_auth_finish((api.customer_auth_begin('sign_in', pg_temp.h('ama'), null) ->> 'attempt_id')::bigint, false)
from generate_series(1, 4);
select api.customer_auth_finish((api.customer_auth_begin('sign_in', pg_temp.h('ama'), null) ->> 'attempt_id')::bigint, true);
select api.customer_auth_finish((api.customer_auth_begin('sign_in', pg_temp.h('ama'), null) ->> 'attempt_id')::bigint, false);
select is(api.customer_auth_begin('sign_in', pg_temp.h('ama'), null) ->> 'allowed', 'true',
          'a successful sign-in clears that email''s earlier failures');
reset role;
delete from private.customer_auth_attempts;
set local role service_role;
select api.customer_auth_finish((api.customer_auth_begin('sign_in', pg_temp.h('user' || g), pg_temp.h('ip9')) ->> 'attempt_id')::bigint, false)
from generate_series(1, 20) g;
select is(api.customer_auth_begin('sign_in', pg_temp.h('fresh'), pg_temp.h('ip9')) ->> 'allowed', 'false',
          'twenty failures from one address stop it trying any email');
select is(api.customer_auth_begin('sign_in', pg_temp.h('fresh'), pg_temp.h('ip8')) ->> 'allowed', 'true',
          'other addresses are not affected');
select api.customer_auth_begin('sign_up', pg_temp.h('new'), pg_temp.h('ip' || g)) from generate_series(1, 3) g;
select is(api.customer_auth_begin('sign_up', pg_temp.h('new'), pg_temp.h('ip7')) ->> 'allowed', 'false',
          'three sign-ups for one email in an hour, then no more');
select api.customer_auth_begin('reset', pg_temp.h('r' || g), pg_temp.h('ip6')) from generate_series(1, 10) g;
select is(api.customer_auth_begin('reset', pg_temp.h('r11'), pg_temp.h('ip6')) ->> 'allowed', 'false',
          'ten reset emails from one address in an hour, then no more');
reset role;
select is((select count(*)::int from private.customer_auth_attempts where email_hash !~ '^[0-9a-f]{64}$'), 0,
          'nothing but hashes is stored');
select is((select schedule from cron.job where jobname = 'purge_customer_auth_attempts'), '31 3 * * *',
          'attempts are purged daily after a day');

-- ---------------------------------------------------------------------------
-- 3b. Health (Q-38)
-- ---------------------------------------------------------------------------
select pg_temp.as_anon();
set local role anon;
select is((select array_agg(k order by k) from jsonb_object_keys(api.health()) k), array['database', 'jobs'],
          'the health check says only database and jobs');
reset role;
insert into public.notification_outbox (kind, recipient, payload, dedupe_key, send_after, status)
values ('order_confirmation', 'late@test.invalid', '{}', 'c25-late-' || gen_random_uuid(), now() - interval '20 minutes', 'queued');
select is(api.health() ->> 'jobs', 'late', 'an email waiting 20 minutes past its time makes the jobs late');
delete from public.notification_outbox where recipient = 'late@test.invalid';

-- ---------------------------------------------------------------------------
-- 3c. Contact corrections (customers.manage)
-- ---------------------------------------------------------------------------
select pg_temp.add_staff('kmgr');
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');
select pg_temp.add_staff('kstaff');
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
select id as guest_id from public.customers where email_normalized = 'guest-c25@test.invalid' and auth_user_id is null \gset
select c.id as ama_id from public.customers c join t_users u on u.auth_id = c.auth_user_id where u.name = 'ama' \gset

select pg_temp.as_staff('kstaff');
set local role authenticated;
select throws_ok(format($$ select api.update_customer_contact(%L, 'X', null, null) $$, :'guest_id'), 'P0001', null,
                 'Kitchen staff cannot change a customer''s details');
reset role;
select pg_temp.as_staff('kmgr', 'aal1');
set local role authenticated;
select throws_ok(format($$ select api.update_customer_contact(%L, 'X', null, null) $$, :'guest_id'), 'P0001', null,
                 'a manager needs two-step verification');
reset role;
select pg_temp.as_staff('kmgr');
set local role authenticated;
select lives_ok(format($$ select api.update_customer_contact(%L, 'Ama Owusu', '+17135550199', 'ama.o@test.invalid') $$,
                       :'guest_id'), 'the manager corrects a guest''s name, phone and email');
select throws_ok(format($$ select api.update_customer_contact(%L, 'Ama', '713-555', null) $$, :'guest_id'), 'P0001',
                 'MAKOLA_INVALID_INPUT: the phone number is not valid', 'a phone number must be valid');
select throws_ok(format($$ select api.update_customer_contact(%L, 'Ama B', null, 'other@test.invalid') $$, :'ama_id'),
                 'P0001', 'MAKOLA_INVALID_INPUT: an account''s email is its sign-in address; the customer changes it',
                 'an account''s email is not changed by staff');
select lives_ok(format($$ select api.update_customer_contact(%L, 'Ama B', '+17135550111', 'ama-c25@test.invalid') $$,
                       :'ama_id'), 'but its name and phone are');
reset role;
select is((select (full_name, phone_e164, email::text)::text from public.customers where id = :'guest_id'),
          '("Ama Owusu",+17135550199,ama.o@test.invalid)', 'the guest''s details are saved');
select is((select after from public.audit_logs where entity_id = :'guest_id' and action = 'customer.contact_updated'),
          '{"fields": ["name", "phone", "email"]}'::jsonb, 'the audit names the fields, never the values');

-- ---------------------------------------------------------------------------
-- 3d. Auto-accept on Ordering
-- ---------------------------------------------------------------------------
select pg_temp.as_staff('kstaff');
set local role authenticated;
select throws_ok(format($$ select api.save_auto_accept(%L, true, true) $$, pg_temp.id('a0c1')), 'P0001', null,
                 'Kitchen staff cannot change auto-accept');
reset role;
select pg_temp.as_staff('kmgr');
set local role authenticated;
select lives_ok(format($$ select api.save_auto_accept(%L, true, false) $$, pg_temp.id('a0c1')),
                'the manager turns auto-accept on for online orders');
select is((select array[(s ->> 'auto_accept_online')::boolean, (s ->> 'auto_accept_pos')::boolean]
           from api.outlet_settings(pg_temp.id('a0c1')) s), array[true, false], 'Ordering shows it');
select lives_ok(format($$ select api.save_kitchen_settings(%L, null, null, 5, 12, 120, null, null, true, true, 10) $$,
                       pg_temp.id('a0c1')), 'Kitchen display settings save without auto-accept');
reset role;
select is((select array[auto_accept_online, auto_accept_pos] from public.division_locations where id = pg_temp.id('a0c1')),
          array[true, false], 'and leave it as it was');
select is((select count(*)::int from public.audit_logs where entity_id = pg_temp.id('a0c1') and action = 'outlet.auto_accept_saved'
                   and occurred_at >= now()),
          1, 'the change is audited');

-- ---------------------------------------------------------------------------
-- 3e. Only registered tills (R-46): a location setting
-- ---------------------------------------------------------------------------
update public.locations set require_registered_pos_terminal = true where id = pg_temp.id('1');
select pg_temp.as_staff('kmgr');
set local role authenticated;
select is((api.outlet_settings(pg_temp.id('a0c1')) ->> 'can_edit_location')::boolean, false,
          'a Kitchen-only manager sees the till switch read-only');
select throws_ok(format($$ select api.save_till_registration(%L, false) $$, pg_temp.id('1')), 'P0001', null,
                 'and cannot change it');
reset role;
select pg_temp.assign('kmgr', 'division_manager', 'store');
select pg_temp.as_staff('kmgr');
set local role authenticated;
select lives_ok(format($$ select api.save_till_registration(%L, false) $$, pg_temp.id('1')),
                'a manager of every division at the location can');
select is((api.outlet_settings(pg_temp.id('a0c1')) ->> 'require_registered_pos_terminal')::boolean, false, 'it is saved');
reset role;
select is((select after from public.audit_logs where entity_id = pg_temp.id('1') and action = 'location.till_registration_saved'
                   and occurred_at >= now()),
          '{"require_registered_pos_terminal": false}'::jsonb, 'and audited');

-- ---------------------------------------------------------------------------
-- 3f. Pairing by kind (R-50)
-- ---------------------------------------------------------------------------
create temp table t_dev (name text primary key, device_id uuid, code text);
grant all on t_dev to anon, authenticated;
-- Tills belong to the location: its manager adds them (devices.manage).
select pg_temp.add_staff('lmgr');
select pg_temp.assign('lmgr', 'location_manager', null);
select pg_temp.as_staff('lmgr');
set local role authenticated;
insert into t_dev select 'till', (r ->> 'device_id')::uuid, r ->> 'pairing_code'
from api.create_device('pos_terminal', pg_temp.id('1'), null, 'C25 till') r;
reset role;
select pg_temp.as_anon();
set local role anon;
select is(api.device_pair((select code from t_dev), '{}', 'kds_display') ->> 'error', 'wrong_kind',
          'a till code on the Kitchen display page is refused');
reset role;
select is((select (d.status::text, exists (select 1 from private.device_pairing_codes c where c.device_id = d.id))::text
           from public.devices d where d.id = (select device_id from t_dev)),
          '(pending_pairing,t)', 'and nothing changed: the till is still waiting for its code');
set local role anon;
select is(api.device_pair((select code from t_dev), '{}', 'pos_terminal') ->> 'kind', 'pos_terminal',
          'the same code then pairs the till');
reset role;

select * from finish();
rollback;
