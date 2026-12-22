-- Delivery fees by distance (ADR-070, owner answers to Q-03, 2026-12-21).
--
-- The owner wants delivery built now and switched on later: it waits for online card
-- payment (M3.6) and a map service (not chosen). Built here, fully tested:
--   * division_locations.delivery_origin_latitude / _longitude: where deliveries start;
--   * delivery_fee_tiers: "up to N miles costs F" per outlet; beyond the last tier there
--     is no delivery; no tiers means no delivery (the owner sets them);
--   * customer_addresses.latitude / longitude / geocoded_at: set only by the server (the
--     map service, later); customers have no column grant on them, and editing the
--     address clears them;
--   * private.delivery_quote(outlet, lat, lng): straight-line (haversine) miles and the
--     tier's fee; resolve_cart uses it for a delivery group instead of the flat fee.
--     price_cart still applies the minimum order and the free-from amount;
--   * api.save_delivery_settings, and api.outlet_settings returns them.
-- Nothing here turns delivery on: no API sets delivery_enabled.

alter table public.division_locations
  add column delivery_origin_latitude numeric(9, 6) check (delivery_origin_latitude between -90 and 90),
  add column delivery_origin_longitude numeric(9, 6) check (delivery_origin_longitude between -180 and 180),
  add constraint division_locations_delivery_origin_pair
    check ((delivery_origin_latitude is null) = (delivery_origin_longitude is null));

comment on column public.division_locations.delivery_fee_cents is
  'Unused since 0041 (ADR-070): delivery fees come from delivery_fee_tiers by distance.';

create table public.delivery_fee_tiers (
  id uuid primary key default gen_random_uuid(),
  division_location_id uuid not null references public.division_locations (id) on delete cascade,
  up_to_miles numeric(5, 2) not null check (up_to_miles > 0 and up_to_miles <= 50),
  fee_cents bigint not null check (fee_cents between 0 and 100000),
  created_at timestamptz not null default now(),
  unique (division_location_id, up_to_miles)
);

comment on table public.delivery_fee_tiers is
  'Delivery fee by straight-line distance from the outlet (ADR-070): the first tier whose up_to_miles covers the address.';

alter table public.delivery_fee_tiers enable row level security;
create policy delivery_fee_tiers_read on public.delivery_fee_tiers for select to anon, authenticated using (true);
grant select on public.delivery_fee_tiers to anon, authenticated;

alter table public.customer_addresses
  add column latitude numeric(9, 6) check (latitude between -90 and 90),
  add column longitude numeric(9, 6) check (longitude between -180 and 180),
  add column geocoded_at timestamptz,
  add constraint customer_addresses_point_pair check ((latitude is null) = (longitude is null));

comment on column public.customer_addresses.latitude is
  'Set by the server''s map lookup only (ADR-070); cleared when the address changes.';

-- A changed address loses its map point until it is looked up again.
create function private.clear_address_point()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.line1, new.line2, new.city, new.region, new.postal_code, new.country)
     is distinct from (old.line1, old.line2, old.city, old.region, old.postal_code, old.country)
     and (new.latitude, new.longitude) is not distinct from (old.latitude, old.longitude) then
    new.latitude := null;
    new.longitude := null;
    new.geocoded_at := null;
  end if;
  return new;
end;
$$;

create trigger customer_addresses_clear_point
  before update on public.customer_addresses
  for each row execute function private.clear_address_point();

-- Straight-line miles from the outlet and the fee of the first tier that covers them.
create function private.delivery_quote(p_division_location_id uuid, p_latitude numeric, p_longitude numeric)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.division_locations;
  v_miles numeric;
  v_fee bigint;
begin
  select * into v from public.division_locations where id = p_division_location_id;
  if v.delivery_origin_latitude is null then
    raise exception 'MAKOLA_INVALID_INPUT: delivery is not set up at this outlet' using errcode = 'P0001';
  end if;
  if p_latitude is null or p_longitude is null then
    raise exception 'MAKOLA_INVALID_INPUT: that address could not be found on the map' using errcode = 'P0001';
  end if;
  v_miles := 3958.8 * 2 * asin(sqrt(
               power(sin(radians(p_latitude - v.delivery_origin_latitude) / 2), 2)
               + cos(radians(v.delivery_origin_latitude)) * cos(radians(p_latitude))
                 * power(sin(radians(p_longitude - v.delivery_origin_longitude) / 2), 2)));
  select t.fee_cents into v_fee
  from public.delivery_fee_tiers t
  where t.division_location_id = v.id and t.up_to_miles >= v_miles
  order by t.up_to_miles limit 1;
  if v_fee is null then
    raise exception 'MAKOLA_INVALID_INPUT: that address is outside the delivery area' using errcode = 'P0001';
  end if;
  return jsonb_build_object('distance_miles', round(v_miles, 2), 'fee_cents', v_fee);
end;
$$;

-- p: {"origin_latitude", "origin_longitude" (both or neither), "tiers": [{"up_to_miles", "fee_cents"}],
--     "minimum_cents", "free_from_cents" (null = never free)}
create function api.save_delivery_settings(p_division_location_id uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations := private.require_outlet_settings_editor(p_division_location_id);
  v_lat numeric;
  v_lng numeric;
  v_tiers jsonb;
  v_before jsonb;
  v_after jsonb;
begin
  perform private.assert_keys(p, array['origin_latitude', 'origin_longitude', 'tiers', 'minimum_cents', 'free_from_cents'],
                              'delivery settings');
  if jsonb_typeof(p -> 'origin_latitude') not in ('number', 'null') or jsonb_typeof(p -> 'origin_longitude') not in ('number', 'null')
     or (jsonb_typeof(p -> 'origin_latitude') = 'null') <> (jsonb_typeof(p -> 'origin_longitude') = 'null') then
    raise exception 'MAKOLA_INVALID_INPUT: give both the latitude and the longitude, or neither' using errcode = 'P0001';
  end if;
  v_lat := (p ->> 'origin_latitude')::numeric;
  v_lng := (p ->> 'origin_longitude')::numeric;
  if v_lat not between -90 and 90 or v_lng not between -180 and 180 then
    raise exception 'MAKOLA_INVALID_INPUT: the latitude runs from -90 to 90 and the longitude from -180 to 180'
      using errcode = 'P0001';
  end if;
  if jsonb_typeof(p -> 'minimum_cents') <> 'number' or (p ->> 'minimum_cents') !~ '^[0-9]+$'
     or (p ->> 'minimum_cents')::numeric > 10000000 then
    raise exception 'MAKOLA_INVALID_INPUT: the minimum order is 0 to 100000 dollars, in cents' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p -> 'free_from_cents') not in ('number', 'null')
     or (jsonb_typeof(p -> 'free_from_cents') = 'number'
         and ((p ->> 'free_from_cents') !~ '^[0-9]+$' or (p ->> 'free_from_cents')::numeric > 10000000)) then
    raise exception 'MAKOLA_INVALID_INPUT: free delivery starts at 0 to 100000 dollars, in cents, or never'
      using errcode = 'P0001';
  end if;
  if jsonb_typeof(p -> 'tiers') <> 'array' or jsonb_array_length(p -> 'tiers') > 10 then
    raise exception 'MAKOLA_INVALID_INPUT: give up to ten distance tiers' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(p -> 'tiers') t
             where jsonb_typeof(t) <> 'object' or exists (select 1 from jsonb_object_keys(t) k
                                                         where k not in ('up_to_miles', 'fee_cents'))
                or jsonb_typeof(t -> 'up_to_miles') <> 'number' or jsonb_typeof(t -> 'fee_cents') <> 'number'
                or (t ->> 'up_to_miles')::numeric <= 0 or (t ->> 'up_to_miles')::numeric > 50
                or round((t ->> 'up_to_miles')::numeric, 2) <> (t ->> 'up_to_miles')::numeric
                or (t ->> 'fee_cents') !~ '^[0-9]+$' or (t ->> 'fee_cents')::numeric > 100000) then
    raise exception 'MAKOLA_INVALID_INPUT: each tier is up to 50 miles (two decimals) with a fee of 0 to 1000 dollars'
      using errcode = 'P0001';
  end if;
  if (select count(distinct (t ->> 'up_to_miles')::numeric) from jsonb_array_elements(p -> 'tiers') t)
     <> jsonb_array_length(p -> 'tiers') then
    raise exception 'MAKOLA_INVALID_INPUT: two tiers cannot end at the same distance' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p -> 'tiers') > 0 and v_lat is null then
    raise exception 'MAKOLA_INVALID_INPUT: set where deliveries start before adding tiers' using errcode = 'P0001';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('up_to_miles', (t ->> 'up_to_miles')::numeric(5, 2),
                                               'fee_cents', (t ->> 'fee_cents')::bigint)
                            order by (t ->> 'up_to_miles')::numeric), '[]'::jsonb)
  into v_tiers from jsonb_array_elements(p -> 'tiers') t;

  v_before := jsonb_build_object(
    'origin_latitude', v.delivery_origin_latitude, 'origin_longitude', v.delivery_origin_longitude,
    'minimum_cents', v.delivery_minimum_cents, 'free_from_cents', v.free_delivery_threshold_cents,
    'tiers', (select coalesce(jsonb_agg(jsonb_build_object('up_to_miles', t.up_to_miles, 'fee_cents', t.fee_cents)
                                        order by t.up_to_miles), '[]'::jsonb)
              from public.delivery_fee_tiers t where t.division_location_id = v.id));
  v_after := jsonb_build_object(
    'origin_latitude', v_lat::numeric(9, 6), 'origin_longitude', v_lng::numeric(9, 6),
    'minimum_cents', (p ->> 'minimum_cents')::bigint, 'free_from_cents', (p ->> 'free_from_cents')::bigint,
    'tiers', v_tiers);
  if v_before = v_after then
    return;
  end if;

  update public.division_locations
  set delivery_origin_latitude = v_lat, delivery_origin_longitude = v_lng,
      delivery_minimum_cents = (p ->> 'minimum_cents')::bigint,
      free_delivery_threshold_cents = (p ->> 'free_from_cents')::bigint
  where id = v.id;
  delete from public.delivery_fee_tiers where division_location_id = v.id;
  insert into public.delivery_fee_tiers (division_location_id, up_to_miles, fee_cents)
  select v.id, (t ->> 'up_to_miles')::numeric, (t ->> 'fee_cents')::bigint from jsonb_array_elements(v_tiers) t;

  perform private.audit('outlet.delivery_saved', 'division_location', v.id, v_before, v_after,
                        v.division_id, v.location_id);
end;
$$;

revoke all on function private.clear_address_point(), private.delivery_quote(uuid, numeric, numeric),
  api.save_delivery_settings(uuid, jsonb) from public, anon, authenticated;
grant execute on function api.save_delivery_settings(uuid, jsonb) to authenticated;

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
$function$;

CREATE OR REPLACE FUNCTION api.outlet_settings(p_division_location_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.division_locations;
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
  select l.timezone into v_tz from public.locations l where l.id = v.location_id;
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
    'delivery_enabled', v.delivery_enabled,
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
