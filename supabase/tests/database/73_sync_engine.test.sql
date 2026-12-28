-- The sync engine (0140; Phase L milestone L3; ADR-133): trigger guards, the
-- cloud's change log and its numbering, registering a site, a site calling in,
-- ingest (applied, duplicate, rejected), handing online orders to an active site,
-- the cloud refusing till orders and pausing online ones, and the site's half
-- (capture, upload bookkeeping, the replica rule). One database plays both sides:
-- private.deployment is switched to the site for the last part.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(50);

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

select pg_temp.add_user('syncmgr');
select pg_temp.add_user('synckitchen');
select pg_temp.add_user('syncadmin');
select pg_temp.assign('syncmgr', 'location_manager', null);
select pg_temp.assign('synckitchen', 'division_staff', 'kitchen');
insert into public.staff_role_assignments (staff_member_id, role_id)
select u.staff_id, r.id from t_users u, public.roles r where u.name = 'syncadmin' and r.key = 'platform_admin';

create temp table t (name text primary key, value jsonb);
grant select on t_users to anon, authenticated;
grant all on t to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ── Guards ───────────────────────────────────────────────────────────────────
select is((select count(*)::int from pg_trigger tr join pg_class c on c.oid = tr.tgrelid
           join sync.ownership_rules o on o.table_name = c.relname
           where c.relnamespace = 'public'::regnamespace and not tr.tgisinternal and o.rule <> 'local'
             and tr.tgfoid not in ('private.assert_owner'::regproc, 'private.assert_cloud_owner'::regproc,
                                   'sync.capture_up'::regproc, 'sync.capture_down'::regproc)
             and pg_get_triggerdef(tr.oid) !~ 'sync_applying'), 0,
          'every trigger on a replicated table is skipped while copied rows are applied (sync.guard_triggers)');
select is((select count(*)::int from sync.ownership_rules o
           where o.rule = 'site' and not exists (select 1 from pg_trigger tr
             where tr.tgrelid = ('public.' || o.table_name)::regclass and tr.tgfoid = 'sync.capture_up'::regproc)), 0,
          'every site-owned table is captured for upload');

-- ── No site: nothing changes ─────────────────────────────────────────────────
create temp table t_counts as select (select count(*) from sync.change_log) as log, (select count(*) from sync.outbox) as outbox;
select pg_temp.online_order();
select is((select count(*) from sync.change_log), (select log from t_counts), 'with no site, an order writes no change log');
select is((select count(*) from sync.outbox), (select outbox from t_counts), 'nor an outbox event');

-- ── Registering a site ───────────────────────────────────────────────────────
select pg_temp.as_user('synckitchen');
set local role authenticated;
select throws_ok($$ select api.create_site(jsonb_build_object('location_id', pg_temp.id('1'), 'code', 'bellfort-t')) $$,
                 'P0001', null, 'kitchen staff cannot register a site');
reset role;
select pg_temp.as_user('syncmgr');
set local role authenticated;
select throws_ok($$ select api.create_site(jsonb_build_object('location_id', pg_temp.id('1'), 'code', 'bellfort-t')) $$,
                 'P0001', 'MAKOLA_FORBIDDEN: only the admin sets up a shop server',
                 'nor the location manager: only the admin registers a site (0160, D-5)');
reset role;
select pg_temp.as_user('syncadmin');
set local role authenticated;
select throws_like($$ select api.create_site(jsonb_build_object('location_id', pg_temp.id('1'), 'code', 'Bell fort')) $$,
                   '%site code%', 'the code is checked');
insert into t select 'site', api.create_site(jsonb_build_object('location_id', pg_temp.id('1'), 'code', 'bellfort-t'));
select throws_like($$ select api.create_site(jsonb_build_object('location_id', pg_temp.id('1'), 'code', 'again')) $$,
                   '%already has a site%', 'one site per location');
reset role;
update public.sites set status = 'retired' where code <> 'bellfort-t' and location_id <> pg_temp.id('1');
create function pg_temp.site() returns uuid language sql stable security definer as $$
  select (value ->> 'site_id')::uuid from t where name = 'site';
$$;
grant execute on function pg_temp.site() to anon, authenticated;
select is((select s.status || '/' || d.kind || '/' || d.status from public.sites s join public.devices d on d.id = s.device_id
           where s.id = pg_temp.site()), 'provisioning/site_server/pending_pairing',
          'a new site waits for its server, which pairs as a site_server device');
select matches((select value ->> 'pairing_code' from t where name = 'site'), '^[2-9A-HJKMNP-Z]{8}$',
               'with a pairing code');
select ok((select count(*) from sync.change_log where site_id = pg_temp.site() and entity = 'products') > 0,
          'the site''s change log is seeded with the catalogue');
select is((select count(*)::int from sync.change_log where site_id = pg_temp.site()
           and entity in ('review_flags', 'profiles', 'payment_disputes', 'notification_outbox', 'inventory_levels')), 0,
          'but not with what stays in the cloud');
select is((select count(*)::int from sync.change_log c where c.site_id = pg_temp.site() and c.entity = 'orders'), 0,
          'nor with orders the cloud holds');

-- ── Cloud changes go down ────────────────────────────────────────────────────
create temp table t_head as select max(seq) as seq from sync.change_log;
update public.products set name = name where id = (select product_id from public.division_offerings where id = pg_temp.id('d0002'));
select is((select count(*)::int from sync.change_log where site_id = pg_temp.site() and entity = 'products'
           and seq > (select seq from t_head)), 1, 'a product edit is logged for the site');
update public.sites set last_contact_at = now(), pulled_pos = 3 where id = pg_temp.site();
select is((select count(*)::int from sync.change_log where entity = 'sites' and seq > (select seq from t_head)), 0,
          'a site''s own progress is not news');
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
values ('00000000-0000-4000-8000-0000000c5736', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'sync-customer@test.invalid', now(), now());
insert into public.customers (auth_user_id, full_name, email)
select '00000000-0000-4000-8000-0000000c5736', 'Sync Customer', 'sync-customer@test.invalid'
where not exists (select 1 from public.customers where auth_user_id = '00000000-0000-4000-8000-0000000c5736');
select ok((select bool_and(payload -> 'auth_user_id' = 'null'::jsonb) from sync.change_log
           where entity = 'customers' and seq > (select seq from t_head)),
          'a customer reaches the site without the link to their sign-in');
insert into t select 'movement', to_jsonb(private.apply_movement(
  (select id from public.inventory_locations where location_id = pg_temp.id('1') order by is_default desc, id limit 1),
  pg_temp.id('c0021'), 1, 'adjustment', false, null, 'pgTAP 73'));
select is((select count(*)::int from sync.change_log where site_id = pg_temp.site() and entity = 'inventory_movements'
           and payload ->> 'id' = (select value #>> '{}' from t where name = 'movement')), 1,
          'the cloud''s stock movement at the site''s stock room goes down to its ledger (0143)');

-- ── The server pairs and calls in ────────────────────────────────────────────
select pg_temp.as_device('');
set local role anon;
insert into t select 'pair', api.device_pair((select value ->> 'pairing_code' from t where name = 'site'), '{}', 'site_server');
reset role;
select is((select value ->> 'ok' from t where name = 'pair'), 'true', 'the server pairs with the code');
select pg_temp.as_device((select value ->> 'token' from t where name = 'pair'));
set local role anon;
insert into t select 'hello', api.sync_hello('{"software_version":"0.1.0"}');
insert into t select 'pull', api.sync_pull('{"after_pos":0,"limit":5}');
reset role;
select is((select (value ->> 'site_id')::uuid from t where name = 'hello'), pg_temp.site(), 'hello names the site');
select ok((select (value ->> 'head_pos')::bigint > 5 and value ->> 'staff_auth_hash' ~ '^[0-9a-f]{32}$' from t where name = 'hello'),
          'with the head of its log and the staff accounts'' hash');
select is((select array_agg((e ->> 'pos')::int order by (e ->> 'pos')::int) from t, jsonb_array_elements(value -> 'entries') e
           where name = 'pull'), array[1, 2, 3, 4, 5], 'a pull returns the log in order, numbered from 1');
select is((select value ->> 'more' from t where name = 'pull'), 'true', 'and says when there is more');
select ok((select last_contact_at > now() - interval '1 minute' and software_version = '0.1.0' from public.sites
           where id = pg_temp.site()), 'the cloud records the contact and the version');

select pg_temp.as_user('synckitchen');
set local role authenticated;
select throws_ok($$ select api.sync_pull('{}') $$, '42501', null, 'a person cannot pull a site''s log');
reset role;

-- ── Ingest ───────────────────────────────────────────────────────────────────
insert into t select 'row', jsonb_build_object(
  'id', public.uuid_v7(), 'division_location_id', pg_temp.id('a0c1'), 'offering_id', pg_temp.id('d0016'),
  'variant_id', null, 'is_available', false, 'unavailable_until', null, 'reason', 'Sold out at the site',
  'updated_at', now(), 'owner_site_id', pg_temp.site(), 'origin', 'site');
insert into t select 'event', pg_temp.event('outlet_availability', 'insert', (select value from t where name = 'row'));
insert into t select 'bad', (select value from t where name = 'event')
                            || jsonb_build_object('event_id', gen_random_uuid(), 'payload_hash', 'ab');
select pg_temp.as_device((select value ->> 'token' from t where name = 'pair'));
set local role anon;
insert into t select 'ingest', api.sync_ingest(jsonb_build_object('events', jsonb_build_array(
  (select value from t where name = 'event'),
  (select value from t where name = 'event'),
  pg_temp.event('outlet_availability', 'insert', (select value from t where name = 'row') || '{"owner_site_id":null}'),
  pg_temp.event('products', 'update', '{"id":"00000000-0000-4000-8000-000000000001"}'),
  (select value from t where name = 'bad')
)));
reset role;
select is((select array_agg(r ->> 'result' order by n) from t, jsonb_array_elements(value -> 'results') with ordinality x(r, n)
           where name = 'ingest'), array['applied', 'duplicate', 'rejected', 'rejected', 'rejected'],
          'ingest applies an event once, and rejects other owners, cloud tables and a bad hash');
select is((select is_available::text || '/' || owner_site_id::text from public.outlet_availability
           where id = (select (value ->> 'id')::uuid from t where name = 'row')),
          'false/' || pg_temp.site(), 'the site''s row is in the cloud as the site wrote it');
select is((select count(*)::int from sync.failures where site_id = pg_temp.site() and resolved_at is null), 3,
          'rejected events wait in the failure queue');
select pg_temp.as_device((select value ->> 'token' from t where name = 'pair'));
set local role anon;
insert into t select 'again', api.sync_ingest(jsonb_build_object('events', jsonb_build_array(
  (select value from t where name = 'bad')
  || jsonb_build_object('payload_hash', (select value ->> 'payload_hash' from t where name = 'event')))));
reset role;
select is((select value -> 'results' -> 0 ->> 'result' from t where name = 'again'), 'applied',
          'a rejected event sent again is judged again, not taken for a duplicate (0145)');
select is((select count(*)::int from sync.failures where site_id = pg_temp.site() and resolved_at is null), 2,
          'and its failure is closed as replayed');

-- ── Cut over: online orders go to the site ───────────────────────────────────
select pg_temp.as_user('syncmgr');
set local role authenticated;
select is(api.set_site_status(jsonb_build_object('site_id', pg_temp.site(), 'status', 'active')) ->> 'status', 'active',
          'the manager cuts the location over');
reset role;
insert into t select 'online', pg_temp.online_order();
set constraints all immediate;  -- the hand-over runs at commit
select is((select owner_site_id from public.orders where id = (select (value ->> 'order_id')::uuid from t where name = 'online')),
          pg_temp.site(), 'a released online order is handed to the site');
select is((select count(distinct entity)::int from sync.change_log
           where site_id = pg_temp.site() and payload ->> 'id' in (
             select o.id::text from public.orders o where o.id = (select (value ->> 'order_id')::uuid from t where name = 'online')
             union all select g.id::text from public.fulfillment_groups g
               where g.order_id = (select (value ->> 'order_id')::uuid from t where name = 'online')
             union all select i.id::text from public.order_items i join public.fulfillment_groups g on g.id = i.fulfillment_group_id
               where g.order_id = (select (value ->> 'order_id')::uuid from t where name = 'online'))),
          3, 'and its order, parts and items go down to it');
select throws_like($$ update public.fulfillment_groups set status = 'accepted'
                      where order_id = (select (value ->> 'order_id')::uuid from t where name = 'online') $$,
                   'MAKOLA_NOT_OWNER%', 'the cloud can no longer change it');
select throws_like($$ insert into public.orders (location_id, channel, origin_app, order_ref, business_date, daily_number,
                        display_number, status, payment_status)
                      values (pg_temp.id('1'), 'pos', 'pos', 'X-1', current_date, 5999, '5999', 'placed', 'unpaid') $$,
                   '%own server%', 'the cloud takes no till orders for a cut-over location');
update public.sites set last_contact_at = now() - interval '5 minutes' where id = pg_temp.site();
select throws_like($$ select pg_temp.online_order() $$, '%paused%',
                   'online ordering pauses when the site has been out of touch for 2 minutes');
update public.sites set last_contact_at = now() where id = pg_temp.site();
select pg_temp.as_user('syncmgr');
set local role authenticated;
select throws_like($$ select api.set_site_status(jsonb_build_object('site_id', pg_temp.site(), 'status', 'provisioning')) $$,
                   '%open orders%', 'a site holding open orders cannot be stood down');
reset role;

-- ── A site works only for its own location (0146) ────────────────────────────
insert into public.locations (id, code, name, address_line1, city, region, postal_code, timezone, order_prefix)
values (pg_temp.id('2'), 'other-t', 'Other shop', '1 Main St', 'Houston', 'TX', '77001', 'America/Chicago', 'OT');
insert into public.division_locations (division_id, location_id) values (pg_temp.id('d1'), pg_temp.id('2'));
insert into public.staff_role_assignments (staff_member_id, role_id)
select u.staff_id, r.id from t_users u, public.roles r where u.name = 'syncmgr' and r.key = 'location_manager';
select pg_temp.as_user('syncmgr');
select is(cardinality(private.my_locations('devices.manage')), 2, 'in the cloud, a business-wide manager works at every location');
update private.deployment set site_id = pg_temp.site();
select is(private.my_locations('devices.manage'), array[pg_temp.id('1')],
          'on a shop server, only at its own location');
select throws_like($$ insert into public.orders (location_id, channel, origin_app, order_ref, business_date, daily_number,
                        display_number, status, payment_status, owner_site_id, origin)
                      values (pg_temp.id('2'), 'pos', 'pos', 'OT-1', current_date, 1999, '1999', 'placed', 'unpaid',
                              pg_temp.site(), 'site') $$,
                   '%only for its own location%', 'and it takes no order for another location');
update private.deployment set site_id = null;
select pg_temp.as_user('syncmgr');
select is(cardinality(private.my_locations('devices.manage')), 2, 'back in the cloud, nothing narrowed');

-- ── The site's half ──────────────────────────────────────────────────────────
update private.deployment set site_id = pg_temp.site();
create temp table t_outbox as select coalesce(max(seq), 0) as seq from sync.outbox;
select pg_temp.as_user('synckitchen');
set local role authenticated;
select lives_ok($$ select api.set_offering_availability(pg_temp.id('d0016'), pg_temp.id('a0c1'), true) $$,
                'at the site, staff change the 86 switch the site owns');
reset role;
select is((select event_type || '/' || aggregate_type from sync.outbox where seq > (select seq from t_outbox)
           and aggregate_type = 'outlet_availability'), 'update/outlet_availability',
          'and the change waits in the outbox, in its own transaction');
select throws_like($$ update public.products set name = name where id = pg_temp.id('c0002') or true $$,
                   'MAKOLA_NOT_OWNER%', 'a site cannot change the catalogue');
insert into public.notification_outbox (kind, recipient, payload, dedupe_key)
values ('order_ready', 'efua@test.invalid', '{}', 'test-site-forward:' || gen_random_uuid());
select is((select count(*)::int from sync.outbox where seq > (select seq from t_outbox) and aggregate_type = 'notification_outbox'),
          1, 'an email the site queues is forwarded to the cloud');
select ok(jsonb_array_length(sync.pending_upload(200)) >= 2, 'pending_upload lists what waits');
select sync.record_upload(coalesce((select jsonb_agg(jsonb_build_object('event_id', e ->> 'event_id', 'result', 'applied'))
                                    from jsonb_array_elements(sync.pending_upload(200)) e), '[]'));
select is(jsonb_array_length(sync.pending_upload(200)), 0, 'acknowledged events are not sent again');
insert into public.notification_outbox (kind, recipient, payload, dedupe_key)
values ('order_ready', 'efua@test.invalid', '{}', 'test-site-retry:' || gen_random_uuid());
select sync.record_upload((select jsonb_agg(jsonb_build_object('event_id', e ->> 'event_id', 'result', 'rejected'))
                           from jsonb_array_elements(sync.pending_upload(200)) e));
select pg_temp.as_user('syncmgr');
set local role authenticated;
select is((api.site_retry_uploads() ->> 'retried')::int, 1, 'at the site, a manager sends rejected events again');
reset role;
select is(jsonb_array_length(sync.pending_upload(200)), 1, 'and they wait to be sent');
select throws_like($$ select sync.apply_entries('[]') $$, '%replica%',
                   'cloud rows are applied only with triggers off (session_replication_role = replica)');
update private.deployment set site_id = null;
select pg_temp.as_user('syncmgr');
set local role authenticated;
select throws_like($$ select api.site_retry_uploads() $$, '%site server%', 'the cloud has no uploads to send again');
reset role;

select * from finish();
rollback;
