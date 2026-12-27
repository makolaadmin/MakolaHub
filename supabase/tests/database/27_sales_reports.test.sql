-- Sales reports (0052, 0082, 0129; roadmap M3.4; FR-M-12; ADR-078, ADR-093, ADR-120): who may read them, which orders count
-- (handed over, on the local day of handover), and every table reconciling to the cent with the
-- stored order figures, including allocated discounts, tax, split payments and shared refunds.
-- The fixture sits on 7 and 8 March 2026 in America/Chicago, across the change to summer time.
begin;
create extension if not exists pgtap with schema extensions;
select plan(87);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_staff(p_name text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '-r27@test.invalid',
          '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 'r27-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.assign(p_name text, p_role text, p_division text) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id('1')
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
create function pg_temp.staff(p_name text) returns uuid language sql as $$
  select staff_id from t_users where name = p_name;
$$;
create function pg_temp.as_staff(p_name text) returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('makola.pos_terminal_id', '', true),
         set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal1',
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.as_anon() returns void language sql as $$
  select set_config('request.headers', '{}', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
$$;

select pg_temp.add_staff('kmgr');
select pg_temp.add_staff('kstaff');
select pg_temp.add_staff('smgr');
select pg_temp.add_staff('kcash');
select pg_temp.add_staff('both');
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
select pg_temp.assign('smgr', 'division_manager', 'store');
select pg_temp.assign('kcash', 'cashier', 'kitchen');
select pg_temp.assign('both', 'division_manager', 'kitchen');
select pg_temp.assign('both', 'division_manager', 'store');

-- ── Fixture builders (as the test owner; final figures written once) ────────────
create function pg_temp.add_order(p_key text, p_channel text, p_daily int, p_cashier uuid,
                                  p_sub bigint, p_disc bigint, p_tax bigint, p_fee bigint, p_tip bigint)
returns void language sql as $$
  insert into public.orders (id, order_ref, location_id, business_date, daily_number, display_number,
                             public_token_hash, channel, origin_app, assisted_by_staff_id, status,
                             subtotal_cents, discount_cents, tax_cents, fee_cents, tip_cents, total_cents)
  values (pg_temp.id(p_key), 'RPT-260307-' || p_daily, pg_temp.id('1'), '2026-03-07', p_daily, 'R' || p_daily,
          extensions.digest('r27-' || p_key, 'sha256'), p_channel::public.order_channel,
          case when p_channel = 'pos' then 'pos' else 'kitchen' end::public.origin_app, p_cashier, 'completed',
          p_sub, p_disc, p_tax, p_fee, p_tip, p_sub - p_disc + p_tax + p_fee + p_tip);
$$;
create function pg_temp.add_group(p_key text, p_order text, p_outlet text, p_status text,
                                  p_sub bigint, p_disc bigint, p_tax bigint, p_fee bigint, p_tip bigint,
                                  p_accepted timestamptz, p_ready timestamptz, p_done timestamptz,
                                  p_cancel_reason text default null)
returns void language sql as $$
  insert into public.fulfillment_groups (id, order_id, division_location_id, division_id, label, method, status,
                                         release_at, subtotal_cents, discount_cents, tax_cents, fee_cents, tip_cents,
                                         total_cents, accepted_at, ready_at, completed_at, cancelled_at, cancel_reason)
  select pg_temp.id(p_key), pg_temp.id(p_order), dl.id, dl.division_id, 'R' || p_key, 'pickup',
         p_status::public.fulfillment_status, '2026-03-07T06:00:00Z',
         p_sub, p_disc, p_tax, p_fee, p_tip, p_sub - p_disc + p_tax + p_fee + p_tip,
         p_accepted, p_ready,
         case when p_status = 'completed' then p_done end,
         case when p_status = 'cancelled' then p_done end,
         p_cancel_reason
  from public.division_locations dl where dl.id = pg_temp.id(p_outlet);
$$;
-- One line of a product in the group's division: taxable and line total follow the stored rule.
create function pg_temp.add_item(p_group text, p_line int, p_product text, p_qty int, p_unit bigint,
                                 p_line_disc bigint, p_alloc bigint, p_tax bigint)
returns void language sql as $$
  insert into public.order_items (fulfillment_group_id, line_number, division_id, product_id, variant_id, offering_id,
                                  offering_price_id, product_name, variant_name, sold_by, unit_of_measure, quantity,
                                  unit_price_cents, line_subtotal_cents, line_discount_cents, order_discount_alloc_cents,
                                  taxable_cents, tax_category_code, tax_rate_bps, tax_cents, line_total_cents,
                                  requires_preparation)
  select g.id, p_line, g.division_id, dof.product_id, op.variant_id, dof.id, op.id, p.name, pv.name,
         'unit', 'each', p_qty, p_unit, p_qty * p_unit, p_line_disc, p_alloc,
         p_qty * p_unit - p_line_disc - p_alloc, 'prepared_food', 825, p_tax, p_qty * p_unit - p_line_disc - p_alloc + p_tax,
         true
  from public.fulfillment_groups g
  join public.division_offerings dof on dof.division_id = g.division_id
  join public.products p on p.id = dof.product_id
  join public.offering_prices op on op.offering_id = dof.id
  join public.product_variants pv on pv.id = op.variant_id
  where g.id = pg_temp.id(p_group) and p.name = p_product
  limit 1;
$$;
create function pg_temp.add_payment(p_key text, p_order text, p_method text, p_amount bigint, p_staff uuid)
returns void language sql as $$
  insert into public.payments (id, order_id, method, status, amount_cents, provider, expires_at,
                               collected_by_staff_id, succeeded_at, created_at)
  values (pg_temp.id(p_key), pg_temp.id(p_order), p_method::public.payment_method, 'succeeded', p_amount,
          case when p_method = 'card_online' then 'stripe' end,
          case when p_method = 'card_online' then '2026-03-07T06:00:00Z'::timestamptz end,
          p_staff, '2026-03-07T06:00:00Z', '2026-03-07T06:00:00Z'::timestamptz + make_interval(secs => (select count(*) from public.payments where order_id = pg_temp.id(p_order))));
$$;
create function pg_temp.add_refund(p_payment text, p_order text, p_amount bigint, p_settled timestamptz)
returns void language sql as $$
  insert into public.refunds (payment_id, order_id, kind, status, amount_cents, reason, requested_by_staff_id,
                              idempotency_key, settled_at)
  values (pg_temp.id(p_payment), pg_temp.id(p_order), 'staff', 'succeeded', p_amount, 'Test refund',
          pg_temp.staff('kmgr'), gen_random_uuid(), p_settled);
$$;

-- Local midnights in America/Chicago: 7 Mar 06:00Z, 8 Mar 06:00Z, 9 Mar 05:00Z (summer time).
-- O1 online, Kitchen. Order discount spread over two lines. Handed over 7 Mar. Refund 500 on 8 Mar.
select pg_temp.add_order('f01', 'online', 901, null, 2200, 333, 154, 0, 0);
select pg_temp.add_group('e01', 'f01', 'a0c1', 'completed', 2200, 333, 154, 0, 0,
                         '2026-03-07T11:30:00Z', '2026-03-07T11:50:00Z', '2026-03-07T12:00:00Z');
select pg_temp.add_item('e01', 1, 'Beef Stew', 2, 1000, 0, 300, 140);
select pg_temp.add_item('e01', 2, 'Bottled Water', 1, 200, 0, 33, 14);
select pg_temp.add_payment('b01', 'f01', 'card_online', 2021, null);
select pg_temp.add_refund('b01', 'f01', 500, '2026-03-08T15:00:00Z');
-- O2 till sale by kcash: line discount and a tip, paid part cash part card. 23:59 local on 7 Mar.
select pg_temp.add_order('f02', 'pos', 902, pg_temp.staff('kcash'), 2100, 100, 165, 0, 300);
select pg_temp.add_group('e02', 'f02', 'a0c1', 'completed', 2100, 100, 165, 0, 300,
                         '2026-03-08T05:00:00Z', '2026-03-08T05:10:00Z', '2026-03-08T05:59:59Z');
select pg_temp.add_item('e02', 1, 'Beef Suya', 3, 700, 100, 0, 165);
select pg_temp.add_payment('b02', 'f02', 'cash', 1000, pg_temp.staff('kcash'));
select pg_temp.add_payment('b03', 'f02', 'card_present', 1465, pg_temp.staff('kcash'));
-- O3 online, Kitchen and Store in one order, with a fee; only 2000 of 3123 paid; refund 300.
-- Kitchen handed over at local midnight starting 8 Mar; the Store part is not this outlet's.
select pg_temp.add_order('f03', 'online', 903, null, 2500, 0, 124, 499, 0);
select pg_temp.add_group('e31', 'f03', 'a0c1', 'completed', 1500, 0, 124, 499, 0,
                         null, null, '2026-03-08T06:00:00Z');
select pg_temp.add_group('e32', 'f03', 'a0c2', 'completed', 1000, 0, 0, 0, 0,
                         null, null, '2026-03-08T07:00:00Z');
select pg_temp.add_item('e31', 1, 'Coconut Rice', 1, 1500, 0, 0, 124);
insert into public.order_items (fulfillment_group_id, line_number, division_id, product_id, variant_id, offering_id,
                                offering_price_id, product_name, variant_name, sold_by, unit_of_measure, quantity,
                                unit_price_cents, line_subtotal_cents, line_discount_cents, order_discount_alloc_cents,
                                taxable_cents, tax_category_code, tax_rate_bps, tax_cents, line_total_cents,
                                requires_preparation)
select pg_temp.id('e32'), 1, dof.division_id, dof.product_id, op.variant_id, dof.id, op.id, p.name, pv.name,
       'unit', 'each', 1, 1000, 1000, 0, 0, 1000, 'prepared_food', 0, 0, 1000, false
from public.division_offerings dof
join public.products p on p.id = dof.product_id
join public.offering_prices op on op.offering_id = dof.id
join public.product_variants pv on pv.id = op.variant_id
where dof.division_id = pg_temp.id('d2')
limit 1;
select pg_temp.add_payment('b04', 'f03', 'card_online', 2000, null);
select pg_temp.add_refund('b04', 'f03', 300, '2026-03-08T16:00:00Z');
-- Outside the range on both sides: 23:59 local on 6 Mar, and local midnight starting 9 Mar.
select pg_temp.add_order('f04', 'pos', 904, pg_temp.staff('kcash'), 1000, 0, 0, 0, 0);
select pg_temp.add_group('e04', 'f04', 'a0c1', 'completed', 1000, 0, 0, 0, 0, null, null, '2026-03-07T05:59:59Z');
select pg_temp.add_item('e04', 1, 'Beef Stew', 1, 1000, 0, 0, 0);
select pg_temp.add_order('f05', 'pos', 905, pg_temp.staff('kcash'), 1000, 0, 0, 0, 0);
select pg_temp.add_group('e05', 'f05', 'a0c1', 'completed', 1000, 0, 0, 0, 0, null, null, '2026-03-09T05:00:00Z');
select pg_temp.add_item('e05', 1, 'Beef Stew', 1, 1000, 0, 0, 0);
-- Ready but not handed over: not a sale.
select pg_temp.add_order('f06', 'online', 906, null, 1000, 0, 0, 0, 0);
select pg_temp.add_group('e06', 'f06', 'a0c1', 'ready', 1000, 0, 0, 0, 0,
                         '2026-03-07T12:00:00Z', '2026-03-07T12:05:00Z', null);
select pg_temp.add_item('e06', 1, 'Beef Stew', 1, 1000, 0, 0, 0);
-- Cancelled by a manager (paid, then refunded in full), and by the system (not collected).
select pg_temp.add_order('f07', 'online', 907, null, 1000, 0, 0, 0, 0);
select pg_temp.add_group('e07', 'f07', 'a0c1', 'cancelled', 1000, 0, 0, 0, 0, null, null,
                         '2026-03-08T12:00:00Z', 'Out of stock');
select pg_temp.add_item('e07', 1, 'Beef Stew', 1, 1000, 0, 0, 0);
select pg_temp.add_payment('b07', 'f07', 'card_online', 1000, null);
select pg_temp.add_refund('b07', 'f07', 1000, '2026-03-08T12:30:00Z');
insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind, actor_id)
values (pg_temp.id('f07'), pg_temp.id('e07'), 'status_changed', 'pending', 'cancelled', 'staff', pg_temp.staff('kmgr'));
select pg_temp.add_order('f08', 'online', 908, null, 200, 0, 0, 0, 0);
select pg_temp.add_group('e08', 'f08', 'a0c1', 'cancelled', 200, 0, 0, 0, 0, null, null,
                         '2026-03-07T20:00:00Z', 'Not collected');
select pg_temp.add_item('e08', 1, 'Bottled Water', 1, 200, 0, 0, 0);
insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind, note)
values (pg_temp.id('f08'), pg_temp.id('e08'), 'status_changed', 'ready', 'cancelled', 'system', 'Not collected');

-- April, for both divisions together. O9: the Kitchen part handed over after 10 minutes of prep, the
-- Store part cancelled, one refund of 501 over both. O10: a till sale at the Store, 30 minutes of prep.
select pg_temp.add_order('f09', 'online', 909, null, 1500, 0, 0, 0, 0);
select pg_temp.add_group('e91', 'f09', 'a0c1', 'completed', 1000, 0, 0, 0, 0,
                         '2026-04-02T15:00:00Z', '2026-04-02T15:10:00Z', '2026-04-02T15:20:00Z');
select pg_temp.add_group('e92', 'f09', 'a0c2', 'cancelled', 500, 0, 0, 0, 0, null, null,
                         '2026-04-02T15:30:00Z', 'Out of stock');
select pg_temp.add_item('e91', 1, 'Beef Stew', 1, 1000, 0, 0, 0);
select pg_temp.add_item('e92', 1, (select p.name from public.division_offerings o join public.products p on p.id = o.product_id
                                   where o.division_id = pg_temp.id('d2') and o.status = 'active' order by p.name limit 1), 1, 500, 0, 0, 0);
select pg_temp.add_payment('b09', 'f09', 'card_online', 1500, null);
select pg_temp.add_refund('b09', 'f09', 501, '2026-04-02T16:00:00Z');
select pg_temp.add_order('f10', 'pos', 910, pg_temp.staff('kcash'), 700, 0, 0, 0, 0);
select pg_temp.add_group('e10', 'f10', 'a0c2', 'completed', 700, 0, 0, 0, 0,
                         '2026-04-02T17:00:00Z', '2026-04-02T17:30:00Z', '2026-04-02T17:40:00Z');
select pg_temp.add_item('e10', 1, (select p.name from public.division_offerings o join public.products p on p.id = o.product_id
                                   where o.division_id = pg_temp.id('d2') and o.status = 'active' order by p.name limit 1), 1, 700, 0, 0, 0);
select pg_temp.add_payment('b10', 'f10', 'cash', 700, pg_temp.staff('kcash'));

set constraints all immediate;
select pass('the fixture reconciles: every order and group total equals its parts');

-- ── The shared split ──────────────────────────────────────────────────────────
select is(private.split_cents(2000, array[2123, 1000]::bigint[]), array[1360, 640]::bigint[],
          'split_cents gives the leftover cent to the largest remainder');
select is(private.split_cents(100, array[1, 1, 1]::bigint[]), array[34, 33, 33]::bigint[],
          'ties go to the earlier part');
select is(private.split_cents(500, array[0, 0]::bigint[]), array[0, 0]::bigint[], 'nothing to split by gives zeros');
select is((select sum(x) from unnest(private.split_cents(99999, array[3, 7, 11, 13]::bigint[])) x), 99999::numeric,
          'the parts always add back to the whole');
select throws_ok($$ select private.split_cents(-1, array[1]::bigint[]) $$, 'P0001', null,
                 'a negative total is refused');

-- ── Who may read reports ──────────────────────────────────────────────────────
grant select on t_users to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;
select pg_temp.as_anon();
set local role anon;
select throws_ok($$ select api.sales_report('00000000-0000-4000-8000-00000000a0c1', '2026-03-07', '2026-03-08') $$,
                 '42501', null, 'anonymous visitors cannot run reports');
reset role;
select pg_temp.as_staff('kstaff');
set local role authenticated;
select throws_ok($$ select api.sales_report('00000000-0000-4000-8000-00000000a0c1', '2026-03-07', '2026-03-08') $$,
                 'P0001', 'MAKOLA_FORBIDDEN: reports need reports.view at this outlet', 'Kitchen staff cannot run reports');
reset role;
select pg_temp.as_staff('smgr');
set local role authenticated;
select throws_ok($$ select api.sales_report('00000000-0000-4000-8000-00000000a0c1', '2026-03-07', '2026-03-08') $$,
                 'P0001', 'MAKOLA_FORBIDDEN: reports need reports.view at this outlet',
                 'a Store manager cannot read the Kitchen');
reset role;
select pg_temp.as_staff('kmgr');
set local role authenticated;
select throws_ok($$ select api.sales_report('00000000-0000-4000-8000-00000000a0c1', '2026-03-08', '2026-03-07') $$,
                 'P0001', 'MAKOLA_INVALID_INPUT: choose a start day on or before the end day', 'the range runs forwards');
select throws_ok($$ select api.sales_report('00000000-0000-4000-8000-00000000a0c1', '2025-01-01', '2026-03-08') $$,
                 'P0001', 'MAKOLA_INVALID_INPUT: a report covers at most 367 days', 'a range is at most a year');
create temp table t_r as
select api.sales_report('00000000-0000-4000-8000-00000000a0c1', '2026-03-07', '2026-03-08') as r;
reset role;

-- ── Summary: completed groups handed over on 7 and 8 March, local time ────────
select is((select r #>> '{outlet,timezone}' from t_r), 'America/Chicago', 'the report names the outlet''s time zone');
select is((select (r #>> '{summary,orders}')::int from t_r), 3,
          'three groups were handed over in the range (not the ready one, not the edges)');
select is((select (r #>> '{summary,gross_cents}')::bigint from t_r), 5800::bigint, 'gross sales');
select is((select (r #>> '{summary,discount_cents}')::bigint from t_r), 433::bigint, 'line and order discounts');
select is((select (r #>> '{summary,net_cents}')::bigint from t_r), 5367::bigint, 'net sales');
select is((select (r #>> '{summary,tax_cents}')::bigint from t_r), 443::bigint, 'tax');
select is((select (r #>> '{summary,fee_cents}')::bigint from t_r), 499::bigint, 'fees');
select is((select (r #>> '{summary,tip_cents}')::bigint from t_r), 300::bigint, 'tips');
select is((select (r #>> '{summary,total_cents}')::bigint from t_r), 6609::bigint, 'total taken');
select is((select (r #>> '{summary,avg_order_cents}')::bigint from t_r), 1789::bigint, 'average order (net)');
select is((select (r #>> '{summary,prep_avg_seconds}')::bigint from t_r), 900::bigint,
          'average prep, accepted to ready, over the groups that have both');
select is((select (r #>> '{summary,refund_cents}')::bigint from t_r), 704::bigint,
          'refunds on completed sales: 500, and 204 of 300 shared with the Store');
select is((select (r #>> '{summary,total_after_refunds_cents}')::bigint from t_r), 5905::bigint, 'total after refunds');
select is((select (r #>> '{summary,cancelled_count}')::int from t_r), 2, 'two cancellations');

-- The summary agrees with the stored order rows, read independently.
select is((select (r #>> '{summary,total_cents}')::bigint from t_r),
          (select sum(g.total_cents)::bigint from public.fulfillment_groups g
           where g.division_location_id = pg_temp.id('a0c1') and g.status = 'completed'
             and (g.completed_at at time zone 'America/Chicago')::date between '2026-03-07' and '2026-03-08'),
          'the total equals the stored group totals for those local days');

-- ── By day ───────────────────────────────────────────────────────────────────
select is((select jsonb_array_length(r -> 'days') from t_r), 2, 'one row per day');
select is((select r -> 'days' -> 0 from t_r),
          '{"date":"2026-03-07","orders":2,"net_cents":3867,"tax_cents":319,"total_cents":4486,"prep_avg_seconds":900}'::jsonb,
          '7 March: the stew and the suya sold at 23:59');
select is((select r -> 'days' -> 1 from t_r),
          '{"date":"2026-03-08","orders":1,"net_cents":1500,"tax_cents":124,"total_cents":2123,"prep_avg_seconds":null}'::jsonb,
          '8 March: the rice handed over at midnight');
select is((select sum((d ->> 'total_cents')::bigint) from t_r, jsonb_array_elements(r -> 'days') d), 6609::numeric,
          'the days add up to the total');
select pg_temp.as_staff('kmgr');
set local role authenticated;
select is((select jsonb_array_length(api.sales_report('00000000-0000-4000-8000-00000000a0c1', '2026-03-01', '2026-03-10') -> 'days')),
          10, 'days with no sales are listed with zeros');
reset role;

-- ── By item ──────────────────────────────────────────────────────────────────
select is((select r -> 'items' -> 0 ->> 'name' from t_r), 'Beef Suya', 'items are ranked by net sales');
select is((select jsonb_agg(jsonb_build_object('name', i ->> 'name', 'qty', (i ->> 'quantity')::numeric,
                                               'gross', (i ->> 'gross_cents')::bigint, 'disc', (i ->> 'discount_cents')::bigint,
                                               'net', (i ->> 'net_cents')::bigint, 'tax', (i ->> 'tax_cents')::bigint)
                            order by i ->> 'name')
           from t_r, jsonb_array_elements(r -> 'items') i),
          '[{"name":"Beef Stew","qty":2,"gross":2000,"disc":300,"net":1700,"tax":140},
            {"name":"Beef Suya","qty":3,"gross":2100,"disc":100,"net":2000,"tax":165},
            {"name":"Bottled Water","qty":1,"gross":200,"disc":33,"net":167,"tax":14},
            {"name":"Coconut Rice","qty":1,"gross":1500,"disc":0,"net":1500,"tax":124}]'::jsonb,
          'each item carries its own and its share of the order discount, and its tax');
select is((select sum((i ->> 'net_cents')::bigint) from t_r, jsonb_array_elements(r -> 'items') i), 5367::numeric,
          'items add up to net sales');
select is((select sum((i ->> 'tax_cents')::bigint) from t_r, jsonb_array_elements(r -> 'items') i), 443::numeric,
          'item tax adds up to the tax');

-- ── By channel ───────────────────────────────────────────────────────────────
select is((select jsonb_object_agg(c ->> 'channel', jsonb_build_array((c ->> 'orders')::int, (c ->> 'net_cents')::bigint,
                                                                       (c ->> 'total_cents')::bigint))
           from t_r, jsonb_array_elements(r -> 'channels') c),
          '{"online":[2,3367,4144],"pos":[1,2000,2465]}'::jsonb, 'online and till sales');

-- ── Payments ─────────────────────────────────────────────────────────────────
select is((select jsonb_object_agg(p ->> 'method', (p ->> 'amount_cents')::bigint)
           from t_r, jsonb_array_elements(r -> 'payments') p),
          '{"card_online":3381,"cash":1000,"card_present":1465,"unpaid":763}'::jsonb,
          'split payments by method; the Kitchen''s share of a part-paid shared order, the rest unpaid');
select is((select sum((p ->> 'amount_cents')::bigint) from t_r, jsonb_array_elements(r -> 'payments') p), 6609::numeric,
          'payments and unpaid add up to the total');
select is((select r -> 'payments' -> -1 ->> 'method' from t_r), 'unpaid', 'unpaid comes last');
select is((select (p ->> 'orders')::int from t_r, jsonb_array_elements(r -> 'payments') p where p ->> 'method' = 'card_online'),
          2, 'card online paid for two orders');

-- ── Refunds ──────────────────────────────────────────────────────────────────
select is((select (r #>> '{refunds,count}')::int from t_r), 3, 'three refunds settled in the range touch this outlet');
select is((select (r #>> '{refunds,other_cents}')::bigint from t_r), 1000::bigint,
          'a refund on a cancelled order is kept apart from sales');
select is((select (l ->> 'amount_cents')::bigint from t_r, jsonb_array_elements(r #> '{refunds,list}') l
           where l ->> 'order_ref' = 'RPT-260307-903'), 204::bigint,
          'a shared order''s refund is split by group total');

-- ── Cashiers ─────────────────────────────────────────────────────────────────
select is((select r -> 'cashiers' from t_r),
          jsonb_build_array(jsonb_build_object('staff_id', pg_temp.staff('kcash'), 'name', 'Kcash', 'orders', 1,
                                               'net_cents', 2000, 'total_cents', 2465, 'avg_order_cents', 2000)),
          'till sales by cashier, edges excluded');

-- ── Prep time ────────────────────────────────────────────────────────────────
select is((select r -> 'prep' from t_r),
          '{"count":2,"avg_seconds":900,"median_seconds":900,"p90_seconds":1140,"max_seconds":1200}'::jsonb,
          'prep statistics over groups with accepted and ready times');

-- ── Cancellations ────────────────────────────────────────────────────────────
select is((select (r #>> '{cancellations,total_cents}')::bigint from t_r), 1200::bigint, 'value of cancelled orders');
select is((select r #> '{cancellations,by_who}' from t_r),
          '[{"who":"staff","count":1,"total_cents":1000},{"who":"system","count":1,"total_cents":200}]'::jsonb,
          'who cancelled');
select is((select l ->> 'who_name' from t_r, jsonb_array_elements(r #> '{cancellations,list}') l
           where l ->> 'reason' = 'Out of stock'), 'Kmgr', 'a staff cancellation names the staff member');
select is((select jsonb_agg(w ->> 'reason' order by w ->> 'reason') from t_r,
                  jsonb_array_elements(r #> '{cancellations,by_reason}') w),
          '["Not collected","Out of stock"]'::jsonb, 'cancellation reasons');
select is((select r #>> '{cancellations,truncated}' from t_r), 'false', 'the list is complete');

-- ── The Store's report sees only the Store part ───────────────────────────────
select pg_temp.as_staff('smgr');
set local role authenticated;
select is((select api.sales_report('00000000-0000-4000-8000-00000000a0c2', '2026-03-07', '2026-03-08') #> '{summary,total_cents}'),
          '1000'::jsonb, 'the Store''s report has only its group of the shared order');
select is((select jsonb_object_agg(p ->> 'method', (p ->> 'amount_cents')::bigint)
           from jsonb_array_elements(api.sales_report('00000000-0000-4000-8000-00000000a0c2', '2026-03-07', '2026-03-08') -> 'payments') p),
          '{"card_online":640,"unpaid":360}'::jsonb, 'and the other share of the payment: 1360 + 640 = 2000');
select is((select api.sales_report('00000000-0000-4000-8000-00000000a0c2', '2026-03-07', '2026-03-08') #> '{summary,refund_cents}'),
          '96'::jsonb, 'and the other share of the refund: 204 + 96 = 300');
reset role;

-- ── The Kitchen and the Store together (0082, ADR-093) ────────────────────────
create function pg_temp.kitchen() returns uuid language sql immutable as $$ select pg_temp.id('a0c1') $$;
create function pg_temp.store() returns uuid language sql immutable as $$ select pg_temp.id('a0c2') $$;
grant execute on all functions in schema pg_temp to authenticated;
select pg_temp.as_staff('kmgr');
set local role authenticated;
select throws_ok($$ select api.sales_report_together(array[pg_temp.kitchen(), pg_temp.store()], '2026-03-07', '2026-03-08') $$,
                 'P0001', 'MAKOLA_FORBIDDEN: reports need reports.view at this outlet',
                 'every outlet needs reports.view: a Kitchen manager cannot add the Store');
reset role;
select pg_temp.as_staff('both');
set local role authenticated;
select throws_ok($$ select api.sales_report_together('{}'::uuid[], '2026-03-07', '2026-03-08') $$,
                 'P0001', 'MAKOLA_FORBIDDEN: reports need reports.view at this outlet', 'no outlet is refused');
select throws_ok($$ select api.sales_report_together(array[pg_temp.kitchen(), null], '2026-03-07', '2026-03-08') $$,
                 'P0001', 'MAKOLA_FORBIDDEN: reports need reports.view at this outlet', 'a null outlet is refused');
create temp table t_b as
select x.range, x.k, x.s, x.a from (
  select 'march' as range, api.sales_report(pg_temp.kitchen(), '2026-03-07', '2026-03-08') as k,
         api.sales_report(pg_temp.store(), '2026-03-07', '2026-03-08') as s,
         api.sales_report_together(array[pg_temp.kitchen(), pg_temp.store()], '2026-03-07', '2026-03-08') as a
  union all
  select 'april', api.sales_report(pg_temp.kitchen(), '2026-04-01', '2026-04-03'),
         api.sales_report(pg_temp.store(), '2026-04-01', '2026-04-03'),
         api.sales_report_together(array[pg_temp.store(), pg_temp.kitchen()], '2026-04-01', '2026-04-03')
) x;
select is(api.sales_report_together(array[pg_temp.kitchen(), pg_temp.kitchen()], '2026-03-07', '2026-03-08') - 'generated_at',
          (select k - 'generated_at' from t_b where range = 'march'), 'an outlet named twice counts once');
reset role;

select is((select (a #>> '{summary,orders}')::int from t_b where range = 'march'), 3,
          'an order with a Kitchen and a Store part is one order (3 and 1 apart)');
select is((select (a #>> '{summary,avg_order_cents}')::bigint from t_b where range = 'march'), 2122::bigint,
          'average order is net sales over those orders: 6367 / 3');
select is((select jsonb_object_agg(f.key, f.value) from t_b, jsonb_each(a -> 'summary') f
           where range = b.range and f.key in ('gross_cents', 'discount_cents', 'net_cents', 'tax_cents', 'fee_cents', 'tip_cents',
                           'total_cents', 'refund_cents', 'total_after_refunds_cents')),
          (select jsonb_object_agg(f.key, (f.value::text::bigint + (s -> 'summary' ->> f.key)::bigint))
           from t_b, jsonb_each(k -> 'summary') f
           where range = b.range and f.key in ('gross_cents', 'discount_cents', 'net_cents', 'tax_cents', 'fee_cents', 'tip_cents',
                           'total_cents', 'refund_cents', 'total_after_refunds_cents')),
          b.range || ': every money figure is the Kitchen''s plus the Store''s, to the cent')
from (values ('march'), ('april')) b(range);
select is((select jsonb_agg(jsonb_build_array(d ->> 'date', d -> 'net_cents', d -> 'tax_cents', d -> 'total_cents') order by d ->> 'date')
           from t_b, jsonb_array_elements(a -> 'days') d where range = 'march'),
          (select jsonb_agg(jsonb_build_array(x.day, x.net, x.tax, x.total) order by x.day) from (
             select d ->> 'date' as day, sum((d ->> 'net_cents')::bigint) as net, sum((d ->> 'tax_cents')::bigint) as tax,
                    sum((d ->> 'total_cents')::bigint) as total
             from t_b, jsonb_array_elements((k -> 'days') || (s -> 'days')) d where range = 'march' group by 1) x),
          'each day is both sides'' day added up');
select is((select jsonb_agg(i order by i ->> 'division', i ->> 'variant_id') from t_b, jsonb_array_elements(a -> 'items') i where range = 'march'),
          (select jsonb_agg(i order by i ->> 'division', i ->> 'variant_id') from t_b, jsonb_array_elements((k -> 'items') || (s -> 'items')) i
           where range = 'march'),
          'the items are both lists, each saying which division sold it');
select is((select array_agg(distinct i ->> 'division' order by i ->> 'division') from t_b, jsonb_array_elements(a -> 'items') i where range = 'march'),
          array['kitchen', 'store'], 'an item names its division');
select is((select jsonb_object_agg(p ->> 'method', (p ->> 'amount_cents')::bigint) from t_b, jsonb_array_elements(a -> 'payments') p where range = 'march'),
          '{"card_online":4021,"cash":1000,"card_present":1465,"unpaid":1123}'::jsonb,
          'a payment shared by both parts is whole again: 2021 + 2000');
select is((select (p ->> 'orders')::int from t_b, jsonb_array_elements(a -> 'payments') p where range = 'march' and p ->> 'method' = 'card_online'),
          2, 'and it paid for one order');
select is((select jsonb_agg(l - 'refund_id' - 'settled_at' - 'kind' - 'reason' - 'display_number')
           from t_b, jsonb_array_elements(a #> '{refunds,list}') l where range = 'march' and l ->> 'order_ref' = 'RPT-260307-903'),
          '[{"order_ref":"RPT-260307-903","amount_cents":300,"on_completed_sale":true,"taken_out":false,"divisions":["kitchen","store"]}]'::jsonb,
          'a refund over both parts is one row with the whole amount');
select is((select jsonb_build_array(a #> '{refunds,count}', a #> '{refunds,completed_cents}', a #> '{refunds,other_cents}',
                                    jsonb_array_length(a #> '{refunds,list}')) from t_b where range = 'april'),
          '[1, 334, 167, 2]'::jsonb,
          'a refund over a completed and a cancelled part is one refund on two rows, so both totals stay exact');
select is((select jsonb_build_array(a #> '{summary,orders}', a #> '{summary,cancelled_count}', a #> '{cancellations,total_cents}',
                                    a #> '{cancellations,list,0,division}') from t_b where range = 'april'),
          '[2, 1, 500, "store"]'::jsonb, 'a cancelled part is counted under Cancellations and names its division');
select is((select a -> 'prep' from t_b where range = 'april'),
          '{"count":2,"avg_seconds":1200,"median_seconds":1200,"p90_seconds":1680,"max_seconds":1800}'::jsonb,
          'prep times are worked out over every part, not from two results');
select is((select jsonb_build_array(a #>> '{outlet,division}', a #> '{outlet,id}', a #>> '{outlet,timezone}') from t_b where range = 'april'),
          '["Makola Kitchen and Makola Store", null, "America/Chicago"]'::jsonb, 'the report names both divisions');

-- ── The hours of a day (0129) ────────────────────────────────────────────────
select pg_temp.as_staff('both');
create temp table t_h as
select d.day, r.who, r.outlets, api.sales_hours_together(r.outlets, d.day) as h,
       api.sales_report_together(r.outlets, d.day, d.day) -> 'days' -> 0 as whole
from (values ('2026-03-07'::date), ('2026-03-08'::date)) d(day)
cross join (values ('all', array[pg_temp.id('a0c1'), pg_temp.id('a0c2')]), ('kitchen', array[pg_temp.id('a0c1')]),
                   ('store', array[pg_temp.id('a0c2')])) r(who, outlets);
select is((select array_agg(jsonb_array_length(h) order by day) from t_h where who = 'all'), array[24, 23],
          'every hour of the day is there, and the day summer time starts has 23');
select is((select h -> 0 ->> 'starts_at' from t_h where who = 'all' and day = '2026-03-08')::timestamptz,
          '2026-03-08T06:00:00Z'::timestamptz, 'the first hour starts at local midnight');
select is((select (h -> 22 ->> 'starts_at')::timestamptz from t_h where who = 'all' and day = '2026-03-08'),
          '2026-03-09T04:00:00Z'::timestamptz, 'and the last one ends at the next');
select is((select jsonb_agg(jsonb_build_array(t.who, t.day, x.orders, x.net, x.tax, x.total) order by t.who, t.day)
           from t_h t cross join lateral (
             select sum((e ->> 'orders')::int) as orders, sum((e ->> 'net_cents')::bigint) as net,
                    sum((e ->> 'tax_cents')::bigint) as tax, sum((e ->> 'total_cents')::bigint) as total
             from jsonb_array_elements(t.h) e) x),
          (select jsonb_agg(jsonb_build_array(who, day, whole -> 'orders', whole -> 'net_cents', whole -> 'tax_cents',
                                              whole -> 'total_cents') order by who, day) from t_h),
          'the hours add up to their day, for both divisions and for each: orders, net, tax and total');
select is((select jsonb_agg(jsonb_build_array(e -> 'orders', e -> 'net_cents') order by n)
           from t_h, jsonb_array_elements(h) with ordinality x(e, n) where who = 'all' and day = '2026-03-08' and n <= 3),
          '[[1, 1500], [0, 1000], [0, 0]]'::jsonb,
          'an order handed over in two hours counts once, in the first; an hour without sales is zero');
select is((select jsonb_build_array(h -> 1 -> 'orders', h -> 1 -> 'net_cents') from t_h where who = 'store' and day = '2026-03-08'),
          '[1, 1000]'::jsonb, 'on its own, the Store counts its part in its own hour');
select is((select h -> 23 ->> 'net_cents' from t_h where who = 'kitchen' and day = '2026-03-07'), '2000',
          'a sale one second before midnight is in the last hour');
select throws_like($$select api.sales_hours_together(array['00000000-0000-4000-8000-00000000a0c1']::uuid[], null)$$,
                   '%MAKOLA_INVALID_INPUT%', 'a day is needed');
select pg_temp.as_staff('kmgr');
select throws_like($$select api.sales_hours_together(array['00000000-0000-4000-8000-00000000a0c1',
                                                           '00000000-0000-4000-8000-00000000a0c2']::uuid[], '2026-03-08')$$,
                   '%MAKOLA_FORBIDDEN%', 'a Kitchen manager cannot read the Store''s hours');
select pg_temp.as_staff('kstaff');
select throws_like($$select api.sales_hours_together(array['00000000-0000-4000-8000-00000000a0c1']::uuid[], '2026-03-08')$$,
                   '%MAKOLA_FORBIDDEN%', 'Kitchen staff cannot read them at all');
select is((select array_agg(grantee::text order by grantee::text) from information_schema.routine_privileges
           where routine_schema = 'api' and routine_name = 'sales_hours_together' and grantee in ('anon', 'authenticated', 'PUBLIC')),
          array['authenticated'], 'only signed-in users can call it');

-- ── Grants and indexes ───────────────────────────────────────────────────────
select is((select array_agg(grantee::text order by grantee::text) from information_schema.routine_privileges
           where routine_schema = 'api' and routine_name = 'sales_report' and grantee in ('anon', 'authenticated', 'PUBLIC')),
          array['authenticated'], 'only signed-in users can call it; the function checks the permission');
select is((select array_agg(grantee::text order by grantee::text) from information_schema.routine_privileges
           where routine_schema = 'api' and routine_name = 'sales_report_together' and grantee in ('anon', 'authenticated', 'PUBLIC')),
          array['authenticated'], 'the same for several outlets');
select ok(not has_function_privilege('authenticated', 'private.sales_report_for(uuid[], date, date)', 'execute'),
          'the body itself cannot be called');
select is((select provolatile from pg_proc where oid = 'api.sales_report(uuid, date, date)'::regprocedure), 's',
          'the report only reads');
select is((select count(*)::int from pg_indexes where indexname in ('fulfillment_groups_completed_report_idx',
                                                                    'fulfillment_groups_cancelled_report_idx',
                                                                    'refunds_settled_report_idx')), 3,
          'the report reads through its indexes');

select * from finish();
rollback;
