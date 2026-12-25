-- ADR-097: Admin chooses which side each till opens on, Order or Checkout.
-- A till's own setting, because the till at the shop's door and the one at the kitchen's counter
-- do different work. Cashiers may still switch; every sign-in starts on the till's side again.

alter table public.devices
  add column opens_on text not null default 'order'
    constraint devices_opens_on_check
    check (opens_on = 'order' or (opens_on = 'checkout' and kind = 'pos_terminal'));

comment on column public.devices.opens_on is
  'The side a till opens on after sign-in: order or checkout (ADR-097). Displays keep the default.';

create function api.set_till_side(p_device_id uuid, p_opens_on text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v public.devices := private.device_row(p_device_id);
begin
  perform private.require_display_manager(v.location_id, v.division_location_id, v.kind);
  if v.kind <> 'pos_terminal' then
    raise exception 'MAKOLA_INVALID_INPUT: only a till opens on Order or Checkout' using errcode = 'P0001';
  end if;
  if v.status = 'revoked' then
    raise exception 'MAKOLA_INVALID_INPUT: this till is revoked' using errcode = 'P0001';
  end if;
  if p_opens_on is null or p_opens_on not in ('order', 'checkout') then
    raise exception 'MAKOLA_INVALID_INPUT: choose Order or Checkout' using errcode = 'P0001';
  end if;
  if p_opens_on = v.opens_on then
    return;
  end if;
  update public.devices set opens_on = p_opens_on where id = v.id;
  perform private.audit('device.till_side_changed', 'device', v.id, jsonb_build_object('opens_on', v.opens_on),
                        jsonb_build_object('opens_on', p_opens_on), null, v.location_id);
end;
$$;

revoke all on function api.set_till_side(uuid, text) from public, anon;
grant execute on function api.set_till_side(uuid, text) to authenticated;

-- As in 0032 and 0076, with the till's side.
CREATE OR REPLACE FUNCTION api.list_devices(p_location_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      'opens_on', case when d.kind = 'pos_terminal' then d.opens_on end,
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
$function$;

CREATE OR REPLACE FUNCTION api.pos_register()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_staff uuid := private.my_staff_id();
  v_outlets uuid[] := private.my_outlets('pos.order.create');
  v_token text := private.request_device_token();
  v_hash bytea;
  v_device public.devices;
  v_state text := 'none';
  v_location uuid;
  v_session private.staff_sessions := private.my_pos_session();
begin
  if v_staff is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;

  if v_token is not null then
    v_hash := extensions.digest(v_token, 'sha256');
    select * into v_device from public.devices
    where kind = 'pos_terminal'
      and (token_hash = v_hash
           or (token_hash_previous = v_hash and previous_valid_until > now() and status = 'active'));
    v_state := case when v_device.id is null then 'unknown'
                    when v_device.status = 'revoked' then 'revoked'
                    when v_device.status = 'active' then 'active'
                    else 'unknown' end;
    if v_state = 'active' and (v_device.last_seen_at is null or v_device.last_seen_at < now() - interval '30 seconds') then
      update public.devices set last_seen_at = now() where id = v_device.id;
    end if;
  end if;

  v_location := case when v_state = 'active' then v_device.location_id end;
  if v_location is null then
    select dl.location_id into v_location from public.division_locations dl
    where dl.id = any (v_outlets) order by dl.location_id limit 1;
  end if;

  return jsonb_build_object(
    'server_now', now(),
    'idle_minutes', private.pos_idle_minutes(),
    'locked', coalesce(v_session.pos_active_at < now() - make_interval(mins => private.pos_idle_minutes()), false),
    'staff', (select jsonb_build_object('id', s.id, 'name', s.display_name, 'username', s.username)
              from public.staff_members s where s.id = v_staff),
    'location', (select jsonb_build_object('id', l.id, 'name', l.name, 'timezone', l.timezone,
                                           'terminal_required', l.require_registered_pos_terminal)
                 from public.locations l where l.id = v_location),
    'terminal_state', v_state,
    'terminal', case when v_state = 'active'
                     then jsonb_build_object('id', v_device.id, 'name', v_device.name,
                                             'opens_on', v_device.opens_on) end,
    'can_find_customers', coalesce(v_location = any (private.my_locations('customers.view')), false),
    'can_create_customers', coalesce(v_location = any (private.my_locations('customers.create')), false),
    'can_view_all', coalesce(v_location = any (private.my_locations('orders.view.all')), false),
    'outlets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', dl.id,
        'division_id', d.id,
        'division_code', d.code,
        'division_name', d.name,
        'short_label', d.short_label,
        'methods', to_jsonb(dl.allowed_pos_methods),
        'prep_minutes_min', dl.prep_minutes_min,
        'prep_minutes_max', dl.prep_minutes_max,
        'open', private.outlet_is_open(dl.id, now())
                and private.outlet_is_open(dl.id, now() + make_interval(mins => dl.last_order_cutoff_minutes)),
        'can_override_cutoff', private.has_permission('pos.order.override_cutoff', dl.id),
        'can_record_payment', private.has_permission('pos.payment.record', dl.id),
        'can_void', private.has_permission('pos.order.void_unpaid', dl.id),
        -- Pickup times for the next 14 days, from the longest prep time, every 15 minutes.
        'slots', (select coalesce(jsonb_agg(to_jsonb(t) order by t), '[]'::jsonb)
                  from generate_series(
                         to_timestamp(ceil(extract(epoch from now() + make_interval(mins => dl.prep_minutes_max)) / 900)
                                      * 900),
                         now() + interval '14 days', interval '15 minutes') t
                  where 'pickup'::public.fulfillment_method = any (dl.allowed_pos_methods) and private.outlet_is_open(dl.id, t)))
        order by d.code)
      from public.division_locations dl
      join public.divisions d on d.id = dl.division_id and d.is_active
      where dl.id = any (v_outlets) and dl.location_id = v_location and dl.is_active and dl.pos_enabled), '[]'::jsonb));
end;
$function$;
