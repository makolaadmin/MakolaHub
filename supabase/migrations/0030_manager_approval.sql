-- 0030: Manager approval on the cashier's till (M2.8, ADR-062; FR-ID-08, SECURITY §12.6; closes R-47).
--
-- A cashier without pos.order.void_unpaid or pos.order.override_cutoff asks a manager
-- who is at the till. The manager types their username and password into the
-- cashier's screen; api.create_approval (0010) checks them without signing the
-- manager in and stores a single-use approval for 2 minutes, bound to the action,
-- the target, the outlet and the cashier's session.
--
--   * Void: api.pos_void_unpaid gains p_approval_id. The approval is for the order
--     (target 'order') at one of its outlets; the approver must hold the permission
--     at every outlet the cashier lacks it for.
--   * Cutoff override: place_order and quote_cart take cutoff_approvals, a map of
--     outlet id → approval id, bound to the order's idempotency key (target
--     'order_request'). quote_cart only checks them; place_order uses them, after
--     its idempotency check, so a retried request never needs a second approval.
--     The order event cutoff_overridden notes who approved.
--
-- Approvals with an authenticator code (for permissions that require MFA) are not
-- built: no such action is on the till yet (create_approval still answers
-- MAKOLA_MFA_REQUIRED for them).
--
-- order_options, resolve_cart, quote_cart and place_order are restated from 0009
-- (0021 made quote_cart volatile) with only the edits above.

-- The cutoff approvals of a request: checked (p_consume false) or used (true).
-- Returns [{division_location_id, approver}].
create function private.cutoff_approvals(p jsonb, p_key uuid, p_consume boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_map jsonb := p -> 'cutoff_approvals';
  v_entry record;
  v_dl uuid;
  v_id uuid;
  v_approver uuid;
  v_out jsonb := '[]'::jsonb;
begin
  if v_map is null or jsonb_typeof(v_map) = 'null' then
    return v_out;
  end if;
  if jsonb_typeof(v_map) <> 'object' or (select count(*) from jsonb_object_keys(v_map)) > 10 then
    raise exception 'MAKOLA_INVALID_INPUT: cutoff_approvals must map outlets to approvals' using errcode = 'P0001';
  end if;
  if p_key is null then
    raise exception 'MAKOLA_INVALID_INPUT: an approval needs the order''s idempotency_key' using errcode = 'P0001';
  end if;
  for v_entry in select key, value from jsonb_each(v_map) loop
    begin
      v_dl := v_entry.key::uuid;
      v_id := (v_entry.value #>> '{}')::uuid;
    exception when invalid_text_representation then
      raise exception 'MAKOLA_INVALID_INPUT: cutoff_approvals must map outlets to approvals' using errcode = 'P0001';
    end;
    if p_consume then
      v_approver := private.consume_approval(v_id, 'pos.order.override_cutoff', 'order_request', p_key, v_dl);
    else
      select a.approver_staff_id into v_approver
      from public.approvals a
      where a.id = v_id and a.used_at is null and a.expires_at > now()
        and a.action_key = 'pos.order.override_cutoff' and a.target_type = 'order_request'
        and a.target_id = p_key and a.division_location_id = v_dl
        and a.requested_by_session = private.jwt_session_id();
      if v_approver is null then
        raise exception 'MAKOLA_APPROVAL_INVALID: approval unknown, used, expired or for another action'
          using errcode = 'P0001';
      end if;
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('division_location_id', v_dl, 'approver', v_approver));
  end loop;
  return v_out;
end;
$$;

create or replace function private.order_options(p jsonb)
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
    'related_order_id', 'confirm_after_cutoff', 'expected_total_cents', 'idempotency_key', 'customer_note',
    'cutoff_approvals'], 'an order');
  if private.jtext(p, 'coupon_code', 40) is not null then
    raise exception 'MAKOLA_INVALID_INPUT: coupons are not available yet' using errcode = 'P0001';
  end if;
  if v_tip not between 0 and 5000 then
    raise exception 'MAKOLA_INVALID_INPUT: tip_bps must be between 0 and 5000' using errcode = 'P0001';
  end if;
  return jsonb_build_object('tip_bps', v_tip);
end;
$$;

create or replace function private.resolve_cart(p jsonb, p_ctx jsonb)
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

create or replace function api.quote_cart(p jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_options jsonb := private.order_options(p);
  v_ctx jsonb := private.order_context(p);
  v_priced jsonb;
begin
  -- Approvals are checked, not used: the order uses them (ADR-062).
  v_ctx := v_ctx || jsonb_build_object('approved_overrides',
                                      private.cutoff_approvals(p, private.juuid(p, 'idempotency_key'), false));
  v_priced := private.price_cart(private.resolve_cart(p, v_ctx), 0, (v_options ->> 'tip_bps')::integer);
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

create or replace function api.place_order(p jsonb)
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

  -- Manager approvals for cutoff overrides are used here, once (ADR-062); a failed
  -- order rolls their use back, and a retried key returned above never reaches here.
  v_ctx := v_ctx || jsonb_build_object('approved_overrides', private.cutoff_approvals(p, v_key, true));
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
      insert into public.order_events (order_id, fulfillment_group_id, event_type, actor_kind, actor_id, device_id,
                                       note)
      values (v_order_id, v_group_id, 'cutoff_overridden', v_actor.actor_kind, v_actor.actor_id, v_actor.device_id,
              (select 'Approved by ' || sm.display_name
               from jsonb_array_elements(v_ctx -> 'approved_overrides') a
               join public.staff_members sm on sm.id = (a ->> 'approver')::uuid
               where a ->> 'division_location_id' = v_group ->> 'division_location_id'));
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

-- The void, restated from 0020 with the approval (ADR-062).
drop function api.pos_void_unpaid(uuid, text);

create function api.pos_void_unpaid(p_order_id uuid, p_reason text, p_approval_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_group public.fulfillment_groups;
  v_actor record;
  v_mov record;
  v_missing uuid[];
  v_approval_outlet uuid;
  v_approver uuid;
  v_approver_name text;
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null or v_order.channel not in ('pos', 'phone') then
    raise exception 'MAKOLA_FORBIDDEN: only POS and phone orders are voided here' using errcode = 'P0001';
  end if;
  -- The outlets where the cashier cannot void alone: a manager approves those (ADR-062).
  select array_agg(distinct g.division_location_id) into v_missing
  from public.fulfillment_groups g
  where g.order_id = p_order_id and not private.has_permission('pos.order.void_unpaid', g.division_location_id);
  perform private.pos_terminal(v_order.location_id);
  perform private.require_pos_unlocked();
  if v_reason is null or char_length(v_reason) > 300 then
    raise exception 'MAKOLA_INVALID_INPUT: give a reason of up to 300 characters' using errcode = 'P0001';
  end if;
  if v_order.status = 'cancelled' or v_order.payment_status = 'voided' then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: the order is already cancelled' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.payments where order_id = p_order_id and status = 'succeeded') then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: the order has a payment; it cannot be voided'
      using errcode = 'P0001';
  end if;

  if v_missing is not null then
    if p_approval_id is null then
      raise exception 'MAKOLA_APPROVAL_REQUIRED: voiding this order needs a manager''s approval' using errcode = 'P0001';
    end if;
    select a.division_location_id into v_approval_outlet from public.approvals a
    where a.id = p_approval_id
      and a.division_location_id in (select division_location_id from public.fulfillment_groups where order_id = p_order_id);
    v_approver := private.consume_approval(p_approval_id, 'pos.order.void_unpaid', 'order', p_order_id,
                                           coalesce(v_approval_outlet, '00000000-0000-0000-0000-000000000000'::uuid));
    if exists (select 1 from unnest(v_missing) m(dl)
               where not exists (select 1 from private.staff_member_grants(v_approver) g
                                 where g.permission_key = 'pos.order.void_unpaid' and g.division_location_id = m.dl)) then
      raise exception 'MAKOLA_FORBIDDEN: the approver cannot void every part of this order' using errcode = 'P0001';
    end if;
    select display_name into v_approver_name from public.staff_members where id = v_approver;
  end if;

  select * into v_actor from private.event_actor();
  for v_group in
    select * from public.fulfillment_groups
    where order_id = p_order_id and status not in ('cancelled', 'completed') order by label for update
  loop
    update public.fulfillment_groups set
      status = 'cancelled', hold_reason = null, version = version + 1,
      cancelled_at = now(), cancel_reason = 'Voided: ' || v_reason
    where id = v_group.id;
    insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                     actor_id, device_id, note)
    values (p_order_id, v_group.id, 'status_changed', v_group.status::text, 'cancelled', v_actor.actor_kind,
            v_actor.actor_id, v_actor.device_id, 'Voided: ' || v_reason);
    for v_mov in
      select m.inventory_location_id, m.variant_id, m.quantity, m.order_item_id
      from public.inventory_movements m
      join public.order_items i on i.id = m.order_item_id
      where i.fulfillment_group_id = v_group.id and m.reason = 'sale'
      order by m.inventory_location_id, m.variant_id, m.order_item_id
    loop
      perform private.apply_movement(v_mov.inventory_location_id, v_mov.variant_id, -v_mov.quantity, 'return',
                                     true, v_mov.order_item_id, 'voided');
    end loop;
    perform private.route_print_jobs('on_cancel', p_order_id, v_group.id);
  end loop;

  update public.payments set status = 'cancelled', updated_at = now()
  where order_id = p_order_id and status = 'pending';
  update public.orders set payment_status = 'voided' where id = p_order_id;
  insert into public.order_events (order_id, event_type, to_status, actor_kind, actor_id, device_id, note)
  values (p_order_id, 'voided', 'voided', v_actor.actor_kind, v_actor.actor_id, v_actor.device_id,
          v_reason || coalesce(' (approved by ' || v_approver_name || ')', ''));
  perform private.refresh_order_status(p_order_id);
  perform private.audit('order.voided', 'order', p_order_id, jsonb_build_object('payment_status', v_order.payment_status),
                        jsonb_build_object('payment_status', 'voided', 'reason', v_reason, 'approved_by', v_approver),
                        null, v_order.location_id);
  for v_group in select * from public.fulfillment_groups where order_id = p_order_id loop
    perform private.signal_group(v_group.id);
  end loop;
  return private.pos_order_json(p_order_id);
end;
$$;

revoke all on function api.pos_void_unpaid(uuid, text, uuid) from public, anon;
grant execute on function api.pos_void_unpaid(uuid, text, uuid) to authenticated;
revoke all on function private.cutoff_approvals(jsonb, uuid, boolean) from public, anon, authenticated;
