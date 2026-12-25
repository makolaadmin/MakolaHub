-- 0101: The till's tender window (ADR-109). A sale is paid with one or more tenders: cash, card,
-- check, direct transfer and, at an outlet that turned it on, EBT SNAP. All of them are saved in
-- one transaction and together they are exactly what is owed, so no sale is ever left half paid.
--
-- EBT SNAP (off until an outlet turns it on): it pays only for Store items marked eligible, never
-- for prepared food, and no sales tax is due on what it pays for. The amount is part of the order
-- (`snap_cents` in api.place_order), because it changes the order's tax; place_order records the
-- SNAP payment with it, so an order can never have the tax relief without the payment.

-- ── Tables ──────────────────────────────────────────────────────────────────
alter table public.division_locations add column ebt_snap_enabled boolean not null default false;
comment on column public.division_locations.ebt_snap_enabled is
  'Store only: the till takes EBT SNAP (ADR-109). Needs the shop''s own SNAP authorisation.';

alter table public.division_offerings add column snap_eligible boolean not null default false;
comment on column public.division_offerings.snap_eligible is
  'EBT SNAP may pay for it (ADR-109). Store items only.';

alter table public.order_items add column snap_cents bigint not null default 0,
  add constraint order_items_snap_cents_check check (snap_cents between 0 and taxable_cents);
comment on column public.order_items.snap_cents is
  'What EBT SNAP paid of this line; its tax is worked out on the rest (ADR-109).';

alter table public.payments add column reference text;
comment on column public.payments.reference is
  'A check''s number, or how a direct payment came (ADR-109). Never a card number.';
alter table public.payments
  add constraint payments_reference_check
    check (reference is null or (method in ('check', 'direct_pay') and char_length(reference) between 1 and 40)),
  drop constraint payments_check1,
  add constraint payments_check1
    check (method not in ('cash', 'card_present', 'check', 'direct_pay', 'ebt_snap') or collected_by_staff_id is not null);

-- ── Prices: SNAP and its tax ────────────────────────────────────────────────
-- As in 0053, with what EBT SNAP pays.
CREATE OR REPLACE FUNCTION private.order_options(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_tip integer := coalesce(private.jint(p, 'tip_bps'), 0);
  v_snap bigint := coalesce(private.jint(p, 'snap_cents'), 0);  -- ADR-109
  v_payment text := coalesce(private.jtext(p, 'payment', 20), 'pay_at_pickup');  -- ADR-074
begin
  perform private.assert_keys(p, array[
    'channel', 'origin_app', 'location_id', 'customer', 'groups', 'lines', 'coupon_code', 'tip_bps',
    'related_order_id', 'confirm_after_cutoff', 'expected_total_cents', 'idempotency_key', 'customer_note',
    'cutoff_approvals', 'payment', 'use_reward', 'snap_cents'], 'an order');
  if v_payment not in ('pay_at_pickup', 'card') then  -- ADR-074
    raise exception 'MAKOLA_INVALID_INPUT: payment is pay_at_pickup or card' using errcode = 'P0001';
  end if;
  if v_tip not between 0 and 5000 then
    raise exception 'MAKOLA_INVALID_INPUT: tip_bps must be between 0 and 5000' using errcode = 'P0001';
  end if;
  if v_snap < 0 or (v_snap > 0 and private.jtext(p, 'channel', 20) is distinct from 'pos') then
    raise exception 'MAKOLA_INVALID_INPUT: EBT SNAP is taken at the till only' using errcode = 'P0001';
  end if;
  return jsonb_build_object('tip_bps', v_tip, 'payment', v_payment, 'snap_cents', v_snap);
end;
$function$;

-- As in 0046, with which lines EBT SNAP may pay for.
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

-- As in 0053, with what EBT SNAP pays: taxed items first (the customer pays the least tax), then
-- the rest; the tax of each line is on what SNAP does not pay.
drop function private.price_cart(jsonb, bigint, integer);
CREATE OR REPLACE FUNCTION private.price_cart(p_cart jsonb, p_order_discount_cents bigint DEFAULT 0, p_tip_bps integer DEFAULT 0, p_snap_cents bigint DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_lines jsonb := p_cart -> 'lines';
  v_groups jsonb := p_cart -> 'groups';
  v_n integer := jsonb_array_length(p_cart -> 'lines');
  v_sub bigint[];
  v_ldisc bigint[];
  v_weight bigint[];
  v_alloc bigint[];
  v_net bigint[];
  v_can bigint[];   -- what EBT SNAP may pay of each line (ADR-109)
  v_snap bigint[];  -- what it pays
  v_left bigint := coalesce(p_snap_cents, 0);
  v_take bigint;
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
                         * (l ->> 'quantity')::numeric)::bigint order by o),
         array_agg(coalesce((l ->> 'line_discount_cents')::bigint, 0) order by o),
         array_agg(case when coalesce((l ->> 'discount_eligible')::boolean, true) then 1 else 0 end order by o)
  into v_sub, v_ldisc, v_weight
  from jsonb_array_elements(v_lines) with ordinality e(l, o);

  for i in 1 .. v_n loop
    if v_ldisc[i] < 0 or v_ldisc[i] > v_sub[i] then
      raise exception 'MAKOLA_INVALID_INPUT: a line discount is out of range' using errcode = 'P0001';
    end if;
    v_weight[i] := v_weight[i] * (v_sub[i] - v_ldisc[i]);
  end loop;

  select least(p_order_discount_cents, coalesce(sum(w), 0)) into v_discount from unnest(v_weight) w;
  v_alloc := private.allocate(v_discount, v_weight);
  v_tax := array_fill(0::bigint, array[v_n]);
  v_snap := array_fill(0::bigint, array[v_n]);
  v_net := array(select v_sub[x] - v_ldisc[x] - v_alloc[x] from generate_series(1, v_n) x order by x);
  select array_agg(case when coalesce((l ->> 'snap_eligible')::boolean, false) then v_net[o] else 0 end order by o)
  into v_can
  from jsonb_array_elements(v_lines) with ordinality e(l, o);
  if v_left < 0 or v_left > (select sum(c) from unnest(v_can) c) then
    raise exception 'MAKOLA_INVALID_INPUT: EBT SNAP can pay at most % cents of this sale',
      (select sum(c) from unnest(v_can) c) using errcode = 'P0001';
  end if;
  -- The most taxed items first, so the tax it takes off is the most it can be.
  for v_key in
    select distinct (l ->> 'tax_rate_bps')::integer bps from jsonb_array_elements(v_lines) l order by 1 desc
  loop
    exit when v_left = 0;
    v_part := array(select case when (l ->> 'tax_rate_bps')::integer = v_key.bps then v_can[o] else 0 end
                    from jsonb_array_elements(v_lines) with ordinality e(l, o) order by o);
    v_take := least(v_left, (select sum(w) from unnest(v_part) w));
    v_part := private.allocate(v_take, v_part);
    v_left := v_left - v_take;
    for i in 1 .. v_n loop
      v_snap[i] := v_snap[i] + v_part[i];
    end loop;
  end loop;

  for v_key in
    select distinct (l ->> 'group_index')::integer gi, l ->> 'tax_category_code' code, (l ->> 'tax_rate_bps')::integer bps
    from jsonb_array_elements(v_lines) l
  loop
    select array_agg(o::integer order by o) into v_idx
    from jsonb_array_elements(v_lines) with ordinality e(l, o)
    where (l ->> 'group_index')::integer = v_key.gi and l ->> 'tax_category_code' = v_key.code
      and (l ->> 'tax_rate_bps')::integer = v_key.bps;
    v_part := private.allocate(
      round((select sum(v_net[x] - v_snap[x]) from unnest(v_idx) x)::numeric * v_key.bps / 10000)::bigint,
      array(select v_net[x] - v_snap[x] from unnest(v_idx) x order by x));
    for i in 1 .. cardinality(v_idx) loop
      v_tax[v_idx[i]] := v_part[i];
    end loop;
  end loop;

  for i in 1 .. v_n loop
    v_out_lines := v_out_lines || jsonb_build_array(v_lines -> (i - 1) || jsonb_build_object(
      'line_subtotal_cents', v_sub[i],
      'line_discount_cents', v_ldisc[i],
      'order_discount_alloc_cents', v_alloc[i],
      'taxable_cents', v_net[i],
      'snap_cents', v_snap[i],
      'tax_cents', v_tax[i],
      'line_total_cents', v_net[i] + v_tax[i]));
  end loop;

  for v_group in select value from jsonb_array_elements(v_groups) loop
    v_gi := (v_group ->> 'index')::integer;
    select coalesce(sum((l ->> 'line_subtotal_cents')::bigint), 0),
           coalesce(sum((l ->> 'line_discount_cents')::bigint + (l ->> 'order_discount_alloc_cents')::bigint), 0),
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
    'snap_cents', coalesce(p_snap_cents, 0),
    'snap_eligible_cents', (select coalesce(sum(c), 0) from unnest(v_can) c),
    'subtotal_cents', (select coalesce(sum((g ->> 'subtotal_cents')::bigint), 0) from jsonb_array_elements(v_out_groups) g),
    'discount_cents', (select coalesce(sum((g ->> 'discount_cents')::bigint), 0) from jsonb_array_elements(v_out_groups) g),
    'tax_cents', (select coalesce(sum((g ->> 'tax_cents')::bigint), 0) from jsonb_array_elements(v_out_groups) g),
    'fee_cents', (select coalesce(sum((g ->> 'fee_cents')::bigint), 0) from jsonb_array_elements(v_out_groups) g),
    'tip_cents', (select coalesce(sum((g ->> 'tip_cents')::bigint), 0) from jsonb_array_elements(v_out_groups) g),
    'total_cents', (select coalesce(sum((g ->> 'total_cents')::bigint), 0) from jsonb_array_elements(v_out_groups) g)
  );
end;
$function$;
revoke all on function private.price_cart(jsonb, bigint, integer, bigint) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION api.quote_cart(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_options jsonb := private.order_options(p);
  v_ctx jsonb := private.order_context(p);
  v_cart jsonb;
  v_priced jsonb;
begin
  -- Approvals are checked, not used: the order uses them (ADR-062).
  v_ctx := v_ctx || jsonb_build_object('approved_overrides',
                                      private.cutoff_approvals(p, private.juuid(p, 'idempotency_key'), false));
  v_cart := private.apply_savings(private.resolve_cart(p, v_ctx), v_ctx, p, false);
  v_priced := private.price_cart(v_cart, coalesce((v_cart #>> '{saving,amount_cents}')::bigint, 0),
                                 (v_options ->> 'tip_bps')::integer, (v_options ->> 'snap_cents')::bigint);
  return jsonb_build_object(
    'currency', 'USD',
    'location_id', v_ctx -> 'location_id',
    'subtotal_cents', v_priced -> 'subtotal_cents',
    'discount_cents', v_priced -> 'discount_cents',
    'tax_cents', v_priced -> 'tax_cents',
    'fee_cents', v_priced -> 'fee_cents',
    'tip_cents', v_priced -> 'tip_cents',
    'total_cents', v_priced -> 'total_cents',
    'snap_cents', v_priced -> 'snap_cents',  -- ADR-109: in the total, with its tax taken off
    'snap_eligible_cents', v_priced -> 'snap_eligible_cents',
    'savings', private.savings_summary(v_cart, v_priced),
    'groups', (select jsonb_agg(jsonb_build_object(
        'division_id', g -> 'division_id', 'method', g -> 'method', 'scheduled_for', g -> 'scheduled_for',
        'subtotal_cents', g -> 'subtotal_cents', 'discount_cents', g -> 'discount_cents', 'tax_cents', g -> 'tax_cents',
        'fee_cents', g -> 'fee_cents', 'tip_cents', g -> 'tip_cents', 'total_cents', g -> 'total_cents'))
      from jsonb_array_elements(v_priced -> 'groups') g),
    'lines', (select jsonb_agg(jsonb_build_object(
        'offering_id', l -> 'offering_id', 'variant_id', l -> 'variant_id', 'name', l -> 'product_name',
        'variant_name', l -> 'variant_name', 'quantity', l -> 'quantity', 'unit_price_cents', l -> 'unit_price_cents',
        'compare_at_cents', l -> 'compare_at_cents', 'modifiers_unit_cents', l -> 'modifiers_unit_cents',
        'line_subtotal_cents', l -> 'line_subtotal_cents', 'line_discount_cents', l -> 'line_discount_cents',
        'offer_label', l #> '{offer,label}', 'tax_cents', l -> 'tax_cents',
        'line_total_cents', l -> 'line_total_cents') order by (l ->> 'index')::integer)
      from jsonb_array_elements(v_priced -> 'lines') l)
  );
end;
$function$;

-- ── Taking the money ────────────────────────────────────────────────────────
-- Who may take payment for this order now, on this till. Locks and returns the order.
create function private.require_counter_payment(p_order_id uuid) returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_outlets uuid[];
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  select array_agg(division_location_id) into v_outlets from public.fulfillment_groups where order_id = p_order_id;
  if v_order.id is null or not coalesce(
       v_outlets <@ private.my_outlets('orders.fulfill') or v_outlets <@ private.my_outlets('pos.payment.record'), false)
  then
    raise exception 'MAKOLA_FORBIDDEN: you cannot take payment for this order' using errcode = 'P0001';
  end if;
  -- Counter staff take payment on a registered terminal; fulfilment staff may also
  -- take it in Admin (M2.5). A terminal in the request is recorded either way.
  perform private.pos_terminal(v_order.location_id, not v_outlets <@ private.my_outlets('orders.fulfill'));
  perform private.require_pos_unlocked();
  if v_order.status = 'cancelled' or v_order.payment_status = 'voided' then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: the order is cancelled' using errcode = 'P0001';
  end if;
  if v_order.pay_online and v_order.paid_online_at is null then  -- ADR-074
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this order is waiting for its online payment' using errcode = 'P0001';
  end if;
  return v_order;
end;
$$;
revoke all on function private.require_counter_payment(uuid) from public, anon, authenticated;

-- One tender: the payment, its line in the order's history and in the audit log.
create function private.insert_tender(p_order public.orders, p_method public.payment_method, p_amount_cents bigint,
                                      p_received_cents bigint, p_reference text) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_actor record;
  v_status public.order_payment_status;
begin
  insert into public.payments (order_id, method, status, amount_cents, collected_by_staff_id, received_cents,
                               change_cents, reference, succeeded_at)
  values (p_order.id, p_method, 'succeeded', p_amount_cents, private.my_staff_id(), p_received_cents,
          p_received_cents - p_amount_cents, p_reference, now())
  returning id into v_id;
  v_status := private.refresh_payment_status(p_order.id);
  select * into v_actor from private.event_actor();
  insert into public.order_events (order_id, event_type, to_status, actor_kind, actor_id, device_id, note)
  values (p_order.id, 'payment_recorded', v_status::text, v_actor.actor_kind, v_actor.actor_id, v_actor.device_id,
          p_method::text);
  perform private.audit('payment.record', 'payment', v_id, null,
                        jsonb_strip_nulls(jsonb_build_object('order_id', p_order.id, 'method', p_method,
                                                             'amount_cents', p_amount_cents, 'reference', p_reference)),
                        null, p_order.location_id);
  return v_id;
end;
$$;
revoke all on function private.insert_tender(public.orders, public.payment_method, bigint, bigint, text)
  from public, anon, authenticated;

-- The list as sent: [{method, amount_cents, received_cents?, reference?}]. Cash says what was
-- received, and only one of them gives change. It is empty when a code or points cover the sale.
create function private.check_tenders(p_tenders jsonb) returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  t jsonb;
  v_method text;
  v_amount bigint;
  v_received bigint;
  v_change integer := 0;
begin
  if jsonb_typeof(p_tenders) is distinct from 'array' or jsonb_array_length(p_tenders) > 10 then
    raise exception 'MAKOLA_INVALID_INPUT: a payment has at most 10 tenders' using errcode = 'P0001';
  end if;
  for t in select value from jsonb_array_elements(p_tenders) loop
    perform private.assert_keys(t, array['method', 'amount_cents', 'received_cents', 'reference'], 'a tender');
    v_method := private.jtext(t, 'method', 20);
    v_amount := private.jint(t, 'amount_cents');
    v_received := private.jint(t, 'received_cents');
    if v_method is null or v_method not in ('cash', 'card_present', 'check', 'direct_pay', 'ebt_snap') then
      raise exception 'MAKOLA_INVALID_INPUT: that is not a payment taken at the counter' using errcode = 'P0001';
    end if;
    if v_amount is null or v_amount <= 0 then
      raise exception 'MAKOLA_INVALID_INPUT: every tender needs an amount' using errcode = 'P0001';
    end if;
    if v_method = 'cash' and (v_received is null or v_received < v_amount) then
      raise exception 'MAKOLA_INVALID_INPUT: cash received must cover the amount' using errcode = 'P0001';
    end if;
    if v_method <> 'cash' and v_received is not null then
      raise exception 'MAKOLA_INVALID_INPUT: only cash has an amount received' using errcode = 'P0001';
    end if;
    if v_received > v_amount then
      v_change := v_change + 1;
    end if;
    if private.jtext(t, 'reference', 40) is not null and v_method not in ('check', 'direct_pay') then
      raise exception 'MAKOLA_INVALID_INPUT: only a check or a direct payment has a reference' using errcode = 'P0001';
    end if;
  end loop;
  if v_change > 1 then
    raise exception 'MAKOLA_INVALID_INPUT: change is given once' using errcode = 'P0001';
  end if;
  if (select count(*) from jsonb_array_elements(p_tenders) e where e ->> 'method' = 'ebt_snap') > 1 then
    raise exception 'MAKOLA_INVALID_INPUT: EBT SNAP pays once in a sale' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function private.check_tenders(jsonb) from public, anon, authenticated;

-- Pays what is owed on an order with the tenders given, all or nothing. EBT SNAP is not here: it
-- changes the order's tax, so it is part of a new sale (api.sell_at_counter).
create function private.record_tenders(p_order_id uuid, p_tenders jsonb) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders := private.require_counter_payment(p_order_id);
  v_due bigint;
  t jsonb;
  v_ids uuid[] := '{}';
  v_group uuid;
begin
  if exists (select 1 from jsonb_array_elements(p_tenders) e where e ->> 'method' = 'ebt_snap') then
    raise exception 'MAKOLA_INVALID_INPUT: EBT SNAP pays for a new sale, not for an earlier order' using errcode = 'P0001';
  end if;
  -- What is owed now: cancelled parts and items taken out are not paid for (ADR-090).
  v_due := private.order_due_cents(p_order_id);
  if v_due <= 0 then
    raise exception 'MAKOLA_INVALID_INPUT: the order is already paid' using errcode = 'P0001';
  end if;
  if (select sum((e ->> 'amount_cents')::bigint) from jsonb_array_elements(p_tenders) e) is distinct from v_due then
    raise exception 'MAKOLA_INVALID_INPUT: the payment must be the full % cents', v_due using errcode = 'P0001';
  end if;

  update public.payments set status = 'cancelled'
  where order_id = p_order_id and method = 'pay_at_pickup' and status = 'pending';
  for t in select value from jsonb_array_elements(p_tenders) loop
    v_ids := v_ids || private.insert_tender(v_order, (t ->> 'method')::public.payment_method,
                                            (t ->> 'amount_cents')::bigint, (t ->> 'received_cents')::bigint,
                                            private.jtext(t, 'reference', 40));
  end loop;

  perform private.route_print_jobs('on_payment', p_order_id);
  for v_group in select id from public.fulfillment_groups where order_id = p_order_id loop
    perform private.signal_group(v_group);
  end loop;
  return jsonb_build_object(
    'payment_id', v_ids[1],
    'payment_status', (select o.payment_status from public.orders o where o.id = p_order_id),
    'change_cents', (select sum(p.change_cents) from public.payments p where p.id = any (v_ids)));
end;
$$;
revoke all on function private.record_tenders(uuid, jsonb) from public, anon, authenticated;

-- One payment of the whole amount (Admin's order page), as before 0101.
create or replace function api.record_counter_payment(p_order_id uuid, p_method public.payment_method,
                                                      p_amount_cents bigint, p_received_cents bigint default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenders jsonb := jsonb_build_array(jsonb_build_object('method', p_method, 'amount_cents', p_amount_cents,
                                                          'received_cents', p_received_cents));
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  perform private.check_tenders(v_tenders);
  return private.record_tenders(p_order_id, v_tenders);
end;
$$;

-- The tender window, for an order made earlier.
create function api.record_counter_tenders(p_order_id uuid, p_tenders jsonb) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  perform private.check_tenders(p_tenders);
  return private.record_tenders(p_order_id, p_tenders);
end;
$$;
revoke all on function api.record_counter_tenders(uuid, jsonb) from public, anon;
grant execute on function api.record_counter_tenders(uuid, jsonb) to authenticated;

-- As in 0084 (ADR-096), with a list of tenders: the order and all of its payments, or nothing.
-- The same idempotency key returns the same sale and never takes a second payment.
drop function api.sell_at_counter(jsonb, public.payment_method, bigint);
create function api.sell_at_counter(p_order jsonb, p_tenders jsonb) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_snap bigint;
  v_rest jsonb;
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  if private.jtext(p_order, 'channel', 10) is distinct from 'pos'
     or private.jtext(p_order, 'origin_app', 20) is distinct from 'pos' then
    raise exception 'MAKOLA_INVALID_INPUT: only a walk-in sale is paid as it is made' using errcode = 'P0001';
  end if;
  if private.jint(p_order, 'expected_total_cents') is null then
    raise exception 'MAKOLA_INVALID_INPUT: expected_total_cents is required' using errcode = 'P0001';
  end if;
  perform private.check_tenders(p_tenders);

  select coalesce(sum((e ->> 'amount_cents')::bigint) filter (where e ->> 'method' = 'ebt_snap'), 0),
         coalesce(jsonb_agg(e order by o) filter (where e ->> 'method' <> 'ebt_snap'), '[]'::jsonb)
  into v_snap, v_rest
  from jsonb_array_elements(p_tenders) with ordinality x(e, o);

  -- place_order records the EBT SNAP payment itself, with the tax it takes off.
  v_order_id := (api.place_order((p_order - 'snap_cents')
                                 || case when v_snap > 0 then jsonb_build_object('snap_cents', v_snap)
                                         else '{}'::jsonb end) ->> 'order_id')::uuid;

  -- A retry finds the payments of the first try, whatever has happened to them since. Nothing is
  -- owed either when EBT, a code or points covered the whole sale.
  if private.order_due_cents(v_order_id) > 0
     and not exists (select 1 from public.payments
                     where order_id = v_order_id
                       and method in ('cash', 'card_present', 'check', 'direct_pay')) then
    if jsonb_array_length(v_rest) = 0 then
      raise exception 'MAKOLA_INVALID_INPUT: the payment must be the full % cents',
        v_snap + private.order_due_cents(v_order_id) using errcode = 'P0001';
    end if;
    perform private.record_tenders(v_order_id, v_rest);
  end if;

  return private.pos_order_json(v_order_id);
end;
$$;
revoke all on function api.sell_at_counter(jsonb, jsonb) from public, anon;
grant execute on function api.sell_at_counter(jsonb, jsonb) to authenticated;

-- As in 0053, with EBT SNAP: each line keeps what SNAP paid of it, and its payment is made here.
CREATE OR REPLACE FUNCTION api.place_order(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  v_rel public.orders;
  v_order_id uuid := public.uuid_v7();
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
  v_pay_card boolean := v_options ->> 'payment' = 'card';  -- ADR-074
  v_card_ok boolean;
  v_pay_minutes integer;
  v_payment_id uuid;
  v_snap bigint := (v_options ->> 'snap_cents')::bigint;  -- ADR-109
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
  v_cart := private.apply_savings(v_cart, v_ctx, p, true);  -- offers, and the code or reward (ADR-079)
  v_priced := private.price_cart(v_cart, coalesce((v_cart #>> '{saving,amount_cents}')::bigint, 0),
                                 (v_options ->> 'tip_bps')::integer, (v_options ->> 'snap_cents')::bigint);

  if v_expected is not null and v_expected <> (v_priced ->> 'total_cents')::bigint then
    raise exception 'MAKOLA_PRICE_CHANGED: the total is now % cents', v_priced ->> 'total_cents'
      using errcode = 'P0001',
            detail = jsonb_build_object('total_cents', (v_priced ->> 'total_cents')::bigint)::text;
  end if;

  v_channel := (v_ctx ->> 'channel')::public.order_channel;
  v_online := v_channel = 'online';
  -- ADR-074: Pay now is online only, at outlets that take cards, from Stripe's minimum.
  if v_pay_card then
    if not v_online then
      raise exception 'MAKOLA_INVALID_INPUT: card payment here is for online orders' using errcode = 'P0001';
    end if;
    if (v_priced ->> 'total_cents')::bigint < 50 then
      raise exception 'MAKOLA_INVALID_INPUT: card payment needs a total of at least 0.50' using errcode = 'P0001';
    end if;
    select bool_and(dl.card_payments_enabled), min(dl.card_payment_minutes) into v_card_ok, v_pay_minutes
    from jsonb_array_elements(v_priced -> 'groups') g
    join public.division_locations dl on dl.id = (g ->> 'division_location_id')::uuid;
    if not coalesce(v_card_ok, false) then
      raise exception 'MAKOLA_FORBIDDEN: card payment is not available here' using errcode = 'P0001';
    end if;
  end if;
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

  -- Add-on orders (ADR-034, ADR-080): made at the till, for an order of this location that the
  -- kitchen has not finished. The add-on belongs to the original's customer and links to the
  -- first order of the chain.
  if v_related is not null then
    if v_ctx ->> 'origin_app' is distinct from 'pos' then
      raise exception 'MAKOLA_INVALID_INPUT: items are added to an order at the till' using errcode = 'P0001';
    end if;
    select * into v_rel from public.orders o where o.id = v_related and o.location_id = v_location.id;
    if v_rel.id is null or v_rel.status = 'cancelled' then
      raise exception 'MAKOLA_INVALID_INPUT: that order is not open here' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.fulfillment_groups g
                   where g.order_id = v_rel.id and g.status in ('held', 'pending', 'accepted', 'preparing')) then
      raise exception 'MAKOLA_INVALID_INPUT: order % is ready or closed; start a new order', v_rel.display_number
        using errcode = 'P0001';
    end if;
    v_related := coalesce(v_rel.related_order_id, v_rel.id);
    if v_rel.customer_id is not null then
      v_customer_id := v_rel.customer_id;
    end if;
    v_contact_name := coalesce(v_rel.contact_name, v_contact_name);
    v_contact_email := coalesce(v_rel.contact_email, v_contact_email);
    v_contact_phone := coalesce(v_rel.contact_phone_e164, v_contact_phone);
  end if;

  -- Number (ADR-025, ADR-076): per location and local business date, in this
  -- deployment's range (cloud 5001–8999, site 1001–4999).
  v_business_date := (now() at time zone v_location.timezone)::date;
  v_number := private.next_daily_number(v_location.id, v_business_date);

  v_token := private.order_token(v_order_id, v_key);

  insert into public.orders (
    id, order_ref, location_id, business_date, daily_number, display_number, public_token_hash, customer_id,
    channel, origin_app, assisted_by_staff_id, related_order_id, status, payment_status,
    contact_name, contact_email, contact_phone_e164,
    subtotal_cents, discount_cents, tax_cents, fee_cents, tip_cents, total_cents, customer_note, pay_online
  ) values (
    v_order_id,
    v_location.order_prefix || '-' || to_char(v_business_date, 'YYMMDD') || '-' || v_number,
    v_location.id, v_business_date, v_number, v_number::text, extensions.digest(v_token, 'sha256'), v_customer_id,
    v_channel, (v_ctx ->> 'origin_app')::public.origin_app, v_staff_id, v_related, 'placed', 'unpaid',
    v_contact_name, v_contact_email, v_contact_phone,
    (v_priced ->> 'subtotal_cents')::bigint, (v_priced ->> 'discount_cents')::bigint,
    (v_priced ->> 'tax_cents')::bigint, (v_priced ->> 'fee_cents')::bigint, (v_priced ->> 'tip_cents')::bigint,
    (v_priced ->> 'total_cents')::bigint, private.jtext(p, 'customer_note', 500), v_pay_card
  );

  select * into v_actor from private.event_actor();
  insert into public.order_events (order_id, event_type, to_status, actor_kind, actor_id, device_id)
  values (v_order_id, 'placed', 'placed', v_actor.actor_kind, v_actor.actor_id, v_actor.device_id);

  -- The code or reward the order used (ADR-079); the points are spent now.
  if v_cart #>> '{saving,status}' = 'applied' then
    insert into public.order_savings (order_id, division_id, kind, promo_code_id, code, points, amount_cents)
    values (v_order_id, (v_cart #>> '{saving,division_id}')::uuid, v_cart #>> '{saving,kind}',
            (v_cart #>> '{saving,promo_code_id}')::uuid, v_cart #>> '{saving,code}',
            (v_cart #>> '{saving,points}')::integer, (v_cart #>> '{saving,amount_cents}')::bigint);
    if v_cart #>> '{saving,kind}' = 'reward' then
      insert into public.reward_ledger (customer_id, division_id, kind, points, order_id)
      values ((v_cart #>> '{saving,customer_id}')::uuid, (v_cart #>> '{saving,division_id}')::uuid, 'redeem',
              -(v_cart #>> '{saving,points}')::integer, v_order_id);
    end if;
  end if;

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
    -- ADR-074: held until paid; release_at keeps the scheduled release, if any.
    if v_pay_card and v_status <> 'completed' then
      v_status := 'held';
      v_hold := 'awaiting_payment';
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
        snap_cents, tax_category_code, tax_rate_bps, tax_cents, line_total_cents, requires_preparation, prep_station_id, notes,
        pricing_details
      ) values (
        v_group_id, v_line_no, (v_line ->> 'division_id')::uuid, (v_line ->> 'product_id')::uuid,
        (v_line ->> 'variant_id')::uuid, (v_line ->> 'offering_id')::uuid, (v_line ->> 'offering_price_id')::uuid,
        v_line ->> 'product_name', v_line ->> 'variant_name', v_line ->> 'kitchen_name',
        (v_line ->> 'sold_by')::public.sold_by, (v_line ->> 'unit_of_measure')::public.uom,
        (v_line ->> 'quantity')::numeric, (v_line ->> 'unit_price_cents')::bigint,
        (v_line ->> 'modifiers_unit_cents')::bigint, (v_line ->> 'line_subtotal_cents')::bigint,
        (v_line ->> 'line_discount_cents')::bigint, (v_line ->> 'order_discount_alloc_cents')::bigint,
        (v_line ->> 'taxable_cents')::bigint, (v_line ->> 'snap_cents')::bigint, v_line ->> 'tax_category_code', (v_line ->> 'tax_rate_bps')::integer,
        (v_line ->> 'tax_cents')::bigint, (v_line ->> 'line_total_cents')::bigint,
        (v_line ->> 'requires_preparation')::boolean, (v_line ->> 'prep_station_id')::uuid, v_line ->> 'notes',
        jsonb_strip_nulls(jsonb_build_object('compare_at_cents', v_line -> 'compare_at_cents',
                                             'offer', v_line -> 'offer')))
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

  -- Payment (step 11): Pay now (ADR-074) or pay at pickup.
  if v_pay_card then
    insert into public.payments (order_id, method, status, amount_cents, provider, expires_at)
    values (v_order_id, 'card_online', 'pending', (v_priced ->> 'total_cents')::bigint, 'stripe',
            now() + make_interval(mins => v_pay_minutes))
    returning id into v_payment_id;
    insert into private.card_payment_checks (payment_id, next_check_at)
    values (v_payment_id, now() + make_interval(mins => v_pay_minutes));
  elsif v_snap > 0 then
    -- The rest is paid in the same transaction by api.sell_at_counter (ADR-109).
    perform private.insert_tender(private.require_counter_payment(v_order_id), 'ebt_snap', v_snap, null, null);
  elsif v_online and (v_priced ->> 'total_cents')::bigint > 0 then
    insert into public.payments (order_id, method, status, amount_cents)
    values (v_order_id, 'pay_at_pickup', 'pending', (v_priced ->> 'total_cents')::bigint);
  end if;
  perform private.refresh_payment_status(v_order_id);
  perform private.refresh_order_status(v_order_id);

  insert into private.order_requests (actor_key, idempotency_key, payload_hash, order_id)
  values (v_ctx ->> 'actor_key', v_key, v_hash, v_order_id);

  -- Side effects in the same transaction (step 12). A Pay now order has none until it
  -- is paid (private.release_paid_order, ADR-074).
  if v_contact_email is not null and not v_pay_card then
    insert into public.notification_outbox (kind, recipient, payload, dedupe_key, order_id)
    values ('order_confirmation', v_contact_email, jsonb_build_object('order_id', v_order_id),
            'order_confirmation:' || v_order_id, v_order_id);
  end if;
  if not v_pay_card then
    perform private.route_print_jobs('on_submit', v_order_id);
    if v_snap > 0 and private.order_due_cents(v_order_id) = 0 then
      perform private.route_print_jobs('on_payment', v_order_id);
    end if;
  end if;
  for v_group_id in select unnest(v_group_ids) loop
    exit when v_pay_card;
    if exists (select 1 from public.fulfillment_groups where id = v_group_id and status = 'accepted') then
      perform private.route_print_jobs('on_accept', v_order_id, v_group_id);
    end if;
    perform private.signal_group(v_group_id);
  end loop;

  return private.order_result(v_order_id, case when v_guest then v_token end);
end;
$function$;

-- ── What the screens read ───────────────────────────────────────────────────
-- With each payment's reference.
CREATE OR REPLACE FUNCTION private.pos_order_json(p_order_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'id', o.id,
    'number', o.display_number,
    'order_ref', o.order_ref,
    'channel', o.channel,
    'status', o.status,
    'payment_status', o.payment_status,
    'placed_at', o.placed_at,
    'customer', o.contact_name,
    'phone', o.contact_phone_e164,
    'note', o.customer_note,
    'addon_to', (select r.display_number from public.orders r where r.id = o.related_order_id),
    'addons', (select coalesce(jsonb_agg(a.display_number order by a.placed_at), '[]'::jsonb)
               from public.orders a where a.related_order_id = o.id and a.status <> 'cancelled'),
    'placed_by', (select s.display_name from public.staff_members s where s.id = o.assisted_by_staff_id),
    'placed_by_me', o.assisted_by_staff_id = private.my_staff_id(),
    'terminal', (select d.name from public.devices d where d.id = o.pos_device_id),
    'subtotal_cents', o.subtotal_cents,
    'discount_cents', o.discount_cents,
    'tax_cents', o.tax_cents,
    'total_cents', o.total_cents,
    'owed_cents', private.order_owed_cents(o.id),
    'due_cents', private.order_due_cents(o.id),
    'paid_cents', (select coalesce(sum(p.amount_cents), 0) from public.payments p
                   where p.order_id = o.id and p.status = 'succeeded'),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('method', p.method, 'amount_cents', p.amount_cents,
                                                              'change_cents', p.change_cents,
                                                              'reference', p.reference, 'at', p.succeeded_at)
                                           order by p.succeeded_at, p.id), '[]'::jsonb)
                 from public.payments p where p.order_id = o.id and p.status = 'succeeded'),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object(
                 'id', g.id, 'label', g.label, 'division', d.name, 'division_code', d.code, 'method', g.method,
                 'status', g.status, 'hold_reason', g.hold_reason, 'scheduled_for', g.scheduled_for,
                 'ready_at', g.ready_at, 'cancel_reason', g.cancel_reason, 'division_location_id', g.division_location_id,
                 'items', (select coalesce(jsonb_agg(jsonb_build_object(
                             'name', i.product_name, 'variant', i.variant_name, 'quantity', i.quantity,
                             'unit', i.unit_of_measure,
                             'removed_quantity', (private.item_removed(i.id) ->> 'quantity')::numeric,
                             'line_total_cents', i.line_total_cents, 'note', i.notes,
                             'modifiers', (select coalesce(jsonb_agg(m.option_name order by m.id), '[]'::jsonb)
                                           from public.order_item_modifiers m where m.order_item_id = i.id))
                             order by i.line_number), '[]'::jsonb)
                           from public.order_items i where i.fulfillment_group_id = g.id))
               order by g.label), '[]'::jsonb)
               from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
               where g.order_id = o.id))
  from public.orders o where o.id = p_order_id;
$function$;

-- With whether this outlet takes EBT SNAP.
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
        'ebt_snap', dl.ebt_snap_enabled,  -- ADR-109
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

-- ── Admin ───────────────────────────────────────────────────────────────────
-- With EBT SNAP: null at an outlet that cannot take it.
CREATE OR REPLACE FUNCTION api.outlet_settings(p_division_location_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.division_locations;
  v_location public.locations;
  v_tz text;
  v_today date;
begin
  select * into v from public.division_locations where id = p_division_location_id;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any ((select private.my_outlets('settings.view'))::uuid[])
             or v.id = any ((select private.my_outlets('orders.view'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: viewing outlet settings needs settings.view or orders.view at this outlet'
      using errcode = 'P0001';
  end if;
  select * into v_location from public.locations l where l.id = v.location_id;
  v_tz := v_location.timezone;
  v_today := (now() at time zone v_tz)::date;

  return jsonb_build_object(
    'division_location_id', v.id,
    'timezone', v_tz,
    'today', v_today,
    'can_edit', v.id = any ((select private.my_outlets('settings.edit'))::uuid[]),
    'can_pause', v.id = any ((select private.my_outlets('settings.edit'))::uuid[])
                 or v.id = any ((select private.my_outlets('orders.pause_online'))::uuid[]),
    'online_ordering_enabled', v.online_ordering_enabled,
    'pos_enabled', v.pos_enabled,
    'allow_guest_checkout', v.allow_guest_checkout,
    'prep_minutes_min', v.prep_minutes_min,
    'prep_minutes_max', v.prep_minutes_max,
    'last_order_cutoff_minutes', v.last_order_cutoff_minutes,
    'customer_cancel_window_minutes', v.customer_cancel_window_minutes,
    'collection_deadline_minutes', v.collection_deadline_minutes,
    'require_payment_before_handover', v.require_payment_before_handover,
    'allowed_pos_methods', to_jsonb(v.allowed_pos_methods),
    'auto_accept_online', v.auto_accept_online,  -- 0049
    'auto_accept_pos', v.auto_accept_pos,
    'auto_progress', v.auto_progress,  -- 0093
    'location_id', v_location.id,
    'require_registered_pos_terminal', v_location.require_registered_pos_terminal,
    'can_edit_location', private.can_edit_location(v_location.id),
    'delivery_enabled', v.delivery_enabled,
    'card_payments_enabled', v.card_payments_enabled,  -- ADR-074
    'card_payment_minutes', v.card_payment_minutes,
    'ebt_snap', (select jsonb_build_object(  -- ADR-109
                   'enabled', v.ebt_snap_enabled,
                   'marked', count(*) filter (where o.snap_eligible),
                   'unmarked_groceries', count(*) filter (where tc.code = 'grocery_exempt' and not o.snap_eligible),
                   'can_mark', private.has_division_permission('catalogue.edit', v.division_id))
                 from public.divisions d
                 left join public.division_offerings o on o.division_id = d.id and o.status <> 'archived'
                 left join public.tax_categories tc on tc.id = o.tax_category_id
                 where d.id = v.division_id and d.code = 'store'
                 group by d.id),
    'delivery', jsonb_build_object(
      'origin_latitude', v.delivery_origin_latitude,
      'origin_longitude', v.delivery_origin_longitude,
      'minimum_cents', v.delivery_minimum_cents,
      'free_from_cents', v.free_delivery_threshold_cents,
      'tiers', (select coalesce(jsonb_agg(jsonb_build_object('up_to_miles', t.up_to_miles, 'fee_cents', t.fee_cents)
                                          order by t.up_to_miles), '[]'::jsonb)
                from public.delivery_fee_tiers t where t.division_location_id = v.id)),
    'paused', coalesce(v.ordering_paused_until > now(), false),
    'paused_until', case when v.ordering_paused_until > now() and v.ordering_paused_until <> 'infinity'
                         then v.ordering_paused_until end,
    'open_now', private.outlet_is_open(v.id, now()),
    'taking_orders_now', private.outlet_is_open(v.id, now())
                         and private.outlet_is_open(v.id, now() + make_interval(mins => v.last_order_cutoff_minutes)),
    'hours', (select coalesce(jsonb_agg(jsonb_build_object(
                'weekday', h.weekday, 'opens_at', private.hhmm(h.opens_at), 'closes_at', private.hhmm(h.closes_at))
                order by h.weekday, h.opens_at), '[]'::jsonb)
              from public.division_location_hours h where h.division_location_id = v.id),
    'special_days', (select coalesce(jsonb_agg(jsonb_build_object(
                       'date', d.date, 'is_closed', d.is_closed, 'note', d.note,
                       'hours', d.hours) order by d.date), '[]'::jsonb)
                     from (select s.date, bool_or(s.is_closed) as is_closed, max(s.note) as note,
                                  coalesce(jsonb_agg(jsonb_build_object(
                                    'opens_at', private.hhmm(s.opens_at), 'closes_at', private.hhmm(s.closes_at))
                                    order by s.opens_at) filter (where not s.is_closed), '[]'::jsonb) as hours
                           from public.division_location_special_hours s
                           where s.division_location_id = v.id and s.date >= v_today
                           group by s.date) d)
  );
end;
$function$;

create function private.require_snap_outlet(p_division_location_id uuid) returns public.division_locations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations := private.require_outlet_settings_editor(p_division_location_id);
begin
  if not exists (select 1 from public.divisions d where d.id = v.division_id and d.code = 'store') then
    raise exception 'MAKOLA_INVALID_INPUT: EBT SNAP pays for groceries only' using errcode = 'P0001';
  end if;
  return v;
end;
$$;
revoke all on function private.require_snap_outlet(uuid) from public, anon, authenticated;

-- Admin → Store → Ordering → EBT SNAP. It cannot be turned on while nothing is marked eligible.
create function api.save_ebt_snap(p_division_location_id uuid, p_enabled boolean) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations := private.require_snap_outlet(p_division_location_id);
begin
  if p_enabled is null then
    raise exception 'MAKOLA_INVALID_INPUT: say on or off' using errcode = 'P0001';
  end if;
  if p_enabled and not exists (select 1 from public.division_offerings o
                               where o.division_id = v.division_id and o.snap_eligible and o.status <> 'archived') then
    raise exception 'MAKOLA_INVALID_INPUT: mark the groceries EBT may pay for first' using errcode = 'P0001';
  end if;
  if p_enabled is distinct from v.ebt_snap_enabled then
    update public.division_locations set ebt_snap_enabled = p_enabled where id = v.id;
    perform private.audit('outlet.ebt_snap_saved', 'division_location', v.id,
                          jsonb_build_object('enabled', v.ebt_snap_enabled), jsonb_build_object('enabled', p_enabled),
                          v.division_id, v.location_id);
  end if;
  return api.outlet_settings(v.id);
end;
$$;
revoke all on function api.save_ebt_snap(uuid, boolean) from public, anon;
grant execute on function api.save_ebt_snap(uuid, boolean) to authenticated;

-- A start for the marks: every grocery in the tax-free grocery category. Each product's own switch
-- (Products) changes it afterwards. Returns how many were marked now.
create function api.mark_snap_groceries(p_division_location_id uuid) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations := private.require_snap_outlet(p_division_location_id);
  v_marked integer;
begin
  if not private.has_division_permission('catalogue.edit', v.division_id) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
      using errcode = 'P0001';
  end if;
  update public.division_offerings o set snap_eligible = true
  from public.tax_categories tc
  where tc.id = o.tax_category_id and tc.code = 'grocery_exempt' and o.division_id = v.division_id
    and o.status <> 'archived' and not o.snap_eligible;
  get diagnostics v_marked = row_count;
  if v_marked > 0 then
    perform private.audit('catalogue.snap_marked', 'division_location', v.id, null,
                          jsonb_build_object('marked', v_marked), v.division_id, v.location_id);
  end if;
  return api.outlet_settings(v.id);
end;
$$;
revoke all on function api.mark_snap_groceries(uuid) from public, anon;
grant execute on function api.mark_snap_groceries(uuid) to authenticated;

-- With the EBT SNAP mark, on Store items only.
CREATE OR REPLACE FUNCTION api.save_offering(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid := private.juuid(p, 'id');
  v_off public.division_offerings;
  v_before jsonb;
  v_division uuid;
  v_division_code text;
  v_product uuid;
  v_status public.offering_status;
  x jsonb;
  v_variant uuid;
  v_location uuid;
  v_ids uuid[];
begin
  if jsonb_typeof(p) is distinct from 'object' then
    raise exception 'MAKOLA_INVALID_INPUT: payload must be an object' using errcode = 'P0001';
  end if;

  if v_id is not null then
    select * into v_off from public.division_offerings where id = v_id for update;
    if not found or not private.has_division_permission('catalogue.edit', v_off.division_id) then
      raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
        using errcode = 'P0001';
    end if;
    if (p ? 'division_id' and private.juuid(p, 'division_id') is distinct from v_off.division_id)
       or (p ? 'product_id' and private.juuid(p, 'product_id') is distinct from v_off.product_id)
       or p ? 'product' then
      raise exception 'MAKOLA_INVALID_INPUT: an offering''s division and product cannot change' using errcode = 'P0001';
    end if;
    v_before := to_jsonb(v_off);
    v_division := v_off.division_id;
    v_product := v_off.product_id;
  else
    v_division := private.juuid(p, 'division_id');
    if v_division is null then
      raise exception 'MAKOLA_INVALID_INPUT: division_id is required' using errcode = 'P0001';
    end if;
    if not private.has_division_permission('catalogue.edit', v_division) then
      raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
        using errcode = 'P0001';
    end if;
    if p ? 'product' and p ? 'product_id' then
      raise exception 'MAKOLA_INVALID_INPUT: give product or product_id, not both' using errcode = 'P0001';
    elsif p ? 'product' then
      v_product := private.create_product(p -> 'product', v_division);
    else
      v_product := private.juuid(p, 'product_id');
      if v_product is null or not exists (
        select 1 from public.products where id = v_product and archived_at is null
      ) then
        raise exception 'MAKOLA_INVALID_INPUT: product_id must name a current product' using errcode = 'P0001';
      end if;
      if exists (select 1 from public.division_offerings where division_id = v_division and product_id = v_product) then
        raise exception 'MAKOLA_INVALID_INPUT: this division already offers the product' using errcode = 'P0001';
      end if;
    end if;
    if private.juuid(p, 'tax_category_id') is null then
      raise exception 'MAKOLA_INVALID_INPUT: tax_category_id is required' using errcode = 'P0001';
    end if;
    insert into public.division_offerings (division_id, product_id, status, tax_category_id)
    values (v_division, v_product, 'draft', private.juuid(p, 'tax_category_id'))
    returning * into v_off;
  end if;

  select code into v_division_code from public.divisions where id = v_division;

  if coalesce(private.jbool(p, 'snap_eligible'), false) and v_division_code <> 'store' then
    raise exception 'MAKOLA_INVALID_SCOPE: EBT SNAP pays for Store items only' using errcode = 'P0001';
  end if;

  -- Plain fields
  update public.division_offerings o set
    available_online = case when p ? 'available_online' then private.jbool(p, 'available_online') else o.available_online end,
    available_pos = case when p ? 'available_pos' then private.jbool(p, 'available_pos') else o.available_pos end,
    display_name = case when p ? 'display_name' then private.jtext(p, 'display_name', 120) else o.display_name end,
    short_description = case when p ? 'short_description' then private.jtext(p, 'short_description', 500)
                             else o.short_description end,
    image_id = case when p ? 'image_id' then private.juuid(p, 'image_id') else o.image_id end,
    tax_category_id = case when p ? 'tax_category_id' then private.juuid(p, 'tax_category_id') else o.tax_category_id end,
    inventory_mode = case when p ? 'inventory_mode' then private.jtext(p, 'inventory_mode', 30)::public.inventory_mode
                          else o.inventory_mode end,
    snap_eligible = case when p ? 'snap_eligible' then coalesce(private.jbool(p, 'snap_eligible'), false)
                         else o.snap_eligible end,  -- ADR-109
    is_featured = case when p ? 'is_featured' then private.jbool(p, 'is_featured') else o.is_featured end,
    sort_order = case when p ? 'sort_order' then private.jint(p, 'sort_order')::integer else o.sort_order end
  where o.id = v_off.id;

  -- Listing per outlet
  for x in select * from jsonb_array_elements(private.jarray(p, 'outlets', 50)) loop
    update public.offering_locations
    set is_listed = coalesce(private.jbool(x, 'is_listed'), true)
    where offering_id = v_off.id and division_location_id = private.juuid(x, 'division_location_id');
    if not found then
      raise exception 'MAKOLA_INVALID_INPUT: % is not an outlet of this division',
        x ->> 'division_location_id' using errcode = 'P0001';
    end if;
  end loop;

  -- Categories and modifier groups (the list replaces the current set)
  if p ? 'category_ids' then
    select coalesce(array_agg(value::uuid), '{}') into v_ids
    from jsonb_array_elements_text(private.jarray(p, 'category_ids', 50));
    delete from public.category_assignments where offering_id = v_off.id and category_id <> all (v_ids);
    insert into public.category_assignments (category_id, offering_id, sort_order)
    select c, v_off.id, 0 from unnest(v_ids) c on conflict do nothing;
  end if;
  if p ? 'modifier_group_ids' then
    select coalesce(array_agg(value::uuid), '{}') into v_ids
    from jsonb_array_elements_text(private.jarray(p, 'modifier_group_ids', 30));
    delete from public.offering_modifier_groups where offering_id = v_off.id and group_id <> all (v_ids);
    insert into public.offering_modifier_groups (offering_id, group_id, sort_order)
    select v_off.id, g, ord::integer from unnest(v_ids) with ordinality as t(g, ord)
    on conflict (offering_id, group_id) do update set sort_order = excluded.sort_order;
  end if;

  -- Kitchen preparation settings
  if v_division_code = 'kitchen' then
    insert into public.kitchen_offering_settings (offering_id) values (v_off.id) on conflict do nothing;
  end if;
  if p ? 'kitchen' then
    x := p -> 'kitchen';
    if jsonb_typeof(x) <> 'object' then
      raise exception 'MAKOLA_INVALID_INPUT: kitchen must be an object' using errcode = 'P0001';
    end if;
    update public.kitchen_offering_settings k set
      requires_preparation = case when x ? 'requires_preparation' then private.jbool(x, 'requires_preparation')
                                  else k.requires_preparation end,
      prep_minutes = case when x ? 'prep_minutes' then private.jint(x, 'prep_minutes')::integer else k.prep_minutes end,
      prep_station_code = case when x ? 'prep_station_code' then private.jtext(x, 'prep_station_code', 30)
                               else k.prep_station_code end,
      kitchen_name = case when x ? 'kitchen_name' then private.jtext(x, 'kitchen_name', 24) else k.kitchen_name end,
      is_batch_item = case when x ? 'is_batch_item' then private.jbool(x, 'is_batch_item') else k.is_batch_item end,
      allergens = case when x ? 'allergens'
                       then array(select jsonb_array_elements_text(private.jarray(x, 'allergens', 20)))
                       else k.allergens end
    where k.offering_id = v_off.id;
    if not found then
      raise exception 'MAKOLA_INVALID_SCOPE: kitchen settings apply only to Kitchen offerings' using errcode = 'P0001';
    end if;
  end if;

  -- Prices
  for x in select * from jsonb_array_elements(private.jarray(p, 'prices', 100)) loop
    v_variant := private.juuid(x, 'variant_id');
    if v_variant is null then
      select id into v_variant from public.product_variants
      where product_id = v_product and archived_at is null
        and lower(name) = lower(coalesce(private.jtext(x, 'variant_name', 80), 'Regular'));
    end if;
    if v_variant is null then
      raise exception 'MAKOLA_INVALID_INPUT: each price needs variant_id or a known variant_name' using errcode = 'P0001';
    end if;
    v_location := private.juuid(x, 'location_id');
    perform private.require_price_permission(v_division, v_location);
    perform private.set_price(v_off.id, v_variant, v_location, private.jint(x, 'price_cents'),
                              private.jint(x, 'compare_at_cents'),
                              (private.jtext(x, 'effective_from', 40))::timestamptz);
  end loop;

  -- Status last, so a new offering can be created active with its prices in one call
  if p ? 'status' then
    v_status := private.jtext(p, 'status', 20)::public.offering_status;
    if (v_status = 'archived' or v_off.status = 'archived') and v_status is distinct from v_off.status
       and not private.has_division_permission('catalogue.archive', v_division) then
      raise exception 'MAKOLA_FORBIDDEN: catalogue.archive is required' using errcode = 'P0001';
    end if;
    update public.division_offerings
    set status = v_status,
        archived_at = case when v_status = 'archived' then coalesce(archived_at, now()) end
    where id = v_off.id;
  end if;

  perform private.assert_offering_sellable(v_off.id);

  select * into v_off from public.division_offerings where id = v_off.id;
  perform private.audit(
    case when v_before is null then 'catalogue.offering_created' else 'catalogue.offering_updated' end,
    'division_offering', v_off.id, v_before, to_jsonb(v_off), v_division, null);

  return jsonb_build_object('offering_id', v_off.id, 'product_id', v_product);
exception
  when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception 'MAKOLA_INVALID_INPUT: a value has the wrong format (%)', sqlerrm using errcode = 'P0001';
end;
$function$;
