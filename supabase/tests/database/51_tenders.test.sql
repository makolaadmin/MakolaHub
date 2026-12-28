-- The tender window (0101; ADR-109): several tenders in one payment, all or nothing; check and
-- direct payments; and EBT SNAP, for eligible groceries only and without their tax.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(48);

update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';
update public.devices set status = 'revoked', revoked_at = now() where status <> 'revoked';

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

delete from public.division_location_special_hours where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
delete from public.division_location_hours where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select o, d, '00:00', '24:00' from unnest(array[pg_temp.id('a0c1'), pg_temp.id('a0c2')]) o, generate_series(0, 6) d;
-- The Kitchen accepts till orders by itself (the seed's setting; set here so a change in Admin cannot break the run).
update public.division_locations set pos_enabled = true, ordering_paused_until = null, auto_accept_pos = true
where id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
update public.division_locations set allowed_pos_methods = '{pickup,counter_handover}' where id = pg_temp.id('a0c2');
update public.locations set require_registered_pos_terminal = true where id = pg_temp.id('1');

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text, p_app text) returns void language plpgsql as $$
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
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, p_app from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.assign(p_name text, p_role text, p_division text) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id('1')
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
-- A staff request, optionally from a till (the device token header).
create function pg_temp.as_user(p_name text, p_token text default null, p_aal text default 'aal1')
returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('makola.pos_terminal_id', '', true),
         set_config('request.headers', case when p_token is null then '{}'
                                            else json_build_object('x-makola-device-token', p_token)::text end, true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
select pg_temp.add_user('mgr', 'admin');
select pg_temp.add_user('kcash', 'pos');
select pg_temp.add_user('both', 'pos');
select pg_temp.assign('mgr', 'location_manager', null);
select pg_temp.add_user('boss', 'admin');
select pg_temp.assign('boss', 'division_manager', 'kitchen');
select pg_temp.assign('boss', 'division_manager', 'store');
select pg_temp.assign('kcash', 'cashier', 'kitchen');
select pg_temp.assign('both', 'cashier', 'kitchen');
select pg_temp.assign('both', 'cashier', 'store');


-- What the tests count on, whatever Admin holds: no offers, no stock limit, known taxes.
update public.offers set ends_at = now() - interval '1 minute', starts_at = least(starts_at, now() - interval '1 hour')
where archived_at is null;
update public.division_offerings set inventory_mode = 'untracked', status = 'active', snap_eligible = false
where id in (pg_temp.id('d0002'), pg_temp.id('d0009'), pg_temp.id('d000a'), pg_temp.id('d000b'));
update public.division_offerings set snap_eligible = false where snap_eligible;
update public.division_offerings set tax_category_id = (select id from public.tax_categories where code = 'general_merchandise')
where id = pg_temp.id('d0009');
update public.division_offerings set tax_category_id = (select id from public.tax_categories where code = 'grocery_exempt')
where id in (pg_temp.id('d000a'), pg_temp.id('d000b'));
update public.division_locations set ebt_snap_enabled = false;

-- Kitchen water; and from the Store: a taxed drink mix, tax-free plantain strips and chin chin.
create function pg_temp.sale(p_key uuid, p_total bigint, p_with jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object(
    'channel', 'pos', 'origin_app', 'pos', 'location_id', pg_temp.id('1'), 'idempotency_key', p_key,
    'expected_total_cents', p_total,
    'groups', jsonb_build_array(
      jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup'),
      jsonb_build_object('division_id', pg_temp.id('d2'), 'method', 'counter_handover')),
    'lines', jsonb_build_array(
      jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0002'),
                         'variant_id', pg_temp.id('c0021'), 'quantity', 2),
      jsonb_build_object('division_id', pg_temp.id('d2'), 'offering_id', pg_temp.id('d0009'),
                         'variant_id', pg_temp.id('c0081'), 'quantity', 1),
      jsonb_build_object('division_id', pg_temp.id('d2'), 'offering_id', pg_temp.id('d000a'),
                         'variant_id', pg_temp.id('c0091'), 'quantity', 2),
      jsonb_build_object('division_id', pg_temp.id('d2'), 'offering_id', pg_temp.id('d000b'),
                         'variant_id', pg_temp.id('c00a1'), 'quantity', 1))) || p_with;
$$;
create function pg_temp.quote(p_with jsonb default '{}') returns jsonb language sql as $$
  select api.quote_cart(pg_temp.sale(null, null, p_with) - 'idempotency_key' - 'expected_total_cents');
$$;
create function pg_temp.t(p_method text, p_amount bigint, p_with jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('method', p_method, 'amount_cents', p_amount) || p_with;
$$;
create temp table t_dev (token text);
create temp table t_n (name text primary key, n bigint, j jsonb);
create function pg_temp.n(p text) returns bigint language sql as $$ select n from t_n where name = p $$;
create function pg_temp.j(p text) returns jsonb language sql as $$ select j from t_n where name = p $$;
grant select on t_users to authenticated;
grant all on t_dev, t_n to authenticated, anon;
grant execute on all functions in schema pg_temp to anon, authenticated;

select pg_temp.as_user('mgr', null, 'aal2');
set local role authenticated;
insert into t_dev select api.create_device('pos_terminal', pg_temp.id('1'), null, 'Counter 1') ->> 'pairing_code';
reset role;
select set_config('request.jwt.claims', '', true), set_config('request.headers', '{}', true);
set local role anon;
update t_dev set token = api.device_pair(token) ->> 'token';
reset role;
insert into t_n (name, n) select 'orders', count(*) from public.orders;

-- ── Several tenders ──────────────────────────────────────────────────────────
select pg_temp.as_user('both', (select token from t_dev));
set local role authenticated;
insert into t_n (name, j) select 'plain', pg_temp.quote();
insert into t_n (name, n) select 'total', (pg_temp.j('plain') ->> 'total_cents')::bigint;
select ok(pg_temp.n('total') > 1500, 'the sale has a total');

select throws_like($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), pg_temp.n('total')),
    jsonb_build_array(pg_temp.t('card_present', 500))) $$,
  'MAKOLA_INVALID_INPUT: the payment must be the full%', 'a part of the total does not pay a sale');
select throws_like($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), pg_temp.n('total')),
    jsonb_build_array(pg_temp.t('card_present', 500), pg_temp.t('check', pg_temp.n('total')))) $$,
  'MAKOLA_INVALID_INPUT: the payment must be the full%', 'nor does more than the total');
select throws_like($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), pg_temp.n('total')), '[]') $$,
  'MAKOLA_INVALID_INPUT: the payment must be the full%', 'something must be paid');
select throws_ok($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), pg_temp.n('total')),
    jsonb_build_array(pg_temp.t('card_present', 0), pg_temp.t('check', pg_temp.n('total')))) $$, 'P0001',
  'MAKOLA_INVALID_INPUT: every tender needs an amount', 'a tender of nothing is refused');
select throws_ok($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), pg_temp.n('total')),
    jsonb_build_array(pg_temp.t('card_present', -500), pg_temp.t('check', pg_temp.n('total') + 500))) $$, 'P0001',
  'MAKOLA_INVALID_INPUT: every tender needs an amount', 'and so is a negative one');
select throws_ok($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), pg_temp.n('total')),
    jsonb_build_array(pg_temp.t('cash', 500, '{"received_cents":600}'),
                      pg_temp.t('cash', pg_temp.n('total') - 500, '{"received_cents":9000}'))) $$, 'P0001',
  'MAKOLA_INVALID_INPUT: change is given once', 'change is given once');
select throws_ok($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), pg_temp.n('total')),
    jsonb_build_array(pg_temp.t('card_present', pg_temp.n('total'), '{"reference":"4242424242424242"}'))) $$, 'P0001',
  'MAKOLA_INVALID_INPUT: only a check or a direct payment has a reference', 'a card number has nowhere to go');
select throws_like($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), pg_temp.n('total')),
    jsonb_build_array(pg_temp.t('card_present', pg_temp.n('total'), '{"tip":1}'))) $$,
  'MAKOLA_INVALID_INPUT%', 'an unknown field is refused');
select throws_ok($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), pg_temp.n('total')),
    jsonb_build_array(pg_temp.t('check', pg_temp.n('total'), '{"payer_phone":"555 0142"}'))) $$, 'P0001',
  'MAKOLA_INVALID_INPUT: that is not a phone number', 'a phone number is a whole one');
select throws_ok($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), pg_temp.n('total')),
    jsonb_build_array(pg_temp.t('card_present', pg_temp.n('total'), '{"payer_phone":"+17135550142"}'))) $$, 'P0001',
  'MAKOLA_INVALID_INPUT: only a check has a phone number', 'and only a check has one');
select throws_ok($$ select api.sell_at_counter(pg_temp.sale(gen_random_uuid(), pg_temp.n('total')),
    jsonb_build_array(pg_temp.t('check', pg_temp.n('total'), '{"receipt_number":"7"}'))) $$, 'P0001',
  'MAKOLA_INVALID_INPUT: only a direct payment has an app and a receipt number', 'a check has no receipt number');
reset role;
select is((select count(*) from public.orders), pg_temp.n('orders'), 'nothing refused left an order behind');

set local role authenticated;
insert into t_n (name, j) select 'split', api.sell_at_counter(pg_temp.sale(pg_temp.id('5b01'), pg_temp.n('total')),
  jsonb_build_array(pg_temp.t('card_present', 500), pg_temp.t('check', 400, '{"reference":"1042","payer_phone":"+17135550142"}'),
                    pg_temp.t('direct_pay', 100, '{"sent_with":"Zelle","reference":"ZL88412","receipt_number":"0071"}'),
                    pg_temp.t('cash', pg_temp.n('total') - 1000, '{"received_cents":5000}')));
insert into t_n (name, j) select 'split again', api.sell_at_counter(pg_temp.sale(pg_temp.id('5b01'), pg_temp.n('total')),
  jsonb_build_array(pg_temp.t('card_present', pg_temp.n('total'))));
select is(pg_temp.j('split') ->> 'payment_status', 'paid', 'four tenders pay one sale');
select is((select array_agg(p ->> 'method' order by o) from jsonb_array_elements(pg_temp.j('split') -> 'payments')
             with ordinality x(p, o)),
          array['card_present', 'check', 'direct_pay', 'cash'], 'kept in the order they were taken');
select is((select sum((p ->> 'amount_cents')::bigint)::bigint from jsonb_array_elements(pg_temp.j('split') -> 'payments') p),
          pg_temp.n('total'), 'and together they are the total');
select is((select sum((p ->> 'change_cents')::bigint)::bigint from jsonb_array_elements(pg_temp.j('split') -> 'payments') p),
          6000 - pg_temp.n('total'), 'the change comes from the cash');
select is(pg_temp.j('split') #>> '{payments,1,reference}', '1042', 'the check keeps its number');
select is(pg_temp.j('split') #>> '{payments,1,payer_phone}', '+17135550142', 'and the phone of who wrote it');
select is(array(select pg_temp.j('split') #>> array['payments', '2', f] from unnest(array['sent_with', 'reference', 'receipt_number']) f),
          array['Zelle', 'ZL88412', '0071'], 'the direct payment keeps its app, reference and receipt');
select is(jsonb_array_length(pg_temp.j('split again') -> 'payments'), 4, 'a retry never pays again');
reset role;
select ok((select count(*) = 4 and bool_and(collected_by_staff_id is not null and collected_on_device_id is not null)
           from public.payments where order_id = (pg_temp.j('split') ->> 'id')::uuid),
          'each with its cashier and its till');
select is((select count(*)::int from public.order_events where order_id = (pg_temp.j('split') ->> 'id')::uuid
             and event_type = 'payment_recorded'), 4, 'and its line in the history');
select ok(not exists (select 1 from public.audit_logs a, public.payments p where p.order_id = (pg_temp.j('split') ->> 'id')::uuid
             and a.entity_id = p.id and a::text like '%7135550142%'), 'the phone number is not in the audit log');
select ok(not has_column_privilege('authenticated', 'public.payments', 'payer_phone_e164', 'select'),
          'and is not read straight from the table');
select ok(not has_function_privilege('anon', 'api.record_counter_tenders(uuid, jsonb)', 'execute'),
          'nobody takes payment without signing in');

-- ── An order made earlier ────────────────────────────────────────────────────
set local role authenticated;
insert into t_n (name, j) select 'earlier', api.place_order(pg_temp.sale(gen_random_uuid(), pg_temp.n('total')));
select is(api.record_counter_tenders((pg_temp.j('earlier') ->> 'order_id')::uuid,
            jsonb_build_array(pg_temp.t('direct_pay', 700),
                              pg_temp.t('cash', pg_temp.n('total') - 700, '{"received_cents":4000}'))) - 'payment_id',
          jsonb_build_object('payment_status', 'paid', 'change_cents', 4700 - pg_temp.n('total')),
          'an earlier order is paid with several tenders too');
select throws_ok($$ select api.record_counter_tenders((pg_temp.j('earlier') ->> 'order_id')::uuid,
    jsonb_build_array(pg_temp.t('card_present', 100))) $$, 'P0001',
  'MAKOLA_INVALID_INPUT: the order is already paid', 'and once');
insert into t_n (name, j) select 'earlier 2', api.place_order(pg_temp.sale(gen_random_uuid(), pg_temp.n('total')));
select throws_ok($$ select api.record_counter_tenders((pg_temp.j('earlier 2') ->> 'order_id')::uuid,
    jsonb_build_array(pg_temp.t('ebt_snap', pg_temp.n('total')))) $$, 'P0001',
  'MAKOLA_INVALID_INPUT: EBT SNAP pays for a new sale, not for an earlier order',
  'its tax is already settled, so EBT cannot pay for it');

-- ── EBT SNAP: off, marks, on ─────────────────────────────────────────────────
select is((pg_temp.j('plain') ->> 'snap_eligible_cents')::int, 0, 'off: EBT can pay for nothing');
select throws_ok($$ select pg_temp.quote('{"snap_cents":100}') $$, 'P0001',
  'MAKOLA_INVALID_INPUT: EBT SNAP can pay at most 0 cents of this sale', 'and is refused');
select throws_like($$ select api.save_ebt_snap(pg_temp.id('a0c2'), true) $$, 'MAKOLA_FORBIDDEN%',
  'a cashier cannot turn it on');
select pg_temp.as_user('boss', null, 'aal2');
select throws_ok($$ select api.save_ebt_snap(pg_temp.id('a0c1'), true) $$, 'P0001',
  'MAKOLA_INVALID_INPUT: EBT SNAP pays for groceries only', 'the Kitchen never takes it');
select throws_ok($$ select api.save_ebt_snap(pg_temp.id('a0c2'), true) $$, 'P0001',
  'MAKOLA_INVALID_INPUT: mark the groceries EBT may pay for first', 'nor a Store with nothing marked');
select is(jsonb_typeof(api.outlet_settings(pg_temp.id('a0c1')) -> 'ebt_snap'), 'null', 'the Kitchen has no such setting');
insert into t_n (name, j) select 'marked', api.mark_snap_groceries(pg_temp.id('a0c2')) -> 'ebt_snap';
select ok((pg_temp.j('marked') ->> 'marked')::int >= 2 and (pg_temp.j('marked') ->> 'unmarked_groceries')::int = 0,
          'the tax-free groceries can be marked at once');
select throws_like($$ select api.save_offering(jsonb_build_object('id', pg_temp.id('d0002'), 'snap_eligible', true)) $$,
  'MAKOLA_INVALID_SCOPE%', 'a Kitchen item cannot be marked');
select lives_ok($$ select api.save_offering(jsonb_build_object('id', pg_temp.id('d0009'), 'snap_eligible', true)) $$,
  'a product is marked in its own form');
select lives_ok($$ select api.save_offering(jsonb_build_object('id', pg_temp.id('d000b'), 'snap_eligible', false)) $$,
  'and unmarked');
select is((api.save_ebt_snap(pg_temp.id('a0c2'), true) #>> '{ebt_snap,enabled}'), 'true', 'then it is turned on');
reset role;

-- ── EBT SNAP: what it pays, and the tax ──────────────────────────────────────
select pg_temp.as_user('both', (select token from t_dev));
set local role authenticated;
insert into t_n (name, j) select 'on', pg_temp.quote();
insert into t_n (name, n) select 'can', (pg_temp.j('on') ->> 'snap_eligible_cents')::bigint;
select is(pg_temp.n('can'),
          (select sum((l ->> 'line_subtotal_cents')::bigint)::bigint from jsonb_array_elements(pg_temp.j('on') -> 'lines') l
           where l ->> 'offering_id' in (pg_temp.id('d0009')::text, pg_temp.id('d000a')::text)),
          'EBT can pay for the two marked groceries, before tax');
select is(pg_temp.j('on') ->> 'total_cents', pg_temp.j('plain') ->> 'total_cents', 'being able to changes no total');
insert into t_n (name, j) select 'all', pg_temp.quote(jsonb_build_object('snap_cents', pg_temp.n('can')));
insert into t_n (name, n) select 'grocery tax', (select (l ->> 'tax_cents')::bigint
  from jsonb_array_elements(pg_temp.j('on') -> 'lines') l where l ->> 'offering_id' = pg_temp.id('d0009')::text);
select ok(pg_temp.n('grocery tax') > 0
          and (pg_temp.j('all') ->> 'total_cents')::bigint = pg_temp.n('total') - pg_temp.n('grocery tax'),
          'what it pays for has no tax; the rest keeps its own');
insert into t_n (name, j) select 'some', pg_temp.quote('{"snap_cents":300}');
select ok((pg_temp.j('some') ->> 'tax_cents')::bigint < (pg_temp.j('on') ->> 'tax_cents')::bigint
          and (pg_temp.j('some') ->> 'tax_cents')::bigint > (pg_temp.j('all') ->> 'tax_cents')::bigint,
          'a part goes to the taxed groceries first');
select throws_like($$ select pg_temp.quote(jsonb_build_object('snap_cents', pg_temp.n('can') + 1)) $$,
  'MAKOLA_INVALID_INPUT: EBT SNAP can pay at most%', 'never more than those groceries');

insert into t_n (name, j) select 'ebt', api.sell_at_counter(
  pg_temp.sale(pg_temp.id('5b02'), (pg_temp.j('all') ->> 'total_cents')::bigint),
  jsonb_build_array(pg_temp.t('ebt_snap', pg_temp.n('can')),
                    pg_temp.t('card_present', (pg_temp.j('all') ->> 'total_cents')::bigint - pg_temp.n('can'))));
select is((select (p.j ->> 'payment_status', p.j ->> 'total_cents', p.j ->> 'due_cents')::text from t_n p where p.name = 'ebt'),
          (select ('paid', pg_temp.j('all') ->> 'total_cents', '0')::text), 'EBT and a card pay the sale');
select throws_like($$ select api.sell_at_counter(
    pg_temp.sale(gen_random_uuid(), (pg_temp.j('all') ->> 'total_cents')::bigint),
    jsonb_build_array(pg_temp.t('card_present', (pg_temp.j('all') ->> 'total_cents')::bigint))) $$,
  'MAKOLA_PRICE_CHANGED%', 'the tax comes off only with an EBT payment');
reset role;
select is((select sum(i.snap_cents)::bigint from public.order_items i
           join public.fulfillment_groups g on g.id = i.fulfillment_group_id
           where g.order_id = (pg_temp.j('ebt') ->> 'id')::uuid),
          (select p.amount_cents from public.payments p
           where p.order_id = (pg_temp.j('ebt') ->> 'id')::uuid and p.method = 'ebt_snap'),
          'the lines say what EBT paid of each');

select * from finish();
rollback;
