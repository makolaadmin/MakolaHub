-- The display boards change when an order is paid (M5.6; ADR-095, ADR-096). A ticket shows
-- "Paid" or "Unpaid", but the board's version counted only the parts' versions, the other
-- part and the ticks: a payment that moved no part (a Store part already packed, paid at the
-- till) left every screen "not modified", still showing "Unpaid". The order's payment status
-- is now part of the version. Nothing else changes.
CREATE OR REPLACE FUNCTION "private"."kds_board"("p_division_location_id" "uuid", "p_screen" "public"."kds_screens", "p_known" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
    and (not o.pay_online or o.paid_online_at is not null)  -- ADR-074
    and not private.kds_hidden(g);

  select coalesce(array_agg(g.id order by coalesce(g.completed_at, g.cancelled_at) desc), '{}') into v_recall
  from public.fulfillment_groups g join public.orders o on o.id = g.order_id
  where g.division_location_id = p_division_location_id
    and ((g.status = 'completed' and g.completed_at > now() - interval '30 minutes')
         or (g.status = 'cancelled' and g.cancelled_at > now() - interval '30 minutes')
         or (g.status = 'ready' and g.ready_at <= now() - make_interval(mins => v_ready_minutes)))
    and (v_channels is null or o.channel = any (v_channels))
    and (not o.pay_online or o.paid_online_at is not null);  -- ADR-074

  -- Changes with any group's version, membership, the screen or Kitchen settings, or
  -- the minute (lanes age out: ready after N minutes, cancelled after 2).
  select md5(coalesce(string_agg(g.id::text || ':' || g.version, ',' order by g.id), '')
             || '|' || coalesce(array_to_string(v_ids, ','), '')
             || '|' || coalesce(array_to_string(v_recall, ','), '')
             || '|' || coalesce(p_screen.updated_at::text, '') || '|' || coalesce(v_outlet.updated_at::text, '')
             -- The other part of a mixed order, and the ticks (ADR-095).
             || '|' || coalesce((select string_agg(s.id::text || ':' || s.version, ',' order by s.id)
                                 from public.fulfillment_groups s
                                 where s.order_id in (select g2.order_id from public.fulfillment_groups g2
                                                      where g2.id = any (v_ids))
                                   and not (s.id = any (v_ids))), '')
             || '|' || coalesce((select string_agg(p.order_item_id::text, ',' order by p.order_item_id)
                                 from public.kds_item_picks p where p.fulfillment_group_id = any (v_ids)), '')
             -- Paid, refunded or voided: the ticket shows it, and paying may move no part (0085).
             || '|' || coalesce((select string_agg(o.id::text || ':' || o.payment_status, ',' order by o.id)
                                 from public.orders o
                                 where o.id in (select g3.order_id from public.fulfillment_groups g3
                                                where g3.id = any (v_ids))), '')
             || '|' || to_char(now(), 'YYYYMMDDHH24MI'))
  into v_version
  from public.fulfillment_groups g where g.id = any (v_ids || v_recall);

  if p_known is not null and p_known = v_version then
    return jsonb_build_object('not_modified', true, 'board_version', v_version, 'server_now', now());
  end if;

  return jsonb_build_object(
    'board_version', v_version,
    'server_now', now(),
    'outlet', (select jsonb_build_object('id', dl.id, 'division', dv.name, 'division_code', dv.code,
                                         'location', l.name, 'timezone', l.timezone,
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
