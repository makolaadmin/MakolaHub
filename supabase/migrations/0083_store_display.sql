-- The Store's packing display (M5.5; ADR-083 §3, ADR-095). The Store's screens are the
-- Kitchen display's framework (ADR-027, ADR-028) at the Store outlet: the board already
-- reads one outlet's groups, so a Store screen never shows a Kitchen ticket, and the reverse.
-- What is new (owner decisions, 2026-12-23):
--   * packers tick each line as they pick it, and the ticks are saved, so a refresh, a
--     reconnect or a second Store screen shows them too;
--   * "Start packing" accepts and starts a new order in one tap;
--   * a mixed order's Store ticket shows how far the Kitchen part is, never its dishes.
-- A tick is packing progress, like a status: it never changes the order, its items or
-- what is owed. A missing item is still taken out in Admin (ADR-090).

-- ── Ticks ──────────────────────────────────────────────────────────────────────────────────
-- A row means "picked"; untick deletes it. One per order line, whatever its quantity.
create table public.kds_item_picks (
  id uuid primary key default public.uuid_v7(),
  order_item_id uuid not null unique references public.order_items (id),
  fulfillment_group_id uuid not null references public.fulfillment_groups (id),
  device_id uuid not null references public.devices (id),
  picked_at timestamptz not null default now(),
  owner_site_id uuid references public.sites (id) default private.deployment_site_id(),
  origin public.record_origin not null default private.deployment_origin()
);
comment on table public.kds_item_picks is
  'Order lines ticked as picked on a packing display (M5.5, ADR-095). Progress only: the order never changes.';
create index kds_item_picks_group_idx on public.kds_item_picks (fulfillment_group_id);
create index kds_item_picks_device_idx on public.kds_item_picks (device_id);
create index kds_item_picks_owner_site_idx on public.kds_item_picks (owner_site_id);
alter table public.kds_item_picks enable row level security;
insert into sync.ownership_rules (table_name, rule, note) values
  ('kds_item_picks', 'site', 'Ticked on the packing display at the shop (ADR-095)');
create trigger kds_item_picks_owner before insert or update or delete on public.kds_item_picks
  for each row execute function private.assert_owner();

-- A paired, interactive screen ticks or unticks one line of a part at its own outlet, while
-- the part is being packed (accepted or preparing).
create function api.kds_pick(p_item_id uuid, p_picked boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.require_device('kds.transition');
  v_item public.order_items;
  v_group public.fulfillment_groups;
begin
  if p_picked is null then
    raise exception 'MAKOLA_INVALID_INPUT: say whether the item is picked' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.kds_screens s where s.device_id = v.id and s.mode = 'interactive') then
    raise exception 'MAKOLA_FORBIDDEN: a display-only screen cannot tick items' using errcode = 'P0001';
  end if;
  select * into v_item from public.order_items where id = p_item_id;
  select * into v_group from public.fulfillment_groups where id = v_item.fulfillment_group_id for update;
  if v_group.id is null or v_group.division_location_id is distinct from v.division_location_id then
    raise exception 'MAKOLA_NOT_FOUND: no such item on this screen' using errcode = 'P0001';
  end if;
  if v_group.status not in ('accepted', 'preparing') then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: items are ticked while the order is being packed'
      using errcode = 'P0001';
  end if;

  if p_picked then
    insert into public.kds_item_picks (order_item_id, fulfillment_group_id, device_id)
    values (v_item.id, v_group.id, v.id)
    on conflict (order_item_id) do nothing;
  else
    delete from public.kds_item_picks where order_item_id = v_item.id;
  end if;
  perform private.signal_group(v_group.id);
  return jsonb_build_object('item_id', v_item.id, 'picked', p_picked);
end;
$$;
revoke all on function api.kds_pick(uuid, boolean) from public;
grant execute on function api.kds_pick(uuid, boolean) to anon;

-- "Start packing": a new part is accepted and started in one step, in one transaction;
-- an accepted one is started. The same permission checks as two taps (transition_fulfillment).
create function api.kds_start(p_group_id uuid, p_expected_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.require_device('kds.transition');
  v_group public.fulfillment_groups;
begin
  select * into v_group from public.fulfillment_groups where id = p_group_id;
  if v_group.id is null or v_group.division_location_id is distinct from v.division_location_id then
    raise exception 'MAKOLA_FORBIDDEN: no such order group' using errcode = 'P0001';
  end if;
  if v_group.status = 'pending' then
    perform private.transition_fulfillment(p_group_id, 'accepted', p_expected_version, null);
    select * into v_group from public.fulfillment_groups where id = p_group_id;
    return private.transition_fulfillment(p_group_id, 'preparing', v_group.version, null);
  end if;
  return private.transition_fulfillment(p_group_id, 'preparing', p_expected_version, null);
end;
$$;
revoke all on function api.kds_start(uuid, integer) from public;
grant execute on function api.kds_start(uuid, integer) to anon;

-- A ticket's lines say whether they were ticked and their category; the other part says how far it is.
CREATE OR REPLACE FUNCTION "private"."kds_ticket"("p_group" "public"."fulfillment_groups", "p_station_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'id', p_group.id, 'version', p_group.version, 'label', p_group.label, 'number', o.display_number,
    'status', p_group.status, 'hold_reason', p_group.hold_reason, 'method', p_group.method,
    'channel', o.channel, 'origin_app', o.origin_app, 'external_source', o.external_source,
    'customer', private.short_name(o.contact_name), 'order_note', o.customer_note,
    'addon_to', (select r.display_number from public.orders r where r.id = o.related_order_id),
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
        'id', i.id, 'quantity', i.quantity - (private.item_removed(i.id) ->> 'quantity')::numeric,
        'name', coalesce(i.kitchen_name, i.product_name),
        'variant', i.variant_name, 'notes', i.notes, 'requires_preparation', i.requires_preparation,
        -- Packing (ADR-095): ticked on a packing display, and the shop's first category, for the pick order.
        'picked', exists (select 1 from public.kds_item_picks p where p.order_item_id = i.id),
        'category', (select c.name from public.category_assignments ca join public.categories c on c.id = ca.category_id
                     where ca.offering_id = i.offering_id and c.archived_at is null
                     order by c.sort_order, c.name limit 1),
        'category_sort', (select c.sort_order from public.category_assignments ca
                          join public.categories c on c.id = ca.category_id
                          where ca.offering_id = i.offering_id and c.archived_at is null
                          order by c.sort_order, c.name limit 1),
        'modifiers', coalesce((select jsonb_agg(coalesce(m.kitchen_name, m.option_name) order by m.created_at, m.id)
                               from public.order_item_modifiers m where m.order_item_id = i.id), '[]'::jsonb))
        order by i.line_number)
      from public.order_items i
      where i.fulfillment_group_id = p_group.id
        and (cardinality(p_station_ids) = 0 or i.prep_station_id = any (p_station_ids))
        and i.quantity > (private.item_removed(i.id) ->> 'quantity')::numeric), '[]'::jsonb),
    -- Taken out while packing or cooking (ADR-090): shown so nobody makes or packs it.
    'removed', coalesce((
      select jsonb_agg(jsonb_build_object('name', coalesce(i.kitchen_name, i.product_name), 'variant', i.variant_name,
                                          'quantity', r.quantity) order by r.created_at, r.id)
      from public.order_item_removals r join public.order_items i on i.id = r.order_item_id
      where r.fulfillment_group_id = p_group.id
        and (cardinality(p_station_ids) = 0 or i.prep_station_id = any (p_station_ids))), '[]'::jsonb),
    'other_station_items', (select count(*) from public.order_items i
                            where i.fulfillment_group_id = p_group.id and cardinality(p_station_ids) > 0
                              and (i.prep_station_id is null or not (i.prep_station_id = any (p_station_ids)))),
    'requires_preparation', exists (select 1 from public.order_items i
                                    where i.fulfillment_group_id = p_group.id and i.requires_preparation),
    'other_groups', coalesce((
      -- How far the other part is, never what is in it (ADR-095).
      select jsonb_agg(jsonb_build_object('division', dv.name, 'division_code', dv.code,
                                          'items', (select count(*) from public.order_items x
                                                    where x.fulfillment_group_id = og.id),
                                          'status', og.status, 'release_at', og.release_at, 'ready_at', og.ready_at,
                                          'ready_by', case when og.status in ('accepted', 'preparing') then
                                            coalesce(og.started_at, og.accepted_at, og.released_at)
                                            + make_interval(mins => coalesce(og.prep_estimate_minutes,
                                                                             odl.prep_minutes_max, 0)) end)
                       order by og.label)
      from public.fulfillment_groups og join public.divisions dv on dv.id = og.division_id
      join public.division_locations odl on odl.id = og.division_location_id
      where og.order_id = p_group.order_id and og.id <> p_group.id and og.status <> 'cancelled'), '[]'::jsonb)
  )
  from public.orders o
  join public.division_locations dl on dl.id = p_group.division_location_id
  where o.id = p_group.order_id;
$$;

-- The board says which division the screen serves, and changes with the other part and the ticks.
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

-- A change to one part also nudges the screens of the order's other part (no data, ADR-038).
CREATE OR REPLACE FUNCTION "private"."signal_group"("p_group_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
  where d.status = 'active'
    -- A mixed order's other screens too: they show how far this part is (ADR-095).
    and d.division_location_id in (select s.division_location_id from public.fulfillment_groups s
                                   where s.order_id = v.order_id);
end;
$$;
