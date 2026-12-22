-- 0009 order core (DATABASE_DESIGN §7.4–§7.7, §8; ADR-025, ADR-026, ADR-030, ADR-032, ADR-038)
-- Pricing, order placement, the fulfillment state machine, scheduled release,
-- counter payments, the read RPCs and realtime signals. The tables are in 0008.
-- Every api.* function here is SECURITY DEFINER and checks its caller itself.

-- ---------------------------------------------------------------------------
-- Small helpers
-- ---------------------------------------------------------------------------

-- The mutable-column trigger (0008) reads private.mutable_columns, which no API role
-- can read; it must run as its owner so every role gets MAKOLA_IMMUTABLE.
alter function private.enforce_mutable_columns() security definer;

-- Rejects keys outside the allowlist, so a client cannot slip a price, total or
-- division-wide field into a payload and have it silently ignored.
create function private.assert_keys(p jsonb, p_allowed text[], p_what text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_key text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'MAKOLA_INVALID_INPUT: % must be an object', p_what using errcode = 'P0001';
  end if;
  select k into v_key from jsonb_object_keys(p) k where k <> all (p_allowed) limit 1;
  if v_key is not null then
    raise exception 'MAKOLA_INVALID_INPUT: % does not accept "%"', p_what, v_key using errcode = 'P0001';
  end if;
end;
$$;

-- A quantity: a JSON number or a decimal string with at most 3 decimals.
create function private.jquantity(p jsonb, k text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := p ->> k;
begin
  if coalesce(jsonb_typeof(p -> k), 'null') not in ('number', 'string')
     or v !~ '^[0-9]{1,5}(\.[0-9]{1,3})?$' then
    raise exception 'MAKOLA_INVALID_INPUT: % must be a quantity', k using errcode = 'P0001';
  end if;
  return v::numeric;
end;
$$;

create function private.jtimestamp(p jsonb, k text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
begin
  if coalesce(jsonb_typeof(p -> k), 'null') = 'null' then
    return null;
  end if;
  if jsonb_typeof(p -> k) <> 'string' or p ->> k !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$' then
    raise exception 'MAKOLA_INVALID_INPUT: % must be an ISO 8601 time with an offset', k using errcode = 'P0001';
  end if;
  return (p ->> k)::timestamptz;
end;
$$;

-- Splits p_total over the weights by the largest-remainder method (ADR-032). The
-- parts sum exactly to p_total; ties go to the earlier position.
create function private.allocate(p_total bigint, p_weights bigint[])
returns bigint[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_sum numeric;
  v_result bigint[];
begin
  if p_total < 0 or exists (select 1 from unnest(p_weights) w where w is null or w < 0) then
    raise exception 'MAKOLA_INVALID_INPUT: allocation needs a non-negative total and weights' using errcode = 'P0001';
  end if;
  if cardinality(p_weights) = 0 then
    if p_total <> 0 then
      raise exception 'MAKOLA_INVALID_INPUT: nothing to allocate % to', p_total using errcode = 'P0001';
    end if;
    return '{}'::bigint[];
  end if;
  select sum(w) into v_sum from unnest(p_weights) w;
  if v_sum = 0 then
    if p_total <> 0 then
      raise exception 'MAKOLA_INVALID_INPUT: nothing to allocate % to', p_total using errcode = 'P0001';
    end if;
    return array_fill(0::bigint, array[cardinality(p_weights)]);
  end if;

  with parts as (
    select i, floor(p_total::numeric * w / v_sum)::bigint as base, (p_total::numeric * w) % v_sum as rem
    from unnest(p_weights) with ordinality t(w, i)
  ),
  ranked as (
    select i, base, row_number() over (order by rem desc, i) as rnk,
           p_total - sum(base) over () as leftover
    from parts
  )
  select array_agg(base + case when rnk <= leftover then 1 else 0 end order by i) into v_result
  from ranked;
  return v_result;
end;
$$;

-- The order status from its groups' statuses (§7.5).
create function private.derive_order_status(p_statuses public.fulfillment_status[], p_holds public.hold_reason[])
returns public.order_status
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_live public.fulfillment_status[] := array(select s from unnest(p_statuses) s where s <> 'cancelled');
begin
  if cardinality(v_live) = 0 then
    return 'cancelled'::public.order_status;
  elsif v_live <@ array['completed']::public.fulfillment_status[] then
    return 'completed'::public.order_status;
  elsif v_live && array['accepted', 'preparing']::public.fulfillment_status[] then
    return 'in_progress'::public.order_status;
  elsif v_live && array['ready', 'out_for_delivery']::public.fulfillment_status[] then
    return case when v_live <@ array['ready', 'out_for_delivery', 'completed']::public.fulfillment_status[]
                then 'ready'::public.order_status else 'in_progress'::public.order_status end;
  elsif 'completed' = any (v_live) then
    return 'in_progress'::public.order_status;
  elsif v_live <@ array['held']::public.fulfillment_status[] then
    return case when array(select h from unnest(p_holds) h where h is not null)
                     <@ array['scheduled']::public.hold_reason[]
                then 'scheduled'::public.order_status else 'awaiting_payment'::public.order_status end;
  end if;
  return 'placed'::public.order_status;
end;
$$;

create function private.refresh_order_status(p_order_id uuid)
returns public.order_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.order_status;
begin
  select private.derive_order_status(array_agg(g.status), array_agg(g.hold_reason)) into v_status
  from public.fulfillment_groups g where g.order_id = p_order_id;
  update public.orders set status = v_status where id = p_order_id and status is distinct from v_status;
  return v_status;
end;
$$;

-- orders.payment_status from its payments (§8). A voided order stays voided.
create function private.refresh_payment_status(p_order_id uuid)
returns public.order_payment_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_paid bigint;
  v_pending boolean;
  v_status public.order_payment_status;
begin
  select * into v_order from public.orders where id = p_order_id;
  if v_order.payment_status = 'voided' then
    return 'voided'::public.order_payment_status;
  end if;
  select coalesce(sum(amount_cents) filter (where status = 'succeeded'), 0),
         coalesce(bool_or(status in ('pending', 'authorized')), false)
  into v_paid, v_pending
  from public.payments where order_id = p_order_id;

  v_status := case
    when v_paid >= v_order.total_cents and (v_paid > 0 or not v_pending) then 'paid'
    when v_paid > 0 then 'partially_paid'
    when v_pending then 'pending'
    else 'unpaid'
  end::public.order_payment_status;
  update public.orders set payment_status = v_status where id = p_order_id and payment_status is distinct from v_status;
  return v_status;
end;
$$;

-- Print routing (ADR-030) arrives with printing (M3b). Until then no route exists,
-- and this stub keeps every call site in place inside the order transaction.
create function private.route_print_jobs(p_trigger text, p_order_id uuid, p_group_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_order_id is null or (p_group_id is not null and not exists (
    select 1 from public.fulfillment_groups g where g.id = p_group_id and g.order_id = p_order_id)) then
    raise exception 'MAKOLA_INVALID_INPUT: print routing needs an order and one of its groups' using errcode = 'P0001';
  end if;
  if p_trigger not in ('on_submit', 'on_release', 'on_accept', 'on_ready', 'on_payment', 'on_cancel') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown print trigger %', p_trigger using errcode = 'P0001';
  end if;
  return 0;
end;
$$;

-- Data-free realtime signals (ADR-038): the group id and version only. Clients
-- refetch through the read RPCs, which apply the caller's permissions.
create function private.signal_group(p_group_id uuid)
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
end;
$$;

create function private.event_actor()
returns table (actor_kind public.event_actor_kind, actor_id uuid, device_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select
    case when nullif(current_setting('makola.device_id', true), '') is not null then 'device'
         when auth.uid() is null then 'system'
         when private.is_staff_jwt() then 'staff'
         else 'customer' end::public.event_actor_kind,
    coalesce(private.my_staff_id(), auth.uid()),
    nullif(current_setting('makola.device_id', true), '')::uuid;
$$;

-- ---------------------------------------------------------------------------
-- Order context: channel, actor, location (§7.7 step 1)
-- ---------------------------------------------------------------------------
create function private.order_context(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_channel text := private.jtext(p, 'channel', 20);
  v_origin text := private.jtext(p, 'origin_app', 20);
  v_location_id uuid := private.juuid(p, 'location_id');
  v_staff_id uuid := private.my_staff_id();
  v_customer_id uuid;
  v_customer jsonb := p -> 'customer';
  v_divisions uuid[];
  v_location public.locations;
  v_count integer;
begin
  if v_channel is null or v_channel not in ('online', 'pos', 'phone') then
    raise exception 'MAKOLA_INVALID_INPUT: channel must be online, pos or phone' using errcode = 'P0001';
  end if;
  if v_customer is not null and jsonb_typeof(v_customer) <> 'null' then
    perform private.assert_keys(v_customer, array['id', 'name', 'email', 'phone'], 'customer');
  else
    v_customer := '{}';
  end if;

  select coalesce(array_agg(distinct private.juuid(g, 'division_id')), '{}') into v_divisions
  from jsonb_array_elements(private.jarray(p, 'groups', 10)) g;

  if v_channel = 'online' then
    if v_staff_id is not null or private.is_staff_jwt() then
      raise exception 'MAKOLA_FORBIDDEN: staff accounts cannot place online orders' using errcode = 'P0001';
    end if;
    if v_origin is null or v_origin not in ('kitchen', 'store') then
      raise exception 'MAKOLA_INVALID_INPUT: origin_app must be kitchen or store' using errcode = 'P0001';
    end if;
    if private.juuid(v_customer, 'id') is not null then
      raise exception 'MAKOLA_INVALID_INPUT: an online order cannot name a customer id' using errcode = 'P0001';
    end if;
    v_customer_id := private.my_customer_id();
    if v_location_id is null then
      -- The one location whose online outlets cover every division in the order.
      select count(*), min(x.location_id::text)::uuid into v_count, v_location_id
      from (
        select dl.location_id from public.division_locations dl
        where dl.id = any ((select private.online_outlets())::uuid[]) and dl.division_id = any (v_divisions)
        group by dl.location_id having count(distinct dl.division_id) = cardinality(v_divisions)
      ) x;
      if v_count <> 1 then
        raise exception 'MAKOLA_INVALID_INPUT: location_id is required' using errcode = 'P0001';
      end if;
    end if;
  else
    if v_staff_id is null then
      raise exception 'MAKOLA_FORBIDDEN: % orders are placed by staff', v_channel using errcode = 'P0001';
    end if;
    if v_origin is not null and v_origin <> 'pos' then
      raise exception 'MAKOLA_INVALID_INPUT: origin_app must be pos' using errcode = 'P0001';
    end if;
    v_origin := 'pos';
    if v_location_id is null then
      raise exception 'MAKOLA_INVALID_INPUT: location_id is required' using errcode = 'P0001';
    end if;
    v_customer_id := private.juuid(v_customer, 'id');
  end if;

  select * into v_location from public.locations where id = v_location_id and is_active;
  if v_location.id is null then
    raise exception 'MAKOLA_INVALID_INPUT: unknown location' using errcode = 'P0001';
  end if;

  if v_channel <> 'online' then
    -- POS terminals arrive with devices (ADR-031, M2.6). Until then a location that
    -- requires a registered terminal refuses every staff-placed order.
    if v_location.require_registered_pos_terminal then
      raise exception 'MAKOLA_DEVICE_UNAUTHORIZED: this location takes orders only from a registered POS terminal'
        using errcode = 'P0001';
    end if;
    if v_customer_id is not null then
      if not v_location_id = any ((select private.my_locations('customers.view'))::uuid[]) then
        raise exception 'MAKOLA_FORBIDDEN: you cannot look up customers here' using errcode = 'P0001';
      end if;
      if not exists (select 1 from public.customers c where c.id = v_customer_id and c.merged_into_id is null) then
        raise exception 'MAKOLA_INVALID_INPUT: unknown customer' using errcode = 'P0001';
      end if;
    end if;
  end if;

  if v_customer_id is not null
     and exists (select 1 from public.customers c where c.id = v_customer_id and c.blocked_at is not null) then
    raise exception 'MAKOLA_FORBIDDEN: this customer cannot place orders' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'channel', v_channel,
    'origin_app', v_origin,
    'location_id', v_location.id,
    'timezone', v_location.timezone,
    'staff_id', v_staff_id,
    'customer_id', v_customer_id,
    'customer', v_customer,
    'actor_key', case
      when v_staff_id is not null then 'staff:' || v_staff_id
      when v_customer_id is not null then 'customer:' || v_customer_id
      when auth.uid() is not null then 'user:' || auth.uid()
      else 'guest' end
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Cart resolution: outlets, lines, modifiers, snapshots (§7.7 steps 3–4)
-- Returns the resolved cart; never reads a price from the payload.
-- ---------------------------------------------------------------------------
create function private.resolve_cart(p jsonb, p_ctx jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_channel text := p_ctx ->> 'channel';
  v_online boolean := (p_ctx ->> 'channel') = 'online';
  v_location_id uuid := (p_ctx ->> 'location_id')::uuid;
  v_customer_id uuid := (p_ctx ->> 'customer_id')::uuid;
  v_confirm boolean := coalesce(private.jbool(p, 'confirm_after_cutoff'), false);
  v_groups jsonb := private.jarray(p, 'groups', 10);
  v_lines jsonb := private.jarray(p, 'lines', 100);
  v_out_groups jsonb := '[]'::jsonb;
  v_out_lines jsonb := '[]'::jsonb;
  v_overrides jsonb := '[]'::jsonb;
  v_group jsonb;
  v_line jsonb;
  v_index integer := 0;
  v_division_id uuid;
  v_method text;
  v_scheduled timestamptz;
  v_address jsonb;
  v_address_id uuid;
  v_dl public.division_locations;
  v_short char(1);
  v_open boolean;
  v_offering public.division_offerings;
  v_ol public.offering_locations;
  v_variant public.product_variants;
  v_product public.products;
  v_price public.offering_prices;
  v_kos public.kitchen_offering_settings;
  v_tax_code text;
  v_rate integer;
  v_station uuid;
  v_qty numeric;
  v_options jsonb;
  v_option_id uuid;
  v_mods jsonb;
  v_mod record;
  v_mod_total bigint;
  v_group_index integer;
  v_group_dl uuid;
begin
  if jsonb_array_length(v_groups) = 0 or jsonb_array_length(v_lines) = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: an order needs at least one group and one line' using errcode = 'P0001';
  end if;

  -- Groups: one per division, each at that division's outlet at the order's location.
  for v_group in select value from jsonb_array_elements(v_groups) loop
    v_index := v_index + 1;
    perform private.assert_keys(v_group, array['division_id', 'method', 'scheduled_for', 'delivery_address_id'],
                                'a group');
    v_division_id := private.juuid(v_group, 'division_id');
    v_method := private.jtext(v_group, 'method', 30);
    v_scheduled := private.jtimestamp(v_group, 'scheduled_for');
    v_address_id := private.juuid(v_group, 'delivery_address_id');

    if v_division_id is null then
      raise exception 'MAKOLA_INVALID_INPUT: every group needs a division_id' using errcode = 'P0001';
    end if;
    if v_out_groups @> jsonb_build_array(jsonb_build_object('division_id', v_division_id)) then
      raise exception 'MAKOLA_INVALID_INPUT: one group per division' using errcode = 'P0001';
    end if;
    if v_method is null or not v_method = any (enum_range(null::public.fulfillment_method)::text[]) then
      raise exception 'MAKOLA_INVALID_INPUT: unknown fulfillment method' using errcode = 'P0001';
    end if;

    select dl.* into v_dl
    from public.division_locations dl
    join public.divisions d on d.id = dl.division_id and d.is_active
    where dl.division_id = v_division_id and dl.location_id = v_location_id and dl.is_active
      and ((v_online and dl.online_ordering_enabled) or (not v_online and dl.pos_enabled));
    if v_dl.id is null then
      raise exception 'MAKOLA_ITEM_UNAVAILABLE: this division does not take % orders here', v_channel
        using errcode = 'P0001';
    end if;
    select short_label into v_short from public.divisions where id = v_division_id;

    if not v_online and not private.has_permission('pos.order.create', v_dl.id) then
      raise exception 'MAKOLA_FORBIDDEN: you cannot take orders for this outlet' using errcode = 'P0001';
    end if;

    -- Method
    if v_online then
      if not ((v_method = 'pickup' and v_dl.pickup_enabled) or (v_method = 'delivery' and v_dl.delivery_enabled)) then
        raise exception 'MAKOLA_INVALID_INPUT: % is not offered here', v_method using errcode = 'P0001';
      end if;
    elsif not v_method::public.fulfillment_method = any (v_dl.allowed_pos_methods)
          or (v_channel = 'phone' and v_method = 'counter_handover') then
      raise exception 'MAKOLA_INVALID_INPUT: % is not offered here', v_method using errcode = 'P0001';
    end if;

    -- Delivery address: one of the order's customer's own saved addresses.
    v_address := null;
    if v_method = 'delivery' then
      select jsonb_strip_nulls(jsonb_build_object(
               'line1', a.line1, 'line2', a.line2, 'city', a.city, 'region', a.region,
               'postal_code', a.postal_code, 'country', a.country, 'instructions', a.delivery_instructions))
      into v_address
      from public.customer_addresses a
      where a.id = v_address_id and a.customer_id = v_customer_id and a.archived_at is null;
      if v_address is null then
        raise exception 'MAKOLA_INVALID_INPUT: delivery needs one of the customer''s saved addresses'
          using errcode = 'P0001';
      end if;
    elsif v_address_id is not null then
      raise exception 'MAKOLA_INVALID_INPUT: only delivery groups take an address' using errcode = 'P0001';
    end if;

    -- Hours, pause and cutoff
    if v_scheduled is not null then
      if v_method = 'counter_handover' then
        raise exception 'MAKOLA_INVALID_INPUT: a counter handover cannot be scheduled' using errcode = 'P0001';
      end if;
      if v_scheduled < now() or v_scheduled > now() + interval '14 days' then
        raise exception 'MAKOLA_INVALID_INPUT: scheduled_for must be within the next 14 days' using errcode = 'P0001';
      end if;
      if not private.outlet_is_open(v_dl.id, v_scheduled) then
        raise exception 'MAKOLA_OUTLET_CLOSED: the outlet is closed at the scheduled time' using errcode = 'P0001';
      end if;
    end if;
    if v_online and v_dl.ordering_paused_until > now() then
      raise exception 'MAKOLA_OUTLET_CLOSED: ordering is paused' using errcode = 'P0001';
    end if;
    if v_scheduled is null then
      v_open := private.outlet_is_open(v_dl.id, now())
                and private.outlet_is_open(v_dl.id, now() + make_interval(mins => v_dl.last_order_cutoff_minutes));
      if not v_open then
        if v_online then
          raise exception 'MAKOLA_OUTLET_CLOSED: the outlet is not taking orders now' using errcode = 'P0001';
        elsif v_confirm and private.has_permission('pos.order.override_cutoff', v_dl.id) then
          v_overrides := v_overrides || to_jsonb(v_dl.id);
        else
          raise exception 'MAKOLA_OUTLET_CLOSED: the outlet is past its cutoff; a supervisor can override'
            using errcode = 'P0001';
        end if;
      end if;
    end if;

    v_out_groups := v_out_groups || jsonb_build_array(jsonb_build_object(
      'index', v_index,
      'division_id', v_division_id,
      'division_location_id', v_dl.id,
      'short_label', v_short,
      'method', v_method,
      'scheduled_for', v_scheduled,
      'delivery_address', v_address,
      'prep_minutes_max', v_dl.prep_minutes_max,
      'auto_accept', case when v_online then v_dl.auto_accept_online else v_dl.auto_accept_pos end,
      'allow_guest_checkout', v_dl.allow_guest_checkout,
      'delivery_fee_cents', v_dl.delivery_fee_cents,
      'delivery_fee_taxable', v_dl.delivery_fee_taxable,
      'delivery_minimum_cents', v_dl.delivery_minimum_cents,
      'free_delivery_threshold_cents', v_dl.free_delivery_threshold_cents
    ));
  end loop;

  -- Lines
  v_index := 0;
  for v_line in select value from jsonb_array_elements(v_lines) loop
    v_index := v_index + 1;
    perform private.assert_keys(v_line,
      array['division_id', 'offering_id', 'variant_id', 'quantity', 'modifier_option_ids', 'notes'], 'a line');
    v_division_id := private.juuid(v_line, 'division_id');

    select (g ->> 'index')::integer, (g ->> 'division_location_id')::uuid into v_group_index, v_group_dl
    from jsonb_array_elements(v_out_groups) g where (g ->> 'division_id')::uuid = v_division_id;
    if v_group_index is null then
      raise exception 'MAKOLA_INVALID_INPUT: line % has no group for its division', v_index using errcode = 'P0001';
    end if;

    select * into v_offering from public.division_offerings
    where id = private.juuid(v_line, 'offering_id') and division_id = v_division_id;
    select * into v_variant from public.product_variants
    where id = private.juuid(v_line, 'variant_id') and product_id = v_offering.product_id and archived_at is null;
    select * into v_product from public.products where id = v_offering.product_id and archived_at is null;
    select * into v_ol from public.offering_locations
    where offering_id = v_offering.id and division_location_id = v_group_dl and is_listed;

    if v_offering.id is null or v_variant.id is null or v_product.id is null or v_ol.offering_id is null
       or v_offering.status <> 'active'
       or (v_online and not v_offering.available_online) or (not v_online and not v_offering.available_pos) then
      raise exception 'MAKOLA_ITEM_UNAVAILABLE: line % is not sold here', v_index using errcode = 'P0001';
    end if;
    if not coalesce(v_ol.is_available or v_ol.unavailable_until <= now(), false) then
      raise exception 'MAKOLA_ITEM_UNAVAILABLE: line % is unavailable', v_index using errcode = 'P0001';
    end if;

    v_price := private.current_price(v_offering.id, v_variant.id, v_location_id);
    if v_price.id is null then
      raise exception 'MAKOLA_PRICE_MISSING: line % has no current price', v_index using errcode = 'P0001';
    end if;

    v_qty := private.jquantity(v_line, 'quantity');
    perform private.check_quantity(v_variant.id, v_qty);
    if v_variant.unit_of_measure = 'each' and v_qty > 99 then
      raise exception 'MAKOLA_INVALID_INPUT: line % allows at most 99', v_index using errcode = 'P0001';
    end if;
    if v_variant.sold_by <> 'unit' and v_online then
      raise exception 'MAKOLA_ITEM_UNAVAILABLE: weighed items are sold at the counter only' using errcode = 'P0001';
    end if;

    -- Modifiers: options of groups attached to the offering, available, within min/max.
    v_options := coalesce(v_line -> 'modifier_option_ids', '[]');
    if jsonb_typeof(v_options) <> 'array' or jsonb_array_length(v_options) > 20 then
      raise exception 'MAKOLA_INVALID_INPUT: modifier_option_ids must be a list' using errcode = 'P0001';
    end if;
    v_mods := '[]'::jsonb;
    v_mod_total := 0;
    for v_n in 0 .. jsonb_array_length(v_options) - 1 loop
      v_option_id := private.juuid(jsonb_build_object('id', v_options -> v_n), 'id');
      if v_mods @> jsonb_build_array(jsonb_build_object('option_id', v_option_id)) then
        raise exception 'MAKOLA_INVALID_INPUT: a modifier option is repeated' using errcode = 'P0001';
      end if;
      select mo.id, mo.name, mo.kitchen_name, mo.price_delta_cents, mo.is_available, mg.id as group_id,
             mg.name as group_name
      into v_mod
      from public.modifier_options mo
      join public.modifier_groups mg on mg.id = mo.group_id and mg.archived_at is null
      join public.offering_modifier_groups omg on omg.group_id = mg.id and omg.offering_id = v_offering.id
      where mo.id = v_option_id and mo.archived_at is null;
      if v_mod.id is null then
        raise exception 'MAKOLA_INVALID_INPUT: line % has a modifier that is not offered', v_index
          using errcode = 'P0001';
      end if;
      if not v_mod.is_available then
        raise exception 'MAKOLA_ITEM_UNAVAILABLE: line % has an unavailable modifier', v_index using errcode = 'P0001';
      end if;
      v_mod_total := v_mod_total + v_mod.price_delta_cents;
      v_mods := v_mods || jsonb_build_array(jsonb_build_object(
        'option_id', v_mod.id, 'group_id', v_mod.group_id, 'group_name', v_mod.group_name,
        'option_name', v_mod.name, 'kitchen_name', v_mod.kitchen_name, 'price_delta_cents', v_mod.price_delta_cents));
    end loop;
    if exists (
      select 1
      from public.offering_modifier_groups omg
      join public.modifier_groups mg on mg.id = omg.group_id and mg.archived_at is null
      left join lateral (
        select count(*) n from jsonb_array_elements(v_mods) m where (m ->> 'group_id')::uuid = mg.id
      ) c on true
      where omg.offering_id = v_offering.id
        and c.n not between coalesce(omg.min_override, mg.min_select) and coalesce(omg.max_override, mg.max_select)
    ) then
      raise exception 'MAKOLA_INVALID_INPUT: line % has the wrong number of modifier choices', v_index
        using errcode = 'P0001';
    end if;
    if v_price.price_cents + v_mod_total < 0 then
      raise exception 'MAKOLA_INVALID_INPUT: line % would cost less than nothing', v_index using errcode = 'P0001';
    end if;

    -- Tax, preparation and station
    select tc.code, tr.rate_bps into v_tax_code, v_rate
    from public.tax_categories tc
    left join public.tax_rates tr
      on tr.tax_category_id = tc.id and tr.location_id = v_location_id and tr.effective @> now()
    where tc.id = v_offering.tax_category_id;
    if v_rate is null then
      raise exception 'MAKOLA_PRICE_MISSING: no tax rate for % here', v_tax_code using errcode = 'P0001';
    end if;

    select * into v_kos from public.kitchen_offering_settings where offering_id = v_offering.id;
    v_station := null;
    if v_kos.offering_id is not null then
      select ps.id into v_station from public.prep_stations ps
      where ps.division_location_id = v_group_dl and ps.is_active
        and (ps.code = v_kos.prep_station_code or ps.is_default)
      order by (ps.code = v_kos.prep_station_code) desc limit 1;
    end if;

    v_out_lines := v_out_lines || jsonb_build_array(jsonb_build_object(
      'index', v_index,
      'group_index', v_group_index,
      'division_id', v_division_id,
      'division_location_id', v_group_dl,
      'product_id', v_product.id,
      'variant_id', v_variant.id,
      'offering_id', v_offering.id,
      'offering_price_id', v_price.id,
      'product_name', coalesce(v_offering.display_name, v_product.name),
      'variant_name', v_variant.name,
      'kitchen_name', v_kos.kitchen_name,
      'sold_by', v_variant.sold_by,
      'unit_of_measure', v_variant.unit_of_measure,
      'quantity', v_qty,
      'unit_price_cents', v_price.price_cents,
      'compare_at_cents', v_price.compare_at_cents,
      'modifiers_unit_cents', v_mod_total,
      'tax_category_code', v_tax_code,
      'tax_rate_bps', v_rate,
      'requires_preparation', coalesce(v_kos.requires_preparation, false),
      'prep_station_id', v_station,
      'inventory_mode', v_offering.inventory_mode,
      'inventory_location_id', v_ol.inventory_location_id,
      'notes', private.jtext(v_line, 'notes', 240),
      'modifiers', v_mods
    ));
  end loop;

  if exists (
    select 1 from jsonb_array_elements(v_out_groups) g
    where not v_out_lines @> jsonb_build_array(jsonb_build_object('group_index', (g ->> 'index')::integer))
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: every group needs at least one line' using errcode = 'P0001';
  end if;

  return jsonb_build_object('groups', v_out_groups, 'lines', v_out_lines, 'cutoff_overrides', v_overrides);
end;
$$;

-- ---------------------------------------------------------------------------
-- Pricing (§7.6, ADR-032). Reads nothing but the resolved cart.
--   line subtotal = round((unit + modifiers) × quantity), half-up
--   order discount → lines by largest remainder over (subtotal − line discount)
--   tax per (group, tax category), half-up, → lines by largest remainder
--   delivery fee per delivery group; tip (basis points) on delivery groups only
-- ---------------------------------------------------------------------------
create function private.price_cart(p_cart jsonb, p_order_discount_cents bigint default 0, p_tip_bps integer default 0)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_lines jsonb := p_cart -> 'lines';
  v_groups jsonb := p_cart -> 'groups';
  v_n integer := jsonb_array_length(p_cart -> 'lines');
  v_sub bigint[];
  v_alloc bigint[];
  v_tax bigint[];
  v_idx integer[];
  v_part bigint[];
  v_key record;
  v_discount bigint;
  v_group jsonb;
  v_out_groups jsonb := '[]'::jsonb;
  v_out_lines jsonb := '[]'::jsonb;
  v_gi integer;
  v_g_sub bigint;
  v_g_disc bigint;
  v_g_tax bigint;
  v_fee bigint;
  v_tip bigint;
  v_has_delivery boolean := false;
begin
  if p_order_discount_cents < 0 or p_tip_bps < 0 or p_tip_bps > 5000 then
    raise exception 'MAKOLA_INVALID_INPUT: discount and tip must be within range' using errcode = 'P0001';
  end if;

  select array_agg(round(((l ->> 'unit_price_cents')::numeric + (l ->> 'modifiers_unit_cents')::numeric)
                         * (l ->> 'quantity')::numeric)::bigint order by o)
  into v_sub
  from jsonb_array_elements(v_lines) with ordinality e(l, o);

  select least(p_order_discount_cents, coalesce(sum(s), 0)) into v_discount from unnest(v_sub) s;
  v_alloc := private.allocate(v_discount, v_sub);
  v_tax := array_fill(0::bigint, array[v_n]);

  for v_key in
    select distinct (l ->> 'group_index')::integer gi, l ->> 'tax_category_code' code, (l ->> 'tax_rate_bps')::integer bps
    from jsonb_array_elements(v_lines) l
  loop
    select array_agg(o::integer order by o) into v_idx
    from jsonb_array_elements(v_lines) with ordinality e(l, o)
    where (l ->> 'group_index')::integer = v_key.gi and l ->> 'tax_category_code' = v_key.code
      and (l ->> 'tax_rate_bps')::integer = v_key.bps;
    v_part := private.allocate(
      round((select sum(v_sub[x] - v_alloc[x]) from unnest(v_idx) x)::numeric * v_key.bps / 10000)::bigint,
      array(select v_sub[x] - v_alloc[x] from unnest(v_idx) x order by x));
    for i in 1 .. cardinality(v_idx) loop
      v_tax[v_idx[i]] := v_part[i];
    end loop;
  end loop;

  for i in 1 .. v_n loop
    v_out_lines := v_out_lines || jsonb_build_array(v_lines -> (i - 1) || jsonb_build_object(
      'line_subtotal_cents', v_sub[i],
      'line_discount_cents', 0,
      'order_discount_alloc_cents', v_alloc[i],
      'taxable_cents', v_sub[i] - v_alloc[i],
      'tax_cents', v_tax[i],
      'line_total_cents', v_sub[i] - v_alloc[i] + v_tax[i]));
  end loop;

  for v_group in select value from jsonb_array_elements(v_groups) loop
    v_gi := (v_group ->> 'index')::integer;
    select coalesce(sum((l ->> 'line_subtotal_cents')::bigint), 0),
           coalesce(sum((l ->> 'order_discount_alloc_cents')::bigint), 0),
           coalesce(sum((l ->> 'tax_cents')::bigint), 0)
    into v_g_sub, v_g_disc, v_g_tax
    from jsonb_array_elements(v_out_lines) l where (l ->> 'group_index')::integer = v_gi;

    v_fee := 0;
    v_tip := 0;
    if v_group ->> 'method' = 'delivery' then
      v_has_delivery := true;
      if v_g_sub - v_g_disc < coalesce((v_group ->> 'delivery_minimum_cents')::bigint, 0) then
        raise exception 'MAKOLA_INVALID_INPUT: the delivery minimum is % cents', v_group ->> 'delivery_minimum_cents'
          using errcode = 'P0001';
      end if;
      if coalesce((v_group ->> 'delivery_fee_taxable')::boolean, false) then
        -- Taxing the delivery fee waits for the accountant's answer (Q-04).
        raise exception 'MAKOLA_INVALID_INPUT: taxable delivery fees are not supported yet' using errcode = 'P0001';
      end if;
      v_fee := case when (v_group ->> 'free_delivery_threshold_cents') is not null
                         and v_g_sub - v_g_disc >= (v_group ->> 'free_delivery_threshold_cents')::bigint
                    then 0 else coalesce((v_group ->> 'delivery_fee_cents')::bigint, 0) end;
      v_tip := round((v_g_sub - v_g_disc)::numeric * p_tip_bps / 10000)::bigint;
    end if;

    v_out_groups := v_out_groups || jsonb_build_array(v_group || jsonb_build_object(
      'subtotal_cents', v_g_sub,
      'discount_cents', v_g_disc,
      'tax_cents', v_g_tax,
      'fee_cents', v_fee,
      'tip_cents', v_tip,
      'total_cents', v_g_sub - v_g_disc + v_g_tax + v_fee + v_tip));
  end loop;

  if p_tip_bps > 0 and not v_has_delivery then
    raise exception 'MAKOLA_INVALID_INPUT: tips are taken on delivery orders only' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'lines', v_out_lines,
    'groups', v_out_groups,
    'subtotal_cents', (select coalesce(sum((g ->> 'subtotal_cents')::bigint), 0) from jsonb_array_elements(v_out_groups) g),
    'discount_cents', (select coalesce(sum((g ->> 'discount_cents')::bigint), 0) from jsonb_array_elements(v_out_groups) g),
    'tax_cents', (select coalesce(sum((g ->> 'tax_cents')::bigint), 0) from jsonb_array_elements(v_out_groups) g),
    'fee_cents', (select coalesce(sum((g ->> 'fee_cents')::bigint), 0) from jsonb_array_elements(v_out_groups) g),
    'tip_cents', (select coalesce(sum((g ->> 'tip_cents')::bigint), 0) from jsonb_array_elements(v_out_groups) g),
    'total_cents', (select coalesce(sum((g ->> 'total_cents')::bigint), 0) from jsonb_array_elements(v_out_groups) g)
  );
end;
$$;

-- The order-level fields both quote_cart and place_order validate.
create function private.order_options(p jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_tip integer := coalesce(private.jint(p, 'tip_bps'), 0);
begin
  perform private.assert_keys(p, array[
    'channel', 'origin_app', 'location_id', 'customer', 'groups', 'lines', 'coupon_code', 'tip_bps',
    'related_order_id', 'confirm_after_cutoff', 'expected_total_cents', 'idempotency_key', 'customer_note'], 'an order');
  if private.jtext(p, 'coupon_code', 40) is not null then
    raise exception 'MAKOLA_INVALID_INPUT: coupons are not available yet' using errcode = 'P0001';
  end if;
  if v_tip not between 0 and 5000 then
    raise exception 'MAKOLA_INVALID_INPUT: tip_bps must be between 0 and 5000' using errcode = 'P0001';
  end if;
  return jsonb_build_object('tip_bps', v_tip);
end;
$$;

-- Prices a cart exactly as api.place_order would, without placing it.
create function api.quote_cart(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_options jsonb := private.order_options(p);
  v_ctx jsonb := private.order_context(p);
  v_priced jsonb := private.price_cart(private.resolve_cart(p, v_ctx), 0, (v_options ->> 'tip_bps')::integer);
begin
  return jsonb_build_object(
    'currency', 'USD',
    'location_id', v_ctx -> 'location_id',
    'subtotal_cents', v_priced -> 'subtotal_cents',
    'discount_cents', v_priced -> 'discount_cents',
    'tax_cents', v_priced -> 'tax_cents',
    'fee_cents', v_priced -> 'fee_cents',
    'tip_cents', v_priced -> 'tip_cents',
    'total_cents', v_priced -> 'total_cents',
    'groups', (select jsonb_agg(jsonb_build_object(
        'division_id', g -> 'division_id', 'method', g -> 'method', 'scheduled_for', g -> 'scheduled_for',
        'subtotal_cents', g -> 'subtotal_cents', 'discount_cents', g -> 'discount_cents', 'tax_cents', g -> 'tax_cents',
        'fee_cents', g -> 'fee_cents', 'tip_cents', g -> 'tip_cents', 'total_cents', g -> 'total_cents'))
      from jsonb_array_elements(v_priced -> 'groups') g),
    'lines', (select jsonb_agg(jsonb_build_object(
        'offering_id', l -> 'offering_id', 'variant_id', l -> 'variant_id', 'name', l -> 'product_name',
        'variant_name', l -> 'variant_name', 'quantity', l -> 'quantity', 'unit_price_cents', l -> 'unit_price_cents',
        'compare_at_cents', l -> 'compare_at_cents', 'modifiers_unit_cents', l -> 'modifiers_unit_cents',
        'line_subtotal_cents', l -> 'line_subtotal_cents', 'tax_cents', l -> 'tax_cents',
        'line_total_cents', l -> 'line_total_cents') order by (l ->> 'index')::integer)
      from jsonb_array_elements(v_priced -> 'lines') l)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Guest order tokens: HMAC of the order id and idempotency key under a secret
-- that never leaves the database. Only the token's SHA-256 is stored, and a
-- replay of the same request can recompute the token.
-- ---------------------------------------------------------------------------
create function private.order_token(p_order_id uuid, p_idempotency_key uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select encode(extensions.hmac(convert_to(p_order_id::text || ':' || p_idempotency_key::text, 'UTF8'), s.value, 'sha256'), 'hex')
  from private.secrets s where s.name = 'order_token_key';
$$;

create function private.order_result(p_order_id uuid, p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'order_id', o.id,
    'order_ref', o.order_ref,
    'display_number', o.display_number,
    'public_token', p_token,
    'status', o.status,
    'total_cents', o.total_cents,
    'payment_status', o.payment_status,
    'groups', (select jsonb_agg(jsonb_build_object('id', g.id, 'label', g.label, 'division_id', g.division_id,
                                                   'status', g.status, 'method', g.method, 'version', g.version)
                                order by g.label)
               from public.fulfillment_groups g where g.order_id = o.id))
  from public.orders o where o.id = p_order_id;
$$;

-- ---------------------------------------------------------------------------
-- api.place_order (§7.7): the only way to create an order
-- ---------------------------------------------------------------------------
create function api.place_order(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_options jsonb := private.order_options(p);
  v_key uuid := private.juuid(p, 'idempotency_key');
  v_expected bigint := private.jint(p, 'expected_total_cents');
  v_hash bytea := extensions.digest(p::text, 'sha256');
  v_ctx jsonb;
  v_cart jsonb;
  v_priced jsonb;
  v_existing private.order_requests;
  v_channel public.order_channel;
  v_online boolean;
  v_location public.locations;
  v_customer jsonb;
  v_customer_id uuid;
  v_guest boolean := false;
  v_staff_id uuid;
  v_contact_name text;
  v_contact_email text;
  v_contact_phone text;
  v_related uuid := private.juuid(p, 'related_order_id');
  v_order_id uuid := gen_random_uuid();
  v_token text;
  v_business_date date;
  v_number integer;
  v_group jsonb;
  v_line jsonb;
  v_mod jsonb;
  v_group_id uuid;
  v_group_ids uuid[] := '{}'::uuid[];
  v_item_id uuid;
  v_status public.fulfillment_status;
  v_hold public.hold_reason;
  v_release timestamptz;
  v_line_no integer;
  v_actor record;
  v_mov record;
begin
  if v_key is null then
    raise exception 'MAKOLA_INVALID_INPUT: idempotency_key is required' using errcode = 'P0001';
  end if;

  v_ctx := private.order_context(p);

  -- Idempotency (step 2): one request per (actor, key); same payload → same order.
  perform pg_advisory_xact_lock(hashtextextended((v_ctx ->> 'actor_key') || ':' || v_key, 0));
  select * into v_existing from private.order_requests
  where actor_key = v_ctx ->> 'actor_key' and idempotency_key = v_key;
  if v_existing.order_id is not null then
    if v_existing.payload_hash <> v_hash then
      raise exception 'MAKOLA_IDEMPOTENCY_CONFLICT: this key was used for a different order' using errcode = 'P0001';
    end if;
    return private.order_result(v_existing.order_id,
      case when (select customer_id is null or c.created_via = 'guest_checkout' and c.auth_user_id is null
                 from public.orders o left join public.customers c on c.id = o.customer_id
                 where o.id = v_existing.order_id) and v_ctx ->> 'channel' = 'online'
           then private.order_token(v_existing.order_id, v_key) end);
  end if;

  v_cart := private.resolve_cart(p, v_ctx);
  v_priced := private.price_cart(v_cart, 0, (v_options ->> 'tip_bps')::integer);

  if v_expected is not null and v_expected <> (v_priced ->> 'total_cents')::bigint then
    raise exception 'MAKOLA_PRICE_CHANGED: the total is now % cents', v_priced ->> 'total_cents'
      using errcode = 'P0001',
            detail = jsonb_build_object('total_cents', (v_priced ->> 'total_cents')::bigint)::text;
  end if;

  v_channel := (v_ctx ->> 'channel')::public.order_channel;
  v_online := v_channel = 'online';
  v_staff_id := (v_ctx ->> 'staff_id')::uuid;
  v_customer_id := (v_ctx ->> 'customer_id')::uuid;
  v_customer := v_ctx -> 'customer';
  select * into v_location from public.locations where id = (v_ctx ->> 'location_id')::uuid;

  -- Contact details
  v_contact_name := private.jtext(v_customer, 'name', 120);
  v_contact_email := lower(private.jtext(v_customer, 'email', 254));
  v_contact_phone := private.jtext(v_customer, 'phone', 16);
  if v_contact_email is not null and v_contact_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'MAKOLA_INVALID_INPUT: customer.email is not an email address' using errcode = 'P0001';
  end if;
  if v_contact_phone is not null and v_contact_phone !~ '^\+[1-9][0-9]{6,14}$' then
    raise exception 'MAKOLA_INVALID_INPUT: customer.phone must be in E.164 form' using errcode = 'P0001';
  end if;

  -- Customer (step 8)
  if v_customer_id is not null then
    select coalesce(v_contact_name, c.full_name), coalesce(v_contact_email, c.email::text),
           coalesce(v_contact_phone, c.phone_e164)
    into v_contact_name, v_contact_email, v_contact_phone
    from public.customers c where c.id = v_customer_id;
  elsif v_online then
    v_guest := true;
    if exists (select 1 from jsonb_array_elements(v_cart -> 'groups') g
               where not (g ->> 'allow_guest_checkout')::boolean) then
      raise exception 'MAKOLA_FORBIDDEN: sign in to order here' using errcode = 'P0001';
    end if;
    if v_contact_name is null or v_contact_email is null then
      raise exception 'MAKOLA_INVALID_INPUT: guests give a name and an email' using errcode = 'P0001';
    end if;
    -- Match an earlier guest record by email; accounts are never matched this way.
    select c.id into v_customer_id from public.customers c
    where c.email_normalized = v_contact_email and c.auth_user_id is null
      and c.created_via = 'guest_checkout' and c.merged_into_id is null
    order by c.created_at limit 1;
    if v_customer_id is null then
      insert into public.customers (full_name, email, phone_e164, created_via)
      values (v_contact_name, v_contact_email, v_contact_phone, 'guest_checkout')
      returning id into v_customer_id;
    elsif exists (select 1 from public.customers c where c.id = v_customer_id and c.blocked_at is not null) then
      raise exception 'MAKOLA_FORBIDDEN: this customer cannot place orders' using errcode = 'P0001';
    end if;
  elsif v_contact_email is not null or v_contact_phone is not null then
    -- A new customer record at the POS needs customers.create at the location.
    if not v_location.id = any ((select private.my_locations('customers.create'))::uuid[]) then
      raise exception 'MAKOLA_FORBIDDEN: you cannot create customers here' using errcode = 'P0001';
    end if;
    insert into public.customers (full_name, email, phone_e164, created_via)
    values (v_contact_name, v_contact_email, v_contact_phone, 'pos')
    returning id into v_customer_id;
  end if;

  -- Add-on orders point at an earlier order of the same location and customer.
  if v_related is not null and not exists (
    select 1 from public.orders o
    where o.id = v_related and o.location_id = v_location.id
      and (not v_online or o.customer_id is not distinct from v_customer_id) and o.status <> 'cancelled'
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: related_order_id is not an open order here' using errcode = 'P0001';
  end if;

  -- Number (ADR-025): per location and local business date.
  v_business_date := (now() at time zone v_location.timezone)::date;
  insert into private.order_counters as c (location_id, business_date, last_value)
  values (v_location.id, v_business_date, v_location.first_daily_number)
  on conflict (location_id, business_date) do update set last_value = c.last_value + 1
  returning last_value into v_number;

  v_token := private.order_token(v_order_id, v_key);

  insert into public.orders (
    id, order_ref, location_id, business_date, daily_number, display_number, public_token_hash, customer_id,
    channel, origin_app, assisted_by_staff_id, related_order_id, status, payment_status,
    contact_name, contact_email, contact_phone_e164,
    subtotal_cents, discount_cents, tax_cents, fee_cents, tip_cents, total_cents, customer_note
  ) values (
    v_order_id,
    v_location.order_prefix || '-' || to_char(v_business_date, 'YYMMDD') || '-' || v_number,
    v_location.id, v_business_date, v_number, v_number::text, extensions.digest(v_token, 'sha256'), v_customer_id,
    v_channel, (v_ctx ->> 'origin_app')::public.origin_app, v_staff_id, v_related, 'placed', 'unpaid',
    v_contact_name, v_contact_email, v_contact_phone,
    (v_priced ->> 'subtotal_cents')::bigint, (v_priced ->> 'discount_cents')::bigint,
    (v_priced ->> 'tax_cents')::bigint, (v_priced ->> 'fee_cents')::bigint, (v_priced ->> 'tip_cents')::bigint,
    (v_priced ->> 'total_cents')::bigint, private.jtext(p, 'customer_note', 500)
  );

  select * into v_actor from private.event_actor();
  insert into public.order_events (order_id, event_type, to_status, actor_kind, actor_id, device_id)
  values (v_order_id, 'placed', 'placed', v_actor.actor_kind, v_actor.actor_id, v_actor.device_id);

  -- Groups, items, modifiers (step 9) and hold or release (step 10)
  for v_group in select value from jsonb_array_elements(v_priced -> 'groups') loop
    v_hold := null;
    v_release := now();
    if v_group ->> 'method' = 'counter_handover' then
      v_status := 'completed';
    elsif (v_group ->> 'scheduled_for') is not null
          and (v_group ->> 'scheduled_for')::timestamptz
              > now() + make_interval(mins => (v_group ->> 'prep_minutes_max')::integer) then
      v_status := 'held';
      v_hold := 'scheduled';
      v_release := (v_group ->> 'scheduled_for')::timestamptz
                   - make_interval(mins => (v_group ->> 'prep_minutes_max')::integer);
    elsif (v_group ->> 'auto_accept')::boolean then
      v_status := 'accepted';
    else
      v_status := 'pending';
    end if;

    insert into public.fulfillment_groups (
      order_id, division_location_id, division_id, label, method, status, hold_reason, scheduled_for, release_at,
      delivery_address, subtotal_cents, discount_cents, tax_cents, fee_cents, tip_cents, total_cents,
      prep_estimate_minutes, released_at, accepted_at, completed_at
    ) values (
      v_order_id, (v_group ->> 'division_location_id')::uuid, (v_group ->> 'division_id')::uuid,
      v_number || '-' || (v_group ->> 'short_label'), (v_group ->> 'method')::public.fulfillment_method,
      v_status, v_hold, (v_group ->> 'scheduled_for')::timestamptz, v_release,
      nullif(v_group -> 'delivery_address', 'null'::jsonb),
      (v_group ->> 'subtotal_cents')::bigint, (v_group ->> 'discount_cents')::bigint,
      (v_group ->> 'tax_cents')::bigint, (v_group ->> 'fee_cents')::bigint, (v_group ->> 'tip_cents')::bigint,
      (v_group ->> 'total_cents')::bigint,
      case when v_status <> 'completed' then (v_group ->> 'prep_minutes_max')::integer end,
      case when v_status <> 'held' then now() end,
      case when v_status in ('accepted', 'completed') then now() end,
      case when v_status = 'completed' then now() end
    )
    returning id into v_group_id;
    v_group_ids := v_group_ids || v_group_id;

    insert into public.order_events (order_id, fulfillment_group_id, event_type, to_status, actor_kind, actor_id,
                                     device_id, note)
    values (v_order_id, v_group_id, 'group_created', v_status::text, v_actor.actor_kind, v_actor.actor_id,
            v_actor.device_id, case when v_hold is not null then 'held: ' || v_hold end);

    if v_cart -> 'cutoff_overrides' @> to_jsonb(v_group ->> 'division_location_id') then
      insert into public.order_events (order_id, fulfillment_group_id, event_type, actor_kind, actor_id, device_id)
      values (v_order_id, v_group_id, 'cutoff_overridden', v_actor.actor_kind, v_actor.actor_id, v_actor.device_id);
    end if;

    v_line_no := 0;
    for v_line in
      select value from jsonb_array_elements(v_priced -> 'lines')
      where (value ->> 'group_index')::integer = (v_group ->> 'index')::integer
      order by (value ->> 'index')::integer
    loop
      v_line_no := v_line_no + 1;
      insert into public.order_items (
        fulfillment_group_id, line_number, division_id, product_id, variant_id, offering_id, offering_price_id,
        product_name, variant_name, kitchen_name, sold_by, unit_of_measure, quantity, unit_price_cents,
        modifiers_unit_cents, line_subtotal_cents, line_discount_cents, order_discount_alloc_cents, taxable_cents,
        tax_category_code, tax_rate_bps, tax_cents, line_total_cents, requires_preparation, prep_station_id, notes,
        pricing_details
      ) values (
        v_group_id, v_line_no, (v_line ->> 'division_id')::uuid, (v_line ->> 'product_id')::uuid,
        (v_line ->> 'variant_id')::uuid, (v_line ->> 'offering_id')::uuid, (v_line ->> 'offering_price_id')::uuid,
        v_line ->> 'product_name', v_line ->> 'variant_name', v_line ->> 'kitchen_name',
        (v_line ->> 'sold_by')::public.sold_by, (v_line ->> 'unit_of_measure')::public.uom,
        (v_line ->> 'quantity')::numeric, (v_line ->> 'unit_price_cents')::bigint,
        (v_line ->> 'modifiers_unit_cents')::bigint, (v_line ->> 'line_subtotal_cents')::bigint,
        (v_line ->> 'line_discount_cents')::bigint, (v_line ->> 'order_discount_alloc_cents')::bigint,
        (v_line ->> 'taxable_cents')::bigint, v_line ->> 'tax_category_code', (v_line ->> 'tax_rate_bps')::integer,
        (v_line ->> 'tax_cents')::bigint, (v_line ->> 'line_total_cents')::bigint,
        (v_line ->> 'requires_preparation')::boolean, (v_line ->> 'prep_station_id')::uuid, v_line ->> 'notes',
        jsonb_strip_nulls(jsonb_build_object('compare_at_cents', v_line -> 'compare_at_cents')))
      returning id into v_item_id;

      for v_mod in select value from jsonb_array_elements(v_line -> 'modifiers') loop
        insert into public.order_item_modifiers (order_item_id, modifier_group_id, modifier_option_id, group_name,
                                                 option_name, kitchen_name, price_delta_cents)
        values (v_item_id, (v_mod ->> 'group_id')::uuid, (v_mod ->> 'option_id')::uuid, v_mod ->> 'group_name',
                v_mod ->> 'option_name', v_mod ->> 'kitchen_name', (v_mod ->> 'price_delta_cents')::bigint);
      end loop;
    end loop;
  end loop;

  -- Inventory (step 7): sale movements in a fixed order to avoid deadlocks.
  for v_mov in
    select i.id, i.variant_id, i.quantity, ol.inventory_location_id, o.inventory_mode
    from public.order_items i
    join public.fulfillment_groups g on g.id = i.fulfillment_group_id
    join public.division_offerings o on o.id = i.offering_id
    join public.offering_locations ol on ol.offering_id = o.id and ol.division_location_id = g.division_location_id
    where g.order_id = v_order_id and o.inventory_mode <> 'untracked'
    order by ol.inventory_location_id, i.variant_id, i.id
  loop
    perform private.apply_movement(v_mov.inventory_location_id, v_mov.variant_id, -v_mov.quantity, 'sale',
                                   v_mov.inventory_mode = 'tracked_allow_negative', v_mov.id);
  end loop;

  -- Payment (step 11): online orders are paid at pickup in Phase 1.
  if v_online and (v_priced ->> 'total_cents')::bigint > 0 then
    insert into public.payments (order_id, method, status, amount_cents)
    values (v_order_id, 'pay_at_pickup', 'pending', (v_priced ->> 'total_cents')::bigint);
  end if;
  perform private.refresh_payment_status(v_order_id);
  perform private.refresh_order_status(v_order_id);

  insert into private.order_requests (actor_key, idempotency_key, payload_hash, order_id)
  values (v_ctx ->> 'actor_key', v_key, v_hash, v_order_id);

  -- Side effects in the same transaction (step 12)
  if v_contact_email is not null then
    insert into public.notification_outbox (kind, recipient, payload, dedupe_key, order_id)
    values ('order_confirmation', v_contact_email, jsonb_build_object('order_id', v_order_id),
            'order_confirmation:' || v_order_id, v_order_id);
  end if;
  perform private.route_print_jobs('on_submit', v_order_id);
  for v_group_id in select unnest(v_group_ids) loop
    if exists (select 1 from public.fulfillment_groups where id = v_group_id and status = 'accepted') then
      perform private.route_print_jobs('on_accept', v_order_id, v_group_id);
    end if;
    perform private.signal_group(v_group_id);
  end loop;

  return private.order_result(v_order_id, case when v_guest then v_token end);
end;
$$;

-- ---------------------------------------------------------------------------
-- The fulfillment state machine (§7.4)
-- ---------------------------------------------------------------------------
create table private.fulfillment_transitions (
  from_status public.fulfillment_status not null,
  to_status public.fulfillment_status not null,
  method public.fulfillment_method,      -- null = any method
  permission text not null references public.permissions (key),
  max_age_seconds integer,               -- measured from ready_at (undo)
  requires_reason boolean not null default false,
  unique nulls not distinct (from_status, to_status, method)
);

insert into private.fulfillment_transitions (from_status, to_status, method, permission, max_age_seconds, requires_reason)
values
  ('held', 'cancelled', null, 'orders.cancel', null, true),
  ('pending', 'accepted', null, 'orders.fulfill', null, false),
  ('pending', 'cancelled', null, 'orders.cancel', null, true),
  ('accepted', 'preparing', null, 'orders.fulfill', null, false),
  ('accepted', 'ready', null, 'orders.fulfill', null, false),
  ('preparing', 'ready', null, 'orders.fulfill', null, false),
  ('ready', 'preparing', null, 'orders.fulfill', 300, false),
  ('ready', 'out_for_delivery', 'delivery', 'orders.fulfill', null, false),
  ('out_for_delivery', 'completed', 'delivery', 'orders.fulfill', null, false),
  ('ready', 'completed', 'pickup', 'orders.fulfill', null, false),
  ('accepted', 'cancelled', null, 'orders.cancel.after_accept', null, true),
  ('preparing', 'cancelled', null, 'orders.cancel.after_accept', null, true),
  ('ready', 'cancelled', null, 'orders.cancel.after_accept', null, true),
  ('out_for_delivery', 'cancelled', null, 'orders.cancel.after_accept', null, true);

-- Applies one transition. The caller's permission is checked here for staff;
-- devices (KDS, M3) will pass their capability check instead.
create function private.transition_fulfillment(
  p_group_id uuid,
  p_to public.fulfillment_status,
  p_expected_version integer,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.fulfillment_groups;
  v_rule private.fulfillment_transitions;
  v_dl public.division_locations;
  v_order public.orders;
  v_actor record;
  v_mov record;
  v_reason text := nullif(btrim(p_reason), '');
begin
  select * into v_group from public.fulfillment_groups where id = p_group_id for update;
  if v_group.id is null or not private.has_permission('orders.view', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: no such order group' using errcode = 'P0001';
  end if;
  if p_expected_version is distinct from v_group.version then
    raise exception 'MAKOLA_STALE: group % is % at version %', v_group.label, v_group.status, v_group.version
      using errcode = 'P0001',
            detail = jsonb_build_object('status', v_group.status, 'version', v_group.version)::text;
  end if;

  select * into v_rule from private.fulfillment_transitions t
  where t.from_status = v_group.status and t.to_status = p_to and (t.method is null or t.method = v_group.method);
  if v_rule.permission is null then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: % cannot go from % to %', v_group.label, v_group.status, p_to
      using errcode = 'P0001';
  end if;
  if not private.has_permission(v_rule.permission, v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot move this group to %', p_to using errcode = 'P0001';
  end if;
  if v_rule.requires_reason and v_reason is null then
    raise exception 'MAKOLA_INVALID_INPUT: a reason is required' using errcode = 'P0001';
  end if;
  if char_length(v_reason) > 300 then
    raise exception 'MAKOLA_INVALID_INPUT: the reason is longer than 300 characters' using errcode = 'P0001';
  end if;

  select * into v_dl from public.division_locations where id = v_group.division_location_id;
  select * into v_order from public.orders where id = v_group.order_id for update;

  if v_group.status = 'accepted' and p_to = 'ready' and exists (
    select 1 from public.order_items i where i.fulfillment_group_id = v_group.id and i.requires_preparation
  ) then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: start preparing first' using errcode = 'P0001';
  end if;
  if v_rule.max_age_seconds is not null
     and now() > v_group.ready_at + make_interval(secs => v_rule.max_age_seconds) then
    raise exception 'MAKOLA_UNDO_WINDOW_PASSED: % has been ready for too long to undo', v_group.label
      using errcode = 'P0001';
  end if;
  if p_to = 'completed' and v_group.method = 'pickup' and v_dl.require_payment_before_handover
     and v_order.payment_status in ('unpaid', 'pending', 'partially_paid') then
    raise exception 'MAKOLA_PAYMENT_REQUIRED: record the payment before handing over' using errcode = 'P0001';
  end if;

  update public.fulfillment_groups set
    status = p_to,
    hold_reason = null,
    version = version + 1,
    accepted_at = case when p_to = 'accepted' then now() else accepted_at end,
    started_at = case when p_to = 'preparing' then coalesce(started_at, now()) else started_at end,
    ready_at = case when p_to = 'ready' then now() when p_to = 'preparing' then null else ready_at end,
    completed_at = case when p_to = 'completed' then now() else completed_at end,
    cancelled_at = case when p_to = 'cancelled' then now() else cancelled_at end,
    cancel_reason = case when p_to = 'cancelled' then v_reason else cancel_reason end
  where id = v_group.id
  returning * into v_group;

  select * into v_actor from private.event_actor();
  insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                   actor_id, device_id, note)
  values (v_group.order_id, v_group.id,
          case when v_rule.max_age_seconds is not null then 'undone' else 'status_changed' end,
          v_rule.from_status::text, p_to::text, v_actor.actor_kind, v_actor.actor_id, v_actor.device_id, v_reason);

  if p_to = 'cancelled' then
    -- Compensating movements put tracked stock back (§7.4).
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
    perform private.route_print_jobs('on_cancel', v_group.order_id, v_group.id);
  elsif p_to = 'accepted' then
    perform private.route_print_jobs('on_accept', v_group.order_id, v_group.id);
  elsif p_to = 'ready' then
    perform private.route_print_jobs('on_ready', v_group.order_id, v_group.id);
    if v_group.method = 'pickup' and v_order.contact_email is not null then
      insert into public.notification_outbox (kind, recipient, payload, dedupe_key, order_id, fulfillment_group_id,
                                              send_after)
      values ('order_ready', v_order.contact_email, jsonb_build_object('order_id', v_order.id, 'group_id', v_group.id),
              'order_ready:' || v_group.id || ':' || v_group.version, v_order.id, v_group.id,
              now() + interval '60 seconds');
    end if;
  end if;
  if v_rule.max_age_seconds is not null then
    -- An undo withdraws a "ready" email that has not gone out yet.
    update public.notification_outbox set status = 'withdrawn'
    where fulfillment_group_id = v_group.id and kind = 'order_ready' and status = 'queued';
  end if;

  perform private.refresh_order_status(v_group.order_id);
  perform private.signal_group(v_group.id);
  return jsonb_build_object('id', v_group.id, 'status', v_group.status, 'version', v_group.version);
end;
$$;

create function api.transition_fulfillment(
  p_group_id uuid,
  p_to public.fulfillment_status,
  p_expected_version integer,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  return private.transition_fulfillment(p_group_id, p_to, p_expected_version, p_reason);
end;
$$;

-- Releases scheduled holds whose time has come (§7.4, ADR-026). pg_cron, every minute.
create function private.release_due_groups()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
  v_to public.fulfillment_status;
  v_count integer := 0;
begin
  for v in
    select g.id, g.order_id, o.channel, dl.auto_accept_online, dl.auto_accept_pos
    from public.fulfillment_groups g
    join public.orders o on o.id = g.order_id
    join public.division_locations dl on dl.id = g.division_location_id
    where g.status = 'held' and g.hold_reason = 'scheduled' and g.release_at <= now()
    order by g.release_at, g.id
    for update of g skip locked
  loop
    v_to := case when (v.channel = 'online' and v.auto_accept_online) or (v.channel <> 'online' and v.auto_accept_pos)
                 then 'accepted' else 'pending' end::public.fulfillment_status;
    update public.fulfillment_groups set
      status = v_to, hold_reason = null, released_at = now(), version = version + 1,
      accepted_at = case when v_to = 'accepted' then now() end
    where id = v.id;
    insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind)
    values (v.order_id, v.id, 'released', 'held', v_to::text, 'system');
    perform private.route_print_jobs('on_release', v.order_id, v.id);
    if v_to = 'accepted' then
      perform private.route_print_jobs('on_accept', v.order_id, v.id);
    end if;
    perform private.refresh_order_status(v.order_id);
    perform private.signal_group(v.id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

select cron.schedule('release_due_groups', '* * * * *', 'select private.release_due_groups()');
select cron.schedule('purge_order_requests', '17 3 * * *',
  $$delete from private.order_requests where created_at < now() - interval '7 days'$$);

-- ---------------------------------------------------------------------------
-- Counter payments (§8): cash or card-present, the whole outstanding amount
-- ---------------------------------------------------------------------------
create function api.record_counter_payment(
  p_order_id uuid,
  p_method public.payment_method,
  p_amount_cents bigint,
  p_received_cents bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_outlets uuid[];
  v_outstanding bigint;
  v_payment_id uuid;
  v_staff_id uuid := private.my_staff_id();
  v_status public.order_payment_status;
  v_actor record;
  v_group uuid;
begin
  if v_staff_id is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  if p_method not in ('cash', 'card_present') then
    raise exception 'MAKOLA_INVALID_INPUT: counter payments are cash or card_present' using errcode = 'P0001';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  select array_agg(division_location_id) into v_outlets from public.fulfillment_groups where order_id = p_order_id;
  if v_order.id is null or not coalesce(
       v_outlets <@ private.my_outlets('orders.fulfill') or v_outlets <@ private.my_outlets('pos.payment.record'), false)
  then
    raise exception 'MAKOLA_FORBIDDEN: you cannot take payment for this order' using errcode = 'P0001';
  end if;
  if not v_outlets <@ private.my_outlets('orders.fulfill')
     and (select require_registered_pos_terminal from public.locations where id = v_order.location_id) then
    raise exception 'MAKOLA_DEVICE_UNAUTHORIZED: take payment on a registered POS terminal' using errcode = 'P0001';
  end if;
  if v_order.status = 'cancelled' or v_order.payment_status = 'voided' then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: the order is cancelled' using errcode = 'P0001';
  end if;

  select v_order.total_cents - coalesce(sum(amount_cents) filter (where status = 'succeeded'), 0)
  into v_outstanding from public.payments where order_id = p_order_id;
  if v_outstanding <= 0 then
    raise exception 'MAKOLA_INVALID_INPUT: the order is already paid' using errcode = 'P0001';
  end if;
  if p_amount_cents is distinct from v_outstanding then
    raise exception 'MAKOLA_INVALID_INPUT: the payment must be the full % cents', v_outstanding using errcode = 'P0001';
  end if;
  if p_method = 'cash' and (p_received_cents is null or p_received_cents < p_amount_cents) then
    raise exception 'MAKOLA_INVALID_INPUT: cash received must cover the amount' using errcode = 'P0001';
  end if;
  if p_method <> 'cash' and p_received_cents is not null then
    raise exception 'MAKOLA_INVALID_INPUT: only cash has an amount received' using errcode = 'P0001';
  end if;

  insert into public.payments (order_id, method, status, amount_cents, collected_by_staff_id, received_cents,
                               change_cents, succeeded_at)
  values (p_order_id, p_method, 'succeeded', p_amount_cents, v_staff_id, p_received_cents,
          p_received_cents - p_amount_cents, now())
  returning id into v_payment_id;
  update public.payments set status = 'cancelled'
  where order_id = p_order_id and method = 'pay_at_pickup' and status = 'pending';

  v_status := private.refresh_payment_status(p_order_id);
  select * into v_actor from private.event_actor();
  insert into public.order_events (order_id, event_type, to_status, actor_kind, actor_id, device_id, note)
  values (p_order_id, 'payment_recorded', v_status::text, v_actor.actor_kind, v_actor.actor_id, v_actor.device_id,
          p_method::text);
  perform private.audit('payment.record', 'payment', v_payment_id, null,
                        jsonb_build_object('order_id', p_order_id, 'method', p_method, 'amount_cents', p_amount_cents),
                        null, v_order.location_id);
  perform private.route_print_jobs('on_payment', p_order_id);
  for v_group in select id from public.fulfillment_groups where order_id = p_order_id loop
    perform private.signal_group(v_group);
  end loop;

  return jsonb_build_object('payment_id', v_payment_id, 'payment_status', v_status,
                            'change_cents', p_received_cents - p_amount_cents);
end;
$$;

-- ---------------------------------------------------------------------------
-- Reads
-- ---------------------------------------------------------------------------

-- One group with its own items only (division staff never see other divisions' lines).
create function private.group_json(p_group_id uuid, p_staff boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', g.id, 'label', g.label, 'division_id', g.division_id, 'division_code', d.code,
    'division_location_id', g.division_location_id, 'method', g.method, 'status', g.status,
    'hold_reason', g.hold_reason, 'scheduled_for', g.scheduled_for, 'release_at', g.release_at,
    'version', g.version, 'subtotal_cents', g.subtotal_cents, 'discount_cents', g.discount_cents,
    'tax_cents', g.tax_cents, 'fee_cents', g.fee_cents, 'tip_cents', g.tip_cents, 'total_cents', g.total_cents,
    'prep_estimate_minutes', g.prep_estimate_minutes, 'accepted_at', g.accepted_at, 'ready_at', g.ready_at,
    'completed_at', g.completed_at, 'cancelled_at', g.cancelled_at,
    'delivery_address', g.delivery_address,
    'items', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', i.id, 'line_number', i.line_number, 'name', i.product_name, 'variant_name', i.variant_name,
        'kitchen_name', case when p_staff then i.kitchen_name end, 'quantity', i.quantity,
        'unit_of_measure', i.unit_of_measure, 'unit_price_cents', i.unit_price_cents,
        'modifiers_unit_cents', i.modifiers_unit_cents, 'line_subtotal_cents', i.line_subtotal_cents,
        'discount_cents', i.line_discount_cents + i.order_discount_alloc_cents, 'tax_cents', i.tax_cents,
        'line_total_cents', i.line_total_cents, 'notes', i.notes,
        'requires_preparation', case when p_staff then i.requires_preparation end,
        'prep_station_id', case when p_staff then i.prep_station_id end,
        'modifiers', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                         'group', m.group_name, 'option', m.option_name,
                         'kitchen_name', case when p_staff then m.kitchen_name end,
                         'price_delta_cents', m.price_delta_cents)) order by m.group_name, m.option_name), '[]')
                      from public.order_item_modifiers m where m.order_item_id = i.id)
      )) order by i.line_number)
      from public.order_items i where i.fulfillment_group_id = g.id), '[]')
  )
  from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
  where g.id = p_group_id;
$$;

-- The caller's outlet queue: groups at outlets where they hold orders.view, with
-- only those groups' lines and amounts. Other divisions' groups are a count.
create function api.division_orders(p jsonb default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_outlets uuid[] := private.my_outlets('orders.view');
  v_outlet uuid;
  v_statuses public.fulfillment_status[];
  v_since timestamptz;
  v_limit integer;
begin
  perform private.assert_keys(coalesce(p, '{}'), array['division_location_id', 'statuses', 'since', 'limit'], 'filters');
  v_outlet := private.juuid(p, 'division_location_id');
  v_since := coalesce(private.jtimestamp(p, 'since'), now() - interval '24 hours');
  v_limit := least(greatest(coalesce(private.jint(p, 'limit'), 100), 1), 200);
  if p ? 'statuses' then
    if exists (select 1 from jsonb_array_elements_text(private.jarray(p, 'statuses', 8)) s
               where not s = any (enum_range(null::public.fulfillment_status)::text[])) then
      raise exception 'MAKOLA_INVALID_INPUT: unknown status' using errcode = 'P0001';
    end if;
    select array_agg(s::public.fulfillment_status) into v_statuses
    from jsonb_array_elements_text(p -> 'statuses') s;
  end if;
  if v_outlet is not null then
    if not v_outlet = any (v_outlets) then
      raise exception 'MAKOLA_FORBIDDEN: you cannot see this outlet''s orders' using errcode = 'P0001';
    end if;
    v_outlets := array[v_outlet];
  end if;

  return coalesce((
    select jsonb_agg(x.j order by x.placed_at, x.label)
    from (
      select o.placed_at, g.label,
             private.group_json(g.id, true) || jsonb_build_object(
               'order_id', o.id, 'order_ref', o.order_ref, 'display_number', o.display_number,
               'channel', o.channel, 'placed_at', o.placed_at, 'contact_name', o.contact_name,
               'customer_note', o.customer_note, 'related_order_id', o.related_order_id,
               'other_groups', (select count(*) from public.fulfillment_groups x
                                where x.order_id = o.id and x.id <> g.id)) as j
      from public.fulfillment_groups g
      join public.orders o on o.id = g.order_id
      where g.division_location_id = any (v_outlets)
        and (v_statuses is null or g.status = any (v_statuses))
        and (o.placed_at >= v_since or g.status not in ('completed', 'cancelled'))
      order by o.placed_at, g.label
      limit v_limit
    ) x), '[]');
end;
$$;

-- A whole order: its customer, staff who see whole transactions at its location,
-- a cashier who can see every outlet in it, or the staff member who took it.
create function api.order_detail(p_order_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_outlets uuid[];
  v_staff_id uuid := private.my_staff_id();
  v_allowed boolean;
begin
  select * into v_order from public.orders where id = p_order_id;
  select array_agg(division_location_id) into v_outlets from public.fulfillment_groups where order_id = p_order_id;
  v_allowed := v_order.id is not null and (
    (v_order.customer_id is not null and v_order.customer_id = private.my_customer_id())
    or v_order.location_id = any ((select private.my_locations('orders.view.all'))::uuid[])
    or (v_outlets <@ private.my_outlets('pos.access') and v_outlets <@ private.my_outlets('orders.view'))
    or (v_staff_id is not null and v_order.assisted_by_staff_id = v_staff_id)
  );
  if not coalesce(v_allowed, false) then
    raise exception 'MAKOLA_FORBIDDEN: no such order' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'id', v_order.id, 'order_ref', v_order.order_ref, 'display_number', v_order.display_number,
    'location_id', v_order.location_id, 'channel', v_order.channel, 'origin_app', v_order.origin_app,
    'status', v_order.status, 'payment_status', v_order.payment_status, 'placed_at', v_order.placed_at,
    'contact_name', v_order.contact_name, 'contact_email', v_order.contact_email,
    'contact_phone', v_order.contact_phone_e164, 'customer_note', v_order.customer_note,
    'related_order_id', v_order.related_order_id,
    'subtotal_cents', v_order.subtotal_cents, 'discount_cents', v_order.discount_cents,
    'tax_cents', v_order.tax_cents, 'fee_cents', v_order.fee_cents, 'tip_cents', v_order.tip_cents,
    'total_cents', v_order.total_cents,
    'groups', (select jsonb_agg(private.group_json(g.id, v_staff_id is not null) order by g.label)
               from public.fulfillment_groups g where g.order_id = v_order.id),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('id', y.id, 'method', y.method, 'status', y.status,
                                                              'amount_cents', y.amount_cents) order by y.created_at),
                                 '[]')
                 from public.payments y where y.order_id = v_order.id)
  );
end;
$$;

-- Guest order tracking by token: a minimal projection, no contact details.
create function api.get_order_by_token(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'MAKOLA_INVALID_INPUT: not an order token' using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where public_token_hash = extensions.digest(p_token, 'sha256');
  if v_order.id is null then
    raise exception 'MAKOLA_FORBIDDEN: no such order' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'order_ref', v_order.order_ref, 'display_number', v_order.display_number, 'status', v_order.status,
    'payment_status', v_order.payment_status, 'placed_at', v_order.placed_at,
    'subtotal_cents', v_order.subtotal_cents, 'discount_cents', v_order.discount_cents,
    'tax_cents', v_order.tax_cents, 'fee_cents', v_order.fee_cents, 'tip_cents', v_order.tip_cents,
    'total_cents', v_order.total_cents,
    'groups', (select jsonb_agg(jsonb_build_object(
                 'label', g.label, 'division', d.name, 'method', g.method, 'status', g.status,
                 'scheduled_for', g.scheduled_for,
                 'items', (select jsonb_agg(jsonb_build_object('name', i.product_name, 'variant_name', i.variant_name,
                                                               'quantity', i.quantity,
                                                               'line_total_cents', i.line_total_cents)
                                            order by i.line_number)
                           from public.order_items i where i.fulfillment_group_id = g.id)) order by g.label)
               from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
               where g.order_id = v_order.id)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Realtime authorization (ADR-038): private topics carry signals only, and only
-- to callers who could read what the signal points at.
-- ---------------------------------------------------------------------------
create policy staff_order_signals on realtime.messages for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (
      (select realtime.topic()) = any (
        select 'outlet:' || x from unnest((select private.my_outlets('orders.view'))::uuid[]) x)
      or (select realtime.topic()) = any (
        select 'location:' || x from unnest((select private.my_locations('orders.view.all'))::uuid[]) x)
      or exists (
        select 1 from public.orders o where 'order:' || o.id = (select realtime.topic()))
    )
  );

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on table private.fulfillment_transitions from public;

grant execute on function
  api.quote_cart(jsonb),
  api.place_order(jsonb),
  api.get_order_by_token(text)
to anon, authenticated;

grant execute on function
  api.transition_fulfillment(uuid, public.fulfillment_status, integer, text),
  api.record_counter_payment(uuid, public.payment_method, bigint, bigint),
  api.division_orders(jsonb),
  api.order_detail(uuid)
to authenticated;
