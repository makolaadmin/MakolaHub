-- M2.7: the POS register (ADR-013, ADR-031 approved 2026-12-21, ADR-057).
--
-- * POS terminals are paired devices (kind pos_terminal, capability pos.station),
--   bound to a location. A cashier's request carries the staff session (JWT) AND
--   the terminal's token header. The terminal never acts on its own: it only
--   records where a staff action happened. Its id goes into its own setting
--   (makola.pos_terminal_id), NOT makola.device_id, so has_permission keeps
--   answering for the signed-in cashier (0016 switches it to the device's
--   capabilities only for Kitchen displays).
-- * place_order (channels pos and phone) and record_counter_payment by counter
--   staff require a terminal where locations.require_registered_pos_terminal.
--   Orders and payments record it (pos_device_id, collected_on_device_id).
-- * The 10-minute idle lock (FR-P-16) is kept in the database per POS session:
--   POS functions refuse with MAKOLA_POS_LOCKED until the password is entered
--   again (the server checks it, then calls api.pos_unlock with the secret key).
-- * Reads for the register: api.pos_register, api.pos_catalogue,
--   api.pos_find_customers, api.pos_orders, api.pos_order; supervisors void
--   unpaid orders with api.pos_void_unpaid (FR-P-21).

-- ---------------------------------------------------------------------------
-- Idle lock
-- ---------------------------------------------------------------------------
alter table private.staff_sessions add column pos_active_at timestamptz not null default now();

create function private.pos_idle_minutes()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 10;
$$;

-- The caller's POS session, if this request comes from pos. (null otherwise).
create function private.my_pos_session()
returns private.staff_sessions
language sql
stable
security definer
set search_path = ''
as $$
  select s.* from private.staff_sessions s
  where s.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid and s.app = 'pos';
$$;

create function private.require_pos_unlocked()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v private.staff_sessions := private.my_pos_session();
begin
  if v.session_id is not null and v.pos_active_at < now() - make_interval(mins => private.pos_idle_minutes()) then
    raise exception 'MAKOLA_POS_LOCKED: the register is locked; enter your password to continue'
      using errcode = 'P0001';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The request's POS terminal
-- ---------------------------------------------------------------------------

-- Finds the paired POS terminal named by the request's token header and records
-- it for this transaction (makola.pos_terminal_id). Without a token: an error
-- when the location requires a terminal and p_needed, otherwise null.
create function private.pos_terminal(p_location_id uuid, p_needed boolean default true)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := private.request_device_token();
  v_hash bytea;
  v public.devices;
begin
  if v_token is null then
    if p_needed and coalesce((select require_registered_pos_terminal from public.locations where id = p_location_id),
                             true) then
      raise exception 'MAKOLA_DEVICE_UNAUTHORIZED: this location takes orders only from a registered POS terminal'
        using errcode = 'P0001';
    end if;
    return null;
  end if;
  v_hash := extensions.digest(v_token, 'sha256');
  select * into v from public.devices where token_hash = v_hash and kind = 'pos_terminal';
  if v.id is null then
    select * into v from public.devices
    where token_hash_previous = v_hash and previous_valid_until > now() and status = 'active' and kind = 'pos_terminal';
  end if;
  if v.id is null then
    raise exception 'MAKOLA_DEVICE_UNAUTHORIZED: unknown POS terminal' using errcode = 'P0001';
  end if;
  if v.status = 'revoked' then
    raise exception 'MAKOLA_DEVICE_REVOKED: this till was disconnected by a manager' using errcode = 'P0001';
  end if;
  if v.status <> 'active' then
    raise exception 'MAKOLA_DEVICE_UNAUTHORIZED: the POS terminal is not paired' using errcode = 'P0001';
  end if;
  if v.location_id is distinct from p_location_id then
    raise exception 'MAKOLA_DEVICE_UNAUTHORIZED: this till belongs to another location' using errcode = 'P0001';
  end if;
  perform set_config('makola.pos_terminal_id', v.id::text, true);
  return v.id;
end;
$$;

-- Events, orders and payments record the terminal where a staff action happened.
create or replace function private.event_actor()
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
    coalesce(nullif(current_setting('makola.device_id', true), ''),
             nullif(current_setting('makola.pos_terminal_id', true), ''))::uuid;
$$;

create function private.stamp_pos_terminal()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_terminal uuid := nullif(current_setting('makola.pos_terminal_id', true), '')::uuid;
begin
  if v_terminal is null then
    return new;
  end if;
  if tg_table_name = 'orders' then
    if new.channel in ('pos', 'phone') and new.pos_device_id is null then
      new.pos_device_id := v_terminal;
    end if;
  elsif new.collected_on_device_id is null then
    new.collected_on_device_id := v_terminal;
  end if;
  return new;
end;
$$;

create trigger orders_pos_terminal before insert on public.orders
  for each row execute function private.stamp_pos_terminal();
create trigger payments_pos_terminal before insert on public.payments
  for each row execute function private.stamp_pos_terminal();

-- ---------------------------------------------------------------------------
-- Order core: the terminal check replaces 0009's blanket refusal
-- ---------------------------------------------------------------------------
create or replace function private.order_context(p jsonb)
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

create or replace function api.record_counter_payment(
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
  -- Counter staff take payment on a registered terminal; fulfilment staff may also
  -- take it in Admin (M2.5). A terminal in the request is recorded either way.
  perform private.pos_terminal(v_order.location_id, not v_outlets <@ private.my_outlets('orders.fulfill'));
  perform private.require_pos_unlocked();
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
-- POS terminals in Admin → Devices (location-wide, no outlet)
-- ---------------------------------------------------------------------------
create or replace function api.create_device(
  p_kind public.device_kind,
  p_location_id uuid,
  p_division_location_id uuid,
  p_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid := private.require_device_manager(p_location_id);
  v_name text := btrim(coalesce(p_name, ''));
  v_device public.devices;
begin
  if p_kind is null or p_kind not in ('kds_display', 'pos_terminal') then
    raise exception 'MAKOLA_INVALID_INPUT: only Kitchen displays and POS terminals can be added for now'
      using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 1 and 60 then
    raise exception 'MAKOLA_INVALID_INPUT: give the device a name of up to 60 characters' using errcode = 'P0001';
  end if;

  if p_kind = 'pos_terminal' then
    if p_division_location_id is not null then
      raise exception 'MAKOLA_INVALID_INPUT: a POS terminal serves the whole location' using errcode = 'P0001';
    end if;
    insert into public.devices (kind, location_id, name, capabilities, created_by)
    values (p_kind, p_location_id, v_name, '{pos.station}', v_staff)
    returning * into v_device;
  else
    if not exists (select 1 from public.division_locations
                   where id = p_division_location_id and location_id = p_location_id and is_active) then
      raise exception 'MAKOLA_INVALID_INPUT: choose an outlet of this location' using errcode = 'P0001';
    end if;
    insert into public.devices (kind, location_id, division_location_id, name, capabilities, created_by)
    values (p_kind, p_location_id, p_division_location_id, v_name, '{kds.view,kds.transition}', v_staff)
    returning * into v_device;
    insert into public.kds_screens (division_location_id, name, device_id)
    values (p_division_location_id, v_name, v_device.id);
  end if;

  perform private.audit('device.created', 'device', v_device.id, null,
                        jsonb_build_object('kind', p_kind, 'name', v_name, 'outlet', p_division_location_id),
                        null, p_location_id);
  return jsonb_build_object('device_id', v_device.id) || private.issue_pairing_code(v_device.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- The register
-- ---------------------------------------------------------------------------

-- Everything the register needs at start: who, where, which till, which outlets
-- (with methods, opening state and pickup times) and what the cashier may do.
-- Reports the terminal's state instead of raising, so the page can ask for pairing.
create function api.pos_register()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
        -- Later pickup times today and tomorrow, from the longest prep time, every 15 minutes.
        'slots', (select coalesce(jsonb_agg(to_jsonb(t) order by t), '[]'::jsonb)
                  from generate_series(
                         to_timestamp(ceil(extract(epoch from now() + make_interval(mins => dl.prep_minutes_max)) / 900)
                                      * 900),
                         now() + interval '36 hours', interval '15 minutes') t
                  where 'pickup'::public.fulfillment_method = any (dl.allowed_pos_methods) and private.outlet_is_open(dl.id, t)))
        order by d.code)
      from public.division_locations dl
      join public.divisions d on d.id = dl.division_id and d.is_active
      where dl.id = any (v_outlets) and dl.location_id = v_location and dl.is_active and dl.pos_enabled), '[]'::jsonb));
end;
$$;

-- The POS catalogue: every offering sold on the POS at the outlets the cashier
-- sells for, at that outlet's current price, with stock, options and categories.
-- A product sold by two divisions appears once per division (ADR-023).
create function api.pos_catalogue(p_location_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_outlets uuid[];
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  perform private.require_pos_unlocked();
  select coalesce(array_agg(dl.id), '{}') into v_outlets
  from public.division_locations dl
  where dl.id = any (private.my_outlets('pos.order.create')) and dl.location_id = p_location_id
    and dl.is_active and dl.pos_enabled;

  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(item order by (item ->> 'division_code'), (item ->> 'is_featured')::boolean desc,
                                     (item ->> 'sort_order')::integer, item ->> 'name')
      from (
        select jsonb_build_object(
          'offering_id', s.offering_id,
          'division_location_id', s.division_location_id,
          'division_id', s.division_id,
          'division_code', s.division_code,
          'product_id', s.product_id,
          'name', min(s.name),
          'image_path', min(s.image_path),
          'category_ids', to_jsonb((array_agg(s.category_ids))[1]),
          'is_featured', bool_or(s.is_featured),
          'sort_order', min(s.sort_order),
          'variants', jsonb_agg(jsonb_build_object(
            'variant_id', s.variant_id,
            'name', s.variant_name,
            'is_default', s.is_default_variant,
            'sold_by', s.sold_by,
            'unit', s.unit_of_measure,
            'price_cents', s.price_cents,
            'compare_at_cents', s.compare_at_cents,
            'is_available', s.is_available,
            'stock', (select lv.on_hand - lv.reserved
                      from public.offering_locations ol
                      join public.division_offerings o on o.id = ol.offering_id and o.inventory_mode = 'tracked'
                      join public.inventory_levels lv on lv.inventory_location_id = ol.inventory_location_id
                                                     and lv.variant_id = s.variant_id
                      where ol.offering_id = s.offering_id and ol.division_location_id = s.division_location_id))
            order by s.variant_sort_order),
          'modifier_groups', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', mg.id, 'name', mg.name,
              'min_select', coalesce(omg.min_override, mg.min_select),
              'max_select', coalesce(omg.max_override, mg.max_select),
              'options', coalesce((
                select jsonb_agg(jsonb_build_object('id', mo.id, 'name', mo.name,
                                                    'price_delta_cents', mo.price_delta_cents,
                                                    'is_default', mo.is_default)
                                 order by mo.sort_order)
                from public.modifier_options mo
                where mo.group_id = mg.id and mo.archived_at is null and mo.is_available), '[]'::jsonb))
              order by omg.sort_order)
            from public.offering_modifier_groups omg
            join public.modifier_groups mg on mg.id = omg.group_id and mg.archived_at is null
            where omg.offering_id = s.offering_id), '[]'::jsonb)) as item
        from public.sellable_items s
        where s.division_location_id = any (v_outlets) and s.available_pos
        group by s.offering_id, s.division_location_id, s.division_id, s.division_code, s.product_id
      ) x), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'division_code', d.code, 'name', c.name, 'icon', c.icon)
                       order by d.code, c.sort_order, c.name)
      from public.categories c
      join public.divisions d on d.id = c.division_id
      join public.division_locations dl on dl.division_id = d.id and dl.id = any (v_outlets)
      where c.is_visible and c.archived_at is null and c.parent_id is null), '[]'::jsonb));
end;
$$;

-- Find a customer by phone (digits) or name, for the checkout's customer step.
create function api.pos_find_customers(p_location_id uuid, p_query text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_query text := btrim(coalesce(p_query, ''));
  v_digits text := regexp_replace(v_query, '[^0-9]', '', 'g');
begin
  if private.my_staff_id() is null
     or not coalesce(p_location_id = any (private.my_locations('customers.view')), false) then
    raise exception 'MAKOLA_FORBIDDEN: looking up customers needs customers.view here' using errcode = 'P0001';
  end if;
  perform private.require_pos_unlocked();
  if char_length(v_query) < 2 or char_length(v_query) > 80 then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.full_name, 'phone', c.phone_e164, 'email', c.email,
                                        'blocked', c.blocked_at is not null)
                     order by c.full_name)
    from (
      select c.* from public.customers c
      where c.merged_into_id is null
        and ((char_length(v_digits) >= 4 and v_digits = regexp_replace(v_query, '[\s()+.-]', '', 'g')
              and c.phone_e164 like '%' || v_digits || '%')
             or c.full_name ilike '%' || replace(replace(v_query, '%', ''), '_', '') || '%')
      order by c.full_name
      limit 8
    ) c), '[]'::jsonb);
end;
$$;

-- One POS order as the register shows it: the whole transaction, each group's
-- live status and items, payments and the amount still owed (FR-P-11, FR-P-12).
create function private.pos_order_json(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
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
    'placed_by', (select s.display_name from public.staff_members s where s.id = o.assisted_by_staff_id),
    'placed_by_me', o.assisted_by_staff_id = private.my_staff_id(),
    'terminal', (select d.name from public.devices d where d.id = o.pos_device_id),
    'subtotal_cents', o.subtotal_cents,
    'discount_cents', o.discount_cents,
    'tax_cents', o.tax_cents,
    'total_cents', o.total_cents,
    'paid_cents', (select coalesce(sum(p.amount_cents), 0) from public.payments p
                   where p.order_id = o.id and p.status = 'succeeded'),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('method', p.method, 'amount_cents', p.amount_cents,
                                                              'change_cents', p.change_cents, 'at', p.succeeded_at)
                                           order by p.succeeded_at), '[]'::jsonb)
                 from public.payments p where p.order_id = o.id and p.status = 'succeeded'),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object(
                 'id', g.id, 'label', g.label, 'division', d.name, 'division_code', d.code, 'method', g.method,
                 'status', g.status, 'hold_reason', g.hold_reason, 'scheduled_for', g.scheduled_for,
                 'ready_at', g.ready_at, 'cancel_reason', g.cancel_reason, 'division_location_id', g.division_location_id,
                 'items', (select coalesce(jsonb_agg(jsonb_build_object(
                             'name', i.product_name, 'variant', i.variant_name, 'quantity', i.quantity,
                             'line_total_cents', i.line_total_cents, 'note', i.notes,
                             'modifiers', (select coalesce(jsonb_agg(m.option_name order by m.id), '[]'::jsonb)
                                           from public.order_item_modifiers m where m.order_item_id = i.id))
                             order by i.line_number), '[]'::jsonb)
                           from public.order_items i where i.fulfillment_group_id = g.id))
               order by g.label), '[]'::jsonb)
               from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
               where g.order_id = o.id))
  from public.orders o where o.id = p_order_id;
$$;

-- May the caller see this POS order? Their own, or any at a location where they
-- see whole transactions (orders.view.all, supervisors).
create function private.can_see_pos_order(p_order public.orders)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_order.channel in ('pos', 'phone')
     and (p_order.assisted_by_staff_id = private.my_staff_id()
          or p_order.location_id = any (private.my_locations('orders.view.all')));
$$;

-- Today's POS orders: the cashier's own, or every one for supervisors
-- (p.scope = 'all'). p.unpaid limits to open orders still owing (FR-P-21);
-- p.q searches the number, name or phone.
create function api.pos_orders(p jsonb default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_staff uuid := private.my_staff_id();
  v_location uuid := private.juuid(p, 'location_id');
  v_all boolean := coalesce(private.jtext(p, 'scope', 10) = 'all', false);
  v_unpaid boolean := coalesce(private.jbool(p, 'unpaid'), false);
  v_q text := nullif(btrim(coalesce(private.jtext(p, 'q', 80), '')), '');
  v_today date;
begin
  if v_staff is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  perform private.assert_keys(p, array['location_id', 'scope', 'unpaid', 'q'], 'a POS order query');
  if v_location is null or not v_location = any (
       select dl.location_id from public.division_locations dl where dl.id = any (private.my_outlets('pos.access'))) then
    raise exception 'MAKOLA_FORBIDDEN: no POS access at this location' using errcode = 'P0001';
  end if;
  if v_all and not v_location = any (private.my_locations('orders.view.all')) then
    raise exception 'MAKOLA_FORBIDDEN: only supervisors see every POS order' using errcode = 'P0001';
  end if;
  perform private.require_pos_unlocked();
  select (now() at time zone l.timezone)::date into v_today from public.locations l where l.id = v_location;

  return coalesce((
    select jsonb_agg(private.pos_order_json(o.id) order by o.placed_at desc)
    from (
      select o.id, o.placed_at from public.orders o
      where o.location_id = v_location and o.business_date = v_today and o.channel in ('pos', 'phone')
        and (v_all or o.assisted_by_staff_id = v_staff)
        and (not v_unpaid or (o.status <> 'cancelled' and o.payment_status in ('unpaid', 'pending', 'partially_paid')))
        and (v_q is null or o.display_number = v_q or o.order_ref ilike '%' || v_q || '%'
             or o.contact_name ilike '%' || v_q || '%'
             or (char_length(regexp_replace(v_q, '[^0-9]', '', 'g')) >= 4
                 and o.contact_phone_e164 like '%' || regexp_replace(v_q, '[^0-9]', '', 'g') || '%'))
      order by o.placed_at desc
      limit 200
    ) o), '[]'::jsonb);
end;
$$;

create function api.pos_order(p_order_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id;
  if private.my_staff_id() is null or v_order.id is null or not private.can_see_pos_order(v_order) then
    raise exception 'MAKOLA_FORBIDDEN: no such order' using errcode = 'P0001';
  end if;
  perform private.require_pos_unlocked();
  return private.pos_order_json(p_order_id);
end;
$$;

-- A supervisor voids an unpaid POS order (FR-P-21): open groups are cancelled
-- with the reason and their stock goes back; groups already handed over stay
-- completed; the payment status becomes voided. Needs pos.order.void_unpaid at
-- every outlet of the order, on a registered terminal.
create function api.pos_void_unpaid(p_order_id uuid, p_reason text)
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
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null or v_order.channel not in ('pos', 'phone') or exists (
       select 1 from public.fulfillment_groups g
       where g.order_id = p_order_id and not private.has_permission('pos.order.void_unpaid', g.division_location_id)) then
    raise exception 'MAKOLA_FORBIDDEN: voiding needs pos.order.void_unpaid for every part of the order'
      using errcode = 'P0001';
  end if;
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
  values (p_order_id, 'voided', 'voided', v_actor.actor_kind, v_actor.actor_id, v_actor.device_id, v_reason);
  perform private.refresh_order_status(p_order_id);
  perform private.audit('order.voided', 'order', p_order_id, jsonb_build_object('payment_status', v_order.payment_status),
                        jsonb_build_object('payment_status', 'voided', 'reason', v_reason), null, v_order.location_id);
  for v_group in select * from public.fulfillment_groups where order_id = p_order_id loop
    perform private.signal_group(v_group.id);
  end loop;
  return private.pos_order_json(p_order_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Idle lock: activity, lock, unlock
-- ---------------------------------------------------------------------------

-- The register reports activity (at most about once a minute). Refused once locked.
create function api.pos_touch()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v private.staff_sessions := private.my_pos_session();
begin
  if v.session_id is null then
    raise exception 'MAKOLA_FORBIDDEN: POS sessions only' using errcode = 'P0001';
  end if;
  perform private.require_pos_unlocked();
  update private.staff_sessions set pos_active_at = now() where session_id = v.session_id;
end;
$$;

-- The register locks itself after the idle time (or the cashier locks it).
create function api.pos_lock()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.staff_sessions set pos_active_at = '-infinity'
  where session_id = (private.my_pos_session()).session_id;
end;
$$;

-- Server-only (secret key): called after the web server has checked the
-- cashier's password again for this session's own account.
create function api.pos_unlock(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.staff_sessions set pos_active_at = now() where session_id = p_session_id and app = 'pos';
  if not found then
    raise exception 'MAKOLA_FORBIDDEN: not a POS session' using errcode = 'P0001';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function
  private.pos_idle_minutes(), private.my_pos_session(), private.require_pos_unlocked(),
  private.pos_terminal(uuid, boolean), private.stamp_pos_terminal(), private.pos_order_json(uuid),
  private.can_see_pos_order(public.orders)
from public, anon, authenticated;

grant execute on function
  api.pos_register(), api.pos_catalogue(uuid), api.pos_find_customers(uuid, text), api.pos_orders(jsonb),
  api.pos_order(uuid), api.pos_void_unpaid(uuid, text), api.pos_touch(), api.pos_lock()
to authenticated;
grant execute on function api.pos_unlock(uuid) to service_role;
