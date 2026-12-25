-- The Dashboard's and the bell's order figures (0138, ADR-132): counted in the database with
-- the rules the Orders page uses and no row limit. Each part by its state; a mixed order counted
-- once among today's; late by pickup time or prep time from acceptance; cancelled and finished
-- parts left out; an order paid online only once its payment is confirmed; only the outlets the
-- caller may see orders at; more than division_orders' 200 parts counted in full.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- A location of its own, so the dev database's orders are not counted.
insert into public.locations (id, code, name, address_line1, city, region, postal_code, timezone, order_prefix)
values (pg_temp.id('72'), 'test-counts', 'Counts site', '1 Test St', 'Houston', 'TX', '77001', 'America/Chicago', 'MKC');
insert into public.division_locations (id, division_id, location_id, online_ordering_enabled, pos_enabled)
select pg_temp.id(v.k), d.id, pg_temp.id('72'), true, true
from (values ('a072a', 'kitchen'), ('a072b', 'store')) v(k, code) join public.divisions d on d.code = v.code;

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't72-' || p_name || '@test.invalid', '{"account_type":"staff"}'::jsonb, now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't72-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.assign(p_name text, p_role text, p_division text) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id('72')
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
create function pg_temp.as_user(p_name text) returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal2',
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
select pg_temp.add_user(n) from unnest(array['boss', 'kstaff', 'nobody']) n;
select pg_temp.assign('boss', 'division_manager', 'kitchen');
select pg_temp.assign('boss', 'division_manager', 'store');
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');

-- Orders and their parts, written straight in (as postgres, rolled back at the end).
create sequence pg_temp.daily;
create function pg_temp.add_order(p_key text, p_channel text, p_placed timestamptz,
                                  p_pay_online boolean default false, p_paid boolean default false)
returns void language sql as $$
  insert into public.orders (id, order_ref, location_id, business_date, daily_number, display_number,
                             public_token_hash, channel, origin_app, assisted_by_staff_id, status,
                             subtotal_cents, total_cents, placed_at, pay_online, paid_online_at)
  select pg_temp.id(p_key), 'MKC-260101-' || n, pg_temp.id('72'), '2026-01-01', n, n::text,
         extensions.digest('t72-' || p_key, 'sha256'), p_channel::public.order_channel,
         case when p_channel = 'online' then 'kitchen' else 'pos' end::public.origin_app,
         case when p_channel = 'online' then null else (select staff_id from t_users where name = 'boss') end,
         'placed', 1000, 1000, p_placed, p_pay_online, case when p_paid then p_placed end
  from (select nextval('pg_temp.daily') n) s;
$$;
create function pg_temp.add_part(p_key text, p_order text, p_outlet text, p_status text,
                                 p_scheduled timestamptz default null, p_accepted timestamptz default null,
                                 p_prep integer default null, p_unknown timestamptz default null)
returns void language sql as $$
  insert into public.fulfillment_groups (id, order_id, division_location_id, division_id, label, method, status,
                                         release_at, subtotal_cents, total_cents, scheduled_for, accepted_at,
                                         prep_estimate_minutes, unknown_at, completed_at, cancelled_at)
  select pg_temp.id(p_key), pg_temp.id(p_order), dl.id, dl.division_id, 'C' || p_key, 'pickup',
         p_status::public.fulfillment_status, now() - interval '2 days', 1000, 1000, p_scheduled, p_accepted,
         p_prep, p_unknown, case when p_status = 'completed' then now() end,
         case when p_status = 'cancelled' then now() end
  from public.division_locations dl where dl.id = pg_temp.id(p_outlet);
$$;

-- 1: online, today, mixed: the Kitchen part is for later, the Store part is late (placed 30 min ago, 10 min prep).
select pg_temp.add_order('72001', 'online', now() - interval '30 minutes');
select pg_temp.add_part('72101', '72001', 'a072a', 'pending', now() + interval '1 hour');
select pg_temp.add_part('72102', '72001', 'a072b', 'pending', null, null, 10);
-- 2: till, today, accepted 5 minutes ago with 20 minutes' prep: not late.
select pg_temp.add_order('72002', 'pos', now() - interval '10 minutes');
select pg_temp.add_part('72103', '72002', 'a072a', 'accepted', null, now() - interval '5 minutes', 20);
-- 3: till, today, preparing, its pickup time 10 minutes ago: late.
select pg_temp.add_order('72003', 'pos', now() - interval '40 minutes');
select pg_temp.add_part('72104', '72003', 'a072a', 'preparing', now() - interval '10 minutes', now() - interval '35 minutes');
-- 4: online, today, ready, nobody marked it collected.
select pg_temp.add_order('72004', 'online', now() - interval '2 hours');
select pg_temp.add_part('72105', '72004', 'a072a', 'ready', null, now() - interval '2 hours', 10, now() - interval '5 minutes');
-- 5: by phone, today, ready.
select pg_temp.add_order('72005', 'phone', now() - interval '20 minutes');
select pg_temp.add_part('72106', '72005', 'a072a', 'ready', null, now() - interval '15 minutes', 10);
-- 6: online, yesterday, still accepted: late, but not today's.
select pg_temp.add_order('72006', 'online', now() - interval '26 hours');
select pg_temp.add_part('72107', '72006', 'a072a', 'accepted', null, now() - interval '26 hours', 15);
-- 7: today, cancelled; 8: yesterday, completed; 9: paid online, payment not confirmed. None counted.
select pg_temp.add_order('72007', 'online', now() - interval '25 minutes');
select pg_temp.add_part('72108', '72007', 'a072a', 'cancelled', null, null, 10);
select pg_temp.add_order('72008', 'online', now() - interval '26 hours');
select pg_temp.add_part('72109', '72008', 'a072a', 'completed', null, now() - interval '26 hours', 10);
select pg_temp.add_order('72009', 'online', now() - interval '15 minutes', true, false);
select pg_temp.add_part('72110', '72009', 'a072a', 'pending', null, null, 10);
-- 10: paid online and confirmed: counted.
select pg_temp.add_order('72010', 'online', now() - interval '5 minutes', true, true);
select pg_temp.add_part('72111', '72010', 'a072a', 'pending', now() + interval '2 hours');

create temp table t_since as select now() - interval '3 hours' as since;

create function pg_temp.counts() returns jsonb language sql as $$
  select api.division_order_counts(jsonb_build_object('since', (select since from t_since)));
$$;

grant select on t_users, t_since to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

-- ── The figures ────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.as_user('boss');
select is(pg_temp.counts(),
          '{"today": 6, "online": 3, "counter": 3, "fresh": 3, "in_progress": 3, "ready": 2, "unknown": 1, "late": 3}'::jsonb,
          'each part by its state; a mixed order once; cancelled, finished and unconfirmed online orders left out');
select is((pg_temp.counts() ->> 'late')::integer, 3,
          'late: a pickup time passed, or the prep time from placing or accepting; not a part for later');

select pg_temp.as_user('kstaff');
select is(pg_temp.counts() ->> 'fresh', '2', 'Kitchen staff: only the Kitchen''s parts waiting');
select is(pg_temp.counts() ->> 'late', '2', 'Kitchen staff: the Store''s late part is not theirs');
select is(pg_temp.counts() ->> 'today', '6', 'Kitchen staff: the mixed order is today''s for them too, by its Kitchen part');

select pg_temp.as_user('nobody');
select is(pg_temp.counts(),
          '{"today": 0, "online": 0, "counter": 0, "fresh": 0, "in_progress": 0, "ready": 0, "unknown": 0, "late": 0}'::jsonb,
          'someone who may not see orders anywhere counts nothing');

select pg_temp.as_user('boss');
select is(api.division_order_counts(jsonb_build_object('since', now() + interval '1 minute')) ->> 'today', '0',
          'today follows since: nothing placed after it');
select is(api.division_order_counts(jsonb_build_object('since', now() + interval '1 minute')) ->> 'fresh', '3',
          'open parts are counted whenever they were placed');
select is(api.division_order_counts() ->> 'today', '6', 'without since, the last 24 hours');
select throws_ok($$ select api.division_order_counts('{"stock": 5}') $$, 'P0001', null, 'an unknown key is refused');

-- ── No row limit ───────────────────────────────────────────────────────────────────────────
reset role;
select pg_temp.add_order('72' || lpad(n::text, 3, '9'), 'online', now() - interval '26 hours') from generate_series(100, 309) n;
select pg_temp.add_part('73' || lpad(n::text, 4, '0'), '72' || lpad(n::text, 3, '9'), 'a072a', 'pending', now() + interval '26 hours')
from generate_series(100, 309) n;
set local role authenticated;
select pg_temp.as_user('boss');
select is(jsonb_array_length(api.division_orders(jsonb_build_object('limit', 200))), 200,
          'division_orders stops at 200 parts');
select is(pg_temp.counts() ->> 'fresh', '213', 'the counts do not: 210 more waiting, all counted');
select is(pg_temp.counts() ->> 'late', '3', 'parts for later are not late');
select is(pg_temp.counts() ->> 'today', '6', 'yesterday''s orders are not today''s');

-- ── Grants and shape ───────────────────────────────────────────────────────────────────────
reset role;
select ok(not has_function_privilege('anon', 'api.division_order_counts(jsonb)', 'execute'), 'anon cannot call it');
select ok(has_function_privilege('authenticated', 'api.division_order_counts(jsonb)', 'execute'), 'staff can');
select ok(not has_function_privilege('public', 'api.division_order_counts(jsonb)', 'execute'), 'public cannot');
select is((select prosecdef from pg_proc where oid = 'api.division_order_counts(jsonb)'::regprocedure), true,
          'security definer');
select is((select proconfig from pg_proc where oid = 'api.division_order_counts(jsonb)'::regprocedure),
          array['search_path=""'], 'with an empty search path');
select is((select provolatile from pg_proc where oid = 'api.division_order_counts(jsonb)'::regprocedure), 's',
          'stable: it only reads');
select is((select provolatile from pg_proc where oid = 'api.asset_check(uuid)'::regprocedure), 'v',
          'api.asset_check is volatile like the helper it reads through (0139)');
select ok(obj_description('api.division_order_counts(jsonb)'::regprocedure) is not null, 'it says what it is for');

select * from finish();
rollback;
