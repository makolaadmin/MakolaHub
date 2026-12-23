-- The till's pickup date and time (owner request, 2026-12-22): cashiers book catering and party
-- orders days ahead, as they do in OrderDesk. api.place_order already takes a pickup up to 14 days
-- ahead; the register only listed the next 36 hours. Same function as 0020, with 14 days of slots.
-- Its grants stay (create or replace).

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
                     then jsonb_build_object('id', v_device.id, 'name', v_device.name) end,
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
$function$
;
