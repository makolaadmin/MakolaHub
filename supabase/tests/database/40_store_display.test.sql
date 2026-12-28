-- The Store's packing display (0083; roadmap M5.5; ADR-083 §3, ADR-095): a Store manager adds
-- and pairs Store displays, never Kitchen ones; a Store screen shows the Store's part of an
-- order and never the Kitchen's, and the reverse; "Start packing" accepts and starts in one
-- step; ticks are saved and never change the order; a mixed order's Store ticket says how
-- far the Kitchen part is, and changes when it moves.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(30);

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
set ordering_paused_until = null, online_ordering_enabled = true, pickup_enabled = true, auto_accept_online = false
where id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));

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
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 's40-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select v_staff, r.id, pg_temp.id(p_division), pg_temp.id('1') from public.roles r where r.key = p_role;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
-- Signed in with the authenticator code: managing displays needs two-step verification.
create function pg_temp.as_user(p_name text) returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal2',
           'amr', jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)),
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create temp table t_dev (name text primary key, device_id uuid, code text, token text);
create function pg_temp.as_device(p_name text) returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.jwt.claims', '', true),
         set_config('request.headers', json_build_object('x-makola-device-token',
                                                         (select token from t_dev where name = p_name))::text, true);
$$;
select pg_temp.add_staff('kmgr', 'division_manager', 'd1');
select pg_temp.add_staff('smgr', 'division_manager', 'd2');

-- ── Who adds which display ───────────────────────────────────────────────────────────────
select pg_temp.as_user('smgr');
select lives_ok($$
  insert into t_dev (name, device_id, code)
  select 'packing', (r ->> 'device_id')::uuid, r ->> 'pairing_code'
  from api.create_device('kds_display', pg_temp.id('1'), pg_temp.id('a0c2'), 'Packing bench') r $$,
  'a Store manager adds a Store display');
select throws_like($$ select api.create_device('kds_display', pg_temp.id('1'), pg_temp.id('a0c1'), 'Grill') $$,
                   '%displays.manage at this outlet%', 'but not a Kitchen display');
insert into t_dev (name, device_id, code)
select 'shelf', (r ->> 'device_id')::uuid, r ->> 'pairing_code'
from api.create_device('kds_display', pg_temp.id('1'), pg_temp.id('a0c2'), 'Shelf TV') r;
select pg_temp.as_user('kmgr');
select throws_like($$ select api.create_device('kds_display', pg_temp.id('1'), pg_temp.id('a0c2'), 'Bench') $$,
                   '%displays.manage at this outlet%', 'and a Kitchen manager adds no Store display');
insert into t_dev (name, device_id, code)
select 'pass', (r ->> 'device_id')::uuid, r ->> 'pairing_code'
from api.create_device('kds_display', pg_temp.id('1'), pg_temp.id('a0c1'), 'Pass') r;
select set_config('request.jwt.claims', '', true);
update t_dev set token = api.device_pair(code, '{}', 'kds_display') ->> 'token';
update public.kds_screens set mode = 'display' where device_id = (select device_id from t_dev where name = 'shelf');
select is((select count(*)::int from t_dev where char_length(token) = 43), 3, 'the three screens pair');

-- ── A mixed order: one Kitchen item, two grocery lines in two categories ────────────────
create function pg_temp.line(p_div text, p_slug text, p_quantity numeric) returns jsonb language sql stable as $$
  select jsonb_build_object('division_id', pg_temp.id(p_div), 'offering_id', o.id, 'variant_id', v.id, 'quantity', p_quantity)
  from public.division_offerings o join public.products p on p.id = o.product_id and p.slug = p_slug
  join public.product_variants v on v.product_id = p.id and v.archived_at is null
  where o.division_id = pg_temp.id(p_div) order by v.id limit 1;
$$;
create temp table t_order as
select (api.place_order(jsonb_build_object(
  'channel', 'online', 'origin_app', 'landing', 'idempotency_key', gen_random_uuid(),
  'customer', jsonb_build_object('name', 'Ama Packing', 'email', 'ama.packing@test.invalid'),
  'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup'),
                              jsonb_build_object('division_id', pg_temp.id('d2'), 'method', 'pickup')),
  'lines', jsonb_build_array(pg_temp.line('d1', 'bottled-water', 1), pg_temp.line('d2', 'chin-chin', 1),
                             pg_temp.line('d2', 'bottled-water', 2)))) ->> 'order_id')::uuid as order_id;
create function pg_temp.g(p_div text) returns public.fulfillment_groups language sql as $$
  select * from public.fulfillment_groups where order_id = (select order_id from t_order) and division_id = pg_temp.id(p_div);
$$;
create function pg_temp.item(p_slug text) returns uuid language sql as $$
  select i.id from public.order_items i join public.products p on p.id = i.product_id and p.slug = p_slug
  where i.fulfillment_group_id = (pg_temp.g('d2')).id;
$$;
-- The ticket of a group on the board of a screen.
create function pg_temp.ticket(p_screen text, p_group uuid) returns jsonb language plpgsql as $$
begin
  perform pg_temp.as_device(p_screen);
  return (select t from jsonb_array_elements(api.kds_board() -> 'groups') t where (t ->> 'id')::uuid = p_group);
end $$;
create function pg_temp.board_version(p_screen text) returns text language plpgsql as $$
begin
  perform pg_temp.as_device(p_screen);
  return api.kds_board() ->> 'board_version';
end $$;
create function pg_temp.line_of(p_ticket jsonb, p_item uuid) returns jsonb language sql as $$
  select l from jsonb_array_elements(p_ticket -> 'items') l where (l ->> 'id')::uuid = p_item;
$$;

-- ── Each screen sees its own part ────────────────────────────────────────────────────────
select ok(pg_temp.ticket('packing', (pg_temp.g('d2')).id) is not null
          and pg_temp.ticket('packing', (pg_temp.g('d1')).id) is null,
          'the Store screen shows the Store part, and never the Kitchen part');
select ok(pg_temp.ticket('pass', (pg_temp.g('d1')).id) is not null
          and pg_temp.ticket('pass', (pg_temp.g('d2')).id) is null,
          'the Kitchen screen shows the Kitchen part, and never the Store part');
select pg_temp.as_device('packing');
select is(api.kds_board() -> 'outlet' ->> 'division_code', 'store', 'the board says it serves the Store');
select is((pg_temp.ticket('packing', (pg_temp.g('d2')).id) -> 'other_groups' -> 0) - 'ready_by' - 'release_at' - 'ready_at',
          jsonb_build_object('division', 'Makola Kitchen', 'division_code', 'kitchen', 'items', 1, 'status', 'pending'),
          'the Store ticket says how far the Kitchen part is, and how many items, never which');
select is(pg_temp.line_of(pg_temp.ticket('packing', (pg_temp.g('d2')).id), pg_temp.item('bottled-water'))
            - 'id' - 'name' - 'variant' - 'notes' - 'modifiers' - 'requires_preparation',
          jsonb_build_object('quantity', 2, 'pieces', null, 'picked', false, 'category', 'Drinks', 'category_sort', 1),
          'each line carries its tick and the shop''s category, for the pick order');

-- ── Start packing, and ticks ─────────────────────────────────────────────────────────────
select pg_temp.as_device('packing');
select throws_like($$ select api.kds_pick(pg_temp.item('chin-chin'), true) $$, '%being packed%',
                   'lines are ticked only once packing has started');
create temp table t_v as select (pg_temp.g('d2')).version as v;
select pg_temp.as_device('packing');
select lives_ok($$ select api.kds_start((pg_temp.g('d2')).id, (select v from t_v)) $$,
                'Start packing on a new part');
select is((pg_temp.g('d2')).status::text || '/' || ((pg_temp.g('d2')).version - (select v from t_v)),
          'preparing/2', 'accepts and starts it in one step');
select pg_temp.as_device('packing');
select throws_like($$ select api.kds_start((pg_temp.g('d1')).id, (pg_temp.g('d1')).version) $$,
                   '%no such order group%', 'a Store screen starts no Kitchen part');

update t_v set v = (pg_temp.g('d2')).version;
create temp table t_before as
  select pg_temp.board_version('packing') as board, o.total_cents, o.payment_status::text as order_version
  from public.orders o where o.id = (select order_id from t_order);
select pg_temp.as_device('packing');
select lives_ok($$ select api.kds_pick(pg_temp.item('bottled-water'), true) $$, 'a packer ticks a line');
select pg_temp.as_device('packing');
select lives_ok($$ select api.kds_pick(pg_temp.item('bottled-water'), true) $$, 'ticking it twice is harmless');
select is((select count(*)::int from public.kds_item_picks where order_item_id = pg_temp.item('bottled-water')), 1,
          'and saves one tick');
select is(pg_temp.line_of(pg_temp.ticket('packing', (pg_temp.g('d2')).id), pg_temp.item('bottled-water')) -> 'picked',
          'true'::jsonb, 'the board shows it ticked, on every Store screen');
select isnt(pg_temp.board_version('packing'), (select board from t_before),
            'and changes, so the other screens refetch');
select is((select (pg_temp.g('d2')).version), (select v from t_v), 'a tick does not move the part');
select is((select o.total_cents || '/' || o.payment_status from public.orders o where o.id = (select order_id from t_order)),
          (select total_cents || '/' || order_version from t_before), 'or change the order');

select pg_temp.as_device('shelf');
select throws_like($$ select api.kds_pick(pg_temp.item('chin-chin'), true) $$, '%display-only%',
                   'a display-only screen ticks nothing');
select pg_temp.as_device('pass');
select throws_like($$ select api.kds_pick(pg_temp.item('chin-chin'), true) $$, '%no such item%',
                   'a Kitchen screen ticks no Store line');
select pg_temp.as_device('packing');
select api.kds_pick(pg_temp.item('bottled-water'), false);
select is((select count(*)::int from public.kds_item_picks where order_item_id = pg_temp.item('bottled-water')), 0,
          'untick removes it');

-- ── The Kitchen part moves: the Store ticket follows ─────────────────────────────────────
update t_before set board = pg_temp.board_version('packing');
select pg_temp.as_device('pass');
select lives_ok($$ select api.kds_start((pg_temp.g('d1')).id, (pg_temp.g('d1')).version) $$,
                'the Kitchen starts its part from its own screen');
select isnt(pg_temp.board_version('packing'), (select board from t_before),
            'the Store board changes when the Kitchen part moves');
select ok((pg_temp.ticket('packing', (pg_temp.g('d2')).id) -> 'other_groups' -> 0 ->> 'status') = 'preparing'
          and (pg_temp.ticket('packing', (pg_temp.g('d2')).id) -> 'other_groups' -> 0 ->> 'ready_by') is not null,
          'and says the Kitchen part is being made, and when it should be ready');

-- ── Packed ──────────────────────────────────────────────────────────────────────────────
select pg_temp.as_device('packing');
select api.kds_transition((pg_temp.g('d2')).id, 'ready', (pg_temp.g('d2')).version);
select pg_temp.as_device('packing');
select throws_like($$ select api.kds_pick(pg_temp.item('chin-chin'), true) $$, '%being packed%',
                   'once packed, lines are no longer ticked');
select is((select count(*)::int from public.notification_outbox
           where order_id = (select order_id from t_order) and kind = 'order_ready'), 0,
          'the groceries are packed, but the customer is not told "ready" while the food is cooking');

-- ── Paid at the counter: the boards change though no part moves (0085) ─────────────────
update t_before set board = pg_temp.board_version('packing');
insert into public.payments (order_id, method, status, amount_cents, succeeded_at, collected_by_staff_id)
select id, 'cash', 'succeeded', total_cents, now(), (select staff_id from t_users where name = 'smgr')
from public.orders where id = (select order_id from t_order);
select private.refresh_payment_status((select order_id from t_order));
select isnt(pg_temp.board_version('packing'), (select board from t_before),
            'a payment changes the Store board, so a packed ticket stops saying Unpaid');
select is(pg_temp.ticket('packing', (pg_temp.g('d2')).id) -> 'payment' ->> 'status', 'paid', 'and the ticket says Paid');

select * from finish();
rollback;
