-- Requests between a shop server and the online system, the 72-hour limit, the flags and the
-- file rules (0173; ADR-157). One database plays both sides: private.deployment is switched.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(53);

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
create function pg_temp.assign(p_name text, p_role text, p_division text) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id('1')
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
create function pg_temp.as_user(p_name text, p_aal text default 'aal2') returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.as_device(p_token text) returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.jwt.claims', '', true),
         set_config('request.headers', json_build_object('x-makola-device-token', p_token)::text, true);
$$;
-- A guest's online Kitchen order.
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
-- An event as a site's outbox would send it.
create function pg_temp.event(p_table text, p_op text, p_row jsonb, p_id uuid default gen_random_uuid())
returns jsonb language sql as $$
  select jsonb_build_object('event_id', p_id, 'seq', 1, 'aggregate_type', p_table, 'aggregate_id', p_row -> 'id',
                            'aggregate_version', 1, 'event_type', p_op, 'payload', p_row,
                            'payload_hash', encode(extensions.digest(p_row::text, 'sha256'), 'hex'));
$$;

select pg_temp.add_user('askmgr');
select pg_temp.add_user('askcook');
select pg_temp.add_user('askadmin');
select pg_temp.assign('askmgr', 'division_manager', 'kitchen');
select pg_temp.assign('askcook', 'division_staff', 'kitchen');
insert into public.staff_role_assignments (staff_member_id, role_id)
select u.staff_id, r.id from t_users u, public.roles r where u.name = 'askadmin' and r.key = 'platform_admin';

create temp table t (name text primary key, value jsonb);
grant select on t_users to anon, authenticated;
grant all on t to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- A shop server for the location, paired and live.
select pg_temp.as_user('askadmin');
set local role authenticated;
insert into t select 'site', api.create_site(jsonb_build_object('location_id', pg_temp.id('1'), 'code', 'ask-t'));
reset role;
create function pg_temp.site() returns uuid language sql stable security definer as $$
  select (value ->> 'site_id')::uuid from t where name = 'site';
$$;
grant execute on function pg_temp.site() to anon, authenticated;
select pg_temp.as_device('');
set local role anon;
insert into t select 'pair', api.device_pair((select value ->> 'pairing_code' from t where name = 'site'), '{}', 'site_server');
reset role;
update public.sites set status = 'active', last_contact_at = now() where id = pg_temp.site();
select pg_temp.as_device('');

create function pg_temp.val(p_name text, p_key text) returns text language sql stable security definer as $$
  select value ->> p_key from t where name = p_name;
$$;
-- The order's only part, as stored.
create function pg_temp.part(p_name text) returns public.fulfillment_groups language sql stable security definer as $$
  select g from public.fulfillment_groups g where g.order_id = (pg_temp.val(p_name, 'order_id'))::uuid;
$$;
-- The other side carries a request out, as its half of the sync does (one database plays both).
create function pg_temp.at_shop(p_request text) returns void language plpgsql security definer as $$
begin
  perform pg_temp.as_device('');
  update private.deployment set site_id = pg_temp.site();
  perform sync.run_request((pg_temp.val(p_request, 'request_id'))::uuid);
  update private.deployment set site_id = null;
end $$;
create function pg_temp.answer(p_request text) returns text language sql stable security definer as $$
  select case when a.ok then 'ok' else a.error end from public.site_request_results a
  where a.request_id = (pg_temp.val(p_request, 'request_id'))::uuid;
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ── Online Admin changes an order the shop holds ─────────────────────────────
insert into t select 'order', pg_temp.online_order();
set constraints all immediate;
select is((pg_temp.part('order')).owner_site_id, pg_temp.site(), 'the shop holds the order');
select pg_temp.as_user('askcook');
set local role authenticated;
select throws_like($$ select api.transition_fulfillment((pg_temp.part('order')).id, 'accepted', (pg_temp.part('order')).version) $$,
                   'MAKOLA_NOT_OWNER%', 'online, nobody changes it directly');
insert into t select 'accept', api.request_shop_change((pg_temp.part('order')).id, 'transition',
  jsonb_build_object('to', 'accepted', 'version', (pg_temp.part('order')).version));
select is(api.site_request((pg_temp.val('accept', 'request_id'))::uuid) ->> 'answered', 'false', 'the shop is asked, and has not answered');
select throws_like($$ select api.request_shop_change((pg_temp.part('order')).id, 'release_now', '{"version":1}') $$,
                   'MAKOLA_CONFLICT%', 'one change at a time');
select is(api.order_requests((pg_temp.val('order', 'order_id'))::uuid) -> 0 ->> 'state', 'waiting', 'the order shows that it waits');
reset role;
select is((select count(*)::int from sync.change_log where site_id = pg_temp.site() and entity = 'site_requests'), 1,
          'the request goes down to that shop');
select is((select permissions @> array['orders.fulfill', 'orders.view'] and not 'orders.cancel.after_accept' = any (permissions)
           from public.site_requests where id = (pg_temp.val('accept', 'request_id'))::uuid), true,
          'with what the person may do there, and nothing more');
select pg_temp.at_shop('accept');
select is(pg_temp.answer('accept'), 'ok', 'the shop carries it out');
select is((pg_temp.part('order')).status::text, 'accepted', 'and the order is accepted');
select is((select e.actor_kind::text || '/' || e.actor_id from public.order_events e
           where e.order_id = (pg_temp.val('order', 'order_id'))::uuid and e.to_status = 'accepted'),
          'staff/' || (select staff_id from t_users where name = 'askcook'), 'in the name of the person who asked');
select is((select owner_site_id from public.site_request_results where request_id = (pg_temp.val('accept', 'request_id'))::uuid),
          pg_temp.site(), 'the answer is the shop''s row, so it goes up');
select is(coalesce(current_setting('makola.request_id', true), ''), '', 'nothing of the request is left behind');
select pg_temp.at_shop('accept');
select is((select count(*)::int from public.order_events where order_id = (pg_temp.val('order', 'order_id'))::uuid
           and to_status = 'accepted'), 1, 'the same request twice does nothing twice');

select pg_temp.as_user('askcook');
set local role authenticated;
select is(api.site_request((pg_temp.val('accept', 'request_id'))::uuid) ->> 'ok', 'true', 'the person sees the answer');
insert into t select 'stale', api.request_shop_change((pg_temp.part('order')).id, 'transition',
  jsonb_build_object('to', 'preparing', 'version', (pg_temp.part('order')).version - 1));
reset role;
select pg_temp.at_shop('stale');
select matches(pg_temp.answer('stale'), '^MAKOLA_STALE', 'a change made on an old page is refused at the shop');
select pg_temp.as_user('askcook');
set local role authenticated;
select is(api.order_requests((pg_temp.val('order', 'order_id'))::uuid) -> 0 ->> 'state', 'refused', 'and the order says so');
insert into t select 'cancel', api.request_shop_change((pg_temp.part('order')).id, 'transition',
  jsonb_build_object('to', 'cancelled', 'version', (pg_temp.part('order')).version, 'reason', 'Out of rice'));
reset role;
select pg_temp.at_shop('cancel');
select matches(pg_temp.answer('cancel'), '^MAKOLA_FORBIDDEN', 'kitchen staff cannot cancel an accepted order this way either');

-- An old request is not acted on.
insert into public.site_requests (site_id, location_id, division_location_id, kind, order_id, fulfillment_group_id, args,
                                  staff_id, permissions, created_at)
select pg_temp.site(), pg_temp.id('1'), pg_temp.id('a0c1'), 'transition', (pg_temp.val('order', 'order_id'))::uuid,
       (pg_temp.part('order')).id, jsonb_build_object('to', 'preparing', 'version', (pg_temp.part('order')).version),
       (select staff_id from t_users where name = 'askcook'), array['orders.view', 'orders.fulfill'], now() - interval '11 minutes';
insert into t select 'late', jsonb_build_object('request_id', id) from public.site_requests
where created_at < now() - interval '10 minutes' and order_id = (pg_temp.val('order', 'order_id'))::uuid;
select pg_temp.at_shop('late');
select is((pg_temp.part('order')).status::text || ': ' || pg_temp.answer('late'),
          'accepted: MAKOLA_STALE: the shop was out of touch, so nothing was changed', 'a request older than ten minutes changes nothing');
select throws_like($$ update public.site_requests set kind = 'release_now' $$, 'MAKOLA_IMMUTABLE%', 'a request never changes');
select set_config('makola.request_id', pg_temp.val('late', 'request_id'), true);
select ok(private.request_staff_id() is null and not exists (select 1 from private.request_grants()),
          'online, a request made there is nobody''s right to anything');
select set_config('makola.request_id', '', true);

-- ── A customer cancels an order the shop holds ───────────────────────────────
set constraints all deferred;
insert into t select 'mine', pg_temp.online_order();
set constraints all immediate;
select pg_temp.as_device('');
set local role anon;
insert into t select 'asked', api.cancel_order_by_token(pg_temp.val('mine', 'public_token'));
select lives_ok($$ select api.cancel_order_by_token(pg_temp.val('mine', 'public_token')) $$, 'asking twice is harmless');
reset role;
select is(pg_temp.val('asked', 'cancel_asked'), 'true', 'the customer''s cancellation is passed to the shop');
insert into t select 'customer', jsonb_build_object('request_id', id) from public.site_requests
where kind = 'customer_cancel' and order_id = (pg_temp.val('mine', 'order_id'))::uuid;
select is((select count(*)::int from t where name = 'customer'), 1, 'once');
select pg_temp.at_shop('customer');
select is((pg_temp.part('mine')).status::text || '/' || (pg_temp.part('mine')).cancel_reason, 'cancelled/Cancelled by the customer',
          'and the shop cancels it for them');

-- ── The shop pauses its online orders ────────────────────────────────────────
update private.deployment set site_id = pg_temp.site();
create temp table t_outbox as select coalesce(max(seq), 0) as seq from sync.outbox;
select pg_temp.as_user('askmgr');
set local role authenticated;
insert into t select 'pause', api.pause_online_ordering(pg_temp.id('a0c1'), 60);
reset role;
select is((select ordering_paused_until from public.division_locations where id = pg_temp.id('a0c1')), null,
          'at the shop, pausing changes nothing by itself');
select is((select count(*)::int from sync.outbox where seq > (select seq from t_outbox) and aggregate_type = 'site_requests'), 1,
          'the request waits to go up');
select pg_temp.as_user('askcook', 'aal1');
set local role authenticated;
select throws_like($$ select api.pause_online_ordering(pg_temp.id('b0c1'), 60) $$, 'MAKOLA_FORBIDDEN%',
                   'only for an outlet the person may pause');
reset role;
update private.deployment set site_id = null;
select pg_temp.as_device(pg_temp.val('pair', 'token'));
select private.require_site();
select sync.run_request((pg_temp.val('pause', 'request_id'))::uuid);
select is(pg_temp.answer('pause'), 'ok', 'online, the pause is made');
select ok((select ordering_paused_until between now() + interval '59 minutes' and now() + interval '61 minutes'
           from public.division_locations where id = pg_temp.id('a0c1')), 'for the hour asked');
select is((select actor_kind::text || '/' || actor_id from public.audit_logs where action = 'outlet.ordering_paused'
           order by occurred_at desc, id desc limit 1),
          'staff/' || (select auth_id from t_users where name = 'askmgr'), 'in the manager''s name, not the server''s');
select isnt(current_setting('makola.device_id', true), '', 'and the server is the caller again');
select ok((select count(*) > 0 from sync.change_log where site_id = pg_temp.site() and entity = 'division_locations'
           and payload ->> 'ordering_paused_until' is not null), 'the shop hears of it');
update private.deployment set site_id = pg_temp.site();
select pg_temp.as_user('askmgr');
set local role authenticated;
insert into t select 'resume', api.resume_online_ordering(pg_temp.id('a0c1'));
reset role;
update private.deployment set site_id = null;
select pg_temp.as_device('');
select set_config('makola.sync_apply', 'on', true);  -- keeps the time given
update public.staff_members set status = 'suspended', updated_at = now() - interval '1 hour'
where id = (select staff_id from t_users where name = 'askmgr');
select set_config('makola.sync_apply', '', true);
select sync.run_request((pg_temp.val('resume', 'request_id'))::uuid);
select matches(pg_temp.answer('resume'), '^MAKOLA_FORBIDDEN', 'someone suspended meanwhile is refused');

-- ── What a shop server may send ──────────────────────────────────────────────
select pg_temp.as_device(pg_temp.val('pair', 'token'));
set local role anon;
insert into t select 'ingest', api.sync_ingest(jsonb_build_object('events', jsonb_build_array(
  pg_temp.event('site_requests', 'insert', jsonb_build_object('id', gen_random_uuid(), 'site_id', gen_random_uuid(),
    'location_id', pg_temp.id('1'), 'division_location_id', pg_temp.id('a0c1'), 'kind', 'pause_online',
    'args', '{}'::jsonb, 'permissions', '[]'::jsonb, 'created_at', now(), 'owner_site_id', pg_temp.site(), 'origin', 'site')),
  pg_temp.event('site_request_results', 'insert', jsonb_build_object('request_id', gen_random_uuid(),
    'site_id', pg_temp.site(), 'location_id', pg_temp.id('1'), 'ok', true, 'created_at', now(),
    'owner_site_id', pg_temp.site(), 'origin', 'site')),
  pg_temp.event('audit_logs', 'insert', jsonb_build_object('id', gen_random_uuid(), 'occurred_at', now(),
    'actor_kind', 'staff', 'actor_id', (select auth_id from t_users where name = 'askmgr'), 'location_id', pg_temp.id('1'),
    'action', 'product.price_checked', 'entity_type', 'test', 'owner_site_id', pg_temp.site(), 'origin', 'site')))));
reset role;
select is((select array_agg(r ->> 'result' order by n) from t, jsonb_array_elements(value -> 'results') with ordinality x(r, n)
           where name = 'ingest'), array['rejected', 'rejected', 'applied'],
          'it asks only for itself, and answers only what it was asked');

-- ── A PIN chosen at the shop's tablet ────────────────────────────────────────
update private.deployment set site_id = pg_temp.site();
select pg_temp.as_device('');
select api.set_tablet_pin((select auth_id from t_users where name = 'askcook'), '4826');
select ok((select pin_hash = extensions.crypt('4826', pin_hash) from private.staff_pins
           where staff_member_id = (select staff_id from t_users where name = 'askcook')), 'it works at the shop at once');
insert into t select 'pin', jsonb_build_object('request_id', id) from public.site_requests where kind = 'set_pin';
update private.deployment set site_id = null;
delete from private.staff_pins where staff_member_id = (select staff_id from t_users where name = 'askcook');
select sync.run_request((pg_temp.val('pin', 'request_id'))::uuid);
select is(pg_temp.answer('pin'), 'ok', 'the online system keeps it');
select ok((select pin_hash = extensions.crypt('4826', pin_hash) from private.staff_pins
           where staff_member_id = (select staff_id from t_users where name = 'askcook')), 'the same PIN');
update private.staff_pins set pin_hash = 'newer', set_at = now() + interval '1 minute'
where staff_member_id = (select staff_id from t_users where name = 'askcook');
select private.keep_pin(r) from public.site_requests r where r.id = (pg_temp.val('pin', 'request_id'))::uuid;
select is((select pin_hash from private.staff_pins where staff_member_id = (select staff_id from t_users where name = 'askcook')),
          'newer', 'a newer one stays');
select throws_like(format($$ select private.keep_pin(jsonb_populate_record(r, jsonb_build_object('staff_id', %L::text)))
                             from public.site_requests r where r.kind = 'set_pin' $$, (select staff_id from t_users where name = 'askadmin')),
                   'MAKOLA_FORBIDDEN%', 'and only for the shop''s own people');

-- ── Flags ────────────────────────────────────────────────────────────────────
select set_config('makola.sync_apply', 'on', true);
update public.orders set origin = 'site' where id = (pg_temp.val('order', 'order_id'))::uuid;
update public.offering_prices set effective = tstzrange(lower(effective), now() - interval '1 hour')
where id = (select offering_price_id from public.order_items where fulfillment_group_id = (pg_temp.part('order')).id limit 1)
  and lower(effective) < now() - interval '1 hour';
select set_config('makola.sync_apply', '', true);
select sync.flag_old_price(s, i) from public.sites s, public.order_items i
where s.id = pg_temp.site() and i.fulfillment_group_id = (pg_temp.part('order')).id;
select sync.flag_old_price(s, i) from public.sites s, public.order_items i
where s.id = pg_temp.site() and i.fulfillment_group_id = (pg_temp.part('order')).id;
select is((select array_agg(kind order by kind) from public.review_flags where site_id = pg_temp.site()),
          array['permission_revoked', 'stale_price'], 'work after someone was suspended and a sale at an old price are flagged, once');
select pg_temp.as_user('askcook');
set local role authenticated;
select is(api.site_flags(pg_temp.site()), '[]'::jsonb, 'kitchen staff do not see them');
select throws_like($$ select api.resolve_site_flags(pg_temp.site(), '{}') $$, 'MAKOLA_FORBIDDEN%', 'nor close them');
reset role;
select pg_temp.as_user('askadmin');
set local role authenticated;
select is((select array_agg(f ->> 'name' order by f ->> 'kind') from jsonb_array_elements(api.site_flags(pg_temp.site())) f),
          array['Askmgr', null], 'the admin sees who');
select is(api.resolve_site_flags(pg_temp.site(), (select array_agg((f ->> 'id')::uuid)
                                                  from jsonb_array_elements(api.site_flags(pg_temp.site())) f)), 2,
          'and closes them');
select is(api.site_flags(pg_temp.site()), '[]'::jsonb, 'then nothing is left to check');
reset role;

-- ── 72 hours without contact ─────────────────────────────────────────────────
insert into sync.agent_state (key, value) values ('last_success_at', (now() - interval '71 hours')::text)
on conflict (key) do update set value = excluded.value;
update private.deployment set site_id = pg_temp.site();
select pg_temp.as_user('askadmin');
select ok(private.has_permission('payments.refund', pg_temp.id('a0c1')), 'after 71 hours, the shop still works in full');
update sync.agent_state set value = (now() - interval '73 hours')::text where key = 'last_success_at';
select ok(not private.has_permission('payments.refund', pg_temp.id('a0c1'))
          and private.has_permission('orders.fulfill', pg_temp.id('a0c1')),
          'after 73, what needs two-step sign-in is off and the daily work goes on');
update private.deployment set site_id = null;
select ok(private.has_permission('payments.refund', pg_temp.id('a0c1')), 'online, nothing changes');

-- ── Files ────────────────────────────────────────────────────────────────────
select ok(not exists (select 1 from public.product_images i where i.storage_path not in (select sync.picture_paths())),
          'every product picture is named for the shop server');
select pg_temp.as_device(pg_temp.val('pair', 'token'));
set local role anon;
select lives_ok(format($$ insert into storage.objects (bucket_id, name) values ('stock-invoices', 'deliveries/%s/%s.pdf') $$,
                       pg_temp.id('a0c1'), gen_random_uuid()), 'with its token, the server stores an invoice of its own outlet');
select throws_ok(format($$ insert into storage.objects (bucket_id, name) values ('stock-invoices', 'deliveries/%s/%s.pdf') $$,
                        gen_random_uuid(), gen_random_uuid()), '42501', null, 'and of no other');
select is((select count(*)::int from storage.objects), 0, 'it reads none');
reset role;

select ok((select 'enable_nestloop=off' = any (proconfig) from pg_proc where oid = 'sync.position(uuid)'::regprocedure),
          'a new shop''s first rows are numbered without a nested loop');

select * from finish();
rollback;
