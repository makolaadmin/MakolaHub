-- 0025: Admin → Kitchen displays, the full setup page (owner request, 2026-12-21; ADR-059).
--
--   * Kitchen settings, for the whole Kitchen outlet: auto-accept (the existing
--     auto_accept_online / auto_accept_pos), when a ticket turns amber and red
--     (minutes since it reached the kitchen), and how early scheduled orders
--     appear on the screens. Edited with settings.edit at the outlet.
--   * Display groups: names that organise screens in Admin (e.g. Grill, Packing).
--     They never filter what a screen shows: every screen shows all the outlet's
--     orders until prep stations are routed (R-51).
--   * Kiosk mode per screen: the screen offers full screen on a tap, keeps itself
--     awake and turns off the long-press menu and pull-to-refresh.
--   * Delete a screen that was never paired (nothing refers to it yet).
--   * Kitchen queue: what the screens show right now. A manager can hide a ticket
--     from the screens (a Ready order nobody marked served, or one stuck for 12+
--     hours) and restore it. Hiding never changes the order; a hidden ticket comes
--     back by itself when its status changes.
-- Groups, kiosk, delete and the queue need devices.manage (view: devices.view) at
-- the location, like the rest of Admin → Devices.

-- ---------------------------------------------------------------------------
-- Kitchen settings
-- ---------------------------------------------------------------------------
alter table public.division_locations
  add column kds_warning_minutes integer not null default 10 check (kds_warning_minutes between 1 and 240),
  add column kds_late_minutes integer not null default 20 check (kds_late_minutes between 1 and 480),
  add column kds_scheduled_lead_minutes integer not null default 240
    check (kds_scheduled_lead_minutes between 15 and 1440),
  add constraint division_locations_kds_late_after_warning check (kds_late_minutes > kds_warning_minutes);

comment on column public.division_locations.kds_warning_minutes is
  'Kitchen displays: a ticket turns amber this many minutes after it reached the kitchen (ADR-059).';
comment on column public.division_locations.kds_late_minutes is
  'Kitchen displays: a ticket turns red (late) this many minutes after it reached the kitchen (ADR-059).';
comment on column public.division_locations.kds_scheduled_lead_minutes is
  'Kitchen displays: scheduled orders appear under Scheduled later this many minutes before they start (ADR-059).';

create function api.kitchen_settings(p_division_location_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.division_locations;
begin
  select * into v from public.division_locations where id = p_division_location_id;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any ((select private.my_outlets('settings.view'))::uuid[])
             or v.location_id = any (private.my_locations('devices.view'))) then
    raise exception 'MAKOLA_FORBIDDEN: viewing Kitchen settings needs settings.view or devices.view' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'division_location_id', v.id,
    'auto_accept_online', v.auto_accept_online, 'auto_accept_pos', v.auto_accept_pos,
    'warning_minutes', v.kds_warning_minutes, 'late_minutes', v.kds_late_minutes,
    'scheduled_lead_minutes', v.kds_scheduled_lead_minutes,
    'can_edit', v.id = any ((select private.my_outlets('settings.edit'))::uuid[]));
end;
$$;

create function api.save_kitchen_settings(
  p_division_location_id uuid,
  p_auto_accept_online boolean,
  p_auto_accept_pos boolean,
  p_warning_minutes integer,
  p_late_minutes integer,
  p_scheduled_lead_minutes integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations;
begin
  select * into v from public.division_locations where id = p_division_location_id for update;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any ((select private.my_outlets('settings.edit'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: editing Kitchen settings needs settings.edit at this outlet' using errcode = 'P0001';
  end if;
  if p_auto_accept_online is null or p_auto_accept_pos is null then
    raise exception 'MAKOLA_INVALID_INPUT: choose whether new orders are accepted automatically' using errcode = 'P0001';
  end if;
  if p_warning_minutes is null or p_warning_minutes not between 1 and 240 then
    raise exception 'MAKOLA_INVALID_INPUT: the warning comes after 1 to 240 minutes' using errcode = 'P0001';
  end if;
  if p_late_minutes is null or p_late_minutes not between 1 and 480 or p_late_minutes <= p_warning_minutes then
    raise exception 'MAKOLA_INVALID_INPUT: late must come after the warning, within 480 minutes' using errcode = 'P0001';
  end if;
  if p_scheduled_lead_minutes is null or p_scheduled_lead_minutes not between 15 and 1440 then
    raise exception 'MAKOLA_INVALID_INPUT: show scheduled orders 15 to 1440 minutes before they start' using errcode = 'P0001';
  end if;
  update public.division_locations
  set auto_accept_online = p_auto_accept_online, auto_accept_pos = p_auto_accept_pos,
      kds_warning_minutes = p_warning_minutes, kds_late_minutes = p_late_minutes,
      kds_scheduled_lead_minutes = p_scheduled_lead_minutes
  where id = v.id;
  perform private.signal_outlet_screens(v.id);
  perform private.audit('outlet.kitchen_settings_saved', 'division_location', v.id,
    jsonb_build_object('auto_accept_online', v.auto_accept_online, 'auto_accept_pos', v.auto_accept_pos,
                       'warning_minutes', v.kds_warning_minutes, 'late_minutes', v.kds_late_minutes,
                       'scheduled_lead_minutes', v.kds_scheduled_lead_minutes),
    jsonb_build_object('auto_accept_online', p_auto_accept_online, 'auto_accept_pos', p_auto_accept_pos,
                       'warning_minutes', p_warning_minutes, 'late_minutes', p_late_minutes,
                       'scheduled_lead_minutes', p_scheduled_lead_minutes),
    v.division_id, v.location_id);
end;
$$;

-- Every active screen of an outlet refetches (data-free signal, ADR-038).
create function private.signal_outlet_screens(p_division_location_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  select realtime.send(jsonb_build_object('kind', 'board_changed'), 'signal', 'sig:' || d.signal_topic, false)
  from public.devices d
  where d.division_location_id = p_division_location_id and d.status = 'active' and d.kind = 'kds_display';
$$;

-- ---------------------------------------------------------------------------
-- Display groups and kiosk mode
-- ---------------------------------------------------------------------------
create table public.kds_display_groups (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations (id),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index kds_display_groups_name_idx on public.kds_display_groups (location_id, lower(btrim(name)));
create trigger kds_display_groups_touch before update on public.kds_display_groups
  for each row execute function private.touch_updated_at();
alter table public.kds_display_groups enable row level security;
-- No policies: read and written only through the api functions below.

alter table public.kds_screens
  add column group_id uuid references public.kds_display_groups (id) on delete set null,
  add column kiosk boolean not null default false;
create index kds_screens_group_idx on public.kds_screens (group_id) where group_id is not null;

create function api.list_kds_groups(p_location_id uuid)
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
  return coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name) order by lower(g.name))
                   from public.kds_display_groups g where g.location_id = p_location_id), '[]'::jsonb);
end;
$$;

-- Creates a group (p_group_id null) or renames one; returns its id.
create function api.save_kds_group(p_location_id uuid, p_group_id uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.kds_display_groups;
  v_name text := btrim(coalesce(p_name, ''));
begin
  perform private.require_device_manager(p_location_id);
  if char_length(v_name) not between 1 and 40 then
    raise exception 'MAKOLA_INVALID_INPUT: a group name has 1 to 40 characters' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.kds_display_groups g
             where g.location_id = p_location_id and lower(btrim(g.name)) = lower(v_name)
               and g.id is distinct from p_group_id) then
    raise exception 'MAKOLA_INVALID_INPUT: there is already a group with that name' using errcode = 'P0001';
  end if;
  if p_group_id is null then
    insert into public.kds_display_groups (location_id, name) values (p_location_id, v_name) returning * into v_group;
    perform private.audit('kds_group.created', 'kds_display_group', v_group.id, null, to_jsonb(v_group), null, p_location_id);
  else
    update public.kds_display_groups set name = v_name
    where id = p_group_id and location_id = p_location_id returning * into v_group;
    if v_group.id is null then
      raise exception 'MAKOLA_FORBIDDEN: no such group at this location' using errcode = 'P0001';
    end if;
    perform private.audit('kds_group.renamed', 'kds_display_group', v_group.id, null, to_jsonb(v_group), null, p_location_id);
  end if;
  return v_group.id;
end;
$$;

-- Deletes a group; its screens become ungrouped (they keep working).
create function api.delete_kds_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.kds_display_groups;
begin
  select * into v_group from public.kds_display_groups where id = p_group_id for update;
  if v_group.id is null then
    raise exception 'MAKOLA_FORBIDDEN: no such group' using errcode = 'P0001';
  end if;
  perform private.require_device_manager(v_group.location_id);
  delete from public.kds_display_groups where id = v_group.id;
  perform private.audit('kds_group.deleted', 'kds_display_group', v_group.id, to_jsonb(v_group), null, null,
                        v_group.location_id);
end;
$$;

-- Moves screens into a group (p_group_id null: ungrouped). All or none.
create function api.move_kds_screens(p_device_ids uuid[], p_group_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_location uuid;
  v_count integer;
begin
  if p_device_ids is null or cardinality(p_device_ids) = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: choose at least one screen' using errcode = 'P0001';
  end if;
  select min(d.location_id::text)::uuid into v_location from public.devices d where d.id = any (p_device_ids);
  if v_location is null
     or (select count(distinct d.location_id) from public.devices d where d.id = any (p_device_ids)) <> 1
     or (select count(*) from public.devices d where d.id = any (p_device_ids) and d.kind = 'kds_display')
        <> cardinality(array(select distinct unnest(p_device_ids))) then
    raise exception 'MAKOLA_INVALID_INPUT: only Kitchen displays of one location can be moved together' using errcode = 'P0001';
  end if;
  perform private.require_device_manager(v_location);
  if p_group_id is not null and not exists (
    select 1 from public.kds_display_groups g where g.id = p_group_id and g.location_id = v_location) then
    raise exception 'MAKOLA_INVALID_INPUT: that group is not at this location' using errcode = 'P0001';
  end if;
  update public.kds_screens set group_id = p_group_id where device_id = any (p_device_ids);
  get diagnostics v_count = row_count;
  perform private.audit('kds_group.screens_moved', 'kds_display_group', p_group_id, null,
                        jsonb_build_object('device_ids', to_jsonb(p_device_ids)), null, v_location);
  return v_count;
end;
$$;

create function api.set_kds_kiosk(p_device_id uuid, p_kiosk boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.device_row(p_device_id);
begin
  perform private.require_device_manager(v.location_id);
  if v.kind <> 'kds_display' or p_kiosk is null then
    raise exception 'MAKOLA_INVALID_INPUT: kiosk mode is a Kitchen display setting' using errcode = 'P0001';
  end if;
  update public.kds_screens set kiosk = p_kiosk where device_id = v.id;
  perform realtime.send(jsonb_build_object('kind', 'board_changed'), 'signal', 'sig:' || v.signal_topic, false);
  perform private.audit('device.kiosk_set', 'device', v.id, null, jsonb_build_object('kiosk', p_kiosk), null,
                        v.location_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Delete a device that was never paired
-- ---------------------------------------------------------------------------
create function api.delete_device(p_device_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.device_row(p_device_id);
begin
  perform private.require_device_manager(v.location_id);
  if v.paired_at is not null or v.token_hash is not null then
    raise exception 'MAKOLA_INVALID_INPUT: a device that was paired is revoked, not deleted, so its history stays'
      using errcode = 'P0001';
  end if;
  delete from public.kds_screens where device_id = v.id;
  delete from public.devices where id = v.id;
  perform private.audit('device.deleted', 'device', v.id, to_jsonb(v) - '{token_hash,token_hash_previous}'::text[],
                        null, null, v.location_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Kitchen queue: hide a ticket from the screens, restore it
-- ---------------------------------------------------------------------------
create table public.kds_hidden_groups (
  group_id uuid primary key references public.fulfillment_groups (id) on delete cascade,
  -- The ticket stays hidden only while the group keeps this status.
  status_at_hide public.fulfillment_status not null,
  hidden_at timestamptz not null default now(),
  hidden_by uuid not null references public.staff_members (id)
);
alter table public.kds_hidden_groups enable row level security;
-- No policies: read and written only through the api functions below.

create function private.kds_hidden(p_group public.fulfillment_groups)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.kds_hidden_groups h
                 where h.group_id = p_group.id and h.status_at_hide = p_group.status);
$$;

-- Hideable: Ready (nobody marked it served), or acknowledged and in the kitchen 12+ hours.
create function private.kds_hideable(p_group public.fulfillment_groups)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_group.status = 'ready'
      or (p_group.status in ('accepted', 'preparing')
          and coalesce(p_group.released_at, p_group.created_at) < now() - interval '12 hours');
$$;

create function api.kitchen_queue(p_location_id uuid)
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
  return jsonb_build_object(
    'now', now(),
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'label', g.label, 'number', o.display_number, 'status', g.status,
        'outlet', dv.name, 'customer', private.short_name(o.contact_name),
        'since', coalesce(g.released_at, o.placed_at),
        'acknowledged', g.status <> 'pending',
        'hideable', private.kds_hideable(g),
        'hidden_at', h.hidden_at,
        'hidden_by', (select sm.display_name from public.staff_members sm where sm.id = h.hidden_by))
        order by coalesce(g.released_at, o.placed_at), g.id)
      from public.fulfillment_groups g
      join public.orders o on o.id = g.order_id
      join public.division_locations dl on dl.id = g.division_location_id
      join public.divisions dv on dv.id = dl.division_id
      left join public.kds_hidden_groups h on h.group_id = g.id and h.status_at_hide = g.status
      where dl.location_id = p_location_id
        and exists (select 1 from public.devices d where d.division_location_id = dl.id and d.kind = 'kds_display')
        and (g.status in ('pending', 'accepted', 'preparing')
             or (g.status = 'ready' and g.ready_at > now() - interval '24 hours'))), '[]'::jsonb));
end;
$$;

create function api.hide_kds_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.fulfillment_groups;
  v_location uuid;
  v_staff uuid;
begin
  select g.* into v_group from public.fulfillment_groups g where g.id = p_group_id;
  select dl.location_id into v_location from public.division_locations dl where dl.id = v_group.division_location_id;
  if v_group.id is null then
    raise exception 'MAKOLA_FORBIDDEN: no such ticket' using errcode = 'P0001';
  end if;
  v_staff := private.require_device_manager(v_location);
  if not private.kds_hideable(v_group) then
    raise exception 'MAKOLA_INVALID_INPUT: only Ready tickets, or ones in the kitchen for 12 hours, can be hidden'
      using errcode = 'P0001';
  end if;
  insert into public.kds_hidden_groups (group_id, status_at_hide, hidden_by)
  values (v_group.id, v_group.status, v_staff)
  on conflict (group_id) do update
    set status_at_hide = excluded.status_at_hide, hidden_at = now(), hidden_by = excluded.hidden_by;
  perform private.signal_outlet_screens(v_group.division_location_id);
  perform private.audit('kds.ticket_hidden', 'fulfillment_group', v_group.id, null,
                        jsonb_build_object('status', v_group.status), null, v_location);
end;
$$;

create function api.restore_kds_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.fulfillment_groups;
  v_location uuid;
begin
  select g.* into v_group from public.fulfillment_groups g where g.id = p_group_id;
  select dl.location_id into v_location from public.division_locations dl where dl.id = v_group.division_location_id;
  if v_group.id is null then
    raise exception 'MAKOLA_FORBIDDEN: no such ticket' using errcode = 'P0001';
  end if;
  perform private.require_device_manager(v_location);
  delete from public.kds_hidden_groups where group_id = v_group.id;
  perform private.signal_outlet_screens(v_group.division_location_id);
  perform private.audit('kds.ticket_restored', 'fulfillment_group', v_group.id, null,
                        jsonb_build_object('status', v_group.status), null, v_location);
end;
$$;

-- ---------------------------------------------------------------------------
-- The board: hidden tickets left out, Kitchen timing and the scheduled window
-- from the outlet. Same body as 0019 apart from those.
-- ---------------------------------------------------------------------------
create or replace function private.kds_board(p_division_location_id uuid, p_screen public.kds_screens, p_known text)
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
  v_outlet public.division_locations;
  v_ids uuid[];
  v_recall uuid[];
  v_version text;
begin
  select * into v_outlet from public.division_locations where id = p_division_location_id;

  select coalesce(array_agg(g.id order by coalesce(g.released_at, o.placed_at), g.id), '{}') into v_ids
  from public.fulfillment_groups g join public.orders o on o.id = g.order_id
  where g.division_location_id = p_division_location_id
    and (g.status in ('pending', 'accepted', 'preparing')
         or (g.status = 'ready' and g.ready_at > now() - make_interval(mins => v_ready_minutes))
         or (g.status = 'held' and g.hold_reason = 'scheduled' and v_upcoming
             and g.release_at <= now() + make_interval(mins => coalesce(v_outlet.kds_scheduled_lead_minutes, 240)))
         or (g.status = 'cancelled' and g.cancelled_at > now() - interval '2 minutes'))
    and (v_channels is null or o.channel = any (v_channels))
    and not private.kds_hidden(g);

  select coalesce(array_agg(g.id order by coalesce(g.completed_at, g.cancelled_at) desc), '{}') into v_recall
  from public.fulfillment_groups g join public.orders o on o.id = g.order_id
  where g.division_location_id = p_division_location_id
    and ((g.status = 'completed' and g.completed_at > now() - interval '30 minutes')
         or (g.status = 'cancelled' and g.cancelled_at > now() - interval '30 minutes')
         or (g.status = 'ready' and g.ready_at <= now() - make_interval(mins => v_ready_minutes)))
    and (v_channels is null or o.channel = any (v_channels));

  -- Changes with any group's version, membership, the screen or Kitchen settings, or
  -- the minute (lanes age out: ready after N minutes, cancelled after 2).
  select md5(coalesce(string_agg(g.id::text || ':' || g.version, ',' order by g.id), '')
             || '|' || coalesce(array_to_string(v_ids, ','), '')
             || '|' || coalesce(array_to_string(v_recall, ','), '')
             || '|' || coalesce(p_screen.updated_at::text, '') || '|' || coalesce(v_outlet.updated_at::text, '')
             || '|' || to_char(now(), 'YYYYMMDDHH24MI'))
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
      'late_alert_percent', coalesce(p_screen.late_alert_percent, 100), 'stations', cardinality(v_stations) > 0,
      'warning_minutes', coalesce(v_outlet.kds_warning_minutes, 10),
      'late_minutes', coalesce(v_outlet.kds_late_minutes, 20),
      'scheduled_lead_minutes', coalesce(v_outlet.kds_scheduled_lead_minutes, 240)),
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

-- The paired screen also learns kiosk mode.
create or replace function api.kds_board(p_known text default null)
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
         'can_act', 'kds.transition' = any (v.capabilities) and coalesce(v_screen.mode, 'interactive') = 'interactive',
         'can_complete', 'kds.complete' = any (v.capabilities) and coalesce(v_screen.allow_complete, false),
         'mode', coalesce(v_screen.mode, 'interactive'),
         'layout', case when v_screen.layout::text = 'list' then 'list' else 'board' end,
         'orientation', coalesce(v_screen.orientation, 'auto'),
         'start_fullscreen', coalesce(v_screen.start_fullscreen, false),
         'kiosk', coalesce(v_screen.kiosk, false),
         'rotate_due', v.rotate_requested_at is not null or v.token_rotated_at < now() - interval '30 days'));
end;
$$;

-- Admin's list adds the group, kiosk and when the device was created.
create or replace function api.list_devices(p_location_id uuid)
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
                   'show_channels', s.show_channels, 'mode', s.mode,
                   'layout', case when s.layout::text = 'list' then 'list' else 'board' end,
                   'orientation', s.orientation, 'start_fullscreen', s.start_fullscreen,
                   'group_id', s.group_id, 'kiosk', s.kiosk)
                 from public.kds_screens s where s.device_id = d.id))
      order by d.status = 'revoked', d.created_at)
    from public.devices d
    left join public.division_locations dl on dl.id = d.division_location_id
    left join public.divisions dv on dv.id = dl.division_id
    where d.location_id = p_location_id
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on table public.kds_display_groups, public.kds_hidden_groups from public, anon, authenticated;
revoke all on function
  private.signal_outlet_screens(uuid), private.kds_hidden(public.fulfillment_groups),
  private.kds_hideable(public.fulfillment_groups)
from public, anon, authenticated;
revoke all on function
  api.kitchen_settings(uuid), api.save_kitchen_settings(uuid, boolean, boolean, integer, integer, integer),
  api.list_kds_groups(uuid), api.save_kds_group(uuid, uuid, text), api.delete_kds_group(uuid),
  api.move_kds_screens(uuid[], uuid), api.set_kds_kiosk(uuid, boolean), api.delete_device(uuid),
  api.kitchen_queue(uuid), api.hide_kds_group(uuid), api.restore_kds_group(uuid)
from public, anon;
grant execute on function
  api.kitchen_settings(uuid), api.save_kitchen_settings(uuid, boolean, boolean, integer, integer, integer),
  api.list_kds_groups(uuid), api.save_kds_group(uuid, uuid, text), api.delete_kds_group(uuid),
  api.move_kds_screens(uuid[], uuid), api.set_kds_kiosk(uuid, boolean), api.delete_device(uuid),
  api.kitchen_queue(uuid), api.hide_kds_group(uuid), api.restore_kds_group(uuid)
to authenticated;
