-- Kitchen display setup in Admin, the screen on its own (owner request, 2026-12-21; ADR-059).
--
-- Admin configures screens; only a paired screen shows the board. Each screen gets
-- the settings the reference's Kitchen Displays page has, beside the ones from 0016:
--   * mode: 'interactive' (staff tap Accept, Start, Ready) or 'display' (a wall
--     screen with no buttons). Display only removes the kds.transition and
--     kds.complete capabilities, so api.kds_transition refuses it as before.
--   * layout: 'lanes' (the board) or the new 'list' (one row per ticket).
--   * orientation: 'auto', 'landscape' (columns side by side) or 'portrait' (stacked).
--   * start_fullscreen: the screen asks for full screen on its start tap.
-- New settings are optional arguments of api.save_kds_screen: null keeps the value.

alter type public.kds_layout add value if not exists 'list';

alter table public.kds_screens
  add column mode text not null default 'interactive' check (mode in ('interactive', 'display')),
  add column orientation text not null default 'auto' check (orientation in ('auto', 'landscape', 'portrait')),
  add column start_fullscreen boolean not null default false;

drop function api.save_kds_screen(uuid, boolean, boolean, boolean, integer, public.order_channel[]);

create function api.save_kds_screen(
  p_device_id uuid,
  p_allow_complete boolean,
  p_show_held_scheduled boolean,
  p_sound_on_new boolean,
  p_ready_visible_minutes integer,
  p_show_channels public.order_channel[] default null,
  p_mode text default null,
  p_layout text default null,
  p_orientation text default null,
  p_start_fullscreen boolean default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.device_row(p_device_id);
  v_before jsonb;
  v_screen public.kds_screens;
  v_mode text;
begin
  perform private.require_device_manager(v.location_id);
  if v.kind <> 'kds_display' then
    raise exception 'MAKOLA_INVALID_INPUT: only Kitchen displays have screen settings' using errcode = 'P0001';
  end if;
  if p_ready_visible_minutes is null or p_ready_visible_minutes not between 1 and 120 then
    raise exception 'MAKOLA_INVALID_INPUT: keep ready orders on screen for 1 to 120 minutes' using errcode = 'P0001';
  end if;
  if p_mode is not null and p_mode not in ('interactive', 'display') then
    raise exception 'MAKOLA_INVALID_INPUT: a screen is interactive or display only' using errcode = 'P0001';
  end if;
  if p_layout is not null and p_layout not in ('lanes', 'list') then
    raise exception 'MAKOLA_INVALID_INPUT: the layout is the board or the list' using errcode = 'P0001';
  end if;
  if p_orientation is not null and p_orientation not in ('auto', 'landscape', 'portrait') then
    raise exception 'MAKOLA_INVALID_INPUT: the orientation is auto, landscape or portrait' using errcode = 'P0001';
  end if;
  select * into v_screen from public.kds_screens s where s.device_id = v.id;
  v_before := to_jsonb(v_screen);
  v_mode := coalesce(p_mode, v_screen.mode, 'interactive');
  update public.kds_screens
  set allow_complete = coalesce(p_allow_complete, false) and v_mode = 'interactive',
      show_held_scheduled = coalesce(p_show_held_scheduled, true),
      sound_on_new = coalesce(p_sound_on_new, true),
      ready_visible_minutes = p_ready_visible_minutes,
      show_channels = nullif(p_show_channels, '{}'),
      mode = v_mode,
      layout = coalesce(p_layout::public.kds_layout, layout),
      orientation = coalesce(p_orientation, orientation),
      start_fullscreen = coalesce(p_start_fullscreen, start_fullscreen)
  where device_id = v.id;
  -- What the screen may do is a capability as well as a setting: display only
  -- has no actions; handing over needs the switch too.
  update public.devices
  set capabilities = array(
        select distinct c from unnest(
          array_remove(array_remove(capabilities, 'kds.transition'::public.device_capability),
                       'kds.complete'::public.device_capability)
          || case when v_mode = 'interactive' then array['kds.transition'::public.device_capability]
                  else '{}'::public.device_capability[] end
          || case when v_mode = 'interactive' and coalesce(p_allow_complete, false)
                  then array['kds.complete'::public.device_capability]
                  else '{}'::public.device_capability[] end) c
        order by c)
  where id = v.id;
  perform realtime.send(jsonb_build_object('kind', 'board_changed'), 'signal', 'sig:' || v.signal_topic, false);
  perform private.audit('device.screen_saved', 'device', v.id, v_before,
                        (select to_jsonb(s) from public.kds_screens s where s.device_id = v.id), null, v.location_id);
end;
$$;

-- The paired screen learns its mode and layout with the board.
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
         'rotate_due', v.rotate_requested_at is not null or v.token_rotated_at < now() - interval '30 days'));
end;
$$;

-- Admin's list shows the new settings.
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
                   'orientation', s.orientation, 'start_fullscreen', s.start_fullscreen)
                 from public.kds_screens s where s.device_id = d.id))
      order by d.status = 'revoked', d.created_at)
    from public.devices d
    left join public.division_locations dl on dl.id = d.division_location_id
    left join public.divisions dv on dv.id = dl.division_id
    where d.location_id = p_location_id
  ), '[]'::jsonb);
end;
$$;

revoke all on function
  api.save_kds_screen(uuid, boolean, boolean, boolean, integer, public.order_channel[], text, text, text, boolean)
from public, anon, authenticated;
grant execute on function
  api.save_kds_screen(uuid, boolean, boolean, boolean, integer, public.order_channel[], text, text, text, boolean)
to authenticated;
