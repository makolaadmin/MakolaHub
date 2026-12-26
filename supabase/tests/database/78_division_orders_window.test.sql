-- Admin → Orders for a past day (0155; ADR-139; audit MAK-005): with more than a
-- page of parts after a day, that day's parts still come back, all of them; pages
-- neither overlap nor skip; an open part placed after the window is not in it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
values (pg_temp.id('78a'), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        't78-boss@test.invalid', '{"account_type":"staff"}', now(), now());
insert into auth.sessions (id, user_id, created_at, updated_at) values (pg_temp.id('78b'), pg_temp.id('78a'), now(), now());
with s as (insert into public.staff_members (auth_user_id, username, display_name, status)
           values (pg_temp.id('78a'), 't78-boss', 'Boss', 'active') returning id)
insert into t_users select 'boss', pg_temp.id('78a'), s.id, pg_temp.id('78b') from s;
with f as (insert into private.staff_session_families (staff_member_id, started_at)
           select staff_id, now() from t_users returning id)
insert into private.staff_sessions (session_id, family_id, app) select pg_temp.id('78b'), f.id, 'admin' from f;
insert into public.staff_role_assignments (staff_member_id, role_id)
select u.staff_id, r.id from t_users u, public.roles r where r.key = 'platform_admin';
create function pg_temp.as_boss() returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal2',
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u;
$$;

-- A shop of its own: day D is 2026-11-02 there. Five parts that day, then 250
-- finished parts and 2 open ones over the following days.
insert into public.locations (id, code, name, address_line1, city, region, postal_code, timezone, order_prefix)
values (pg_temp.id('78'), 't78', 'Test 78', '1 Test St', 'Houston', 'TX', '77001', 'America/Chicago', 'TW');
insert into public.division_locations (id, division_id, location_id) values (pg_temp.id('78c'), pg_temp.id('d1'), pg_temp.id('78'));
create function pg_temp.day_start(p_offset integer) returns timestamptz language sql immutable as $$
  select ('2026-11-02'::date + p_offset)::timestamp at time zone 'America/Chicago';
$$;
set local session_replication_role = replica;
create temp table t_parts as
select n, case when n <= 5 then pg_temp.day_start(0) + make_interval(hours => 10, mins => n)
               else pg_temp.day_start(1 + (n - 6) / 50) + make_interval(hours => 9, mins => (n - 6) % 50) end as placed_at,
       case when n > 255 then 'pending' else 'completed' end::public.fulfillment_status as status
from generate_series(1, 257) n;
insert into public.orders (id, order_ref, location_id, business_date, daily_number, display_number, public_token_hash,
                           channel, origin_app, status, payment_status, subtotal_cents, total_cents, placed_at,
                           assisted_by_staff_id)
select pg_temp.id('7800' || n), 'TW-000000-' || n, pg_temp.id('78'), (placed_at at time zone 'America/Chicago')::date,
       n, n::text, extensions.gen_random_bytes(32), 'pos', 'pos',
       case when status = 'pending' then 'placed' else 'completed' end::public.order_status, 'paid', 100, 100, placed_at,
       (select staff_id from t_users)
from t_parts;
insert into public.fulfillment_groups (id, order_id, division_location_id, division_id, label, method, status,
                                       release_at, subtotal_cents, total_cents)
select pg_temp.id('7810' || n), pg_temp.id('7800' || n), pg_temp.id('78c'), pg_temp.id('d1'), n || '-K', 'pickup', status,
       placed_at, 100, 100
from t_parts;
set local session_replication_role = origin;

create function pg_temp.orders(p jsonb) returns jsonb language sql stable as $$
  select api.division_orders(jsonb_build_object('division_location_id', pg_temp.id('78c')) || p);
$$;

grant execute on all functions in schema pg_temp to authenticated;
select pg_temp.as_boss();
set local role authenticated;
create temp table t_day as select pg_temp.orders(jsonb_build_object(
  'since', pg_temp.day_start(0), 'until', pg_temp.day_start(1))) as rows;
select is((select jsonb_array_length(rows) from t_day), 5, 'the chosen day''s five parts come back, with 252 after it');
select is((select count(*)::int from t_day, jsonb_array_elements(rows) r
           where (r ->> 'placed_at')::timestamptz >= pg_temp.day_start(0)
             and (r ->> 'placed_at')::timestamptz < pg_temp.day_start(1)), 5, 'all of them from that day');
select is((select count(*)::int from jsonb_array_elements(pg_temp.orders(jsonb_build_object(
             'since', pg_temp.day_start(0), 'limit', 200))) r
           where (r ->> 'placed_at')::timestamptz < pg_temp.day_start(1)), 0,
          'without an end, 200 newer parts fill the page: the defect the window fixes');

create temp table t_pages as
select n as page, pg_temp.orders(jsonb_build_object('since', pg_temp.day_start(0), 'until', pg_temp.day_start(30),
                                                    'limit', 100, 'offset', n * 100)) as rows
from generate_series(0, 2) n;
select is((select array_agg(jsonb_array_length(rows) order by page) from t_pages), array[100, 100, 57],
          'three pages of 100, 100 and 57');
select is((select count(distinct r ->> 'id')::int from t_pages, jsonb_array_elements(rows) r), 257,
          'together every part once: pages neither overlap nor skip');
select is((select count(*)::int from jsonb_array_elements(pg_temp.orders(jsonb_build_object(
             'since', pg_temp.day_start(0), 'until', pg_temp.day_start(1)))) r where r ->> 'status' = 'pending'), 0,
          'an open part placed after the window is not in it');
select throws_like($$ select pg_temp.orders(jsonb_build_object('since', pg_temp.day_start(1), 'until', pg_temp.day_start(0))) $$,
                   '%until must be after since%', 'a window that ends before it starts is refused');
select throws_like($$ select pg_temp.orders('{"page":2}') $$, '%MAKOLA_INVALID_INPUT%', 'unknown filters are still refused');
reset role;

select * from finish();
rollback;
