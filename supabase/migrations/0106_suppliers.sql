-- Inventory → Suppliers (ADR-110): the suppliers made for the asset register (0097, ADR-108)
-- become the whole business's one list, and stock received says who it came from.
--
-- * Who works with them: whoever keeps the assets (assets.edit) or receives stock
--   (inventory.receive) adds and changes suppliers; inventory.view sees them too.
-- * What came from a supplier (items, costs, last delivery) is only ever the caller's own
--   outlets' (inventory.view); the assets only those of their locations (assets.view).
-- * Purchase orders and transfers still come later.

-- ---------------------------------------------------------------------------
-- 1. A receipt knows its supplier
-- ---------------------------------------------------------------------------
-- The column has been there, empty, since 0005.
alter table public.inventory_movements
  add constraint inventory_movements_supplier_fkey foreign key (supplier_id) references public.suppliers (id);
alter table public.inventory_movements
  add constraint inventory_movements_supplier_check check (supplier_id is null or reason = 'receipt');
create index inventory_movements_supplier_idx
  on public.inventory_movements (supplier_id, inventory_location_id, variant_id, created_at desc)
  where supplier_id is not null;
-- An item's last supplier, for its panel on Stock levels.
create index inventory_movements_last_supplier_idx
  on public.inventory_movements (inventory_location_id, variant_id, created_at desc)
  where supplier_id is not null;

-- The writer of stock takes the supplier as its last argument. The new one is made before the
-- old one goes, so no sale made in between finds neither.
create function private.apply_movement(
  p_inventory_location_id uuid,
  p_variant_id uuid,
  p_quantity numeric,
  p_reason public.movement_reason,
  p_allow_negative boolean,
  p_order_item_id uuid,
  p_note text,
  p_unit_cost_cents bigint,
  p_supplier_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_on_hand numeric;
  v_device uuid := nullif(current_setting('makola.device_id', true), '')::uuid;
  v_uid uuid := auth.uid();
begin
  perform private.check_quantity(p_variant_id, abs(p_quantity));

  insert into public.inventory_movements (
    inventory_location_id, variant_id, quantity, reason, order_item_id, note, unit_cost_cents, supplier_id,
    actor_kind, actor_id
  ) values (
    p_inventory_location_id, p_variant_id, p_quantity, p_reason, p_order_item_id, p_note, p_unit_cost_cents,
    p_supplier_id,
    case when v_device is not null then 'device'
         when v_uid is null then 'system'
         when private.is_staff_jwt() then 'staff'
         else 'customer' end::public.audit_actor_kind,
    coalesce(v_device, v_uid)
  )
  returning id into v_id;

  insert into public.inventory_levels as l (inventory_location_id, variant_id, on_hand)
  values (p_inventory_location_id, p_variant_id, p_quantity)
  on conflict (inventory_location_id, variant_id)
  do update set on_hand = l.on_hand + excluded.on_hand, updated_at = now()
  returning on_hand into v_on_hand;

  if v_on_hand < 0 and not p_allow_negative then
    raise exception 'MAKOLA_OUT_OF_STOCK: variant % has % left', p_variant_id, v_on_hand - p_quantity
      using errcode = 'P0001';
  end if;
  return v_id;
end;
$$;
revoke all on function private.apply_movement(uuid, uuid, numeric, public.movement_reason, boolean, uuid, text, bigint, uuid)
  from public, anon, authenticated;

-- Every other caller (sales, returns, waste, counts) keeps the call it has, which now goes
-- through the one writer above.
create or replace function private.apply_movement(
  p_inventory_location_id uuid,
  p_variant_id uuid,
  p_quantity numeric,
  p_reason public.movement_reason,
  p_allow_negative boolean default false,
  p_order_item_id uuid default null,
  p_note text default null,
  p_unit_cost_cents bigint default null
)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select private.apply_movement(p_inventory_location_id, p_variant_id, p_quantity, p_reason, p_allow_negative,
                                p_order_item_id, p_note, p_unit_cost_cents, null::uuid);
$$;

-- ---------------------------------------------------------------------------
-- 2. Who sees and who changes suppliers
-- ---------------------------------------------------------------------------
create function private.can_edit_suppliers()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select cardinality(private.my_locations('assets.edit')) > 0
      or cardinality(private.my_outlets('inventory.receive')) > 0;
$$;
revoke all on function private.can_edit_suppliers() from public, anon, authenticated;

create function private.require_suppliers()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can_edit_suppliers() and cardinality(private.my_outlets('inventory.view')) = 0 then
    raise exception 'MAKOLA_FORBIDDEN: suppliers are for those who receive stock or keep the assets'
      using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function private.require_suppliers() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Receiving, and the history with the supplier
-- ---------------------------------------------------------------------------
create or replace function api.receive_stock(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_outlet uuid := private.juuid(p, 'outlet_id');
  v_variant uuid := private.juuid(p, 'variant_id');
  v_supplier_id uuid := private.juuid(p, 'supplier_id');
  v_supplier public.suppliers;
  v_item record;
  v_qty numeric;
  v_cost bigint := private.jint(p, 'unit_cost_cents');
  v_note text := nullif(btrim(private.jtext(p, 'note', 500)), '');
  v_before public.inventory_levels;
  v_after numeric;
begin
  perform private.assert_keys(p, array['outlet_id', 'variant_id', 'quantity', 'unit_cost_cents', 'note', 'supplier_id'],
                              'stock received');
  select * into v_item from private.stock_item(v_outlet, v_variant, 'inventory.receive');
  v_qty := private.stock_quantity(p, 'quantity', 'the quantity received');
  if v_qty <= 0 then
    raise exception 'MAKOLA_INVALID_INPUT: the quantity received is more than 0' using errcode = 'P0001';
  end if;
  if v_cost is not null and (v_cost < 0 or v_cost > 10000000) then
    raise exception 'MAKOLA_INVALID_INPUT: the unit cost is between $0 and $100,000' using errcode = 'P0001';
  end if;
  if v_supplier_id is not null then
    select * into v_supplier from public.suppliers where id = v_supplier_id;
    if not found or not v_supplier.is_active then
      raise exception 'MAKOLA_INVALID_INPUT: choose a supplier in use' using errcode = 'P0001';
    end if;
  end if;
  v_before := private.lock_level(v_item.inventory_location_id, v_variant);
  perform private.apply_movement(v_item.inventory_location_id, v_variant, v_qty, 'receipt', true, null, v_note, v_cost,
                                 v_supplier_id);
  v_after := v_before.on_hand + v_qty;
  perform private.audit('inventory.received', 'inventory_level', v_variant,
                        jsonb_build_object('on_hand', v_before.on_hand),
                        jsonb_build_object('item', v_item.name, 'received', v_qty, 'on_hand', v_after,
                                           'unit_cost_cents', v_cost, 'note', v_note)
                          || case when v_supplier_id is null then '{}'::jsonb
                                  else jsonb_build_object('supplier', v_supplier.name) end,
                        v_item.division_id, v_item.location_id);
  return jsonb_build_object('on_hand', v_after);
end;
$$;

-- As in 0055 and 0075, with the supplier of each receipt, and `supplier_id` to list only
-- what came from one.
create or replace function api.stock_activity(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_outlet uuid := private.juuid(p, 'outlet_id');
  v_variant uuid := private.juuid(p, 'variant_id');
  v_supplier uuid := private.juuid(p, 'supplier_id');
  v_kind text := private.jtext(p, 'kind', 20);
  v_before timestamptz := private.jtimestamp(p, 'before');
  v_rows jsonb;
begin
  perform private.assert_keys(p, array['outlet_id', 'variant_id', 'supplier_id', 'kind', 'before'], 'stock activity');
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
      'quantity', m.quantity, 'unit', v.unit_of_measure, 'reason', m.reason, 'note', m.note, 'unit_cost_cents', m.unit_cost_cents,
      'supplier', (select s.name from public.suppliers s where s.id = m.supplier_id),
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
      and (v_supplier is null or m.supplier_id = v_supplier)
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

-- As in 0055 and 0075, with each item's last supplier: the one its next delivery most
-- likely comes from.
create or replace function api.stock_levels(p_outlet_id uuid)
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
        'on_hand', coalesce(l.on_hand, 0), 'low_stock_at', l.low_stock_at, 'updated_at', l.updated_at,
        'supplier_id', (select m.supplier_id from public.inventory_movements m
                        where m.inventory_location_id = ol.inventory_location_id and m.variant_id = v.id
                          and m.supplier_id is not null
                        order by m.created_at desc limit 1))
        order by coalesce(o.display_name, p.name), v.sort_order)
      from public.division_offerings o
      join public.products p on p.id = o.product_id and p.archived_at is null
      join public.product_variants v on v.product_id = p.id and v.archived_at is null
      join public.offering_locations ol on ol.offering_id = o.id and ol.division_location_id = p_outlet_id
      left join public.inventory_levels l on l.inventory_location_id = ol.inventory_location_id
                                         and l.variant_id = v.id
      where o.inventory_mode <> 'untracked' and o.status <> 'archived'), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. The suppliers
-- ---------------------------------------------------------------------------
-- Every supplier, with how many items came from each at the caller's outlets and when.
create function api.suppliers()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_outlets uuid[] := private.my_outlets('inventory.view');
begin
  perform private.require_suppliers();
  return jsonb_build_object(
    'can_edit', private.can_edit_suppliers(),
    'sees_stock', cardinality(v_outlets) > 0,
    'suppliers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'contact_name', s.contact_name, 'phone', s.phone, 'email', s.email,
        'is_active', s.is_active, 'items', coalesce(r.items, 0), 'last_received_at', r.last_at)
        order by lower(s.name))
      from public.suppliers s
      left join (
        select m.supplier_id, count(distinct m.variant_id) as items, max(m.created_at) as last_at
        from public.inventory_movements m
        join public.inventory_locations il on il.id = m.inventory_location_id
        where m.supplier_id is not null and il.division_location_id = any (v_outlets)
        group by m.supplier_id) r on r.supplier_id = s.id), '[]'::jsonb));
end;
$$;
revoke all on function api.suppliers() from public, anon;
grant execute on function api.suppliers() to authenticated;

-- One supplier: its details, and each item received from it at the caller's outlets with the
-- last day and the last cost paid (the latest receipt that has one).
create function api.supplier(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.suppliers;
  v_outlets uuid[] := private.my_outlets('inventory.view');
  v_places uuid[] := private.my_locations('assets.view');
begin
  perform private.require_suppliers();
  select * into v from public.suppliers where id = p_id;
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: there is no such supplier' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'id', v.id, 'name', v.name, 'contact_name', v.contact_name, 'phone', v.phone, 'email', v.email,
    'account_number', v.account_number, 'notes', v.notes, 'is_active', v.is_active,
    'can_edit', private.can_edit_suppliers(),
    'sees_stock', cardinality(v_outlets) > 0,
    'assets', (select count(*) from public.assets a
               where a.supplier_id = v.id and a.status <> 'retired' and a.location_id = any (v_places)),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'variant_id', x.variant_id, 'division', d.code,
        'name', coalesce((select coalesce(o.display_name, pr.name) from public.division_offerings o
                          where o.product_id = pr.id and o.division_id = d.id limit 1), pr.name),
        'size', case when (select count(*) from public.product_variants y
                           where y.product_id = pr.id and y.archived_at is null) > 1 then pv.name end,
        'unit', pv.unit_of_measure, 'last_quantity', x.last_quantity, 'last_received_at', x.last_at,
        'last_cost_cents', x.last_cost)
        order by x.last_at desc, x.variant_id)
      from (
        select m.variant_id, il.division_location_id, max(m.created_at) as last_at,
               (array_agg(m.quantity order by m.created_at desc))[1] as last_quantity,
               (array_agg(m.unit_cost_cents order by m.created_at desc)
                  filter (where m.unit_cost_cents is not null))[1] as last_cost
        from public.inventory_movements m
        join public.inventory_locations il on il.id = m.inventory_location_id
        where m.supplier_id = v.id and il.division_location_id = any (v_outlets)
        group by m.variant_id, il.division_location_id) x
      join public.product_variants pv on pv.id = x.variant_id
      join public.products pr on pr.id = pv.product_id
      join public.division_locations dl on dl.id = x.division_location_id
      join public.divisions d on d.id = dl.division_id), '[]'::jsonb));
end;
$$;
revoke all on function api.supplier(uuid) from public, anon;
grant execute on function api.supplier(uuid) to authenticated;

-- As in 0097; those who receive stock may save one too.
create or replace function api.save_supplier(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_old public.suppliers;
  v public.suppliers;
  v_name text := private.jtext(p, 'name', 120);
  v_email text := private.jtext(p, 'email', 254);
begin
  perform private.assert_keys(p, array['id', 'name', 'contact_name', 'phone', 'email', 'account_number', 'notes',
                                       'is_active'], 'a supplier');
  if not private.can_edit_suppliers() then
    raise exception 'MAKOLA_FORBIDDEN: this needs assets.edit or inventory.receive' using errcode = 'P0001';
  end if;
  if v_name is null then
    raise exception 'MAKOLA_INVALID_INPUT: name: give the supplier a name' using errcode = 'P0001';
  end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'MAKOLA_INVALID_INPUT: email: this is not an email address' using errcode = 'P0001';
  end if;
  if v_id is not null then
    select * into v_old from public.suppliers where id = v_id for update;
    if not found then
      raise exception 'MAKOLA_NOT_FOUND: there is no such supplier' using errcode = 'P0001';
    end if;
  end if;
  begin
    if v_id is null then
      insert into public.suppliers (name, contact_name, phone, email, account_number, notes, is_active)
      values (v_name, private.jtext(p, 'contact_name', 80), private.jtext(p, 'phone', 40), v_email,
              private.jtext(p, 'account_number', 60), private.jtext(p, 'notes', 2000),
              coalesce(private.jbool(p, 'is_active'), true))
      returning * into v;
    else
      update public.suppliers
      set name = v_name, contact_name = private.jtext(p, 'contact_name', 80), phone = private.jtext(p, 'phone', 40),
          email = v_email, account_number = private.jtext(p, 'account_number', 60),
          notes = private.jtext(p, 'notes', 2000), is_active = coalesce(private.jbool(p, 'is_active'), true)
      where id = v_id
      returning * into v;
    end if;
  exception when unique_violation then
    raise exception 'MAKOLA_INVALID_INPUT: name: there is already a supplier with this name' using errcode = 'P0001';
  end;
  perform private.audit('supplier.saved', 'supplier', v.id, to_jsonb(v_old) - 'updated_at', to_jsonb(v) - 'updated_at',
                        null, null);
  return jsonb_build_object('id', v.id, 'name', v.name);
end;
$$;
