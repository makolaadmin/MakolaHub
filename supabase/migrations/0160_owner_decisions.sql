-- Owner decisions of 2026-12-26 (MAKOLA_OWNER_DECISIONS.md D-5, D-6, D-8, D-9 I-2).
--
-- D-5  api.create_site: only the platform admin (staff.manage on every division and location)
--      registers a shop server. Managers with devices.manage keep everything else on Devices.
-- D-6  api.settle_refund: a refund Stripe refused is not given back at the counter while the
--      card payment has an open chargeback.
-- D-8  private.resolve_cart: an online scheduled pickup is at most 3 days ahead, as far as the
--      checkout offers (api.pickup_times with 3 days). Till orders keep 14 days.
-- D-9  api.staff_customers: below customers.manage, a search of at least 3 characters, the
--      first 50 matches, no paging (search_only, narrow). Managers are unchanged.
--
-- Each function is restated from its live definition with only those lines added. Signatures
-- and grants are unchanged (create or replace), so the previous release keeps working.

CREATE OR REPLACE FUNCTION api.create_site(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_location uuid;
  v_code text;
  v_staff uuid;
  v_device public.devices;
  v_site public.sites;
begin
  perform private.assert_keys(p, array['location_id', 'code'], 'a site');
  v_location := private.juuid(p, 'location_id');
  v_code := lower(private.jtext(p, 'code', 31));
  v_staff := private.require_device_manager(v_location);
  -- D-5 (owner, 2026-12-26): only the platform admin registers a shop server.
  if not private.has_platform_permission('staff.manage') then
    raise exception 'MAKOLA_FORBIDDEN: only the admin sets up a shop server' using errcode = 'P0001';
  end if;
  if private.deployment_site_id() is not null then
    raise exception 'MAKOLA_FORBIDDEN: sites are registered in the online Admin' using errcode = 'P0001';
  end if;
  if v_code is null or v_code !~ '^[a-z][a-z0-9-]{1,30}$' then
    raise exception 'MAKOLA_INVALID_INPUT: the site code is 2 to 31 lower-case letters, digits or dashes'
      using errcode = 'P0001';
  end if;
  if exists (select 1 from public.sites where location_id = v_location) then
    raise exception 'MAKOLA_IN_USE: this location already has a site' using errcode = 'P0001';
  end if;
  insert into public.devices (kind, location_id, name, capabilities, created_by)
  values ('site_server', v_location, 'Site server ' || v_code, '{}', v_staff)
  returning * into v_device;
  insert into public.sites (location_id, code, status, device_id)
  values (v_location, v_code, 'provisioning', v_device.id)
  returning * into v_site;
  perform sync.seed_site(v_site.id);
  perform private.audit('site.created', 'site', v_site.id, null,
                        jsonb_build_object('code', v_code, 'device_id', v_device.id), null, v_location);
  return jsonb_build_object('site_id', v_site.id, 'device_id', v_device.id)
         || private.issue_pairing_code(v_device.id);
end;
$function$;

CREATE OR REPLACE FUNCTION api.settle_refund(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_staff uuid;
  v_method text := private.jtext(p, 'method', 20);
  v_old public.refunds;
  v_pay public.payments;
  v_location uuid;
  v public.refunds;
begin
  perform private.assert_keys(p, array['id', 'method'], 'a refund');
  v_staff := private.require_refund_step_up();
  -- The payment first, as every other refund path locks it, then the refund.
  select pm.* into v_pay from public.payments pm
  where pm.id = (select r.payment_id from public.refunds r where r.id = private.juuid(p, 'id')) for update;
  select * into v_old from public.refunds where id = private.juuid(p, 'id') for update;
  if v_old.id is null then
    raise exception 'MAKOLA_NOT_FOUND: there is no such refund' using errcode = 'P0001';
  end if;
  if v_old.provider <> 'stripe' or v_old.status <> 'failed' then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: only a refund Stripe refused is given back another way'
      using errcode = 'P0001';
  end if;
  -- D-6 (owner, 2026-12-26): no counter payout while the card payment has an open chargeback;
  -- the bank already returns that money. Closed as the order page counts it (0044, 0130).
  if exists (select 1 from public.payment_disputes d
             where d.payment_id = v_pay.id and d.status not in ('won', 'lost', 'warning_closed', 'prevented')) then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this payment has an open chargeback; wait for it to close'
      using errcode = 'P0001';
  end if;
  if v_method is null or v_method not in ('cash', 'direct_pay', 'check') then
    raise exception 'MAKOLA_INVALID_INPUT: method: choose cash, direct pay or a check' using errcode = 'P0001';
  end if;
  -- The refused refund is replaced, not added (refund_committed already counts it): the
  -- refunds must still fit the payment, and so must what has been paid out plus this one.
  if private.refund_committed(v_pay.id) > v_pay.amount_cents
     or (select coalesce(sum(r.amount_cents), 0) from public.refunds r
         where r.payment_id = v_pay.id and r.status = 'succeeded') + v_old.amount_cents > v_pay.amount_cents then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this payment is already given back' using errcode = 'P0001';
  end if;
  select o.location_id into v_location from public.orders o where o.id = v_old.order_id for update;

  update public.refunds set status = 'canceled',
    failure_message = left(coalesce(failure_message, 'Refused by Stripe') || ' · given back at the counter', 300)
  where id = v_old.id;
  insert into public.refunds (payment_id, order_id, kind, status, amount_cents, currency, reason, provider, method,
                              requested_by_staff_id, fulfillment_group_id, order_item_removal_id, replaces_refund_id,
                              sent_at, settled_at)
  values (v_old.payment_id, v_old.order_id, v_old.kind, 'succeeded', v_old.amount_cents, v_old.currency,
          v_old.reason, 'counter', v_method::public.payment_method, v_staff, v_old.fulfillment_group_id,
          v_old.order_item_removal_id, v_old.id, now(), now())
  returning * into v;
  perform private.after_counter_refund(v, 'finance.refund_settled', v_location);
  return private.refund_row(v.id);
end;
$function$;

CREATE OR REPLACE FUNCTION private.resolve_cart(p jsonb, p_ctx jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  v_delivery_fee bigint;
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
  v_group_snap boolean;  -- ADR-109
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
      -- The fee by straight-line distance (ADR-070); outside the last tier, no delivery.
      select (private.delivery_quote(v_dl.id, a.latitude, a.longitude) ->> 'fee_cents')::bigint
      into v_delivery_fee
      from public.customer_addresses a where a.id = v_address_id;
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
      -- MAK-009 (ADR-142): online, only a time api.pickup_times offers: on its quarter-hour grid,
      -- and no sooner than the longest prep time (less one slot, for the time spent on the page).
      -- The till keeps its freedom: staff schedule phone and catering orders.
      if v_online and (extract(epoch from v_scheduled) % 900 <> 0
                       or v_scheduled < now() + make_interval(mins => v_dl.prep_minutes_max) - interval '15 minutes') then
        raise exception 'MAKOLA_OUTLET_CLOSED: that pickup time is no longer offered' using errcode = 'P0001';
      end if;
      -- D-8 (owner, 2026-12-26): online, no further ahead than the checkout offers, which asks
      -- api.pickup_times for 3 days. The till keeps the 14 days above.
      if v_online and v_scheduled > now() + interval '3 days' then
        raise exception 'MAKOLA_OUTLET_CLOSED: that pickup time is no longer offered' using errcode = 'P0001';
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
        elsif v_confirm and (private.has_permission('pos.order.override_cutoff', v_dl.id)
                             or coalesce(p_ctx -> 'approved_overrides', '[]'::jsonb)
                                @> jsonb_build_array(jsonb_build_object('division_location_id', v_dl.id))) then
          v_overrides := v_overrides || to_jsonb(v_dl.id);
        else
          raise exception 'MAKOLA_OUTLET_CLOSED: the outlet is past its cutoff; a manager can approve an override'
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
      'delivery_fee_cents', case when v_method = 'delivery' then v_delivery_fee else v_dl.delivery_fee_cents end,
      'ebt_snap', not v_online and v_dl.ebt_snap_enabled,  -- ADR-109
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

    select (g ->> 'index')::integer, (g ->> 'division_location_id')::uuid, (g ->> 'ebt_snap')::boolean
    into v_group_index, v_group_dl, v_group_snap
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
    if not private.offering_available(v_offering.id, v_group_dl, v_variant.id) then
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
      -- Never prepared food, whatever its mark (ADR-109).
      'snap_eligible', v_group_snap and v_offering.snap_eligible and not coalesce(v_kos.requires_preparation, false),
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
$function$;

CREATE OR REPLACE FUNCTION api.staff_customers(p_query text DEFAULT NULL::text, p_blocked_only boolean DEFAULT false, p_offset integer DEFAULT 0, p_kind text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_outlets uuid[];
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
  v_like text;
  v_digits text;
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_rows jsonb;
  v_total integer;
  v_manager boolean;
begin
  perform private.require_customer_viewer();
  v_outlets := private.my_outlets('orders.view');
  if v_query is not null and char_length(v_query) > 80 then
    raise exception 'MAKOLA_INVALID_INPUT: the search is too long' using errcode = 'P0001';
  end if;
  if p_kind is not null and p_kind not in ('account', 'guest', 'till', 'partner') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown customer type' using errcode = 'P0001';
  end if;
  -- D-9, I-2 (owner, 2026-12-26): below manager (customers.manage), a search only: nothing
  -- under 3 typed characters, and no paging, so the whole list cannot be paged through.
  v_manager := cardinality(private.my_outlets('customers.manage')) > 0;
  if not v_manager then
    -- Counted as searched: the like wildcards are taken out below.
    if v_query is null
       or char_length(replace(replace(replace(v_query, chr(92), ''), '%', ''), '_', '')) < 3 then
      return jsonb_build_object('customers', '[]'::jsonb, 'total', 0, 'more', false, 'can_manage', false,
                                'search_only', true, 'narrow', false);
    end if;
    v_offset := 0;
  end if;
  v_like := '%' || replace(replace(replace(coalesce(v_query, ''), '\', ''), '%', ''), '_', '') || '%';
  v_digits := regexp_replace(coalesce(v_query, ''), '[^0-9]', '', 'g');

  with matches as materialized (
    select c.id, c.full_name, c.email, c.phone_e164, c.auth_user_id, c.created_via, c.created_at, c.blocked_at
    from public.customers c
    where c.merged_into_id is null
      and (not coalesce(p_blocked_only, false) or c.blocked_at is not null)
      -- The type as Admin shows it (customerKind): an account first, else how the record began.
      and (p_kind is null
           or (p_kind = 'account' and c.auth_user_id is not null)
           or (p_kind = 'till' and c.auth_user_id is null and c.created_via = 'pos')
           or (p_kind = 'partner' and c.auth_user_id is null and c.created_via = 'integration')
           or (p_kind = 'guest' and c.auth_user_id is null
               and c.created_via not in ('pos', 'integration')))
      and (v_query is null
           or c.full_name ilike v_like
           or c.email::text ilike v_like
           or (char_length(v_digits) >= 3 and c.phone_e164 like '%' || v_digits || '%'))
  ), page as (
    select c.*, s.orders, s.last_order_at
    from matches c
    left join lateral (
      select count(distinct o.id)::integer as orders, max(o.placed_at) as last_order_at
      from public.orders o
      join public.customers m on m.id = o.customer_id
      where (m.id = c.id or m.merged_into_id = c.id)
        and exists (select 1 from public.fulfillment_groups g
                    where g.order_id = o.id and g.division_location_id = any (v_outlets))
    ) s on true
    order by s.last_order_at desc nulls last, c.created_at desc, c.id
    offset v_offset
    limit 50
  )
  select (select count(*) from matches)::integer,
         coalesce(jsonb_agg(jsonb_build_object(
             'id', r.id, 'name', r.full_name, 'email', r.email, 'phone', r.phone_e164,
             'has_account', r.auth_user_id is not null, 'created_via', r.created_via,
             'created_at', r.created_at, 'blocked', r.blocked_at is not null,
             'orders', coalesce(r.orders, 0), 'last_order_at', r.last_order_at)
           order by r.last_order_at desc nulls last, r.created_at desc, r.id), '[]')
  into v_total, v_rows
  from page r;

  return jsonb_build_object(
    'customers', v_rows,
    'total', case when v_manager then v_total else least(v_total, 50) end,
    'more', v_manager and v_total > v_offset + 50,
    'can_manage', v_manager,
    -- Below manager: only the first 50 matches, and whether more match (type more to narrow).
    'search_only', not v_manager,
    'narrow', not v_manager and v_total > 50
  );
end;
$function$;
