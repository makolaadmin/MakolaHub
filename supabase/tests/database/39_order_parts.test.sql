-- One order, two parts (0077-0079; roadmap M5.4; ADR-083, ADR-090): a mixed order gets one
-- "ready" email, one reminder and one deadline; packing staff take out a missing item; the
-- customer owes only for what is left; a card payment is refunded the difference at once;
-- a refund of one part needs payments.refund for that part's outlet only.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(35);

update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- Both outlets open around the clock, online, pickup, no auto-accept.
delete from public.division_location_special_hours where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
delete from public.division_location_hours where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select o, d, '00:00', '24:00' from unnest(array[pg_temp.id('a0c1'), pg_temp.id('a0c2')]) o, generate_series(0, 6) d;
update public.division_locations
set ordering_paused_until = null, online_ordering_enabled = true, pickup_enabled = true, auto_accept_online = false,
    collection_deadline_minutes = 60, require_payment_before_handover = false
where id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));

-- Staff, as in 20_online_payments.
create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_staff(p_name text, p_role text, p_division text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@test.invalid',
          '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status, contact_email)
  values (v_auth, 's39-' || p_name, initcap(p_name), 'active', p_name || '@staff.test.invalid') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select v_staff, r.id, pg_temp.id(p_division), pg_temp.id('1') from public.roles r where r.key = p_role;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.as_user(p_name text, p_aal text default 'aal1', p_totp_ago integer default null)
returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'amr', case when p_totp_ago is null then '[{"method":"password","timestamp":1}]'::jsonb
                       else jsonb_build_array(jsonb_build_object(
                              'method', 'totp', 'timestamp', extract(epoch from now())::bigint - p_totp_ago)) end,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.as_server() returns void language sql as $$
  select set_config('request.jwt.claims', '', true), set_config('request.headers', '{}', true);
$$;
select pg_temp.add_staff('kstaff', 'division_staff', 'd1');
select pg_temp.add_staff('sstaff', 'division_staff', 'd2');
select pg_temp.add_staff('kmgr', 'division_manager', 'd1');
select pg_temp.add_staff('smgr', 'division_manager', 'd2');

-- A mixed order from the main site: 2 Kitchen items, 3 groceries, pickup as soon as possible.
create function pg_temp.line(p_div text, p_slug text, p_quantity numeric) returns jsonb language sql stable as $$
  select jsonb_build_object('division_id', pg_temp.id(p_div), 'offering_id', o.id, 'variant_id', v.id, 'quantity', p_quantity)
  from public.division_offerings o join public.products p on p.id = o.product_id and p.slug = p_slug
  join public.product_variants v on v.product_id = p.id and v.archived_at is null
  where o.division_id = pg_temp.id(p_div) order by v.id limit 1;
$$;
create temp table t_orders (name text primary key, order_id uuid not null);
create function pg_temp.place(p_name text) returns void language sql as $$
  insert into t_orders
  select p_name, (api.place_order(jsonb_build_object(
    'channel', 'online', 'origin_app', 'landing', 'idempotency_key', gen_random_uuid(),
    'customer', jsonb_build_object('name', 'Ama Parts', 'email', p_name || '.parts@test.invalid'),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup'),
                                jsonb_build_object('division_id', pg_temp.id('d2'), 'method', 'pickup')),
    'lines', jsonb_build_array(pg_temp.line('d1', 'bottled-water', 2), pg_temp.line('d2', 'chin-chin', 3))))
    ->> 'order_id')::uuid;
$$;
create function pg_temp.o(p_name text) returns uuid language sql as $$ select order_id from t_orders where name = p_name; $$;
create function pg_temp.g(p_name text, p_div text) returns public.fulfillment_groups language sql as $$
  select * from public.fulfillment_groups where order_id = pg_temp.o(p_name) and division_id = pg_temp.id(p_div);
$$;
create function pg_temp.item(p_name text, p_div text) returns public.order_items language sql as $$
  select * from public.order_items where fulfillment_group_id = (pg_temp.g(p_name, p_div)).id;
$$;
create function pg_temp.move(p_name text, p_div text, p_to text) returns jsonb language sql volatile as $$
  select api.transition_fulfillment((pg_temp.g(p_name, p_div)).id, p_to::public.fulfillment_status,
                                    (pg_temp.g(p_name, p_div)).version, case when p_to = 'cancelled' then 'Out of stock' end);
$$;
create function pg_temp.to_ready(p_name text, p_div text) returns void language plpgsql as $$
begin
  perform pg_temp.move(p_name, p_div, 'accepted');
  if exists (select 1 from public.order_items i where i.fulfillment_group_id = (pg_temp.g(p_name, p_div)).id
             and i.requires_preparation) then
    perform pg_temp.move(p_name, p_div, 'preparing');
  end if;
  perform pg_temp.move(p_name, p_div, 'ready');
end $$;
create function pg_temp.remove(p_name text, p_quantity numeric, p_version integer default null) returns jsonb
language sql volatile as $$
  select api.remove_order_item((pg_temp.item(p_name, 'd2')).id, p_quantity, 'Out of stock on the shelf',
                               coalesce(p_version, (pg_temp.g(p_name, 'd2')).version));
$$;
create function pg_temp.mail(p_name text, p_kind text) returns integer language sql as $$
  select count(*)::int from public.notification_outbox
  where order_id = pg_temp.o(p_name) and kind = p_kind and status <> 'withdrawn';
$$;

select pg_temp.place('m');

-- ── One "ready" email, one deadline ──────────────────────────────────────────────────────
select pg_temp.as_user('kstaff');
select pg_temp.to_ready('m', 'd1');
select is(pg_temp.mail('m', 'order_ready'), 0, 'the Kitchen part alone being ready sends no email');
select is(private.collect_by(pg_temp.g('m', 'd1')), null, 'and starts no collection deadline');
select pg_temp.as_user('sstaff');
select pg_temp.to_ready('m', 'd2');
select is(pg_temp.mail('m', 'order_ready'), 1, 'the last part ready sends one email');
select is((select fulfillment_group_id from public.notification_outbox
           where order_id = pg_temp.o('m') and kind = 'order_ready'), null, 'for the whole order');
select ok(private.collect_by(pg_temp.g('m', 'd1')) is not null
          and private.collect_by(pg_temp.g('m', 'd1')) = private.collect_by(pg_temp.g('m', 'd2')),
          'both parts share one deadline');
select is(private.collect_by(pg_temp.g('m', 'd2')),
          (pg_temp.g('m', 'd2')).ready_at + interval '60 minutes', 'which starts when the last part was ready');

-- ── Taking out a missing item ────────────────────────────────────────────────────────────
select pg_temp.as_user('kstaff');
select throws_like($$ select pg_temp.remove('m', 1) $$, 'MAKOLA_FORBIDDEN%',
                   'Kitchen staff cannot take an item out of the Store part');
select pg_temp.as_user('sstaff');
select throws_like($$ select pg_temp.remove('m', 1, 1) $$, 'MAKOLA_STALE%', 'a stale screen gets "Already updated"');
select throws_like($$ select pg_temp.remove('m', 1.5) $$, 'MAKOLA_INVALID_INPUT%', 'whole items only');
create temp table t_r1 as select pg_temp.remove('m', 1) as r;
select is((select count(*)::int from public.order_item_removals where order_id = pg_temp.o('m')), 1,
          'packing staff take one out');
select ok((select r.total_cents = r.subtotal_cents - r.discount_cents + r.tax_cents
                  and r.subtotal_cents = round((pg_temp.item('m', 'd2')).line_subtotal_cents / 3.0)
           from public.order_item_removals r where r.order_id = pg_temp.o('m')),
          'at the line''s own price, a third of it');
select is((pg_temp.g('m', 'd2')).version, (select (r ->> 'version')::int from t_r1), 'the part''s version moves on');
select pg_temp.remove('m', 1);
select ok((select sum(r.subtotal_cents) = round((pg_temp.item('m', 'd2')).line_subtotal_cents * 2 / 3.0)
                  and sum(r.tax_cents) = round((pg_temp.item('m', 'd2')).tax_cents * 2 / 3.0)
           from public.order_item_removals r where r.order_id = pg_temp.o('m')),
          'two out of three add up to two thirds of the line, to the cent');
select throws_like($$ select pg_temp.remove('m', 1) $$, '%cancel it instead%',
                   'the last item of a part is not taken out: the part is cancelled instead');
select is(pg_temp.mail('m', 'order_adjusted'), 1, 'the customer gets one email for both changes');
select is(private.order_due_cents(pg_temp.o('m')),
          (select (o.total_cents - sum(r.total_cents))::bigint from public.orders o
           join public.order_item_removals r on r.order_id = o.id where o.id = pg_temp.o('m') group by o.total_cents),
          'and owes only for what is left');
select is((select (i -> 'removed' ->> 'quantity')::numeric
           from jsonb_array_elements(api.outlet_order((pg_temp.g('m', 'd2')).id) -> 'items') i), 2::numeric,
          'the order page shows what was taken out');
select is((select (t -> 'items' -> 0 ->> 'quantity')::numeric::int || '/' || jsonb_array_length(t -> 'removed')
           from (select private.kds_ticket(pg_temp.g('m', 'd2'), '{}') as t) x), '1/2',
          'the display shows one left to pack, and the two taken out');

-- ── One reminder, then not collected ─────────────────────────────────────────────────────
select pg_temp.as_server();
update public.fulfillment_groups set ready_at = now() - interval '40 minutes' where order_id = pg_temp.o('m');
select private.expire_uncollected();
select is(pg_temp.mail('m', 'pickup_reminder'), 1, 'one reminder for the order, halfway');
select is((select fulfillment_group_id from public.notification_outbox
           where order_id = pg_temp.o('m') and kind = 'pickup_reminder'), null, 'for the whole order');
update public.fulfillment_groups set ready_at = now() - interval '2 hours' where order_id = pg_temp.o('m');
select private.expire_uncollected();
select is((select array_agg(status::text || ':' || charge_kept order by label) from public.fulfillment_groups
           where order_id = pg_temp.o('m')), array['cancelled:true', 'cancelled:true'],
          'past the deadline both parts are cancelled together, and keep their charge');
select is(private.order_owed_cents(pg_temp.o('m')),
          (select (o.total_cents - sum(r.total_cents))::bigint from public.orders o
           join public.order_item_removals r on r.order_id = o.id where o.id = pg_temp.o('m') group by o.total_cents),
          'not collected: still owed');

-- ── A card payment gets the difference back at once ──────────────────────────────────────
select pg_temp.place('c');
update public.payments set status = 'cancelled' where order_id = pg_temp.o('c') and status = 'pending';
insert into public.payments (order_id, method, status, amount_cents, provider, expires_at, succeeded_at)
select id, 'card_online', 'succeeded', total_cents, 'stripe', now() + interval '30 minutes', now()
from public.orders where id = pg_temp.o('c');
select private.refresh_payment_status(pg_temp.o('c'));
select is((select payment_status::text from public.orders where id = pg_temp.o('c')), 'paid', 'a mixed order paid by card');

select pg_temp.as_user('sstaff');
select pg_temp.move('c', 'd2', 'accepted');
select pg_temp.remove('c', 1);
select is((select f.amount_cents from public.refunds f where f.order_id = pg_temp.o('c')),
          (select r.total_cents from public.order_item_removals r where r.order_id = pg_temp.o('c')),
          'an item taken out is refunded automatically, to the cent');
select ok((select f.kind::text = 'order_change' and f.order_item_removal_id is not null and f.status = 'requested'
           from public.refunds f where f.order_id = pg_temp.o('c')), 'as a refund that follows a change');

select pg_temp.as_user('kmgr');
select pg_temp.move('c', 'd1', 'cancelled');
select is((select f.amount_cents from public.refunds f
           where f.order_id = pg_temp.o('c') and f.fulfillment_group_id = (pg_temp.g('c', 'd1')).id),
          (pg_temp.g('c', 'd1')).total_cents, 'a cancelled part is refunded automatically');
select is((select sum(f.amount_cents) from public.refunds f where f.order_id = pg_temp.o('c'))::bigint,
          (select p.amount_cents from public.payments p where p.order_id = pg_temp.o('c') and p.status = 'succeeded')
            - private.order_owed_cents(pg_temp.o('c')),
          'the refunds bring the payment down to what is owed');
select is(pg_temp.mail('c', 'order_adjusted'), 1, 'one email tells the customer');
select is((select status::text from public.fulfillment_groups where id = (pg_temp.g('c', 'd2')).id), 'accepted',
          'the other part carries on');
select is(private.order_due_cents(pg_temp.o('c')), 0::bigint, 'nothing is due at pickup');
select is((select count(*)::int from public.refunds where order_id = pg_temp.o('c')), 2,
          'cancelling again refunds nothing more')
  from (select private.refund_excess(pg_temp.o('c'), null, null, 'again')) x;

-- ── A refund of one part needs that part's outlet only ───────────────────────────────────
select pg_temp.as_user('smgr', 'aal2', 10);
select throws_like(format($$ select api.request_refund(%L, 'Goodwill') $$, pg_temp.o('c')), 'MAKOLA_FORBIDDEN%',
                   'a Store manager cannot refund the whole order');
create temp table t_part as select api.request_refund(pg_temp.o('c'), 'Goodwill', (pg_temp.g('c', 'd2')).id) as r;
select is((select (r ->> 'amount_cents')::bigint from t_part), private.group_owed_cents(pg_temp.g('c', 'd2')),
          'but can refund the Store part, up to what it holds');
select is((select fulfillment_group_id from public.refunds where id = (select (r ->> 'refund_id')::uuid from t_part)),
          (pg_temp.g('c', 'd2')).id, 'recorded against that part');
select throws_like(format($$ select api.request_refund(%L, 'Again', %L) $$, pg_temp.o('c'), (pg_temp.g('c', 'd2')).id),
                   '%already refunded%', 'and only once');

select * from finish();
rollback;
