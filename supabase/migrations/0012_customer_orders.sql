-- 0012 customer orders (roadmap M2.4; FR-C-14, FR-C-30…34, FR-C-48)
-- The customer side of the order core: pickup times for checkout, one shared
-- view of an order for its customer, the signed-in customer's order list, and
-- cancellation by the customer (DATABASE_DESIGN §7.5 "Customer cancellation").
-- Every api.* function is SECURITY DEFINER and checks its caller itself.

-- ---------------------------------------------------------------------------
-- Pickup times (FR-C-14): ASAP or a 15-minute slot within opening hours
-- ---------------------------------------------------------------------------
-- For the division's online outlet at its one online location. Public: hours
-- and prep times are shown on the storefront anyway. Slots start after the
-- longest prep time and must fall while the outlet is open; ASAP needs the
-- outlet open now and still open at the cutoff, exactly as api.place_order checks.
create function api.pickup_times(p_division text, p_days integer default 3)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_dl public.division_locations;
  v_tz text;
  v_days integer := least(greatest(coalesce(p_days, 3), 1), 7);
  v_first timestamptz;
  v_paused boolean;
begin
  select dl.* into v_dl
  from public.division_locations dl
  join public.divisions d on d.id = dl.division_id and d.is_active
  join public.locations l on l.id = dl.location_id and l.is_active
  where d.code = p_division and dl.is_active and dl.online_ordering_enabled and dl.pickup_enabled
  order by dl.id limit 1;
  if v_dl.id is null then
    raise exception 'MAKOLA_ITEM_UNAVAILABLE: % does not take online pickup orders', p_division using errcode = 'P0001';
  end if;
  select timezone into v_tz from public.locations where id = v_dl.location_id;
  v_paused := coalesce(v_dl.ordering_paused_until > now(), false);

  -- The first slot: now + the longest prep time, rounded up to a quarter hour.
  v_first := to_timestamp(ceil(extract(epoch from now() + make_interval(mins => v_dl.prep_minutes_max)) / 900) * 900);

  return jsonb_build_object(
    'timezone', v_tz,
    'paused', v_paused,
    'asap', not v_paused
            and private.outlet_is_open(v_dl.id, now())
            and private.outlet_is_open(v_dl.id, now() + make_interval(mins => v_dl.last_order_cutoff_minutes)),
    'prep_minutes_min', v_dl.prep_minutes_min,
    'prep_minutes_max', v_dl.prep_minutes_max,
    'slots', (select coalesce(jsonb_agg(to_jsonb(t) order by t), '[]'::jsonb)
              from generate_series(v_first, now() + make_interval(days => v_days), interval '15 minutes') t
              where private.outlet_is_open(v_dl.id, t)
                and (v_dl.ordering_paused_until is null or t > v_dl.ordering_paused_until))
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- The customer's view of one order (guest token or signed-in owner)
-- ---------------------------------------------------------------------------
-- No contact details, staff, device or internal ids. "can_cancel" applies the
-- same rule as private.customer_cancel below.
create function private.customer_can_cancel(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select o.status <> 'cancelled'
    and not exists (select 1 from public.payments p
                    where p.order_id = o.id and p.status in ('authorized', 'succeeded'))
    and exists (select 1 from public.fulfillment_groups g where g.order_id = o.id and g.status <> 'cancelled')
    and not exists (
      select 1 from public.fulfillment_groups g
      join public.division_locations dl on dl.id = g.division_location_id
      where g.order_id = o.id and g.status <> 'cancelled'
        and (g.status not in ('pending', 'held')
             or now() >= o.placed_at + make_interval(mins => dl.customer_cancel_window_minutes)))
  from public.orders o where o.id = p_order_id;
$$;

create function private.customer_order_view(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'order_ref', o.order_ref,
    'display_number', o.display_number,
    'status', o.status,
    'payment_status', o.payment_status,
    'placed_at', o.placed_at,
    'contact_name', o.contact_name,
    'customer_note', o.customer_note,
    'subtotal_cents', o.subtotal_cents,
    'discount_cents', o.discount_cents,
    'tax_cents', o.tax_cents,
    'fee_cents', o.fee_cents,
    'tip_cents', o.tip_cents,
    'total_cents', o.total_cents,
    'can_cancel', private.customer_can_cancel(o.id),
    'cancel_until', (select min(o.placed_at + make_interval(mins => dl.customer_cancel_window_minutes))
                     from public.fulfillment_groups g
                     join public.division_locations dl on dl.id = g.division_location_id
                     where g.order_id = o.id and g.status in ('pending', 'held')),
    'location', (select jsonb_build_object('name', l.name, 'address_line1', l.address_line1, 'city', l.city,
                                           'region', l.region, 'postal_code', l.postal_code, 'timezone', l.timezone)
                 from public.locations l where l.id = o.location_id),
    'groups', (select jsonb_agg(jsonb_build_object(
                 'label', g.label, 'division', d.name, 'division_code', d.code, 'method', g.method,
                 'status', g.status, 'scheduled_for', g.scheduled_for,
                 'ready_estimate', case
                   when g.status in ('ready', 'completed', 'cancelled') then null
                   when g.scheduled_for is not null then g.scheduled_for
                   else coalesce(g.accepted_at, g.released_at, o.placed_at)
                        + make_interval(mins => coalesce(g.prep_estimate_minutes, 0)) end,
                 'ready_at', g.ready_at, 'completed_at', g.completed_at, 'cancelled_at', g.cancelled_at,
                 'total_cents', g.total_cents,
                 'items', (select jsonb_agg(jsonb_build_object(
                             'name', i.product_name, 'variant_name', i.variant_name, 'quantity', i.quantity,
                             'line_subtotal_cents', i.line_subtotal_cents, 'line_total_cents', i.line_total_cents,
                             'modifiers', (select coalesce(jsonb_agg(m.option_name order by m.option_name), '[]')
                                           from public.order_item_modifiers m where m.order_item_id = i.id))
                           order by i.line_number)
                           from public.order_items i where i.fulfillment_group_id = g.id))
               order by g.label)
               from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
               where g.order_id = o.id)
  )
  from public.orders o where o.id = p_order_id;
$$;

-- The guest view keeps its contract (0009) and gains the fields above.
create or replace function api.get_order_by_token(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'MAKOLA_INVALID_INPUT: not an order token' using errcode = 'P0001';
  end if;
  select id into v_id from public.orders where public_token_hash = extensions.digest(p_token, 'sha256');
  if v_id is null then
    raise exception 'MAKOLA_FORBIDDEN: no such order' using errcode = 'P0001';
  end if;
  return private.customer_order_view(v_id);
end;
$$;

-- The signed-in customer's own order, by its reference.
create function private.my_order_id(p_order_ref text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_customer uuid := private.my_customer_id();
  v_id uuid;
begin
  if v_customer is null then
    raise exception 'MAKOLA_FORBIDDEN: sign in to see your orders' using errcode = 'P0001';
  end if;
  select id into v_id from public.orders
  where order_ref = p_order_ref and customer_id = v_customer and channel = 'online';
  if v_id is null then
    raise exception 'MAKOLA_FORBIDDEN: no such order' using errcode = 'P0001';
  end if;
  return v_id;
end;
$$;

create function api.my_order(p_order_ref text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.customer_order_view(private.my_order_id(p_order_ref));
$$;

-- The signed-in customer's online orders, newest first (FR-C-48).
create function api.my_orders(p_limit integer default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_customer uuid := private.my_customer_id();
begin
  if v_customer is null then
    raise exception 'MAKOLA_FORBIDDEN: sign in to see your orders' using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(x.row order by x.placed_at desc)
    from (
      select o.placed_at, jsonb_build_object(
        'order_ref', o.order_ref, 'display_number', o.display_number, 'status', o.status,
        'payment_status', o.payment_status, 'placed_at', o.placed_at, 'total_cents', o.total_cents,
        'item_count', (select coalesce(sum(i.quantity), 0) from public.order_items i
                       join public.fulfillment_groups g on g.id = i.fulfillment_group_id where g.order_id = o.id),
        'summary', (select string_agg(i.product_name, ', ' order by g.label, i.line_number)
                    from public.order_items i
                    join public.fulfillment_groups g on g.id = i.fulfillment_group_id where g.order_id = o.id),
        'divisions', (select jsonb_agg(distinct d.name) from public.fulfillment_groups g
                      join public.divisions d on d.id = g.division_id where g.order_id = o.id)) as row
      from public.orders o
      where o.customer_id = v_customer and o.channel = 'online'
      order by o.placed_at desc
      limit least(greatest(coalesce(p_limit, 20), 1), 100)
    ) x
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Cancellation by the customer (FR-C-34)
-- ---------------------------------------------------------------------------
-- Every open group must still be pending or held, inside its outlet's window,
-- and nothing may be paid. The same effects as a staff cancellation follow:
-- stock goes back, print routing, signals; the pay-at-pickup payment is cancelled.
create function private.customer_cancel(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.fulfillment_groups;
  v_actor record;
  v_mov record;
begin
  perform 1 from public.orders where id = p_order_id for update;
  perform 1 from public.fulfillment_groups where order_id = p_order_id order by id for update;
  if not private.customer_can_cancel(p_order_id) then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this order can no longer be cancelled online' using errcode = 'P0001';
  end if;

  -- Only customers reach this function: a guest has no auth user, but is still the customer.
  select 'customer'::public.event_actor_kind as actor_kind, auth.uid() as actor_id, null::uuid as device_id
  into v_actor;
  for v_group in
    select * from public.fulfillment_groups where order_id = p_order_id and status <> 'cancelled' order by label
  loop
    update public.fulfillment_groups set
      status = 'cancelled', hold_reason = null, version = version + 1,
      cancelled_at = now(), cancel_reason = 'Cancelled by the customer'
    where id = v_group.id;

    insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                     actor_id, device_id, note)
    values (p_order_id, v_group.id, 'status_changed', v_group.status::text, 'cancelled', v_actor.actor_kind,
            v_actor.actor_id, v_actor.device_id, 'Cancelled by the customer');

    for v_mov in
      select m.inventory_location_id, m.variant_id, m.quantity, m.order_item_id
      from public.inventory_movements m
      join public.order_items i on i.id = m.order_item_id
      where i.fulfillment_group_id = v_group.id and m.reason = 'sale'
      order by m.inventory_location_id, m.variant_id, m.order_item_id
    loop
      perform private.apply_movement(v_mov.inventory_location_id, v_mov.variant_id, -v_mov.quantity, 'return',
                                     true, v_mov.order_item_id, 'cancelled');
    end loop;
    perform private.route_print_jobs('on_cancel', p_order_id, v_group.id);
  end loop;

  update public.payments set status = 'cancelled', updated_at = now()
  where order_id = p_order_id and status = 'pending';
  perform private.refresh_payment_status(p_order_id);
  perform private.refresh_order_status(p_order_id);
  for v_group in select * from public.fulfillment_groups where order_id = p_order_id loop
    perform private.signal_group(v_group.id);
  end loop;
  return private.customer_order_view(p_order_id);
end;
$$;

create function api.cancel_my_order(p_order_ref text)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select private.customer_cancel(private.my_order_id(p_order_ref));
$$;

create function api.cancel_order_by_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'MAKOLA_INVALID_INPUT: not an order token' using errcode = 'P0001';
  end if;
  select id into v_id from public.orders
  where public_token_hash = extensions.digest(p_token, 'sha256') and channel = 'online';
  if v_id is null then
    raise exception 'MAKOLA_FORBIDDEN: no such order' using errcode = 'P0001';
  end if;
  return private.customer_cancel(v_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function
  private.customer_can_cancel(uuid),
  private.customer_order_view(uuid),
  private.my_order_id(text),
  private.customer_cancel(uuid)
from public;

revoke all on function
  api.pickup_times(text, integer),
  api.my_order(text),
  api.my_orders(integer),
  api.cancel_my_order(text),
  api.cancel_order_by_token(text)
from public;

grant execute on function api.pickup_times(text, integer), api.cancel_order_by_token(text) to anon, authenticated;
grant execute on function api.my_order(text), api.my_orders(integer), api.cancel_my_order(text) to authenticated;
