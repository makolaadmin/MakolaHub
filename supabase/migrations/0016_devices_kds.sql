-- M2.6: device framework and Kitchen Display System (ADR-027, ADR-028, ADR-038;
-- LOCAL_HARDWARE_AND_KDS_ARCHITECTURE §5 and §7; DATABASE_DESIGN §6 and §11).
--
-- Devices are not Supabase Auth users. A device holds a 256-bit token (only its
-- SHA-256 is stored) and calls api.device_* / api.kds_* with it in the
-- x-makola-device-token header. private.require_device() checks the token and
-- capability and marks the transaction as the device's (makola.device_id), and
-- private.has_permission() then answers for the device: a KDS display may view
-- and move groups of its own outlet only, through the same transition function
-- staff use. Only Kitchen displays can be created in this milestone; the Local
-- Bridge waits for ADR-029 and POS terminals for ADR-031.

-- ---------------------------------------------------------------------------
-- Types and tables
-- ---------------------------------------------------------------------------
create type public.device_kind as enum ('local_bridge', 'kds_display', 'pos_terminal', 'customer_display');
create type public.device_status as enum ('pending_pairing', 'active', 'revoked');
create type public.device_capability as enum (
  'kds.view', 'kds.transition', 'kds.complete', 'kds.reprint', 'print.receive', 'pos.station', 'display.view');
create type public.kds_layout as enum ('lanes', 'tiles');

-- A random, unguessable topic for data-free signals to one device (ADR-038).
create function private.random_topic()
returns text
language sql
volatile
set search_path = ''
as $$
  select encode(extensions.gen_random_bytes(16), 'hex');
$$;

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  kind public.device_kind not null,
  location_id uuid not null references public.locations (id),
  division_location_id uuid references public.division_locations (id),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  status public.device_status not null default 'pending_pairing',
  capabilities public.device_capability[] not null default '{}',
  -- SHA-256 of the current token. Kept after revocation so the device can be told
  -- it was disconnected; a revoked row never authenticates.
  token_hash bytea unique,
  token_hash_previous bytea,
  previous_valid_until timestamptz,
  token_rotated_at timestamptz,
  rotate_requested_at timestamptz,
  signal_topic text not null unique default private.random_topic(),
  paired_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid references public.staff_members (id),
  revoke_reason text check (char_length(revoke_reason) <= 300),
  last_seen_at timestamptz,
  app_version text check (char_length(app_version) <= 40),
  platform_info jsonb not null default '{}' check (
    jsonb_typeof(platform_info) = 'object'
    and platform_info - '{user_agent,screen}'::text[] = '{}'::jsonb
    and char_length(platform_info::text) <= 600),
  created_by uuid references public.staff_members (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'kds_display') = (division_location_id is not null)),
  check (status <> 'active' or token_hash is not null),
  check ((status = 'revoked') = (revoked_at is not null))
);

create index devices_location_idx on public.devices (location_id);
create index devices_outlet_idx on public.devices (division_location_id) where status = 'active';
create index devices_previous_hash_idx on public.devices (token_hash_previous) where token_hash_previous is not null;
create index devices_created_by_idx on public.devices (created_by);
create index devices_revoked_by_idx on public.devices (revoked_by);

create trigger devices_touch before update on public.devices
  for each row execute function private.touch_updated_at();

-- One code per device, shown once. The first four characters find the code (so a
-- wrong guess can be counted against it); the whole code is stored only as a hash.
create table private.device_pairing_codes (
  device_id uuid primary key references public.devices (id) on delete cascade,
  code_prefix text not null unique check (code_prefix ~ '^[2-9A-HJKMNP-Z]{4}$'),
  code_hash bytea not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  created_at timestamptz not null default now()
);

-- Failed pairing attempts, for a platform-wide brake on guessing.
create table private.device_pairing_failures (
  id bigint generated always as identity primary key,
  failed_at timestamptz not null default now()
);
create index device_pairing_failures_at_idx on private.device_pairing_failures (failed_at);

create table public.kds_screens (
  id uuid primary key default gen_random_uuid(),
  division_location_id uuid not null references public.division_locations (id),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  device_id uuid unique references public.devices (id),
  station_ids uuid[] not null default '{}',
  show_held_scheduled boolean not null default true,
  show_channels public.order_channel[],
  allow_complete boolean not null default false,
  ready_visible_minutes integer not null default 10 check (ready_visible_minutes between 1 and 120),
  sound_on_new boolean not null default true,
  late_warn_percent integer not null default 80 check (late_warn_percent between 10 and 500),
  late_alert_percent integer not null default 100 check (late_alert_percent between 10 and 500),
  layout public.kds_layout not null default 'lanes',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (late_alert_percent >= late_warn_percent)
);
create index kds_screens_outlet_idx on public.kds_screens (division_location_id);

create trigger kds_screens_touch before update on public.kds_screens
  for each row execute function private.touch_updated_at();

-- Where an order or payment was taken (ADR-031), now that devices exist.
alter table public.orders
  add constraint orders_pos_device_fk foreign key (pos_device_id) references public.devices (id);
alter table public.payments
  add constraint payments_collected_on_device_fk foreign key (collected_on_device_id) references public.devices (id);
create index if not exists orders_pos_device_idx on public.orders (pos_device_id) where pos_device_id is not null;
create index if not exists payments_device_idx on public.payments (collected_on_device_id)
  where collected_on_device_id is not null;

-- No API role reads or writes these tables directly: everything goes through the
-- functions below, which check staff permissions or the device token.
alter table public.devices enable row level security;
alter table public.kds_screens enable row level security;
alter table private.device_pairing_codes enable row level security;
alter table private.device_pairing_failures enable row level security;
revoke all on public.devices, public.kds_screens from anon, authenticated;
revoke all on private.device_pairing_codes, private.device_pairing_failures from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Device authentication
-- ---------------------------------------------------------------------------
create function private.request_device_token()
returns text
language sql
stable
set search_path = ''
as $$
  select nullif(nullif(current_setting('request.headers', true), '')::json ->> 'x-makola-device-token', '');
$$;

create function private.new_device_token()
returns text
language sql
volatile
set search_path = ''
as $$
  select rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
$$;

-- Checks the request's device token and capability, marks the transaction as the
-- device's, and returns the device (LOCAL_HARDWARE §5.3).
create function private.require_device(p_capability public.device_capability default null)
returns public.devices
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := private.request_device_token();
  v_hash bytea;
  v public.devices;
begin
  if v_token is null or char_length(v_token) <> 43 then
    raise exception 'MAKOLA_DEVICE_UNAUTHORIZED: no device token' using errcode = 'P0001';
  end if;
  v_hash := extensions.digest(v_token, 'sha256');
  select * into v from public.devices where token_hash = v_hash;
  if v.id is null then
    select * into v from public.devices
    where token_hash_previous = v_hash and previous_valid_until > now() and status = 'active';
  end if;
  if v.id is null then
    raise exception 'MAKOLA_DEVICE_UNAUTHORIZED: unknown device token' using errcode = 'P0001';
  end if;
  if v.status = 'revoked' then
    raise exception 'MAKOLA_DEVICE_REVOKED: this device was disconnected by a manager' using errcode = 'P0001';
  end if;
  if v.status <> 'active' then
    raise exception 'MAKOLA_DEVICE_UNAUTHORIZED: the device is not paired' using errcode = 'P0001';
  end if;
  if p_capability is not null and not (p_capability = any (v.capabilities)) then
    raise exception 'MAKOLA_FORBIDDEN: this device cannot do that' using errcode = 'P0001';
  end if;
  -- The first request with a new token ends the old one's grace period early.
  if v.token_hash = v_hash and v.token_hash_previous is not null then
    update public.devices set token_hash_previous = null, previous_valid_until = null where id = v.id;
  end if;
  if v.last_seen_at is null or v.last_seen_at < now() - interval '30 seconds' then
    update public.devices set last_seen_at = now() where id = v.id;
  end if;
  perform set_config('makola.device_id', v.id::text, true);
  return v;
end;
$$;

-- What a device may do through the staff permission checks: a Kitchen display
-- views and moves groups of its own outlet. Nothing else (no cancel, no payment).
create function private.device_allows(p_permission text, p_division_location_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.devices d
    where d.id = nullif(current_setting('makola.device_id', true), '')::uuid
      and d.status = 'active'
      and d.kind = 'kds_display'
      and d.division_location_id = p_division_location_id
      and ((p_permission = 'orders.view' and 'kds.view' = any (d.capabilities))
           or (p_permission = 'orders.fulfill' and 'kds.transition' = any (d.capabilities)))
  );
$$;

-- Replaces the 0003 version: inside a device request the device's capabilities
-- answer instead of a staff member's grants. Same signature, so every policy and
-- function keeps working. makola.device_id is set only by require_device().
create or replace function private.has_permission(p_permission text, p_division_location_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when nullif(current_setting('makola.device_id', true), '') is not null
      then private.device_allows(p_permission, p_division_location_id)
    else exists (
      select 1 from private.my_grants() g
      where g.permission_key = p_permission and g.division_location_id = p_division_location_id)
  end;
$$;

-- ---------------------------------------------------------------------------
-- Pairing codes
-- ---------------------------------------------------------------------------
-- n characters from the 31-character unambiguous alphabet (no 0, 1, I, L, O),
-- without modulo bias.
create function private.random_code(p_length integer)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  v_code text := '';
  v_bytes bytea;
  v_byte integer;
  i integer;
begin
  while char_length(v_code) < p_length loop
    v_bytes := extensions.gen_random_bytes(16);
    for i in 0 .. 15 loop
      v_byte := get_byte(v_bytes, i);
      if v_byte < 248 and char_length(v_code) < p_length then
        v_code := v_code || substr(v_alphabet, (v_byte % 31) + 1, 1);
      end if;
    end loop;
  end loop;
  return v_code;
end;
$$;

-- A new single-use code for a device, valid for 10 minutes; replaces any earlier one.
create function private.issue_pairing_code(p_device_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prefix text;
  v_code text;
  v_expires timestamptz := now() + interval '10 minutes';
begin
  delete from private.device_pairing_codes where device_id = p_device_id or expires_at < now() - interval '1 day';
  loop
    v_prefix := private.random_code(4);
    exit when not exists (select 1 from private.device_pairing_codes where code_prefix = v_prefix);
  end loop;
  v_code := v_prefix || private.random_code(4);
  insert into private.device_pairing_codes (device_id, code_prefix, code_hash, expires_at)
  values (p_device_id, v_prefix, extensions.digest(v_code, 'sha256'), v_expires);
  return jsonb_build_object('pairing_code', v_code, 'pairing_expires_at', v_expires);
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff: Devices page (devices.view / devices.manage at the location)
-- ---------------------------------------------------------------------------
create function private.require_device_manager(p_location_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_staff uuid := private.my_staff_id();
begin
  if v_staff is null or p_location_id is null
     or not (p_location_id = any (private.my_locations('devices.manage'))) then
    raise exception 'MAKOLA_FORBIDDEN: managing devices needs devices.manage at this location' using errcode = 'P0001';
  end if;
  return v_staff;
end;
$$;

create function private.device_row(p_device_id uuid)
returns public.devices
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices;
begin
  select * into v from public.devices where id = p_device_id for update;
  if v.id is null then
    raise exception 'MAKOLA_FORBIDDEN: no such device' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

create function api.create_device(
  p_kind public.device_kind,
  p_location_id uuid,
  p_division_location_id uuid,
  p_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid := private.require_device_manager(p_location_id);
  v_name text := btrim(coalesce(p_name, ''));
  v_device public.devices;
begin
  if p_kind is distinct from 'kds_display' then
    raise exception 'MAKOLA_INVALID_INPUT: only Kitchen displays can be added for now' using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 1 and 60 then
    raise exception 'MAKOLA_INVALID_INPUT: give the device a name of up to 60 characters' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.division_locations
                 where id = p_division_location_id and location_id = p_location_id and is_active) then
    raise exception 'MAKOLA_INVALID_INPUT: choose an outlet of this location' using errcode = 'P0001';
  end if;

  insert into public.devices (kind, location_id, division_location_id, name, capabilities, created_by)
  values (p_kind, p_location_id, p_division_location_id, v_name, '{kds.view,kds.transition}', v_staff)
  returning * into v_device;
  insert into public.kds_screens (division_location_id, name, device_id)
  values (p_division_location_id, v_name, v_device.id);

  perform private.audit('device.created', 'device', v_device.id, null,
                        jsonb_build_object('kind', p_kind, 'name', v_name, 'outlet', p_division_location_id),
                        null, p_location_id);
  return jsonb_build_object('device_id', v_device.id) || private.issue_pairing_code(v_device.id);
end;
$$;

create function api.list_devices(p_location_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.my_staff_id() is null or p_location_id is null
     or not (p_location_id = any (private.my_locations('devices.view'))) then
    raise exception 'MAKOLA_FORBIDDEN: viewing devices needs devices.view at this location' using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', d.id, 'kind', d.kind, 'name', d.name, 'status', d.status,
      'division_location_id', d.division_location_id, 'outlet', dv.name,
      'capabilities', d.capabilities, 'last_seen_at', d.last_seen_at, 'paired_at', d.paired_at,
      'revoked_at', d.revoked_at, 'revoke_reason', d.revoke_reason, 'app_version', d.app_version,
      'user_agent', d.platform_info ->> 'user_agent', 'created_at', d.created_at,
      'rotate_requested_at', d.rotate_requested_at, 'token_rotated_at', d.token_rotated_at,
      'pairing_expires_at', (select c.expires_at from private.device_pairing_codes c
                             where c.device_id = d.id and c.expires_at > now()),
      'screen', (select jsonb_build_object(
                   'id', s.id, 'allow_complete', s.allow_complete, 'show_held_scheduled', s.show_held_scheduled,
                   'sound_on_new', s.sound_on_new, 'ready_visible_minutes', s.ready_visible_minutes,
                   'show_channels', s.show_channels)
                 from public.kds_screens s where s.device_id = d.id))
      order by d.status = 'revoked', d.created_at)
    from public.devices d
    left join public.division_locations dl on dl.id = d.division_location_id
    left join public.divisions dv on dv.id = dl.division_id
    where d.location_id = p_location_id
  ), '[]'::jsonb);
end;
$$;

create function api.rename_device(p_device_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.device_row(p_device_id);
  v_name text := btrim(coalesce(p_name, ''));
begin
  perform private.require_device_manager(v.location_id);
  if char_length(v_name) not between 1 and 60 then
    raise exception 'MAKOLA_INVALID_INPUT: give the device a name of up to 60 characters' using errcode = 'P0001';
  end if;
  update public.devices set name = v_name where id = v.id;
  update public.kds_screens set name = v_name where device_id = v.id;
  perform private.audit('device.renamed', 'device', v.id, jsonb_build_object('name', v.name),
                        jsonb_build_object('name', v_name), null, v.location_id);
end;
$$;

-- Immediate: the token stops working, the topic changes, and the screen is told.
create function api.revoke_device(p_device_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.device_row(p_device_id);
  v_staff uuid := private.require_device_manager(v.location_id);
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if v.status = 'revoked' then
    return;
  end if;
  if v_reason is null or char_length(v_reason) > 300 then
    raise exception 'MAKOLA_INVALID_INPUT: give a reason of up to 300 characters' using errcode = 'P0001';
  end if;
  -- Data-free: the screen refetches, and its next request answers DEVICE_REVOKED.
  perform realtime.send(jsonb_build_object('kind', 'device_changed'), 'signal', 'sig:' || v.signal_topic, false);
  update public.devices
  set status = 'revoked', revoked_at = now(), revoked_by = v_staff, revoke_reason = v_reason,
      token_hash_previous = null, previous_valid_until = null, signal_topic = private.random_topic()
  where id = v.id;
  delete from private.device_pairing_codes where device_id = v.id;
  perform private.audit('device.revoked', 'device', v.id, jsonb_build_object('status', v.status),
                        jsonb_build_object('status', 'revoked', 'reason', v_reason), null, v.location_id);
end;
$$;

-- Pair again (a new screen, or a cleared browser): the old token stops working.
create function api.reissue_pairing_code(p_device_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.device_row(p_device_id);
begin
  perform private.require_device_manager(v.location_id);
  if v.status = 'revoked' then
    raise exception 'MAKOLA_INVALID_INPUT: a revoked device cannot be paired again; add a new one' using errcode = 'P0001';
  end if;
  if v.status = 'active' then
    perform realtime.send(jsonb_build_object('kind', 'device_changed'), 'signal', 'sig:' || v.signal_topic, false);
  end if;
  update public.devices
  set status = 'pending_pairing', token_hash = null, token_hash_previous = null, previous_valid_until = null,
      signal_topic = private.random_topic(), rotate_requested_at = null
  where id = v.id;
  perform private.audit('device.pairing_code_issued', 'device', v.id, jsonb_build_object('status', v.status),
                        jsonb_build_object('status', 'pending_pairing'), null, v.location_id);
  return private.issue_pairing_code(v.id);
end;
$$;

-- The device takes a new token on its next request (LOCAL_HARDWARE §5.4).
create function api.request_device_rotation(p_device_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.device_row(p_device_id);
begin
  perform private.require_device_manager(v.location_id);
  if v.status <> 'active' then
    raise exception 'MAKOLA_INVALID_INPUT: only a paired device has a token to rotate' using errcode = 'P0001';
  end if;
  update public.devices set rotate_requested_at = now() where id = v.id;
  perform private.audit('device.rotation_requested', 'device', v.id, null, null, null, v.location_id);
end;
$$;

create function api.save_kds_screen(
  p_device_id uuid,
  p_allow_complete boolean,
  p_show_held_scheduled boolean,
  p_sound_on_new boolean,
  p_ready_visible_minutes integer,
  p_show_channels public.order_channel[] default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.device_row(p_device_id);
  v_before jsonb;
begin
  perform private.require_device_manager(v.location_id);
  if v.kind <> 'kds_display' then
    raise exception 'MAKOLA_INVALID_INPUT: only Kitchen displays have screen settings' using errcode = 'P0001';
  end if;
  if p_ready_visible_minutes is null or p_ready_visible_minutes not between 1 and 120 then
    raise exception 'MAKOLA_INVALID_INPUT: keep ready orders on screen for 1 to 120 minutes' using errcode = 'P0001';
  end if;
  select to_jsonb(s) into v_before from public.kds_screens s where s.device_id = v.id;
  update public.kds_screens
  set allow_complete = coalesce(p_allow_complete, false),
      show_held_scheduled = coalesce(p_show_held_scheduled, true),
      sound_on_new = coalesce(p_sound_on_new, true),
      ready_visible_minutes = p_ready_visible_minutes,
      show_channels = nullif(p_show_channels, '{}')
  where device_id = v.id;
  -- Handing orders over is a capability as well as a screen setting.
  update public.devices
  set capabilities = case
        when coalesce(p_allow_complete, false)
          then array(select distinct c from unnest(capabilities || 'kds.complete'::public.device_capability) c order by c)
        else array_remove(capabilities, 'kds.complete'::public.device_capability) end
  where id = v.id;
  perform realtime.send(jsonb_build_object('kind', 'board_changed'), 'signal', 'sig:' || v.signal_topic, false);
  perform private.audit('device.screen_saved', 'device', v.id, v_before,
                        (select to_jsonb(s) from public.kds_screens s where s.device_id = v.id), null, v.location_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Devices: pairing and identity (anon role, the device token in a header)
-- ---------------------------------------------------------------------------
-- Failures return a result instead of raising, so the attempt count is kept.
create function api.device_pair(p_code text, p_platform_info jsonb default '{}')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
  v_row private.device_pairing_codes;
  v public.devices;
  v_token text;
  v_info jsonb;
begin
  delete from private.device_pairing_failures where failed_at < now() - interval '1 hour';
  if (select count(*) from private.device_pairing_failures where failed_at > now() - interval '10 minutes') >= 30 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  if v_code !~ '^[2-9A-HJKMNP-Z]{8}$' then
    insert into private.device_pairing_failures default values;
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  select * into v_row from private.device_pairing_codes
  where code_prefix = left(v_code, 4) and expires_at > now()
  for update;
  if v_row.device_id is null then
    insert into private.device_pairing_failures default values;
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if v_row.attempts >= 5 then
    return jsonb_build_object('ok', false, 'error', 'locked');
  end if;
  if v_row.code_hash <> extensions.digest(v_code, 'sha256') then
    update private.device_pairing_codes set attempts = attempts + 1 where device_id = v_row.device_id;
    insert into private.device_pairing_failures default values;
    return jsonb_build_object('ok', false, 'error', case when v_row.attempts + 1 >= 5 then 'locked' else 'invalid' end);
  end if;

  select * into v from public.devices where id = v_row.device_id for update;
  if v.status <> 'pending_pairing' then
    delete from private.device_pairing_codes where device_id = v.id;
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  v_token := private.new_device_token();
  v_info := jsonb_strip_nulls(jsonb_build_object(
    'user_agent', left(p_platform_info ->> 'user_agent', 300),
    'screen', left(p_platform_info ->> 'screen', 40)));
  update public.devices
  set status = 'active', token_hash = extensions.digest(v_token, 'sha256'), token_rotated_at = now(),
      token_hash_previous = null, previous_valid_until = null, rotate_requested_at = null,
      signal_topic = private.random_topic(), paired_at = now(), last_seen_at = now(),
      platform_info = coalesce(v_info, '{}')
  where id = v.id
  returning * into v;
  delete from private.device_pairing_codes where device_id = v.id;

  perform set_config('makola.device_id', v.id::text, true);
  perform private.audit('device.paired', 'device', v.id, null, jsonb_build_object('status', 'active'),
                        null, v.location_id);
  return jsonb_build_object('ok', true, 'token', v_token, 'device_id', v.id, 'kind', v.kind, 'name', v.name);
end;
$$;

-- A new token for the calling device; the old one works for 24 more hours.
create function api.device_rotate_token()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.require_device(null);
  v_token text := private.new_device_token();
begin
  update public.devices
  set token_hash_previous = token_hash, previous_valid_until = now() + interval '24 hours',
      token_hash = extensions.digest(v_token, 'sha256'), token_rotated_at = now(), rotate_requested_at = null,
      signal_topic = private.random_topic()
  where id = v.id;
  perform private.audit('device.token_rotated', 'device', v.id, null, null, null, v.location_id);
  return jsonb_build_object('token', v_token);
end;
$$;

-- ---------------------------------------------------------------------------
-- The board (LOCAL_HARDWARE §7.2–§7.4)
-- ---------------------------------------------------------------------------
-- "Ama Boateng" → "Ama B."; no phone, email or address ever reaches a screen.
create function private.short_name(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when nullif(btrim(p_name), '') is null then null
    when position(' ' in btrim(p_name)) = 0 then btrim(p_name)
    else split_part(btrim(p_name), ' ', 1) || ' '
         || upper(left(regexp_replace(btrim(p_name), '^.*\s', ''), 1)) || '.'
  end;
$$;

create function private.kds_ticket(p_group public.fulfillment_groups, p_station_ids uuid[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_group.id, 'version', p_group.version, 'label', p_group.label, 'number', o.display_number,
    'status', p_group.status, 'hold_reason', p_group.hold_reason, 'method', p_group.method,
    'channel', o.channel, 'origin_app', o.origin_app, 'external_source', o.external_source,
    'customer', private.short_name(o.contact_name), 'order_note', o.customer_note,
    'placed_at', o.placed_at, 'released_at', p_group.released_at, 'release_at', p_group.release_at,
    'scheduled_for', p_group.scheduled_for, 'accepted_at', p_group.accepted_at, 'started_at', p_group.started_at,
    'ready_at', p_group.ready_at, 'completed_at', p_group.completed_at, 'cancelled_at', p_group.cancelled_at,
    'cancel_reason', p_group.cancel_reason,
    'prep_minutes', coalesce(p_group.prep_estimate_minutes, dl.prep_minutes_max),
    'payment', jsonb_build_object(
      'status', o.payment_status,
      'methods', coalesce((select jsonb_agg(distinct p.method) from public.payments p
                           where p.order_id = o.id and p.status = 'succeeded'), '[]'::jsonb),
      'due_method', (select p.method from public.payments p
                     where p.order_id = o.id and p.status = 'pending' order by p.created_at limit 1)),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'quantity', i.quantity, 'name', coalesce(i.kitchen_name, i.product_name),
        'variant', i.variant_name, 'notes', i.notes, 'requires_preparation', i.requires_preparation,
        'modifiers', coalesce((select jsonb_agg(coalesce(m.kitchen_name, m.option_name) order by m.created_at, m.id)
                               from public.order_item_modifiers m where m.order_item_id = i.id), '[]'::jsonb))
        order by i.line_number)
      from public.order_items i
      where i.fulfillment_group_id = p_group.id
        and (cardinality(p_station_ids) = 0 or i.prep_station_id = any (p_station_ids))), '[]'::jsonb),
    'other_station_items', (select count(*) from public.order_items i
                            where i.fulfillment_group_id = p_group.id and cardinality(p_station_ids) > 0
                              and (i.prep_station_id is null or not (i.prep_station_id = any (p_station_ids)))),
    'requires_preparation', exists (select 1 from public.order_items i
                                    where i.fulfillment_group_id = p_group.id and i.requires_preparation),
    'other_groups', coalesce((
      select jsonb_agg(jsonb_build_object('division', dv.name,
                                          'items', (select count(*) from public.order_items x
                                                    where x.fulfillment_group_id = og.id))
                       order by og.label)
      from public.fulfillment_groups og join public.divisions dv on dv.id = og.division_id
      where og.order_id = p_group.order_id and og.id <> p_group.id and og.status <> 'cancelled'), '[]'::jsonb)
  )
  from public.orders o
  join public.division_locations dl on dl.id = p_group.division_location_id
  where o.id = p_group.order_id;
$$;

-- One outlet's board. p_screen is null in staff mode (default settings). Returns
-- not_modified when the caller already holds this board_version.
create function private.kds_board(p_division_location_id uuid, p_screen public.kds_screens, p_known text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ready_minutes integer := coalesce(p_screen.ready_visible_minutes, 10);
  v_upcoming boolean := coalesce(p_screen.show_held_scheduled, true);
  v_channels public.order_channel[] := p_screen.show_channels;
  v_stations uuid[] := coalesce(p_screen.station_ids, '{}');
  v_ids uuid[];
  v_recall uuid[];
  v_version text;
begin
  select coalesce(array_agg(g.id order by coalesce(g.released_at, o.placed_at), g.id), '{}') into v_ids
  from public.fulfillment_groups g join public.orders o on o.id = g.order_id
  where g.division_location_id = p_division_location_id
    and (g.status in ('pending', 'accepted', 'preparing')
         or (g.status = 'ready' and g.ready_at > now() - make_interval(mins => v_ready_minutes))
         or (g.status = 'held' and g.hold_reason = 'scheduled' and v_upcoming)
         or (g.status = 'cancelled' and g.cancelled_at > now() - interval '2 minutes'))
    and (v_channels is null or o.channel = any (v_channels));

  select coalesce(array_agg(g.id order by coalesce(g.completed_at, g.cancelled_at) desc), '{}') into v_recall
  from public.fulfillment_groups g join public.orders o on o.id = g.order_id
  where g.division_location_id = p_division_location_id
    and ((g.status = 'completed' and g.completed_at > now() - interval '30 minutes')
         or (g.status = 'cancelled' and g.cancelled_at > now() - interval '30 minutes')
         or (g.status = 'ready' and g.ready_at <= now() - make_interval(mins => v_ready_minutes)))
    and (v_channels is null or o.channel = any (v_channels));

  -- Changes with any group's version, membership, the screen settings, or the minute
  -- (lanes age out: ready after N minutes, cancelled after 2).
  select md5(coalesce(string_agg(g.id::text || ':' || g.version, ',' order by g.id), '')
             || '|' || coalesce(array_to_string(v_recall, ','), '')
             || '|' || coalesce(p_screen.updated_at::text, '') || '|' || to_char(now(), 'YYYYMMDDHH24MI'))
  into v_version
  from public.fulfillment_groups g where g.id = any (v_ids || v_recall);

  if p_known is not null and p_known = v_version then
    return jsonb_build_object('not_modified', true, 'board_version', v_version, 'server_now', now());
  end if;

  return jsonb_build_object(
    'board_version', v_version,
    'server_now', now(),
    'outlet', (select jsonb_build_object('id', dl.id, 'division', dv.name, 'location', l.name, 'timezone', l.timezone,
                                         'require_payment_before_handover', dl.require_payment_before_handover)
               from public.division_locations dl
               join public.divisions dv on dv.id = dl.division_id
               join public.locations l on l.id = dl.location_id
               where dl.id = p_division_location_id),
    'screen', jsonb_build_object(
      'name', coalesce(p_screen.name, 'Kitchen display'), 'allow_complete', coalesce(p_screen.allow_complete, true),
      'show_held_scheduled', v_upcoming, 'sound_on_new', coalesce(p_screen.sound_on_new, true),
      'ready_visible_minutes', v_ready_minutes, 'late_warn_percent', coalesce(p_screen.late_warn_percent, 80),
      'late_alert_percent', coalesce(p_screen.late_alert_percent, 100), 'stations', cardinality(v_stations) > 0),
    'groups', coalesce((select jsonb_agg(private.kds_ticket(g, v_stations) order by x.ord)
                        from unnest(v_ids) with ordinality x(id, ord)
                        join public.fulfillment_groups g on g.id = x.id), '[]'::jsonb),
    'recall', coalesce((select jsonb_agg(jsonb_build_object(
                          'id', g.id, 'version', g.version, 'label', g.label, 'number', o.display_number,
                          'status', g.status, 'customer', private.short_name(o.contact_name),
                          'ready_at', g.ready_at,
                          'at', coalesce(g.completed_at, g.cancelled_at, g.ready_at), 'cancel_reason', g.cancel_reason)
                          order by x.ord)
                        from unnest(v_recall) with ordinality x(id, ord)
                        join public.fulfillment_groups g on g.id = x.id
                        join public.orders o on o.id = g.order_id), '[]'::jsonb));
end;
$$;

-- A paired Kitchen display: its own outlet, with its screen settings.
create function api.kds_board(p_known text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.require_device('kds.view');
  v_screen public.kds_screens;
begin
  select * into v_screen from public.kds_screens where device_id = v.id;
  return private.kds_board(v.division_location_id, v_screen, p_known)
    || jsonb_build_object('device', jsonb_build_object(
         'id', v.id, 'name', v.name, 'signal_topic', v.signal_topic,
         'can_complete', 'kds.complete' = any (v.capabilities) and coalesce(v_screen.allow_complete, false),
         'rotate_due', v.rotate_requested_at is not null or v.token_rotated_at < now() - interval '30 days'));
end;
$$;

-- Staff mode (admin./kitchen/kds): any outlet where the caller holds orders.view.
create function api.kds_board_staff(p_division_location_id uuid, p_known text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.my_staff_id() is null or not private.has_permission('orders.view', p_division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: no access to this outlet' using errcode = 'P0001';
  end if;
  return private.kds_board(p_division_location_id, null, p_known);
end;
$$;

-- A paired display moves a group of its outlet: never cancels; hands over only
-- where the screen allows it (and the payment gate still applies).
create function api.kds_transition(p_group_id uuid, p_to public.fulfillment_status, p_expected_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.require_device('kds.transition');
begin
  if p_to = 'cancelled' then
    raise exception 'MAKOLA_FORBIDDEN: a kitchen display cannot cancel orders' using errcode = 'P0001';
  end if;
  if p_to = 'completed' and not ('kds.complete' = any (v.capabilities) and exists (
       select 1 from public.kds_screens s where s.device_id = v.id and s.allow_complete)) then
    raise exception 'MAKOLA_FORBIDDEN: this screen does not hand orders over' using errcode = 'P0001';
  end if;
  return private.transition_fulfillment(p_group_id, p_to, p_expected_version, null);
end;
$$;

-- ---------------------------------------------------------------------------
-- Signals: paired displays of the outlet get a data-free wake-up on their own
-- public topic (ADR-038); staff topics are unchanged.
-- ---------------------------------------------------------------------------
create or replace function private.signal_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
  v_payload jsonb;
begin
  select g.id, g.order_id, g.version, g.division_location_id, dl.location_id into v
  from public.fulfillment_groups g join public.division_locations dl on dl.id = g.division_location_id
  where g.id = p_group_id;
  v_payload := jsonb_build_object('kind', 'group_changed', 'group_id', v.id, 'v', v.version);
  perform realtime.send(v_payload, 'signal', 'outlet:' || v.division_location_id, true);
  perform realtime.send(v_payload, 'signal', 'location:' || v.location_id, true);
  perform realtime.send(jsonb_build_object('kind', 'order_changed', 'order_id', v.order_id),
                        'signal', 'order:' || v.order_id, true);
  perform realtime.send(jsonb_build_object('kind', 'board_changed'), 'signal', 'sig:' || d.signal_topic, false)
  from public.devices d
  where d.division_location_id = v.division_location_id and d.status = 'active';
end;
$$;

-- ---------------------------------------------------------------------------
-- The staff-mode KDS goes live (ADR-028). The registry is restated in full and
-- must stay identical to packages/config/src/workspaces.ts.
-- ---------------------------------------------------------------------------
create temp table workspace_registry (
  key text, app text, path text, label text, description text, instance_scope text, division_code text,
  required_all text[], required_any text[], availability text, sort_order integer
) on commit drop;

-- workspace-registry:begin (keep identical to packages/config/src/workspaces.ts)
insert into workspace_registry
  (key, app, path, label, description, instance_scope, division_code, required_all, required_any, availability, sort_order)
values
  ('pos.register', 'pos', '/', 'POS register', 'Take counter orders and record payments', 'outlet', null, '{pos.access,pos.order.create}', '{}', 'live', 10),
  ('admin.dashboard', 'admin', '/', 'Location dashboard', 'Whole transactions across divisions', 'location', null, '{admin.access,orders.view.all}', '{}', 'live', 20),
  ('admin.kitchen', 'admin', '/kitchen', 'Kitchen management', 'Menu, orders, customers and settings of the Kitchen', 'outlet', 'kitchen', '{admin.access}', '{catalogue.view,orders.view,reports.view,settings.view,staff.view}', 'live', 30),
  ('admin.kitchen.kds', 'admin', '/kitchen/kds', 'Kitchen display', 'Prepare and complete Kitchen orders', 'outlet', 'kitchen', '{admin.access,orders.fulfill}', '{}', 'live', 40),
  ('admin.store', 'admin', '/store', 'Store management', 'Products, orders, customers and settings of the Store', 'outlet', 'store', '{admin.access}', '{catalogue.view,orders.view,reports.view,settings.view,staff.view}', 'live', 50),
  ('admin.location', 'admin', '/location', 'Devices and printing', 'Devices, printers and the print queue of a location', 'location', null, '{admin.access}', '{devices.view,print.view}', 'live', 60),
  ('admin.platform', 'admin', '/platform', 'Platform settings', 'Divisions, locations, taxes and platform settings', 'none', null, '{admin.access,platform.manage}', '{}', 'live', 70);
-- workspace-registry:end

update public.workspaces w
set app = r.app, path = r.path, label = r.label, description = r.description, instance_scope = r.instance_scope,
    division_code = r.division_code, required_all = r.required_all, required_any = r.required_any,
    availability = r.availability, sort_order = r.sort_order
from workspace_registry r
where w.key = r.key;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function
  private.random_topic(), private.request_device_token(), private.new_device_token(),
  private.require_device(public.device_capability), private.device_allows(text, uuid), private.random_code(integer),
  private.issue_pairing_code(uuid), private.require_device_manager(uuid), private.device_row(uuid),
  private.short_name(text), private.kds_ticket(public.fulfillment_groups, uuid[]),
  private.kds_board(uuid, public.kds_screens, text),
  api.create_device(public.device_kind, uuid, uuid, text), api.list_devices(uuid), api.rename_device(uuid, text),
  api.revoke_device(uuid, text), api.reissue_pairing_code(uuid), api.request_device_rotation(uuid),
  api.save_kds_screen(uuid, boolean, boolean, boolean, integer, public.order_channel[]),
  api.device_pair(text, jsonb), api.device_rotate_token(), api.kds_board(text), api.kds_board_staff(uuid, text),
  api.kds_transition(uuid, public.fulfillment_status, integer)
from public, anon, authenticated;

-- Staff (permissions checked inside).
grant execute on function
  api.create_device(public.device_kind, uuid, uuid, text), api.list_devices(uuid), api.rename_device(uuid, text),
  api.revoke_device(uuid, text), api.reissue_pairing_code(uuid), api.request_device_rotation(uuid),
  api.save_kds_screen(uuid, boolean, boolean, boolean, integer, public.order_channel[]),
  api.kds_board_staff(uuid, text)
to authenticated;

-- Devices call with the publishable key and their token (the anon role).
grant execute on function
  api.device_pair(text, jsonb), api.device_rotate_token(), api.kds_board(text),
  api.kds_transition(uuid, public.fulfillment_status, integer)
to anon;
