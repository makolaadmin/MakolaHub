-- Owner decisions of 2026-12-26 (0160, ADR-145): only the platform admin sets up a shop server
-- (D-5); no counter payout while the card payment has an open chargeback (D-6); below manager,
-- the customer list is a search of 3 characters or more with no paging (D-9, I-2). D-8, the
-- online 3-day horizon, is in 81_online_pickup_slots.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

insert into public.locations (id, code, name, address_line1, city, region, postal_code, timezone, order_prefix)
values (pg_temp.id('83'), 't83', 'Test 83', '1 Test St', 'Houston', 'TX', '77001', 'America/Chicago', 'TH');
-- Grants reach a location through its outlets.
insert into public.division_locations (division_id, location_id)
select d.id, pg_temp.id('83') from public.divisions d where d.code = 'kitchen';

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't83-' || p_name || '@test.invalid', '{"account_type":"staff"}'::jsonb, now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't83-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
-- Signed in with the authenticator code just now.
create function pg_temp.as_user(p_name text) returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal2',
           'amr', jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)),
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.assign(p_name text, p_role text, p_division text, p_location uuid) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division), p_location
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
select pg_temp.add_user(n) from unnest(array['boss', 'lmgr', 'kstaff', 'kmgr']) n;
select pg_temp.assign('boss', 'platform_admin', null, null);
select pg_temp.assign('lmgr', 'location_manager', null, pg_temp.id('83'));
select pg_temp.assign('kstaff', 'division_staff', 'kitchen', pg_temp.id('1'));
select pg_temp.assign('kmgr', 'division_manager', 'kitchen', pg_temp.id('1'));

-- ── D-5: only the platform admin sets up a shop server ─────────────────────
create function pg_temp.new_site() returns jsonb language sql as $$
  select api.create_site(jsonb_build_object('location_id', pg_temp.id('83'), 'code', 'owner-t83'));
$$;
select pg_temp.as_user('lmgr');
select ok(pg_temp.id('83') = any (private.my_locations('devices.manage')), 'the location manager manages devices here');
select throws_ok($$ select pg_temp.new_site() $$, 'P0001', 'MAKOLA_FORBIDDEN: only the admin sets up a shop server',
                 'but does not set up a shop server');
select pg_temp.as_user('boss');
select ok((pg_temp.new_site() ->> 'site_id') is not null, 'the platform admin sets one up');

-- ── D-6: no counter payout while the payment is disputed ───────────────────
set local session_replication_role = replica;
insert into public.orders (id, order_ref, location_id, business_date, daily_number, display_number, public_token_hash,
                           channel, origin_app, status, payment_status, subtotal_cents, total_cents, placed_at)
values (pg_temp.id('8301'), 'TH-000000-1', pg_temp.id('83'), current_date, 8301, '8301',
        extensions.gen_random_bytes(32), 'online', 'kitchen', 'completed', 'paid', 5000, 5000, now() - interval '2 days');
insert into public.payments (id, order_id, method, status, amount_cents, provider, provider_reference, expires_at,
                             succeeded_at)
values (pg_temp.id('8302'), pg_temp.id('8301'), 'card_online', 'succeeded', 5000, 'stripe', 'pi_t83', now(),
        now() - interval '2 days');
insert into public.refunds (id, payment_id, order_id, kind, status, amount_cents, reason, failure_message, sent_at)
values (pg_temp.id('8303'), pg_temp.id('8302'), pg_temp.id('8301'), 'order_change', 'failed', 1200,
        'Item out of stock', 'Card closed', now());
insert into public.payment_disputes (id, payment_id, order_id, provider_reference, amount_cents, currency, reason,
                                     status, status_at, opened_at)
values (pg_temp.id('8304'), pg_temp.id('8302'), pg_temp.id('8301'), 'dp_t83', 5000, 'usd', 'fraudulent',
        'needs_response', now(), now());
set local session_replication_role = origin;

create function pg_temp.settle() returns jsonb language sql as $$
  select api.settle_refund(jsonb_build_object('id', pg_temp.id('8303'), 'method', 'cash'));
$$;
select throws_ok($$ select pg_temp.settle() $$, 'P0001',
                 'MAKOLA_TRANSITION_NOT_ALLOWED: this payment has an open chargeback; wait for it to close',
                 'a refund Stripe refused is not given back at the counter while the payment is disputed');
select is((select status::text from public.refunds where id = pg_temp.id('8303')), 'failed', 'the refund is left as it was');
update public.payment_disputes set status = 'won' where id = pg_temp.id('8304');
select lives_ok($$ select pg_temp.settle() $$, 'once the dispute is closed, it is given back');

-- ── D-9: below manager, a search only ──────────────────────────────────────
insert into public.customers (full_name, created_via)
select 'Narrowcheck ' || lpad(n::text, 2, '0'), 'pos' from generate_series(1, 51) n;
create function pg_temp.ids(p jsonb) returns text[] language sql immutable as $$
  select array_agg(e ->> 'id' order by e ->> 'id') from jsonb_array_elements(p -> 'customers') e;
$$;

select pg_temp.as_user('kstaff');
select is(api.staff_customers(null),
          jsonb_build_object('customers', '[]'::jsonb, 'total', 0, 'more', false, 'can_manage', false,
                             'search_only', true, 'narrow', false),
          'Kitchen staff get no list without a search');
select is(api.staff_customers('Na') -> 'customers', '[]'::jsonb, 'nor with two letters');
select is(api.staff_customers('%%_') -> 'customers', '[]'::jsonb, 'and wildcards do not count as letters');
select is(jsonb_array_length(api.staff_customers('Narrowcheck') -> 'customers'), 50, 'three letters or more: the first 50');
select is(api.staff_customers('Narrowcheck') - 'customers',
          jsonb_build_object('total', 50, 'more', false, 'can_manage', false, 'search_only', true, 'narrow', true),
          'with no next page, and a note that more match');
select is(pg_temp.ids(api.staff_customers('Narrowcheck', false, 50)), pg_temp.ids(api.staff_customers('Narrowcheck')),
          'asking for the next page gives the first again');
select is(api.staff_customers('Narrowcheck 07') - 'customers',
          jsonb_build_object('total', 1, 'more', false, 'can_manage', false, 'search_only', true, 'narrow', false),
          'a narrower search finds the one');

select pg_temp.as_user('kmgr');
select ok((api.staff_customers(null) ->> 'total')::int >= 51, 'the Kitchen manager still sees the whole list');
select is(api.staff_customers('Narrowcheck') - 'customers',
          jsonb_build_object('total', 51, 'more', true, 'can_manage', true, 'search_only', false, 'narrow', false),
          'with pages');
select is(jsonb_array_length(api.staff_customers('Narrowcheck', false, 50) -> 'customers'), 1, 'the second page has the last one');
select is(jsonb_array_length(api.staff_customers('Na') -> 'customers'), 50, 'and short searches as before');

select * from finish();
rollback;
