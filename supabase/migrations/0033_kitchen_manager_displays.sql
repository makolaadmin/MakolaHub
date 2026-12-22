-- Kitchen managers manage their Kitchen displays (ADR-064, owner decision 2026-12-21).
--
-- devices.manage covers every device of a location (printers, tills, the bridge), so it
-- stays with the location manager and the platform admin. A new outlet permission,
-- displays.manage (MFA, like devices.manage), lets a division manager add, pair, set
-- up, revoke and delete the Kitchen displays of their own outlets, and hide tickets
-- from those screens. Nothing else about devices changes for them.
--
-- The ten functions below are restated from their live definitions (0016, 0023, 0025,
-- 0032); the only change in each is the permission check.

insert into public.permissions (key, module, description, scope, is_sensitive, requires_mfa, cross_division)
values ('displays.manage', 'devices',
        'Add, pair, set up and revoke the Kitchen displays of an outlet, and hide tickets from them',
        'outlet', true, true, false);

insert into public.role_permissions (role_id, permission_key)
select r.id, 'displays.manage'
from public.roles r
where r.key in ('platform_admin', 'division_manager');

-- devices.manage at the location, or displays.manage at the display's outlet.
create function private.require_display_manager(
  p_location_id uuid,
  p_division_location_id uuid,
  p_kind public.device_kind
)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_staff uuid := private.my_staff_id();
begin
  if v_staff is null or p_location_id is null then
    raise exception 'MAKOLA_FORBIDDEN: managing devices needs devices.manage at this location' using errcode = 'P0001';
  end if;
  if p_location_id = any (private.my_locations('devices.manage')) then
    return v_staff;
  end if;
  if p_kind = 'kds_display'
     and p_division_location_id = any (private.my_outlets('displays.manage'))
     and exists (select 1 from public.division_locations dl
                 where dl.id = p_division_location_id and dl.location_id = p_location_id) then
    return v_staff;
  end if;
  raise exception 'MAKOLA_FORBIDDEN: managing Kitchen displays needs displays.manage at this outlet' using errcode = 'P0001';
end;
$$;

revoke all on function private.require_display_manager(uuid, uuid, public.device_kind) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION api.create_device(p_kind public.device_kind, p_location_id uuid, p_division_location_id uuid, p_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_staff uuid := private.require_display_manager(p_location_id, p_division_location_id, p_kind);
  v_name text := btrim(coalesce(p_name, ''));
  v_device public.devices;
begin
  if p_kind is null or p_kind not in ('kds_display', 'pos_terminal') then
    raise exception 'MAKOLA_INVALID_INPUT: only Kitchen displays and POS terminals can be added for now'
      using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 1 and 60 then
    raise exception 'MAKOLA_INVALID_INPUT: give the device a name of up to 60 characters' using errcode = 'P0001';
  end if;

  if p_kind = 'pos_terminal' then
    if p_division_location_id is not null then
      raise exception 'MAKOLA_INVALID_INPUT: a POS terminal serves the whole location' using errcode = 'P0001';
    end if;
    insert into public.devices (kind, location_id, name, capabilities, created_by)
    values (p_kind, p_location_id, v_name, '{pos.station}', v_staff)
    returning * into v_device;
  else
    if not exists (select 1 from public.division_locations
                   where id = p_division_location_id and location_id = p_location_id and is_active) then
      raise exception 'MAKOLA_INVALID_INPUT: choose an outlet of this location' using errcode = 'P0001';
    end if;
    insert into public.devices (kind, location_id, division_location_id, name, capabilities, created_by)
    values (p_kind, p_location_id, p_division_location_id, v_name, '{kds.view,kds.transition}', v_staff)
    returning * into v_device;
    insert into public.kds_screens (division_location_id, name, device_id)
    values (p_division_location_id, v_name, v_device.id);
  end if;

  perform private.audit('device.created', 'device', v_device.id, null,
                        jsonb_build_object('kind', p_kind, 'name', v_name, 'outlet', p_division_location_id),
                        null, p_location_id);
  return jsonb_build_object('device_id', v_device.id) || private.issue_pairing_code(v_device.id);
end;
$function$;

CREATE OR REPLACE FUNCTION api.rename_device(p_device_id uuid, p_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.devices := private.device_row(p_device_id);
  v_name text := btrim(coalesce(p_name, ''));
begin
  perform private.require_display_manager(v.location_id, v.division_location_id, v.kind);
  if char_length(v_name) not between 1 and 60 then
    raise exception 'MAKOLA_INVALID_INPUT: give the device a name of up to 60 characters' using errcode = 'P0001';
  end if;
  update public.devices set name = v_name where id = v.id;
  update public.kds_screens set name = v_name where device_id = v.id;
  perform private.audit('device.renamed', 'device', v.id, jsonb_build_object('name', v.name),
                        jsonb_build_object('name', v_name), null, v.location_id);
end;
$function$;

CREATE OR REPLACE FUNCTION api.revoke_device(p_device_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.devices := private.device_row(p_device_id);
  v_staff uuid := private.require_display_manager(v.location_id, v.division_location_id, v.kind);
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
$function$;

CREATE OR REPLACE FUNCTION api.reissue_pairing_code(p_device_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.devices := private.device_row(p_device_id);
begin
  perform private.require_display_manager(v.location_id, v.division_location_id, v.kind);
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
$function$;

CREATE OR REPLACE FUNCTION api.request_device_rotation(p_device_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.devices := private.device_row(p_device_id);
begin
  perform private.require_display_manager(v.location_id, v.division_location_id, v.kind);
  if v.status <> 'active' then
    raise exception 'MAKOLA_INVALID_INPUT: only a paired device has a token to rotate' using errcode = 'P0001';
  end if;
  update public.devices set rotate_requested_at = now() where id = v.id;
  perform private.audit('device.rotation_requested', 'device', v.id, null, null, null, v.location_id);
end;
$function$;

CREATE OR REPLACE FUNCTION api.save_kds_screen(p_device_id uuid, p_allow_complete boolean, p_show_held_scheduled boolean, p_sound_on_new boolean, p_ready_visible_minutes integer, p_show_channels public.order_channel[] DEFAULT NULL::public.order_channel[], p_mode text DEFAULT NULL::text, p_layout text DEFAULT NULL::text, p_orientation text DEFAULT NULL::text, p_start_fullscreen boolean DEFAULT NULL::boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.devices := private.device_row(p_device_id);
  v_before jsonb;
  v_screen public.kds_screens;
  v_mode text;
begin
  perform private.require_display_manager(v.location_id, v.division_location_id, v.kind);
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
$function$;

CREATE OR REPLACE FUNCTION api.set_kds_kiosk(p_device_id uuid, p_kiosk boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.devices := private.device_row(p_device_id);
begin
  perform private.require_display_manager(v.location_id, v.division_location_id, v.kind);
  if v.kind <> 'kds_display' or p_kiosk is null then
    raise exception 'MAKOLA_INVALID_INPUT: kiosk mode is a Kitchen display setting' using errcode = 'P0001';
  end if;
  update public.kds_screens set kiosk = p_kiosk where device_id = v.id;
  perform realtime.send(jsonb_build_object('kind', 'board_changed'), 'signal', 'sig:' || v.signal_topic, false);
  perform private.audit('device.kiosk_set', 'device', v.id, null, jsonb_build_object('kiosk', p_kiosk), null,
                        v.location_id);
end;
$function$;

CREATE OR REPLACE FUNCTION api.delete_device(p_device_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.devices := private.device_row(p_device_id);
begin
  perform private.require_display_manager(v.location_id, v.division_location_id, v.kind);
  if v.paired_at is not null or v.token_hash is not null then
    raise exception 'MAKOLA_INVALID_INPUT: a device that was paired is revoked, not deleted, so its history stays'
      using errcode = 'P0001';
  end if;
  delete from public.kds_screens where device_id = v.id;
  delete from public.devices where id = v.id;
  perform private.audit('device.deleted', 'device', v.id, to_jsonb(v) - '{token_hash,token_hash_previous}'::text[],
                        null, null, v.location_id);
end;
$function$;

CREATE OR REPLACE FUNCTION api.hide_kds_group(p_group_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  v_staff := private.require_display_manager(v_location, v_group.division_location_id, 'kds_display');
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
$function$;

CREATE OR REPLACE FUNCTION api.restore_kds_group(p_group_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_group public.fulfillment_groups;
  v_location uuid;
begin
  select g.* into v_group from public.fulfillment_groups g where g.id = p_group_id;
  select dl.location_id into v_location from public.division_locations dl where dl.id = v_group.division_location_id;
  if v_group.id is null then
    raise exception 'MAKOLA_FORBIDDEN: no such ticket' using errcode = 'P0001';
  end if;
  perform private.require_display_manager(v_location, v_group.division_location_id, 'kds_display');
  delete from public.kds_hidden_groups where group_id = v_group.id;
  perform private.signal_outlet_screens(v_group.division_location_id);
  perform private.audit('kds.ticket_restored', 'fulfillment_group', v_group.id, null,
                        jsonb_build_object('status', v_group.status), null, v_location);
end;
$function$;
