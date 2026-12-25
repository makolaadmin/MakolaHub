-- Customers in Admin (0042; roadmap M3.2; FR-M-10, FR-C-43; ADR-072): who sees and
-- changes customers, guest orders joining the account that confirms their email,
-- staff notes, and a block that stops online orders but not the till.
begin;
create extension if not exists pgtap with schema extensions;
select plan(60);

-- Guests order through the server's key since 0137 (ADR-130): this stands in for the server.
create function pg_temp.guest_order(p jsonb, p_client_hash text default null) returns jsonb
language sql security definer as $guest$ select api.place_guest_order(p, p_client_hash) $guest$;
grant execute on function pg_temp.guest_order(jsonb, text) to anon, authenticated;

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- The Kitchen (a0c1) takes online and till orders around the clock, so the run passes at any hour.
delete from public.division_location_special_hours where division_location_id = pg_temp.id('a0c1');
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '00:00', '24:00' from generate_series(0, 6) d;
update public.division_locations
set online_ordering_enabled = true, pos_enabled = true, pickup_enabled = true, allow_guest_checkout = true,
    ordering_paused_until = null, last_order_cutoff_minutes = 0
where id = pg_temp.id('a0c1');
update public.locations set require_registered_pos_terminal = false where id = pg_temp.id('1');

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
  values (v_auth, 'c18-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, p_app from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
-- A customer account; confirmed now or later (FR-C-43 links on confirmation).
create function pg_temp.add_customer(p_name text, p_confirmed boolean) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_name || '-c18@test.invalid', '{}', jsonb_build_object('full_name', initcap(p_name)),
          case when p_confirmed then now() end, now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into t_users values (p_name, v_auth, null, v_session);
end $$;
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
create function pg_temp.as_customer(p_name text) returns void language sql as $$
  select set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal1')::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.as_anon() returns void language sql as $$
  select set_config('request.headers', '{}', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
$$;
-- An online Kitchen pickup order of one water: as a guest with this email, or (null)
-- as the signed-in customer.
-- Runs as the test owner, so the role check does not refuse the branch it does not take; who
-- orders still comes from the claims.
create function pg_temp.water(p_email text) returns jsonb language sql volatile security definer as $$
  select case when p_email is not null then pg_temp.guest_order(x.p) else api.place_order(x.p) end
  from (select jsonb_strip_nulls(jsonb_build_object(
    'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'),
    'customer', case when p_email is not null then jsonb_build_object('name', 'A Guest', 'email', p_email) end,
    'idempotency_key', gen_random_uuid(),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup',
                                                   'scheduled_for', (select min((x #>> '{}')::timestamptz)
                                                     from jsonb_array_elements(api.pickup_times('kitchen') -> 'slots') x))),
    'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0016'),
                                                  'variant_id', pg_temp.id('c0151'), 'quantity', 1)))) as p) x;
$$;
-- A till sale of the same water for a customer (no terminal needed at this location).
create function pg_temp.till(p_customer uuid) returns jsonb language sql volatile as $$
  select api.place_order(jsonb_build_object(
    'channel', 'pos', 'origin_app', 'pos', 'location_id', pg_temp.id('1'), 'idempotency_key', gen_random_uuid(),
    'customer', jsonb_build_object('id', p_customer),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup')),
    'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0016'),
                                                  'variant_id', pg_temp.id('c0151'), 'quantity', 1))));
$$;
-- Customer rows by email, read as the test owner.
create function pg_temp.cust(p_email text) returns public.customers language sql security definer as $$
  select * from public.customers where email_normalized = p_email and auth_user_id is not null;
$$;
create function pg_temp.guests(p_email text) returns setof public.customers language sql security definer as $$
  select * from public.customers where email_normalized = p_email and auth_user_id is null order by created_at, id;
$$;
create function pg_temp.audits(p_action text) returns integer language sql security definer as $$
  select count(*)::int from public.audit_logs where action = p_action and occurred_at >= now();
$$;

select pg_temp.add_staff('kmgr');
select pg_temp.add_staff('kstaff');
select pg_temp.add_staff('sstaff');
select pg_temp.add_staff('kcash', 'pos');
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
select pg_temp.assign('sstaff', 'division_staff', 'store');
select pg_temp.assign('kcash', 'cashier', 'kitchen');
create temp table t_ids (name text primary key, id uuid);
grant select on t_users to anon, authenticated;
grant all on t_ids to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ── Guest orders join the account that confirms the email (FR-C-43) ──────────
select pg_temp.as_anon();
set local role anon;
insert into t_ids select 'yaw_guest_order', (pg_temp.water('Yaw-c18@test.invalid') ->> 'order_id')::uuid;
reset role;
select pg_temp.add_customer('yaw', false);
select is((select count(*)::int from pg_temp.guests('yaw-c18@test.invalid') where merged_into_id is null), 1,
          'an unconfirmed account does not take the guest order');
select pg_temp.as_customer('yaw');
set local role authenticated;
select is(api.my_orders(), '[]'::jsonb, 'and its owner does not see it');
reset role;
update auth.users set email_confirmed_at = now() where id = (select auth_id from t_users where name = 'yaw');
select is((select merged_into_id from pg_temp.guests('yaw-c18@test.invalid') limit 1),
          (pg_temp.cust('yaw-c18@test.invalid')).id, 'confirming the email joins the guest record to the account');
select is(pg_temp.audits('customer.guest_history_linked'), 1, 'the link is audited');
select pg_temp.as_customer('yaw');
set local role authenticated;
select is(jsonb_array_length(api.my_orders()), 1, 'the customer sees the guest order in My orders');
select ok(api.my_order((select order_ref from public.orders where id = (select id from t_ids where name = 'yaw_guest_order')))
          is not null, 'and opens it');
select is((select count(*)::int from public.orders where id = (select id from t_ids where name = 'yaw_guest_order')), 1,
          'row security lets the customer read it');
reset role;
select pg_temp.as_anon();
set local role anon;
select lives_ok($$ select pg_temp.water('yaw-c18@test.invalid') $$, 'a later guest order with that email is placed');
reset role;
select is((select count(*)::int from pg_temp.guests('yaw-c18@test.invalid')
           where merged_into_id = (pg_temp.cust('yaw-c18@test.invalid')).id), 2,
          'and joins the confirmed account at once');
select pg_temp.as_customer('yaw');
set local role authenticated;
select is(jsonb_array_length(api.my_orders()), 2, 'so My orders lists both');
reset role;

-- A staff email never links: staff accounts have no customer row.
select is((select count(*)::int from public.customers c join auth.users u on u.id = c.auth_user_id
           where u.raw_app_meta_data ->> 'account_type' = 'staff'), 0, 'staff accounts are never customers');

-- ── Who sees customers ──────────────────────────────────────────────────────
select pg_temp.as_anon();
set local role anon;
select throws_ok($$ select api.staff_customers() $$, '42501', null, 'anonymous callers cannot list customers');
reset role;
select pg_temp.as_customer('yaw');
set local role authenticated;
select throws_ok($$ select api.staff_customers() $$, 'P0001', 'MAKOLA_FORBIDDEN: customers need customers.view',
                 'customers cannot list customers');
select throws_ok(format($$ select api.staff_customer(%L) $$, (pg_temp.cust('yaw-c18@test.invalid')).id), 'P0001',
                 'MAKOLA_FORBIDDEN: customers need customers.view', 'or open one');
reset role;
select pg_temp.as_staff('kstaff');
set local role authenticated;
select is(api.staff_customers('yaw-c18') -> 'customers' -> 0 ->> 'id', (pg_temp.cust('yaw-c18@test.invalid')).id::text,
          'Kitchen staff find the customer by email');
select is(jsonb_array_length(api.staff_customers('yaw-c18') -> 'customers'), 1,
          'the joined guest records are not listed separately');
select is((api.staff_customers('yaw-c18') -> 'customers' -> 0 ->> 'orders')::int, 2,
          'the list counts the account''s orders, guest orders included');
select is(api.staff_customers('Yaw') -> 'can_manage', 'false'::jsonb, 'Kitchen staff only look');
select is(api.staff_customer((select id from pg_temp.guests('yaw-c18@test.invalid') limit 1)),
          jsonb_build_object('merged_into', (pg_temp.cust('yaw-c18@test.invalid')).id),
          'opening a joined guest record points to the account');
select is((api.staff_customer((pg_temp.cust('yaw-c18@test.invalid')).id) ->> 'guest_records')::int, 2,
          'the customer shows two joined guest records');
select is(jsonb_array_length(api.staff_customer((pg_temp.cust('yaw-c18@test.invalid')).id) -> 'orders'), 2,
          'and their Kitchen orders');
select is((api.staff_customer((pg_temp.cust('yaw-c18@test.invalid')).id) -> 'stats' ->> 'orders')::int, 2,
          'with a count');
select throws_ok(format($$ select api.staff_customers(%L) $$, repeat('x', 81)), 'P0001',
                 'MAKOLA_INVALID_INPUT: the search is too long', 'a long search is refused');
select throws_ok(format($$ select api.staff_customer(%L) $$, gen_random_uuid()), 'P0001',
                 'MAKOLA_NOT_FOUND: no such customer', 'an unknown customer is not found');
reset role;
select pg_temp.as_staff('sstaff');
set local role authenticated;
select is(api.staff_customers('yaw-c18') -> 'customers' -> 0 ->> 'id', (pg_temp.cust('yaw-c18@test.invalid')).id::text,
          'Store staff see every customer too (owner decision)');
select is(api.staff_customer((pg_temp.cust('yaw-c18@test.invalid')).id) -> 'orders', '[]'::jsonb,
          'but not the Kitchen''s orders (ADR-036)');
select is((api.staff_customers('yaw-c18') -> 'customers' -> 0 ->> 'orders')::int, 0, 'nor count them');
reset role;

-- ── Notes ───────────────────────────────────────────────────────────────────
select pg_temp.as_staff('kstaff');
set local role authenticated;
select throws_ok(format($$ select api.add_customer_note(%L, 'Allergic to peanuts') $$,
                        (pg_temp.cust('yaw-c18@test.invalid')).id), 'P0001',
                 'MAKOLA_FORBIDDEN: changing customers needs customers.manage and two-step verification',
                 'Kitchen staff cannot write notes');
reset role;
select pg_temp.as_staff('kmgr', 'aal1');
set local role authenticated;
select throws_ok(format($$ select api.add_customer_note(%L, 'Allergic to peanuts') $$,
                        (pg_temp.cust('yaw-c18@test.invalid')).id), 'P0001', null,
                 'the Kitchen manager needs two-step verification');
reset role;
select pg_temp.as_staff('kmgr', 'aal2');
set local role authenticated;
select is(api.staff_customers('yaw-c18') -> 'can_manage', 'true'::jsonb, 'the verified Kitchen manager manages customers');
select throws_ok(format($$ select api.add_customer_note(%L, '   ') $$, (pg_temp.cust('yaw-c18@test.invalid')).id),
                 'P0001', 'MAKOLA_INVALID_INPUT: a note has 1 to 500 characters', 'an empty note is refused');
select throws_ok(format($$ select api.add_customer_note(%L, %L) $$, (pg_temp.cust('yaw-c18@test.invalid')).id,
                        repeat('x', 501)), 'P0001', 'MAKOLA_INVALID_INPUT: a note has 1 to 500 characters',
                 'so is a long one');
insert into t_ids select 'note', api.add_customer_note((pg_temp.cust('yaw-c18@test.invalid')).id, '  Allergic to peanuts ');
select is(api.staff_customer((pg_temp.cust('yaw-c18@test.invalid')).id) -> 'notes' -> 0 ->> 'body', 'Allergic to peanuts',
          'the manager adds a note (trimmed)');
select is(api.staff_customer((pg_temp.cust('yaw-c18@test.invalid')).id) -> 'notes' -> 0 ->> 'author', 'Kmgr',
          'signed with their name');
select throws_ok(format($$ select api.add_customer_note(%L, 'x') $$,
                        (select id from pg_temp.guests('yaw-c18@test.invalid') limit 1)), 'P0001',
                 'MAKOLA_INVALID_INPUT: this guest record belongs to an account now',
                 'notes go on the account, not a joined guest record');
reset role;
select pg_temp.as_staff('sstaff');
set local role authenticated;
select is(api.staff_customer((pg_temp.cust('yaw-c18@test.invalid')).id) -> 'notes' -> 0 -> 'mine', 'false'::jsonb,
          'Store staff read the Kitchen''s note (notes are shared)');
reset role;
select pg_temp.as_customer('yaw');
set local role authenticated;
select throws_ok($$ select count(*) from public.customer_notes $$, '42501', null, 'the customer never reads notes');
reset role;
select pg_temp.as_staff('kmgr', 'aal2');
set local role authenticated;
select lives_ok(format($$ select api.delete_customer_note(%L) $$, (select id from t_ids where name = 'note')),
                'the manager removes a note');
select is(api.staff_customer((pg_temp.cust('yaw-c18@test.invalid')).id) -> 'notes', '[]'::jsonb, 'and it is gone');
reset role;
select is(pg_temp.audits('customer.note_added') + pg_temp.audits('customer.note_deleted'), 2,
          'adding and removing notes are audited');

-- ── Blocking stops online orders, not the till ──────────────────────────────
select pg_temp.as_staff('kstaff');
set local role authenticated;
select throws_ok(format($$ select api.block_customer(%L, 'No-shows') $$, (pg_temp.cust('yaw-c18@test.invalid')).id),
                 'P0001', null, 'Kitchen staff cannot block');
reset role;
select pg_temp.as_staff('kmgr', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.block_customer(%L, ' ') $$, (pg_temp.cust('yaw-c18@test.invalid')).id),
                 'P0001', 'MAKOLA_INVALID_INPUT: give a reason of up to 300 characters', 'a block needs a reason');
select lives_ok(format($$ select api.block_customer(%L, 'Three orders not collected') $$,
                       (pg_temp.cust('yaw-c18@test.invalid')).id), 'the manager blocks the customer');
select is(api.staff_customer((pg_temp.cust('yaw-c18@test.invalid')).id) ->> 'blocked_by', 'Kmgr',
          'the customer page says who blocked');
select is(api.staff_customers(null, true) -> 'customers' -> 0 ->> 'id', (pg_temp.cust('yaw-c18@test.invalid')).id::text,
          'the Blocked filter lists them');
reset role;
select pg_temp.as_customer('yaw');
set local role authenticated;
select throws_ok($$ select pg_temp.water(null) $$, 'P0001', 'MAKOLA_FORBIDDEN: this customer cannot place orders online',
                 'the blocked customer cannot order online');
reset role;
select pg_temp.as_anon();
set local role anon;
select throws_ok($$ select pg_temp.water(' YAW-c18@test.invalid ') $$, 'P0001',
                 'MAKOLA_FORBIDDEN: this customer cannot place orders online', 'nor as a guest with the same email');
reset role;
select pg_temp.as_staff('kcash');
set local role authenticated;
select lives_ok(format($$ select pg_temp.till(%L) $$, (pg_temp.cust('yaw-c18@test.invalid')).id),
                'the till still serves them (owner decision: online only)');
reset role;
select pg_temp.as_staff('kmgr', 'aal2');
set local role authenticated;
select lives_ok(format($$ select api.unblock_customer(%L) $$, (pg_temp.cust('yaw-c18@test.invalid')).id),
                'the manager lifts the block');
reset role;
select pg_temp.as_customer('yaw');
set local role authenticated;
select lives_ok($$ select pg_temp.water(null) $$, 'and the customer orders online again');
reset role;
select is(pg_temp.audits('customer.blocked') + pg_temp.audits('customer.unblocked'), 2, 'blocks are audited');

-- A blocked guest stays blocked after signing up.
select pg_temp.as_anon();
set local role anon;
select lives_ok($$ select pg_temp.water('kofi-c18@test.invalid') $$, 'a guest orders');
reset role;
select pg_temp.as_staff('kmgr', 'aal2');
set local role authenticated;
select lives_ok(format($$ select api.block_customer(%L, 'Fake orders') $$,
                       (select id from pg_temp.guests('kofi-c18@test.invalid') limit 1)), 'the manager blocks the guest');
reset role;
select pg_temp.as_anon();
set local role anon;
select throws_ok($$ select pg_temp.water('kofi-c18@test.invalid') $$, 'P0001', null,
                 'the blocked guest cannot order again');
reset role;
select pg_temp.add_customer('kofi', true);
select is((pg_temp.cust('kofi-c18@test.invalid')).blocked_reason, 'Fake orders',
          'signing up carries the block to the new account');
select pg_temp.as_customer('kofi');
set local role authenticated;
select throws_ok($$ select pg_temp.water(null) $$, 'P0001', 'MAKOLA_FORBIDDEN: this customer cannot place orders online',
                 'so the account cannot order online either');
reset role;
select pg_temp.as_staff('kmgr', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.block_customer(%L, 'x') $$, gen_random_uuid()), 'P0001',
                 'MAKOLA_NOT_FOUND: no such customer', 'blocking an unknown customer is refused');
select throws_ok(format($$ select api.block_customer(%L, %L) $$, (pg_temp.cust('kofi-c18@test.invalid')).id,
                        repeat('x', 301)), 'P0001', 'MAKOLA_INVALID_INPUT: give a reason of up to 300 characters',
                 'a reason has at most 300 characters');
reset role;

-- The tables stay closed to direct writes.
select pg_temp.as_staff('kmgr', 'aal2');
set local role authenticated;
select throws_ok(format($$ update public.customers set blocked_at = null, blocked_reason = null where id = %L $$,
                        (pg_temp.cust('kofi-c18@test.invalid')).id), '42501', null,
                 'staff cannot unblock by writing the table');
select throws_ok($$ insert into public.customer_notes (customer_id, body, author_staff_id)
                    values (gen_random_uuid(), 'x', gen_random_uuid()) $$, '42501', null,
                 'nor write notes directly');
reset role;

select * from finish();
rollback;
