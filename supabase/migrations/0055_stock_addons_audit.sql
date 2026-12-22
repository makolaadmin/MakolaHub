-- M3.7 (ADR-080): simple stock for chosen Kitchen items, add-on orders at the till, and the
-- audit log for the admin.
--
-- Owner decisions (2026-12-22):
-- * Stock: a per-item switch (untracked, tracked = sold out at zero, tracked_allow_negative =
--   keep selling and flag); a stock page with Receive, Adjust (waste or correction), Count and a
--   low-stock line. Suppliers, purchase orders and transfers come later.
-- * Add-on orders are made at the till only, for an order the kitchen has not finished.
-- * The audit log is for the admin only.

-- ---------------------------------------------------------------------------
-- 1. Permissions
-- ---------------------------------------------------------------------------
-- The audit log is the admin's (owner decision): no other role keeps audit.view.
delete from public.role_permissions rp
using public.roles r
where r.id = rp.role_id and rp.permission_key = 'audit.view' and r.key <> 'platform_admin';

update public.permissions set description = 'Record stock received (Admin → Stock)' where key = 'inventory.receive';

-- ---------------------------------------------------------------------------
-- 2. Stock
-- ---------------------------------------------------------------------------
alter table public.inventory_levels
  add column low_stock_at numeric(12,3) check (low_stock_at is null or (low_stock_at >= 0 and low_stock_at <= 100000));
comment on column public.inventory_levels.low_stock_at is
  'Show the item as low at or below this quantity (null: no low-stock line). ADR-080';

-- Whether a size can be sold now as far as stock goes: untracked and keep-selling items always
-- can; a tracked item needs stock on hand. Security definer so the menu (anon) can ask without
-- reading stock levels.
create function private.in_stock(p_mode public.inventory_mode, p_inventory_location_id uuid, p_variant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_mode is distinct from 'tracked' or coalesce((
    select l.on_hand > 0 from public.inventory_levels l
    where l.inventory_location_id = p_inventory_location_id and l.variant_id = p_variant_id), false);
$$;
revoke all on function private.in_stock(public.inventory_mode, uuid, uuid) from public;
grant execute on function private.in_stock(public.inventory_mode, uuid, uuid) to anon, authenticated;

-- The tracked size at an outlet, for the stock functions: checks the permission at that outlet.
create function private.stock_item(p_outlet_id uuid, p_variant_id uuid, p_permission text)
returns table (offering_id uuid, division_id uuid, location_id uuid, inventory_location_id uuid,
               mode public.inventory_mode, name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_outlet_id is null or not (p_outlet_id = any (private.my_outlets(p_permission))) then
    raise exception 'MAKOLA_FORBIDDEN: stock needs % at this outlet', p_permission using errcode = 'P0001';
  end if;
  return query
    select o.id, o.division_id, dl.location_id, ol.inventory_location_id, o.inventory_mode,
           coalesce(o.display_name, p.name) || case when (select count(*) from public.product_variants x
                                                          where x.product_id = p.id and x.archived_at is null) > 1
                                                    then ' (' || v.name || ')' else '' end
    from public.product_variants v
    join public.products p on p.id = v.product_id
    join public.division_offerings o on o.product_id = p.id
    join public.offering_locations ol on ol.offering_id = o.id and ol.division_location_id = p_outlet_id
    join public.division_locations dl on dl.id = ol.division_location_id
    where v.id = p_variant_id and v.archived_at is null and o.inventory_mode <> 'untracked'
      and ol.inventory_location_id is not null
    limit 1;
  if not found then
    raise exception 'MAKOLA_INVALID_INPUT: this item does not track stock here' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function private.stock_item(uuid, uuid, text) from public, anon, authenticated;

-- Stock levels of an outlet: every size of every item that tracks stock.
create function api.stock_levels(p_outlet_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_outlet_id is null or not (p_outlet_id = any (private.my_outlets('inventory.view'))) then
    raise exception 'MAKOLA_FORBIDDEN: stock is for managers' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'outlet_id', p_outlet_id,
    'can_receive', p_outlet_id = any (private.my_outlets('inventory.receive')),
    'can_adjust', p_outlet_id = any (private.my_outlets('inventory.adjust')),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'offering_id', o.id, 'variant_id', v.id, 'name', coalesce(o.display_name, p.name),
        'size', case when (select count(*) from public.product_variants x
                           where x.product_id = p.id and x.archived_at is null) > 1 then v.name end,
        'mode', o.inventory_mode, 'status', o.status, 'unit', v.unit_of_measure,
        'on_hand', coalesce(l.on_hand, 0), 'low_stock_at', l.low_stock_at, 'updated_at', l.updated_at)
        order by coalesce(o.display_name, p.name), v.sort_order)
      from public.division_offerings o
      join public.products p on p.id = o.product_id and p.archived_at is null
      join public.product_variants v on v.product_id = p.id and v.archived_at is null and v.sold_by = 'unit'
      join public.offering_locations ol on ol.offering_id = o.id and ol.division_location_id = p_outlet_id
      left join public.inventory_levels l on l.inventory_location_id = ol.inventory_location_id
                                         and l.variant_id = v.id
      where o.inventory_mode <> 'untracked' and o.status <> 'archived'), '[]'::jsonb));
end;
$$;
revoke all on function api.stock_levels(uuid) from public, anon;
grant execute on function api.stock_levels(uuid) to authenticated;

-- Stock movements at an outlet, newest first: one size's history, or every receipt, adjustment
-- or count. 50 a page; p_before is the last row's created_at.
create function api.stock_activity(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_outlet uuid := private.juuid(p, 'outlet_id');
  v_variant uuid := private.juuid(p, 'variant_id');
  v_kind text := private.jtext(p, 'kind', 20);
  v_before timestamptz := private.jtimestamp(p, 'before');
  v_rows jsonb;
begin
  perform private.assert_keys(p, array['outlet_id', 'variant_id', 'kind', 'before'], 'stock activity');
  if v_outlet is null or not (v_outlet = any (private.my_outlets('inventory.view'))) then
    raise exception 'MAKOLA_FORBIDDEN: stock is for managers' using errcode = 'P0001';
  end if;
  if v_kind is not null and v_kind not in ('receipt', 'adjustment', 'count', 'sale') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown kind of stock change' using errcode = 'P0001';
  end if;
  select coalesce(jsonb_agg(r order by (r ->> 'at') desc), '[]'::jsonb) into v_rows
  from (
    select jsonb_build_object(
      'id', m.id, 'at', m.created_at, 'variant_id', m.variant_id,
      'name', coalesce((select coalesce(o.display_name, pr.name) from public.division_offerings o
                        join public.offering_locations ol on ol.offering_id = o.id
                        where o.product_id = pr.id and ol.inventory_location_id = m.inventory_location_id
                        limit 1), pr.name),
      'size', case when (select count(*) from public.product_variants x
                         where x.product_id = pr.id and x.archived_at is null) > 1 then v.name end,
      'quantity', m.quantity, 'reason', m.reason, 'note', m.note, 'unit_cost_cents', m.unit_cost_cents,
      'who', case m.actor_kind
               when 'staff' then (select s.display_name from public.staff_members s where s.auth_user_id = m.actor_id)
               when 'device' then (select d.name from public.devices d where d.id = m.actor_id)
               when 'customer' then 'Customer'
               else 'System' end,
      'order_number', (select o.display_number from public.order_items i
                       join public.fulfillment_groups g on g.id = i.fulfillment_group_id
                       join public.orders o on o.id = g.order_id where i.id = m.order_item_id)) as r
    from public.inventory_movements m
    join public.inventory_locations il on il.id = m.inventory_location_id and il.division_location_id = v_outlet
    join public.product_variants v on v.id = m.variant_id
    join public.products pr on pr.id = v.product_id
    where (v_variant is null or m.variant_id = v_variant)
      and (v_kind is null
           or (v_kind = 'adjustment' and m.reason in ('adjustment', 'waste'))
           or (v_kind = 'sale' and m.reason in ('sale', 'return'))
           or m.reason::text = v_kind)
      and (v_before is null or m.created_at < v_before)
    order by m.created_at desc
    limit 50) x;
  return jsonb_build_object('rows', v_rows, 'more', jsonb_array_length(v_rows) = 50);
end;
$$;
revoke all on function api.stock_activity(jsonb) from public, anon;
grant execute on function api.stock_activity(jsonb) to authenticated;

-- Locks a size's level row (creating it at 0), so a count or a correction reads a quantity no
-- sale can change before it is written.
create function private.lock_level(p_inventory_location_id uuid, p_variant_id uuid)
returns public.inventory_levels
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.inventory_levels;
begin
  insert into public.inventory_levels (inventory_location_id, variant_id, on_hand)
  values (p_inventory_location_id, p_variant_id, 0)
  on conflict (inventory_location_id, variant_id) do nothing;
  select * into v from public.inventory_levels
  where inventory_location_id = p_inventory_location_id and variant_id = p_variant_id
  for update;
  return v;
end;
$$;
revoke all on function private.lock_level(uuid, uuid) from public, anon, authenticated;

create function private.stock_quantity(p jsonb, p_key text, p_label text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  v numeric;
begin
  begin
    v := (p ->> p_key)::numeric;
  exception when others then
    v := null;
  end;
  if v is null or v <> round(v, 3) or abs(v) > 100000 then
    raise exception 'MAKOLA_INVALID_INPUT: % is a number up to 100,000', p_label using errcode = 'P0001';
  end if;
  return v;
end;
$$;
revoke all on function private.stock_quantity(jsonb, text, text) from public, anon, authenticated;

-- Stock received: adds to what is on hand (inventory.receive).
create function api.receive_stock(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_outlet uuid := private.juuid(p, 'outlet_id');
  v_variant uuid := private.juuid(p, 'variant_id');
  v_item record;
  v_qty numeric;
  v_cost bigint := private.jint(p, 'unit_cost_cents');
  v_note text := nullif(btrim(private.jtext(p, 'note', 500)), '');
  v_before public.inventory_levels;
  v_after numeric;
begin
  perform private.assert_keys(p, array['outlet_id', 'variant_id', 'quantity', 'unit_cost_cents', 'note'],
                              'stock received');
  select * into v_item from private.stock_item(v_outlet, v_variant, 'inventory.receive');
  v_qty := private.stock_quantity(p, 'quantity', 'the quantity received');
  if v_qty <= 0 then
    raise exception 'MAKOLA_INVALID_INPUT: the quantity received is more than 0' using errcode = 'P0001';
  end if;
  if v_cost is not null and (v_cost < 0 or v_cost > 10000000) then
    raise exception 'MAKOLA_INVALID_INPUT: the unit cost is between $0 and $100,000' using errcode = 'P0001';
  end if;
  v_before := private.lock_level(v_item.inventory_location_id, v_variant);
  perform private.apply_movement(v_item.inventory_location_id, v_variant, v_qty, 'receipt', true, null, v_note, v_cost);
  v_after := v_before.on_hand + v_qty;
  perform private.audit('inventory.received', 'inventory_level', v_variant,
                        jsonb_build_object('on_hand', v_before.on_hand),
                        jsonb_build_object('item', v_item.name, 'received', v_qty, 'on_hand', v_after,
                                           'unit_cost_cents', v_cost, 'note', v_note),
                        v_item.division_id, v_item.location_id);
  return jsonb_build_object('on_hand', v_after);
end;
$$;
revoke all on function api.receive_stock(jsonb) from public, anon;
grant execute on function api.receive_stock(jsonb) to authenticated;

-- Waste (taken away) or a correction (added or taken away), with a reason (inventory.adjust,
-- with the authenticator code). A tracked item cannot go below 0; a keep-selling item can.
create function api.adjust_stock(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_outlet uuid := private.juuid(p, 'outlet_id');
  v_variant uuid := private.juuid(p, 'variant_id');
  v_kind text := private.jtext(p, 'kind', 20);
  v_item record;
  v_qty numeric;
  v_note text := nullif(btrim(private.jtext(p, 'note', 500)), '');
  v_before public.inventory_levels;
  v_after numeric;
begin
  perform private.assert_keys(p, array['outlet_id', 'variant_id', 'kind', 'quantity', 'note'], 'a stock adjustment');
  select * into v_item from private.stock_item(v_outlet, v_variant, 'inventory.adjust');
  if v_kind is null or v_kind not in ('waste', 'correction') then
    raise exception 'MAKOLA_INVALID_INPUT: choose waste or correction' using errcode = 'P0001';
  end if;
  v_qty := private.stock_quantity(p, 'quantity', 'the quantity');
  if v_qty = 0 or (v_kind = 'waste' and v_qty < 0) then
    raise exception 'MAKOLA_INVALID_INPUT: enter how many' using errcode = 'P0001';
  end if;
  if v_note is null then
    raise exception 'MAKOLA_INVALID_INPUT: give a reason' using errcode = 'P0001';
  end if;
  if v_kind = 'waste' then
    v_qty := -v_qty;
  end if;
  v_before := private.lock_level(v_item.inventory_location_id, v_variant);
  v_after := v_before.on_hand + v_qty;
  if v_after < 0 and v_item.mode = 'tracked' then
    raise exception 'MAKOLA_INVALID_INPUT: only % on hand', trim_scale(v_before.on_hand) using errcode = 'P0001';
  end if;
  perform private.apply_movement(v_item.inventory_location_id, v_variant, v_qty,
                                 case v_kind when 'waste' then 'waste' else 'adjustment' end::public.movement_reason,
                                 true, null, v_note);
  perform private.audit('inventory.adjusted', 'inventory_level', v_variant,
                        jsonb_build_object('on_hand', v_before.on_hand),
                        jsonb_build_object('item', v_item.name, 'kind', v_kind, 'change', v_qty, 'on_hand', v_after,
                                           'note', v_note),
                        v_item.division_id, v_item.location_id);
  return jsonb_build_object('on_hand', v_after);
end;
$$;
revoke all on function api.adjust_stock(jsonb) from public, anon;
grant execute on function api.adjust_stock(jsonb) to authenticated;

-- A count: what is on the shelf replaces what the system thought (inventory.adjust).
create function api.count_stock(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_outlet uuid := private.juuid(p, 'outlet_id');
  v_variant uuid := private.juuid(p, 'variant_id');
  v_item record;
  v_counted numeric;
  v_before public.inventory_levels;
begin
  perform private.assert_keys(p, array['outlet_id', 'variant_id', 'counted'], 'a stock count');
  select * into v_item from private.stock_item(v_outlet, v_variant, 'inventory.adjust');
  v_counted := private.stock_quantity(p, 'counted', 'the count');
  if v_counted < 0 then
    raise exception 'MAKOLA_INVALID_INPUT: a count is 0 or more' using errcode = 'P0001';
  end if;
  v_before := private.lock_level(v_item.inventory_location_id, v_variant);
  if v_counted <> v_before.on_hand then
    perform private.apply_movement(v_item.inventory_location_id, v_variant, v_counted - v_before.on_hand, 'count', true,
                                   null, 'Counted ' || trim_scale(v_counted));
  end if;
  perform private.audit('inventory.counted', 'inventory_level', v_variant,
                        jsonb_build_object('on_hand', v_before.on_hand),
                        jsonb_build_object('item', v_item.name, 'counted', v_counted,
                                           'difference', v_counted - v_before.on_hand),
                        v_item.division_id, v_item.location_id);
  return jsonb_build_object('on_hand', v_counted, 'difference', v_counted - v_before.on_hand);
end;
$$;
revoke all on function api.count_stock(jsonb) from public, anon;
grant execute on function api.count_stock(jsonb) to authenticated;

-- The low-stock line of a size (inventory.adjust); null removes it.
create function api.set_low_stock(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_outlet uuid := private.juuid(p, 'outlet_id');
  v_variant uuid := private.juuid(p, 'variant_id');
  v_item record;
  v_at numeric;
  v_before public.inventory_levels;
begin
  perform private.assert_keys(p, array['outlet_id', 'variant_id', 'low_stock_at'], 'a low-stock line');
  select * into v_item from private.stock_item(v_outlet, v_variant, 'inventory.adjust');
  if jsonb_typeof(p -> 'low_stock_at') is distinct from 'null' and p ? 'low_stock_at' then
    v_at := private.stock_quantity(p, 'low_stock_at', 'the low-stock line');
    if v_at < 0 then
      raise exception 'MAKOLA_INVALID_INPUT: the low-stock line is 0 or more' using errcode = 'P0001';
    end if;
  end if;
  v_before := private.lock_level(v_item.inventory_location_id, v_variant);
  update public.inventory_levels set low_stock_at = v_at
  where inventory_location_id = v_item.inventory_location_id and variant_id = v_variant;
  perform private.audit('inventory.low_stock_set', 'inventory_level', v_variant,
                        jsonb_build_object('low_stock_at', v_before.low_stock_at),
                        jsonb_build_object('item', v_item.name, 'low_stock_at', v_at),
                        v_item.division_id, v_item.location_id);
end;
$$;
revoke all on function api.set_low_stock(jsonb) from public, anon;
grant execute on function api.set_low_stock(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. The menu: a tracked item with nothing on hand is sold out
-- ---------------------------------------------------------------------------
create or replace view public.sellable_items with (security_invoker = true) as
 SELECT dl.id AS division_location_id,
    dl.location_id,
    o.division_id,
    d.code AS division_code,
    o.id AS offering_id,
    p.id AS product_id,
    v.id AS variant_id,
    COALESCE(o.display_name, p.name) AS name,
    v.name AS variant_name,
    v.is_default AS is_default_variant,
    v.sold_by,
    v.unit_of_measure,
    v.quantity_step,
    pr.id AS offering_price_id,
    pr.price_cents,
    pr.compare_at_cents,
    pr.currency,
    NOT (EXISTS ( SELECT 1
           FROM public.outlet_availability a
          WHERE a.division_location_id = dl.id AND a.offering_id = o.id AND (a.variant_id IS NULL OR a.variant_id = v.id) AND NOT a.is_available AND (a.unavailable_until IS NULL OR a.unavailable_until > now())))
      AND private.in_stock(o.inventory_mode, ol.inventory_location_id, v.id) AS is_available,
    o.available_online,
    o.available_pos,
    o.tax_category_id,
    COALESCE(oi.storage_path, pi.storage_path) AS image_path,
    COALESCE(( SELECT array_agg(ca.category_id ORDER BY ca.sort_order) AS array_agg
           FROM public.category_assignments ca
          WHERE ca.offering_id = o.id), '{}'::uuid[]) AS category_ids,
    o.is_featured,
    o.sort_order,
    v.sort_order AS variant_sort_order,
    vi.storage_path AS variant_image_path,
    bo.offer_id,
    bo.label AS offer_label,
    bo.unit_discount_cents AS offer_unit_discount_cents
   FROM public.division_offerings o
     JOIN public.divisions d ON d.id = o.division_id AND d.is_active
     JOIN public.products p ON p.id = o.product_id AND p.archived_at IS NULL
     JOIN public.product_variants v ON v.product_id = p.id AND v.archived_at IS NULL
     JOIN public.offering_locations ol ON ol.offering_id = o.id AND ol.is_listed
     JOIN public.division_locations dl ON dl.id = ol.division_location_id AND dl.is_active
     CROSS JOIN LATERAL ( SELECT x.id,
            x.price_cents,
            x.compare_at_cents,
            x.currency
           FROM public.offering_prices x
          WHERE x.offering_id = o.id AND x.variant_id = v.id AND (x.location_id = dl.location_id OR x.location_id IS NULL) AND x.effective @> now()
          ORDER BY x.location_id
         LIMIT 1) pr
     LEFT JOIN public.product_images oi ON oi.id = o.image_id
     LEFT JOIN LATERAL ( SELECT i.storage_path
           FROM public.product_images i
          WHERE i.product_id = p.id AND i.variant_id IS NULL
          ORDER BY i.sort_order, i.created_at
         LIMIT 1) pi ON true
     LEFT JOIN LATERAL ( SELECT i.storage_path
           FROM public.product_images i
          WHERE i.variant_id = v.id
          ORDER BY i.created_at DESC, i.sort_order DESC
         LIMIT 1) vi ON true
     LEFT JOIN LATERAL private.best_offer(o.division_id, o.id, pr.price_cents, pr.compare_at_cents) bo ON true
  WHERE o.status = 'active'::public.offering_status;

-- ---------------------------------------------------------------------------
-- 4. Add-on orders at the till
-- ---------------------------------------------------------------------------
create or replace function "api"."place_order"("p" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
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
                                 (v_options ->> 'tip_bps')::integer);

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
$_$;


ALTER FUNCTION "api"."place_order"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."pos_catalogue"("p_location_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
          'category_ids', to_jsonb(min(s.category_ids)),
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
            'offer_label', s.offer_label,
            'offer_unit_discount_cents', s.offer_unit_discount_cents,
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

create or replace function "private"."kds_ticket"("p_group" "public"."fulfillment_groups", "p_station_ids" "uuid"[]) RETURNS "jsonb"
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
        'id', i.id, 'quantity', i.quantity, 'name', coalesce(i.kitchen_name, i.product_name),
        'variant', i.variant_name, 'notes', i.notes, 'requires_preparation', i.requires_preparation,
        'modifiers', coalesce((select jsonb_agg(coalesce(m.kitchen_name, m.option_name) order by m.created_at, m.id)
                               from public.order_item_modifiers m where m.order_item_id = i.id), '[]'::jsonb))
        order by i.line_number)
      from public.order_items i
      where i.fulfillment_group_id = p_group.id
        and (cardinality(p_station_ids) = 0 or i.prep_station_id = any (p_station_ids))), '[]'::jsonb),
    'other_station_items', (select count(*) from public.order_items i
                            where i.fulfillment_group_id = p_group.id and cardinality(p_station_ids) > 0
                              and (i.prep_station_id is null or not (i.prep_station_id = any (p_station_ids)))),
    'requires_preparation', exists (select 1 from public.order_items i
                                    where i.fulfillment_group_id = p_group.id and i.requires_preparation),
    'other_groups', coalesce((
      select jsonb_agg(jsonb_build_object('division', dv.name,
                                          'items', (select count(*) from public.order_items x
                                                    where x.fulfillment_group_id = og.id))
                       order by og.label)
      from public.fulfillment_groups og join public.divisions dv on dv.id = og.division_id
      where og.order_id = p_group.order_id and og.id <> p_group.id and og.status <> 'cancelled'), '[]'::jsonb)
  )
  from public.orders o
  join public.division_locations dl on dl.id = p_group.division_location_id
  where o.id = p_group.order_id;
$$;

create or replace function "private"."pos_order_json"("p_order_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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

create or replace function "api"."outlet_order"("p_group_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_group public.fulfillment_groups;
  v_order public.orders;
  v_outlets uuid[];
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  select * into v_group from public.fulfillment_groups where id = p_group_id;
  if v_group.id is null or not private.has_permission('orders.view', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: no such order group' using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where id = v_group.order_id;
  select array_agg(division_location_id) into v_outlets from public.fulfillment_groups where order_id = v_order.id;

  return private.group_json(v_group.id, true) || jsonb_build_object(
    'order_id', v_order.id,
    'order_ref', v_order.order_ref,
    'display_number', v_order.display_number,
    'channel', v_order.channel,
    'origin_app', v_order.origin_app,
    'placed_at', v_order.placed_at,
    'released_at', v_group.released_at,
    'started_at', v_group.started_at,
    'cancel_reason', v_group.cancel_reason,
    'contact_name', v_order.contact_name,
    'contact_phone', v_order.contact_phone_e164,
    'customer_note', v_order.customer_note,
    'payment_status', v_order.payment_status,
    'related_order_id', v_order.related_order_id,
    'addon_to', (select r.display_number from public.orders r where r.id = v_order.related_order_id),
    'timezone', (select l.timezone from public.locations l where l.id = v_order.location_id),
    'other_groups', (select count(*) from public.fulfillment_groups x where x.order_id = v_order.id and x.id <> v_group.id),
    'other_items', (select coalesce(sum(1), 0) from public.order_items i
                    join public.fulfillment_groups x on x.id = i.fulfillment_group_id
                    where x.order_id = v_order.id and x.id <> v_group.id),
    -- The whole order is paid at once (FR-S-07); only someone who may take payment
    -- for every outlet in it sees the amount due.
    'can_take_payment', v_order.status <> 'cancelled'
                        and v_order.payment_status in ('unpaid', 'pending', 'partially_paid')
                        and v_outlets <@ private.my_outlets('orders.fulfill'),
    'amount_due_cents', case when v_outlets <@ private.my_outlets('orders.fulfill') then
                          v_order.total_cents - (select coalesce(sum(p.amount_cents), 0) from public.payments p
                                                 where p.order_id = v_order.id and p.status = 'succeeded') end,
    'require_payment_before_handover', (select dl.require_payment_before_handover from public.division_locations dl
                                        where dl.id = v_group.division_location_id),
    'can', jsonb_build_object(
      'fulfill', private.has_permission('orders.fulfill', v_group.division_location_id),
      'cancel', private.has_permission('orders.cancel', v_group.division_location_id),
      'cancel_after_accept', private.has_permission('orders.cancel.after_accept', v_group.division_location_id)),
    'events', (select coalesce(jsonb_agg(jsonb_build_object(
                 'at', e.created_at, 'type', e.event_type, 'from', e.from_status, 'to', e.to_status, 'note', e.note,
                 'actor', case e.actor_kind
                            when 'staff' then coalesce((select s.display_name from public.staff_members s
                                                        where s.id = e.actor_id), 'Staff')
                            when 'customer' then 'Customer'
                            when 'device' then 'Kitchen display'
                            else 'System' end)
                 -- Events of one transaction share created_at: placement comes first.
                 order by e.created_at, case e.event_type when 'placed' then 0 when 'group_created' then 1 else 2 end,
                          e.id), '[]')
               from public.order_events e
               where e.order_id = v_order.id and (e.fulfillment_group_id is null or e.fulfillment_group_id = v_group.id))
  );
end;
$$;
-- ---------------------------------------------------------------------------
-- 5. The audit log (the admin only)
-- ---------------------------------------------------------------------------
-- Who did what, newest first, 50 a page. Filters: area (the first part of the action, e.g.
-- catalogue), a staff member, a date range (from and to, both days included, in the first
-- location's time zone); p.before_at with p.before_id pages back.
create function api.audit_log(p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_area text := private.jtext(p, 'area', 30);
  v_staff uuid := private.juuid(p, 'staff_id');
  v_from_day text := private.jtext(p, 'from', 10);
  v_to_day text := private.jtext(p, 'to', 10);
  v_before_at timestamptz := private.jtimestamp(p, 'before_at');
  v_before_id uuid := private.juuid(p, 'before_id');
  v_tz text := coalesce((select l.timezone from public.locations l order by l.id limit 1), 'UTC');
  v_from timestamptz;
  v_to timestamptz;
  v_actor uuid;
  v_rows jsonb;
begin
  perform private.assert_keys(p, array['area', 'staff_id', 'from', 'to', 'before_at', 'before_id'], 'the audit log');
  if private.my_staff_id() is null or not private.has_platform_permission('audit.view') then
    raise exception 'MAKOLA_FORBIDDEN: the audit log is for the admin, with the authenticator code'
      using errcode = 'P0001';
  end if;
  if v_area is not null and v_area !~ '^[a-z_]+$' then
    raise exception 'MAKOLA_INVALID_INPUT: unknown area' using errcode = 'P0001';
  end if;
  if (v_from_day is not null and v_from_day !~ '^\d{4}-\d{2}-\d{2}$')
     or (v_to_day is not null and v_to_day !~ '^\d{4}-\d{2}-\d{2}$') then
    raise exception 'MAKOLA_INVALID_INPUT: dates are YYYY-MM-DD' using errcode = 'P0001';
  end if;
  if (v_before_at is null) <> (v_before_id is null) then
    raise exception 'MAKOLA_INVALID_INPUT: before_at and before_id go together' using errcode = 'P0001';
  end if;
  begin
    v_from := v_from_day::date::timestamp at time zone v_tz;
    v_to := (v_to_day::date + 1)::timestamp at time zone v_tz;
  exception when others then
    raise exception 'MAKOLA_INVALID_INPUT: that is not a date' using errcode = 'P0001';
  end;
  if v_staff is not null then
    select s.auth_user_id into v_actor from public.staff_members s where s.id = v_staff;
  end if;

  select coalesce(jsonb_agg(x.r order by x.at desc, x.id desc), '[]'::jsonb) into v_rows
  from (
    select a.occurred_at as at, a.id, jsonb_build_object(
      'id', a.id, 'at', a.occurred_at, 'action', a.action, 'entity_type', a.entity_type, 'entity_id', a.entity_id,
      'actor_kind', a.actor_kind,
      'who', case a.actor_kind
               when 'staff' then coalesce((select s.display_name from public.staff_members s
                                           where s.auth_user_id = a.actor_id), 'Staff')
               when 'device' then coalesce((select d.name from public.devices d where d.id = a.actor_id), 'Device')
               when 'customer' then 'Customer'
               else 'System' end,
      'device', (select d.name from public.devices d where d.id = a.device_id and a.actor_kind <> 'device'),
      'division', (select dv.name from public.divisions dv where dv.id = a.division_id),
      'before', a.before, 'after', a.after) as r
    from public.audit_logs a
    where (v_area is null or a.action like v_area || '.%')
      and (v_staff is null or (a.actor_kind = 'staff' and a.actor_id = v_actor))
      and (v_from is null or a.occurred_at >= v_from)
      and (v_to is null or a.occurred_at < v_to)
      and (v_before_at is null or (a.occurred_at, a.id) < (v_before_at, v_before_id))
    order by a.occurred_at desc, a.id desc
    limit 50) x;

  return jsonb_build_object(
    'entries', v_rows,
    'more', jsonb_array_length(v_rows) = 50,
    'timezone', v_tz,
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.display_name) order by s.display_name, s.id)
      from public.staff_members s), '[]'::jsonb));
end;
$$;
revoke all on function api.audit_log(jsonb) from public, anon;
grant execute on function api.audit_log(jsonb) to authenticated;
