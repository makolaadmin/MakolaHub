-- Devices and the Kitchen Display System (0016; roadmap M2.6; ADR-027, ADR-028,
-- ADR-038): pairing codes, device tokens, revocation and rotation, the board's
-- projection, and device transitions through the shared transition function.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(100);

update public.staff_members s set username = 'seed-' || s.username
  from auth.users u where u.id = s.auth_user_id and u.email like '%@staff-login.%';
-- Earlier devices (dev data) are out of the way of the counts below.
update public.devices set status = 'revoked', revoked_at = now() where status <> 'revoked';
-- Earlier display groups and ticket audit entries (dev data, earlier e2e runs) are out of
-- the way too: the groups are removed inside this transaction (rolled back at the end),
-- and the audit count below is taken relative to what is already there.
create temp table t_audit_start as
  select count(*)::int as n from public.audit_logs where action like 'kds.ticket_%';

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

delete from public.division_location_special_hours where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
delete from public.division_location_hours where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select o, d, '00:00', '24:00' from unnest(array[pg_temp.id('a0c1'), pg_temp.id('a0c2')]) o, generate_series(0, 6) d;
update public.division_locations
set online_ordering_enabled = true, pickup_enabled = true, auto_accept_online = false, ordering_paused_until = null
where id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));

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
-- p_aal 'aal2' = signed in with the authenticator code (devices.manage needs MFA).
create function pg_temp.as_user(p_name text, p_aal text default 'aal1') returns void language sql as $$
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
select pg_temp.add_user('mgr');
select pg_temp.add_user('kstaff');
select pg_temp.add_user('sstaff');
select pg_temp.assign('mgr', 'location_manager', null);
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
select pg_temp.assign('sstaff', 'division_staff', 'store');

-- A mixed Kitchen + Store order and a Kitchen-only order, placed as a guest.
create function pg_temp.order_of(p_groups jsonb, p_lines jsonb) returns jsonb language sql volatile as $$
  select api.place_order(jsonb_build_object(
    'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'),
    'customer', '{"name":"Ama Kwarteng Boateng","email":"ama@test.invalid","phone":"+17135550100"}'::jsonb,
    'idempotency_key', gen_random_uuid(), 'groups', p_groups, 'lines', p_lines));
$$;
create temp table t_orders as
select 'mixed' as name, pg_temp.order_of(
  '[{"division_id":"00000000-0000-4000-8000-0000000000d1","method":"pickup"},
    {"division_id":"00000000-0000-4000-8000-0000000000d2","method":"pickup"}]',
  jsonb_build_array(
    jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0002'),
                       'variant_id', pg_temp.id('c0021'), 'quantity', 1),
    jsonb_build_object('division_id', pg_temp.id('d2'), 'offering_id', pg_temp.id('d0003'),
                       'variant_id', pg_temp.id('c0021'), 'quantity', 3))) as result;
create function pg_temp.kgroup() returns uuid language sql security definer as $$
  select g.id from public.fulfillment_groups g join t_orders t on g.order_id = (t.result ->> 'order_id')::uuid
  where g.division_id = pg_temp.id('d1');
$$;
create function pg_temp.sgroup() returns uuid language sql security definer as $$
  select g.id from public.fulfillment_groups g join t_orders t on g.order_id = (t.result ->> 'order_id')::uuid
  where g.division_id = pg_temp.id('d2');
$$;
create function pg_temp.version(p_group uuid) returns integer language sql security definer as $$
  select version from public.fulfillment_groups where id = p_group;
$$;

grant select on t_users, t_orders to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;
create temp table t_dev (name text primary key, device_id uuid, code text, token text);
grant all on t_dev to anon, authenticated;

-- ── Creating a device: devices.manage at the location, with MFA ──────────────
select pg_temp.as_user('kstaff', 'aal2');
set local role authenticated;
select throws_ok($$ select api.create_device('kds_display', pg_temp.id('1'), pg_temp.id('a0c1'), 'Pass') $$,
                 'P0001', null, 'Kitchen staff cannot add devices');
select throws_ok($$ select api.list_devices(pg_temp.id('1')) $$, 'P0001', null, 'or list them');
reset role;
select pg_temp.as_user('mgr', 'aal1');
set local role authenticated;
select throws_ok($$ select api.create_device('kds_display', pg_temp.id('1'), pg_temp.id('a0c1'), 'Pass') $$,
                 'P0001', null, 'a manager without two-step verification cannot add devices');
reset role;
select pg_temp.as_user('mgr', 'aal2');
set local role authenticated;
select throws_ok($$ select api.create_device('local_bridge', pg_temp.id('1'), null, 'Back office') $$,
                 'P0001', null, 'only Kitchen displays can be added for now (ADR-029)');
select throws_ok($$ select api.create_device('kds_display', pg_temp.id('1'), gen_random_uuid(), 'Pass') $$,
                 'P0001', null, 'the outlet must belong to the location');
insert into t_dev (name, device_id, code)
select 'pass', (r ->> 'device_id')::uuid, r ->> 'pairing_code'
from api.create_device('kds_display', pg_temp.id('1'), pg_temp.id('a0c1'), 'Pass screen') r;
insert into t_dev (name, device_id, code)
select 'grill', (r ->> 'device_id')::uuid, r ->> 'pairing_code'
from api.create_device('kds_display', pg_temp.id('1'), pg_temp.id('a0c1'), 'Grill screen') r;
select matches((select code from t_dev where name = 'pass'), '^[2-9A-HJKMNP-Z]{8}$',
               'the pairing code is 8 characters of the unambiguous alphabet');
select is((select count(*)::int from jsonb_array_elements(api.list_devices(pg_temp.id('1'))) d
           where d ->> 'status' <> 'revoked'), 2, 'the manager lists both devices');
reset role;

select is((select status::text || '/' || (token_hash is null) from public.devices
           where id = (select device_id from t_dev where name = 'pass')), 'pending_pairing/true',
          'a new device waits for pairing, with no token');
select is((select count(*)::int from public.kds_screens where device_id = (select device_id from t_dev where name = 'pass')),
          1, 'with its screen settings');
select ok((select code_hash <> extensions.digest('x', 'sha256') and code_prefix = left((select code from t_dev where name = 'pass'), 4)
           from private.device_pairing_codes where device_id = (select device_id from t_dev where name = 'pass')),
          'only the code''s hash is stored');

-- ── Pairing (anon) ───────────────────────────────────────────────────────────
select pg_temp.as_device('');
set local role anon;
select is(api.device_pair('nonsense') ->> 'error', 'invalid', 'a malformed code is refused');
select is(api.device_pair(left((select code from t_dev where name = 'pass'), 4) || 'ZZZZ') ->> 'error', 'invalid',
          'a wrong code is refused');
reset role;
select is((select attempts from private.device_pairing_codes
           where device_id = (select device_id from t_dev where name = 'pass')), 1, 'and counted against the code');
set local role anon;
update t_dev set token = (select api.device_pair((select code from t_dev where name = 'pass'),
                                                  '{"user_agent":"Test KDS","secret":"x"}') ->> 'token')
where name = 'pass';
select is(char_length((select token from t_dev where name = 'pass')), 43, 'the right code returns a 256-bit token, once');
select is(api.device_pair((select code from t_dev where name = 'pass')) ->> 'error', 'invalid',
          'a code works only once');
-- Five wrong guesses lock the other code, even for the right answer afterwards.
select api.device_pair(left((select code from t_dev where name = 'grill'), 4) || 'ZZZZ') from generate_series(1, 4);
select is(api.device_pair(left((select code from t_dev where name = 'grill'), 4) || 'ZZZZ') ->> 'error', 'locked',
          'the fifth wrong attempt locks the code');
select is(api.device_pair((select code from t_dev where name = 'grill')) ->> 'error', 'locked',
          'and a locked code stays locked');
reset role;
select is((select status::text || '/' || (token_hash = extensions.digest((select token from t_dev where name = 'pass'), 'sha256'))
           from public.devices where id = (select device_id from t_dev where name = 'pass')), 'active/true',
          'the paired device is active and stores only the token''s hash');
select is((select platform_info from public.devices where id = (select device_id from t_dev where name = 'pass')),
          '{"user_agent":"Test KDS"}'::jsonb, 'platform info keeps the allowed keys only');

-- ── The board ────────────────────────────────────────────────────────────────
select pg_temp.as_device('');
set local role anon;
select throws_ok($$ select api.kds_board() $$, 'P0001', 'MAKOLA_DEVICE_UNAUTHORIZED: no device token',
                 'no token, no board');
select pg_temp.as_device(rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '='));
select throws_ok($$ select api.kds_board() $$, 'P0001', 'MAKOLA_DEVICE_UNAUTHORIZED: unknown device token',
                 'an unknown token gets nothing');
select throws_ok($$ select api.create_device('kds_display', pg_temp.id('1'), pg_temp.id('a0c1'), 'x') $$, '42501', null,
                 'devices cannot call staff functions');
select pg_temp.as_device((select token from t_dev where name = 'pass'));
create temp table t_board as select api.kds_board() as b;
reset role;
grant select on t_board to anon;
select ok((select b -> 'groups' @> jsonb_build_array(jsonb_build_object('id', pg_temp.kgroup())) from t_board),
          'the Kitchen group of the mixed order is on the board');
select ok(not (select b -> 'groups' @> jsonb_build_array(jsonb_build_object('id', pg_temp.sgroup())) from t_board),
          'its Store group is not');
select is((select jsonb_array_length(g -> 'items') from t_board, jsonb_array_elements(b -> 'groups') g
           where g ->> 'id' = pg_temp.kgroup()::text), 1, 'the ticket lists the Kitchen item only');
select is((select g -> 'other_groups' -> 0 ->> 'items' from t_board, jsonb_array_elements(b -> 'groups') g
           where g ->> 'id' = pg_temp.kgroup()::text), '1', 'and notes the other division''s items');
select is((select g ->> 'customer' from t_board, jsonb_array_elements(b -> 'groups') g
           where g ->> 'id' = pg_temp.kgroup()::text), 'Ama B.', 'the customer as first name and last initial');
select ok((select b::text not like '%ama@test.invalid%' and b::text not like '%5550100%'
                  and b::text not like '%_cents%' and b::text not like '%Boateng%' from t_board),
          'no email, phone, surname or amounts reach the screen');
select is((select b -> 'device' ->> 'signal_topic' from t_board),
          (select signal_topic from public.devices where id = (select device_id from t_dev where name = 'pass')),
          'the device learns its own signal topic');
set local role anon;
select is(api.kds_board((select b ->> 'board_version' from t_board)) ->> 'not_modified', 'true',
          'an unchanged board answers not_modified');
reset role;

-- Scheduled groups show for today and the next three days, the screen's day tabs (0093, ADR-103;
-- until then, only those releasing within 4 hours, 0019).
create temp table t_release as select release_at, scheduled_for from public.fulfillment_groups where id = pg_temp.kgroup();
update public.fulfillment_groups set status = 'held', hold_reason = 'scheduled',
  scheduled_for = now() + interval '6 days', release_at = now() + interval '6 days' - interval '1 hour'
where id = pg_temp.kgroup();
select ok(not private.kds_board(pg_temp.id('a0c1'), null, null) -> 'groups'
              @> jsonb_build_array(jsonb_build_object('id', pg_temp.kgroup())),
          'a group due in 6 days is not on the board yet');
update public.fulfillment_groups set scheduled_for = now() + interval '6 hours', release_at = now() + interval '5 hours'
where id = pg_temp.kgroup();
select ok(private.kds_board(pg_temp.id('a0c1'), null, null) -> 'groups'
          @> jsonb_build_array(jsonb_build_object('id', pg_temp.kgroup())),
          'one due in 6 hours is, for its day');
update public.fulfillment_groups set status = 'pending', hold_reason = null,
  release_at = (select release_at from t_release), scheduled_for = (select scheduled_for from t_release)
where id = pg_temp.kgroup();
set local role anon;

-- ── Device transitions ───────────────────────────────────────────────────────
select is(api.kds_transition(pg_temp.kgroup(), 'accepted', pg_temp.version(pg_temp.kgroup())) ->> 'status', 'accepted',
          'the screen accepts its outlet''s group');
select throws_ok(format($$ select api.kds_transition(%L, 'preparing', 1) $$, pg_temp.kgroup()), 'P0001', null,
                 'a stale version is refused');
select throws_ok(format($$ select api.kds_transition(%L, 'cancelled', %s) $$, pg_temp.kgroup(),
                        pg_temp.version(pg_temp.kgroup())), 'P0001',
                 'MAKOLA_FORBIDDEN: a kitchen display cannot cancel orders', 'a screen never cancels');
select throws_ok(format($$ select api.kds_transition(%L, 'accepted', %s) $$, pg_temp.sgroup(),
                        pg_temp.version(pg_temp.sgroup())), 'P0001', null,
                 'nor touches another division''s group');
select is(api.kds_transition(pg_temp.kgroup(), 'preparing', pg_temp.version(pg_temp.kgroup())) ->> 'status',
          'preparing', 'starts it');
select is(api.kds_transition(pg_temp.kgroup(), 'ready', pg_temp.version(pg_temp.kgroup())) ->> 'status',
          'ready', 'and bumps it to ready');
select throws_ok(format($$ select api.kds_transition(%L, 'completed', %s) $$, pg_temp.kgroup(),
                        pg_temp.version(pg_temp.kgroup())), 'P0001',
                 'MAKOLA_FORBIDDEN: this screen does not hand orders over',
                 'handover needs a screen allowed to complete');
reset role;
select is((select actor_kind::text || '/' || (device_id = (select device_id from t_dev where name = 'pass'))
           from public.order_events where fulfillment_group_id = pg_temp.kgroup() and to_status = 'accepted'),
          'device/true', 'the history names the screen as the actor');
select ok(exists (select 1 from realtime.messages
                  where topic = 'sig:' || (select signal_topic from public.devices
                                           where id = (select device_id from t_dev where name = 'pass'))),
          'the screen''s own topic got a data-free signal');

-- ── Staff mode ───────────────────────────────────────────────────────────────
select pg_temp.as_user('kstaff');
set local role authenticated;
select ok(api.kds_board_staff(pg_temp.id('a0c1')) -> 'groups' @> jsonb_build_array(jsonb_build_object('id', pg_temp.kgroup())),
          'Kitchen staff open the board for their outlet');
reset role;
select pg_temp.as_user('sstaff');
set local role authenticated;
select throws_ok($$ select api.kds_board_staff(pg_temp.id('a0c1')) $$, 'P0001', null,
                 'Store staff cannot open the Kitchen board');
reset role;

-- ── Settings, rotation, re-pairing and revocation ────────────────────────────
select pg_temp.as_user('mgr', 'aal2');
set local role authenticated;
select api.save_kds_screen((select device_id from t_dev where name = 'pass'), true, true, true, 10, null);
reset role;
select ok((select 'kds.complete' = any (capabilities) from public.devices
           where id = (select device_id from t_dev where name = 'pass')), 'allowing handover adds the capability');

-- 0023: display only, the list layout, orientation and full screen.
select pg_temp.as_user('mgr', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.save_kds_screen(%L, true, true, true, 10, null, 'wall') $$,
                        (select device_id from t_dev where name = 'pass')),
                 'P0001', 'MAKOLA_INVALID_INPUT: a screen is interactive or display only', 'the mode is checked');
select api.save_kds_screen((select device_id from t_dev where name = 'pass'), true, true, true, 10, null,
                           'display', 'list', 'portrait', true);
reset role;
select ok((select not ('kds.transition' = any (capabilities)) and not ('kds.complete' = any (capabilities))
           from public.devices where id = (select device_id from t_dev where name = 'pass')),
          'display only takes the action capabilities away');
select pg_temp.as_device((select token from t_dev where name = 'pass'));
set local role anon;
select is((api.kds_board() -> 'device') - 'id'::text - 'name'::text - 'signal_topic'::text - 'rotate_due'::text,
          jsonb_build_object('can_act', false, 'can_complete', false, 'mode', 'display', 'layout', 'list',
                             'orientation', 'portrait', 'start_fullscreen', true, 'kiosk', false),
          'the screen learns its mode, layout, orientation and full screen');
select throws_ok(format($$ select api.kds_transition(%L, 'accepted', 1) $$, pg_temp.kgroup()), 'P0001', null,
                 'a display-only screen cannot move an order');
reset role;
select pg_temp.as_user('mgr', 'aal2');
set local role authenticated;
select is((select d -> 'screen' ->> 'layout' from jsonb_array_elements(api.list_devices(pg_temp.id('1'))) d
           where d ->> 'name' = 'Pass screen'), 'list', 'Admin lists the settings');
select api.save_kds_screen((select device_id from t_dev where name = 'pass'), true, true, true, 10, null, 'interactive');
reset role;
select pg_temp.as_device((select token from t_dev where name = 'pass'));
set local role anon;
select is(api.kds_board() -> 'device' -> 'can_act', 'true'::jsonb, 'interactive again: the screen can act');
select is(api.kds_board() -> 'device' ->> 'layout', 'list', 'and a null argument keeps the layout');
reset role;

-- 0025: Kitchen settings, display groups, kiosk, delete, and the Kitchen queue.
select pg_temp.add_user('kmgr');
select pg_temp.assign('kmgr', 'division_manager', 'kitchen');
select pg_temp.as_user('sstaff');
set local role authenticated;
select throws_ok(format($$ select api.save_kitchen_settings(%L, false, true, 5, 12, 120, null, null, true, true, 10) $$, pg_temp.id('a0c1')),
                 'P0001', null, 'Store staff cannot change Kitchen settings');
select pg_temp.as_user('mgr', 'aal2');
select is((api.kitchen_settings(pg_temp.id('a0c1')) -> 'can_edit'), 'false'::jsonb,
          'the location manager sees Kitchen settings read-only');
reset role;
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.save_kitchen_settings(%L, false, true, 12, 12, 120, null, null, true, true, 10) $$, pg_temp.id('a0c1')),
                 'P0001', 'MAKOLA_INVALID_INPUT: late must come after the warning, within 480 minutes',
                 'late must come after the warning');
select lives_ok(format($$ select api.save_kitchen_settings(%L, false, true, 5, 12, 120, null, null, false, true, 7) $$, pg_temp.id('a0c1')),
                'the manager saves the Kitchen settings');
select is(api.kitchen_settings(pg_temp.id('a0c1')) - 'division_location_id'::text - 'candidates'::text,
          '{"auto_accept_online": false, "auto_accept_pos": true, "warning_minutes": 5, "late_minutes": 12,
            "scheduled_lead_minutes": 120, "alert_minutes": null, "recipients": [], "can_edit": true,
            "sound_on_new": false, "show_upcoming": true, "ready_visible_minutes": 7}'::jsonb, 'and reads them back');
reset role;
select pg_temp.as_user('mgr', 'aal2');
set local role authenticated;
-- 0032: display groups are gone; Admin's list has no group.
select ok(not ((select d -> 'screen' from jsonb_array_elements(api.list_devices(pg_temp.id('1'))) d
                where d ->> 'name' = 'Pass screen') ? 'group_id'), 'Admin lists no display group');
select api.set_kds_kiosk((select device_id from t_dev where name = 'pass'), true);
select throws_ok(format($$ select api.delete_device(%L) $$, (select device_id from t_dev where name = 'pass')),
                 'P0001', null, 'a paired screen is revoked, not deleted');
select lives_ok(format($$ select api.delete_device(%L) $$, (select device_id from t_dev where name = 'grill')),
                'a screen that was never paired can be deleted');
reset role;
select is((select count(*)::int from public.devices where id = (select device_id from t_dev where name = 'grill')), 0,
          'and is gone');
select pg_temp.as_device((select token from t_dev where name = 'pass'));
set local role anon;
select is(api.kds_board() -> 'device' -> 'kiosk', 'true'::jsonb, 'the screen learns kiosk mode');
select is((api.kds_board() -> 'screen' ->> 'warning_minutes') || '/' || (api.kds_board() -> 'screen' ->> 'late_minutes'),
          '5/12', 'and the Kitchen timing');
-- 0032: the chime and the ready minutes are the Kitchen's, not the screen's.
select is(api.kds_board() -> 'screen' -> 'sound_on_new', 'false'::jsonb, 'the screen takes the Kitchen''s chime');
select is((api.kds_board() -> 'screen' ->> 'ready_visible_minutes')::int, 7, 'and its ready minutes');
reset role;

-- The queue: hide a ready ticket from the screens, then it comes back.
update public.fulfillment_groups set status = 'preparing', ready_at = null where id = pg_temp.kgroup();
select pg_temp.as_user('mgr', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.hide_kds_group(%L) $$, pg_temp.kgroup()), 'P0001', null,
                 'a ticket being prepared cannot be hidden');
reset role;
update public.fulfillment_groups set status = 'ready', ready_at = now() where id = pg_temp.kgroup();
select pg_temp.as_user('kstaff');
set local role authenticated;
select throws_ok(format($$ select api.hide_kds_group(%L) $$, pg_temp.kgroup()), 'P0001', null,
                 'Kitchen staff cannot hide tickets');
reset role;
select pg_temp.as_user('mgr', 'aal2');
set local role authenticated;
select api.hide_kds_group(pg_temp.kgroup());
select ok((select o ->> 'hidden_at' is not null and o ->> 'hidden_by' = 'Mgr'
           from jsonb_array_elements(api.kitchen_queue(pg_temp.id('1')) -> 'orders') o
           where o ->> 'id' = pg_temp.kgroup()::text), 'the queue shows who hid it');
reset role;
select pg_temp.as_device((select token from t_dev where name = 'pass'));
set local role anon;
select ok(not (api.kds_board() -> 'groups' @> jsonb_build_array(jsonb_build_object('id', pg_temp.kgroup()))),
          'a hidden ticket leaves the screens');
reset role;
update public.fulfillment_groups set status = 'preparing', ready_at = null where id = pg_temp.kgroup();
select pg_temp.as_device((select token from t_dev where name = 'pass'));
set local role anon;
select ok(api.kds_board() -> 'groups' @> jsonb_build_array(jsonb_build_object('id', pg_temp.kgroup())),
          'and comes back by itself when its status changes');
reset role;
update public.fulfillment_groups set status = 'ready', ready_at = now() where id = pg_temp.kgroup();
select pg_temp.as_user('mgr', 'aal2');
set local role authenticated;
select api.hide_kds_group(pg_temp.kgroup());
select api.restore_kds_group(pg_temp.kgroup());
reset role;
select pg_temp.as_device((select token from t_dev where name = 'pass'));
set local role anon;
select ok(api.kds_board() -> 'groups' @> jsonb_build_array(jsonb_build_object('id', pg_temp.kgroup())),
          'restoring puts it back');
reset role;
select is((select count(*)::int from public.audit_logs where action like 'kds.ticket_%') - (select n from t_audit_start), 3,
          'hiding and restoring are audited');

-- 0028: missed-order alerts.
update public.staff_members set contact_email = 'kmgr@test.invalid' where id = (select staff_id from t_users where name = 'kmgr');
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.save_kitchen_settings(%L, false, true, 5, 12, 120, 5, '{}', true, true, 10) $$, pg_temp.id('a0c1')),
                 'P0001', 'MAKOLA_INVALID_INPUT: choose who gets the alert', 'an alert needs a recipient');
select throws_ok(format($$ select api.save_kitchen_settings(%L, false, true, 5, 12, 120, 5, %L, true, true, 10) $$, pg_temp.id('a0c1'),
                        array[(select staff_id from t_users where name = 'kstaff')]),
                 'P0001', 'MAKOLA_INVALID_INPUT: alerts go only to active staff of this Kitchen with an email address',
                 'a recipient needs an email address');
select throws_ok(format($$ select api.save_kitchen_settings(%L, false, true, 5, 12, 120, 5, %L, true, true, 10) $$, pg_temp.id('a0c1'),
                        array[(select staff_id from t_users where name = 'sstaff')]),
                 'P0001', null, 'and must work in this Kitchen');
select lives_ok(format($$ select api.save_kitchen_settings(%L, false, true, 5, 12, 120, 5, %L, true, true, 10) $$, pg_temp.id('a0c1'),
                       array[(select staff_id from t_users where name = 'kmgr')]),
                'the Kitchen manager turns the alert on for themselves');
select is((api.kitchen_settings(pg_temp.id('a0c1')) ->> 'alert_minutes')::int, 5, 'the alert time is saved');
select is(api.kitchen_settings(pg_temp.id('a0c1')) -> 'recipients',
          jsonb_build_array(jsonb_build_object('id', (select staff_id from t_users where name = 'kmgr'),
                                               'name', 'Kmgr', 'has_email', true)), 'and the recipient');
reset role;
select pg_temp.as_user('mgr', 'aal2');
set local role authenticated;
select is(api.kitchen_settings(pg_temp.id('a0c1')) -> 'candidates', 'null'::jsonb,
          'staff email addresses are shown only to those who choose recipients');
reset role;

update public.fulfillment_groups set status = 'pending', ready_at = null, released_at = now() - interval '10 minutes'
where id = pg_temp.kgroup();
select ok(private.alert_missed_orders() >= 1, 'an order waiting 10 minutes queues an alert');
select is((select recipient || '/' || kind from public.notification_outbox
           where fulfillment_group_id = pg_temp.kgroup() and kind = 'kitchen_missed_order'),
          'kmgr@test.invalid/kitchen_missed_order', 'one email to the recipient');
select private.alert_missed_orders();
select is((select count(*)::int from public.notification_outbox
           where fulfillment_group_id = pg_temp.kgroup() and kind = 'kitchen_missed_order'), 1,
          'running again sends nothing more for that order');
select is((select private.notification_view(n) -> 'groups' -> 0 ->> 'alert_minutes' from public.notification_outbox n
           where fulfillment_group_id = pg_temp.kgroup() and kind = 'kitchen_missed_order'), '5',
          'the email knows the alert time');
update public.fulfillment_groups set status = 'accepted' where id = pg_temp.kgroup();
select api.claim_notifications(100);
select is((select status::text from public.notification_outbox
           where fulfillment_group_id = pg_temp.kgroup() and kind = 'kitchen_missed_order'), 'withdrawn',
          'accepted before it was sent: the alert is withdrawn');
update public.fulfillment_groups set status = 'pending' where id = pg_temp.kgroup();
update public.fulfillment_groups set released_at = now() - interval '2 minutes' where id = pg_temp.sgroup();
select is((select count(*)::int from public.notification_outbox
           where fulfillment_group_id = pg_temp.sgroup() and kind = 'kitchen_missed_order'), 0,
          'a Store order is never a Kitchen alert');
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select api.save_kitchen_settings(pg_temp.id('a0c1'), false, true, 5, 12, 120, null, '{}', true, true, 10);
reset role;
select is((select count(*)::int from public.kitchen_alert_recipients where division_location_id = pg_temp.id('a0c1')), 0,
          'turning the alert off clears the recipients');

-- 0033: the Kitchen manager manages the Kitchen's displays (displays.manage), nothing else.
select pg_temp.add_user('smgr');
select pg_temp.assign('smgr', 'division_manager', 'store');
select pg_temp.as_user('kmgr', 'aal1');
set local role authenticated;
select throws_ok(format($$ select api.create_device('kds_display', %L, %L, 'Prep') $$, pg_temp.id('1'), pg_temp.id('a0c1')),
                 'P0001', null, 'the Kitchen manager needs two-step verification to add a display');
reset role;
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.create_device('kds_display', %L, %L, 'Prep') $$, pg_temp.id('1'), pg_temp.id('a0c2')),
                 'P0001', null, 'not on the Store''s outlet');
select throws_ok(format($$ select api.create_device('local_bridge', %L, %L, 'Bridge') $$, pg_temp.id('1'), pg_temp.id('a0c1')),
                 'P0001', 'MAKOLA_FORBIDDEN: managing Kitchen displays needs displays.manage at this outlet',
                 'and no other kind of device');
insert into t_dev (name, device_id, code)
select 'prep', (r ->> 'device_id')::uuid, r ->> 'pairing_code'
from api.create_device('kds_display', pg_temp.id('1'), pg_temp.id('a0c1'), 'Prep screen') r;
reset role;
select is((select created_by from public.devices where id = (select device_id from t_dev where name = 'prep')),
          (select staff_id from t_users where name = 'kmgr'), 'the Kitchen manager adds a Kitchen display');
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select lives_ok(format($$ select api.rename_device(%L, 'Prep line') $$, (select device_id from t_dev where name = 'prep')),
                'renames it');
select lives_ok(format($$ select api.set_kds_kiosk(%L, true) $$, (select device_id from t_dev where name = 'prep')),
                'sets it up');
select lives_ok(format($$ select api.restore_kds_group(%L) $$, pg_temp.kgroup()),
                'and can put a hidden ticket back on the screens');
reset role;
select pg_temp.as_user('smgr', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.rename_device(%L, 'Mine') $$, (select device_id from t_dev where name = 'prep')),
                 'P0001', null, 'the Store manager cannot touch a Kitchen display');
reset role;
select pg_temp.as_user('kmgr', 'aal2');
set local role authenticated;
select lives_ok(format($$ select api.delete_device(%L) $$, (select device_id from t_dev where name = 'prep')),
                'the Kitchen manager deletes a display that was never paired');
reset role;

select pg_temp.as_device((select token from t_dev where name = 'pass'));
set local role anon;
create temp table t_rot as select api.device_rotate_token() ->> 'token' as token;
select lives_ok($$ select api.kds_board() $$, 'the old token still works during the grace period');
select pg_temp.as_device((select token from t_rot));
select lives_ok($$ select api.kds_board() $$, 'the new token works');
reset role;
select ok((select token_hash_previous is null from public.devices
           where id = (select device_id from t_dev where name = 'pass')), 'and its first use ends the grace period');

select pg_temp.as_user('mgr', 'aal2');
set local role authenticated;
select throws_ok(format($$ select api.revoke_device(%L, '') $$, (select device_id from t_dev where name = 'pass')),
                 'P0001', null, 'revoking needs a reason');
select api.revoke_device((select device_id from t_dev where name = 'pass'), 'Screen replaced');
reset role;
select pg_temp.as_device((select token from t_rot));
set local role anon;
select throws_ok($$ select api.kds_board() $$, 'P0001', 'MAKOLA_DEVICE_REVOKED: this device was disconnected by a manager',
                 'a revoked screen is told at once');
reset role;
select is((select status::text from public.devices where id = (select device_id from t_dev where name = 'pass')),
          'revoked', 'and stays revoked');

select * from finish();
rollback;
