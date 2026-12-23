-- 0069: the joint checkout on the main site (ADR-057, ADR-083, ADR-085; roadmap M5.3).
--
-- One checkout takes Kitchen and Store items together, on the main site, so an online
-- order can now come from `landing`. The order core already prices and places one order
-- with one group per division: nothing else changes here.

alter type public.origin_app add value if not exists 'landing';

-- As in 0021, except the origins an online order may name.
CREATE OR REPLACE FUNCTION private.order_context(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    if v_origin is null or v_origin not in ('landing', 'kitchen', 'store') then
      raise exception 'MAKOLA_INVALID_INPUT: origin_app must be landing, kitchen or store' using errcode = 'P0001';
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
    -- A registered POS terminal where the location requires one (ADR-031), and an
    -- unlocked register (FR-P-16). The terminal is recorded on the order.
    perform private.pos_terminal(v_location.id);
    perform private.require_pos_unlocked();
    if v_customer_id is not null then
      if not v_location_id = any ((select private.my_locations('customers.view'))::uuid[]) then
        raise exception 'MAKOLA_FORBIDDEN: you cannot look up customers here' using errcode = 'P0001';
      end if;
      if not exists (select 1 from public.customers c where c.id = v_customer_id and c.merged_into_id is null) then
        raise exception 'MAKOLA_INVALID_INPUT: unknown customer' using errcode = 'P0001';
      end if;
    end if;
  end if;

  if v_channel = 'online' and v_customer_id is not null
     and exists (select 1 from public.customers c where c.id = v_customer_id and c.blocked_at is not null) then
    raise exception 'MAKOLA_FORBIDDEN: this customer cannot place orders online' using errcode = 'P0001';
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
$function$;
