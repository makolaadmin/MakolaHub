-- Kitchen displays, simplified (ADR-063, owner request 2026-12-21).
--
-- 1. Display groups go. They only sorted the screen list in Admin (every screen showed
--    every Kitchen order), so they added a tab, a field and a move mode for nothing.
--    If stations come (R-51), they will decide what a screen shows; groups never did.
-- 2. The new-order chime, scheduled orders and how long Ready orders stay are the
--    Kitchen's, not each screen's: they move to the outlet (Kitchen settings). The
--    screen columns stay, unused, like late_warn_percent (ADR-059); api.kds_board
--    now takes these three from the outlet.

-- ---------------------------------------------------------------------------
-- 1. Display groups
-- ---------------------------------------------------------------------------
drop function api.list_kds_groups(uuid);
drop function api.save_kds_group(uuid, uuid, text);
drop function api.delete_kds_group(uuid);
drop function api.move_kds_screens(uuid[], uuid);
drop index public.kds_screens_group_idx;
alter table public.kds_screens drop column group_id;
drop table public.kds_display_groups;

-- Admin's device list, without the group.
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
                   'kiosk', s.kiosk)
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
-- 2. Screen-wide settings move to the outlet
-- ---------------------------------------------------------------------------
alter table public.division_locations
  add column kds_sound_on_new boolean not null default true,
  add column kds_show_upcoming boolean not null default true,
  add column kds_ready_visible_minutes integer not null default 10
    constraint division_locations_kds_ready_visible_minutes_check check (kds_ready_visible_minutes between 1 and 120);

-- Each outlet keeps what its most recently changed live screen had.
update public.division_locations dl
set kds_sound_on_new = s.sound_on_new,
    kds_show_upcoming = s.show_held_scheduled,
    kds_ready_visible_minutes = s.ready_visible_minutes
from (
  select distinct on (s.division_location_id) s.division_location_id, s.sound_on_new, s.show_held_scheduled,
         s.ready_visible_minutes
  from public.kds_screens s
  join public.devices d on d.id = s.device_id
  where d.status <> 'revoked'
  order by s.division_location_id, s.updated_at desc
) s
where s.division_location_id = dl.id;

comment on column public.kds_screens.sound_on_new is 'Unused since 0032: the outlet''s kds_sound_on_new applies.';
comment on column public.kds_screens.show_held_scheduled is 'Unused since 0032: the outlet''s kds_show_upcoming applies.';
comment on column public.kds_screens.ready_visible_minutes is
  'Unused since 0032: the outlet''s kds_ready_visible_minutes applies.';

-- The board: the three settings come from the outlet; everything else as in 0025.
create or replace function api.kds_board(p_known text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.require_device('kds.view');
  v_screen public.kds_screens;
  v_outlet public.division_locations;
begin
  select * into v_screen from public.kds_screens where device_id = v.id;
  select * into v_outlet from public.division_locations where id = v.division_location_id;
  v_screen.sound_on_new := coalesce(v_outlet.kds_sound_on_new, true);
  v_screen.show_held_scheduled := coalesce(v_outlet.kds_show_upcoming, true);
  v_screen.ready_visible_minutes := coalesce(v_outlet.kds_ready_visible_minutes, 10);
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

-- Kitchen settings read: as in 0028, plus the three screen settings.
create or replace function api.kitchen_settings(p_division_location_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.division_locations;
  v_edit boolean;
begin
  select * into v from public.division_locations where id = p_division_location_id;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any ((select private.my_outlets('settings.view'))::uuid[])
             or v.location_id = any (private.my_locations('devices.view'))) then
    raise exception 'MAKOLA_FORBIDDEN: viewing Kitchen settings needs settings.view or devices.view' using errcode = 'P0001';
  end if;
  v_edit := v.id = any ((select private.my_outlets('settings.edit'))::uuid[]);
  return jsonb_build_object(
    'division_location_id', v.id,
    'auto_accept_online', v.auto_accept_online, 'auto_accept_pos', v.auto_accept_pos,
    'warning_minutes', v.kds_warning_minutes, 'late_minutes', v.kds_late_minutes,
    'scheduled_lead_minutes', v.kds_scheduled_lead_minutes,
    'sound_on_new', v.kds_sound_on_new, 'show_upcoming', v.kds_show_upcoming,
    'ready_visible_minutes', v.kds_ready_visible_minutes,
    'alert_minutes', v.kds_alert_minutes,
    'recipients', coalesce((select jsonb_agg(jsonb_build_object('id', sm.id, 'name', sm.display_name,
                                                                'has_email', sm.contact_email is not null)
                                             order by sm.display_name)
                            from public.kitchen_alert_recipients r
                            join public.staff_members sm on sm.id = r.staff_member_id
                            where r.division_location_id = v.id), '[]'::jsonb),
    -- Staff email addresses only for those who may choose recipients.
    'candidates', case when v_edit then coalesce((
                    select jsonb_agg(jsonb_build_object('id', c.staff_member_id, 'name', c.display_name,
                                                        'email', c.contact_email) order by c.display_name)
                    from private.kitchen_alert_candidates(v.id) c), '[]'::jsonb) end,
    'can_edit', v_edit);
end;
$$;

-- Kitchen settings save: as in 0028, plus the three screen settings.
drop function api.save_kitchen_settings(uuid, boolean, boolean, integer, integer, integer, integer, uuid[]);

create function api.save_kitchen_settings(
  p_division_location_id uuid,
  p_auto_accept_online boolean,
  p_auto_accept_pos boolean,
  p_warning_minutes integer,
  p_late_minutes integer,
  p_scheduled_lead_minutes integer,
  p_alert_minutes integer,
  p_alert_recipients uuid[],
  p_sound_on_new boolean,
  p_show_upcoming boolean,
  p_ready_visible_minutes integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations;
  v_recipients uuid[] := array(select distinct unnest(coalesce(p_alert_recipients, '{}')));
  v_before jsonb;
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
  if p_alert_minutes is not null and p_alert_minutes not between 1 and 120 then
    raise exception 'MAKOLA_INVALID_INPUT: the alert comes after 1 to 120 minutes' using errcode = 'P0001';
  end if;
  if p_alert_minutes is not null and cardinality(v_recipients) = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: choose who gets the alert' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(v_recipients) r(id)
             where not exists (select 1 from private.kitchen_alert_candidates(v.id) c
                               where c.staff_member_id = r.id and c.contact_email is not null)) then
    raise exception 'MAKOLA_INVALID_INPUT: alerts go only to active staff of this Kitchen with an email address'
      using errcode = 'P0001';
  end if;
  if p_sound_on_new is null or p_show_upcoming is null then
    raise exception 'MAKOLA_INVALID_INPUT: choose the chime and whether scheduled orders show' using errcode = 'P0001';
  end if;
  if p_ready_visible_minutes is null or p_ready_visible_minutes not between 1 and 120 then
    raise exception 'MAKOLA_INVALID_INPUT: keep ready orders on screen for 1 to 120 minutes' using errcode = 'P0001';
  end if;

  v_before := jsonb_build_object(
    'auto_accept_online', v.auto_accept_online, 'auto_accept_pos', v.auto_accept_pos,
    'warning_minutes', v.kds_warning_minutes, 'late_minutes', v.kds_late_minutes,
    'scheduled_lead_minutes', v.kds_scheduled_lead_minutes, 'alert_minutes', v.kds_alert_minutes,
    'alert_recipients', (select coalesce(jsonb_agg(r.staff_member_id order by r.staff_member_id), '[]'::jsonb)
                         from public.kitchen_alert_recipients r where r.division_location_id = v.id),
    'sound_on_new', v.kds_sound_on_new, 'show_upcoming', v.kds_show_upcoming,
    'ready_visible_minutes', v.kds_ready_visible_minutes);

  update public.division_locations
  set auto_accept_online = p_auto_accept_online, auto_accept_pos = p_auto_accept_pos,
      kds_warning_minutes = p_warning_minutes, kds_late_minutes = p_late_minutes,
      kds_scheduled_lead_minutes = p_scheduled_lead_minutes, kds_alert_minutes = p_alert_minutes,
      kds_sound_on_new = p_sound_on_new, kds_show_upcoming = p_show_upcoming,
      kds_ready_visible_minutes = p_ready_visible_minutes
  where id = v.id;
  delete from public.kitchen_alert_recipients
  where division_location_id = v.id and staff_member_id <> all (v_recipients);
  insert into public.kitchen_alert_recipients (division_location_id, staff_member_id)
  select v.id, r.id from unnest(v_recipients) r(id)
  on conflict do nothing;

  perform private.signal_outlet_screens(v.id);
  perform private.audit('outlet.kitchen_settings_saved', 'division_location', v.id, v_before,
    jsonb_build_object('auto_accept_online', p_auto_accept_online, 'auto_accept_pos', p_auto_accept_pos,
                       'warning_minutes', p_warning_minutes, 'late_minutes', p_late_minutes,
                       'scheduled_lead_minutes', p_scheduled_lead_minutes, 'alert_minutes', p_alert_minutes,
                       'alert_recipients', to_jsonb(v_recipients),
                       'sound_on_new', p_sound_on_new, 'show_upcoming', p_show_upcoming,
                       'ready_visible_minutes', p_ready_visible_minutes),
    v.division_id, v.location_id);
end;
$$;

revoke all on function
  api.save_kitchen_settings(uuid, boolean, boolean, integer, integer, integer, integer, uuid[], boolean, boolean, integer)
from public, anon;
grant execute on function
  api.save_kitchen_settings(uuid, boolean, boolean, integer, integer, integer, integer, uuid[], boolean, boolean, integer)
to authenticated;
