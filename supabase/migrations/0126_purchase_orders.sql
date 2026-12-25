-- Purchase orders (ADR-115): what was asked of a supplier, before it arrives.
--
-- * An order is one outlet's and one supplier's: items and quantities, the cost expected and
--   the day. It is a draft until it is ordered; nothing is sent to the supplier from here.
-- * A delivery may name the order it answers (stock_deliveries.purchase_order_id). What came is
--   counted from its deliveries, so taking one back opens the order again by itself.
-- * Ordering is optional: receiving works without one, as before.
-- * inventory.order (new, managers, with the authenticator code) writes orders and, like
--   inventory.pay, sees their costs. Whoever receives sees what is expected, without costs.

insert into public.permissions (key, module, label, description, scope, is_sensitive, requires_mfa, needs, apps) values
  ('inventory.order', 'inventory', 'Order from suppliers', 'Write, change and cancel purchase orders, with their costs',
   'outlet', true, true, '{inventory.view}', '{admin.access}');
insert into public.role_permissions (role_id, permission_key)
select r.id, 'inventory.order' from public.roles r where r.key in ('platform_admin', 'division_manager');

create sequence private.purchase_order_seq;

create table public.purchase_orders (
  -- Made by the form, so a second press finds the first one's order.
  id uuid primary key,
  number text not null unique default 'PO-' || lpad(nextval('private.purchase_order_seq')::text, 4, '0'),
  division_location_id uuid not null references public.division_locations (id),
  supplier_id uuid not null references public.suppliers (id),
  expected_on date,
  -- For the supplier: printed on the order.
  note text check (char_length(note) between 1 and 500),
  -- Goes up with every change, so two people never overwrite each other.
  version integer not null default 1,
  created_by uuid references public.staff_members (id),
  created_at timestamptz not null default now(),
  ordered_by uuid references public.staff_members (id),
  ordered_at timestamptz,
  -- The rest is not coming.
  closed_at timestamptz,
  cancelled_at timestamptz,
  cancelled_reason text check (char_length(cancelled_reason) between 1 and 300),
  owner_site_id uuid default private.deployment_site_id() references public.sites (id),
  origin public.record_origin not null default private.deployment_origin(),
  check (closed_at is null or ordered_at is not null),
  check (closed_at is null or cancelled_at is null)
);
create index purchase_orders_outlet_idx on public.purchase_orders (division_location_id, created_at desc);
create index purchase_orders_supplier_idx on public.purchase_orders (supplier_id, created_at desc);
create index purchase_orders_created_by_idx on public.purchase_orders (created_by);
create index purchase_orders_ordered_by_idx on public.purchase_orders (ordered_by);
create index purchase_orders_owner_site_idx on public.purchase_orders (owner_site_id);

-- A tracked item, or anything else by its name (a sack of onions).
create table public.purchase_order_lines (
  id uuid primary key default public.uuid_v7(),
  order_id uuid not null references public.purchase_orders (id),
  position integer not null check (position > 0),
  variant_id uuid references public.product_variants (id),
  name text check (name = btrim(name) and char_length(name) between 1 and 120),
  quantity numeric(12, 3) not null check (quantity > 0),
  unit_cost_cents bigint check (unit_cost_cents between 0 and 10000000),
  owner_site_id uuid default private.deployment_site_id() references public.sites (id),
  origin public.record_origin not null default private.deployment_origin(),
  check ((variant_id is null) <> (name is null)),
  unique (order_id, position),
  unique (order_id, variant_id)
);
create unique index purchase_order_lines_name_idx on public.purchase_order_lines (order_id, lower(name)) where name is not null;
create index purchase_order_lines_variant_idx on public.purchase_order_lines (variant_id);
create index purchase_order_lines_owner_site_idx on public.purchase_order_lines (owner_site_id);

alter table public.stock_deliveries add column purchase_order_id uuid references public.purchase_orders (id);
create index stock_deliveries_order_idx on public.stock_deliveries (purchase_order_id);

-- Reached only through the functions below.
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_lines enable row level security;
revoke all on public.purchase_orders, public.purchase_order_lines from anon, authenticated;

create trigger purchase_orders_no_delete before delete on public.purchase_orders
  for each row execute function private.reject_delete();
create trigger purchase_orders_protect before update on public.purchase_orders
  for each row execute function private.protect_columns('number', 'division_location_id', 'created_by', 'created_at');
create trigger purchase_orders_owner before insert or update or delete on public.purchase_orders
  for each row execute function private.assert_owner();
create trigger purchase_order_lines_owner before insert or update or delete on public.purchase_order_lines
  for each row execute function private.assert_owner();
drop trigger stock_deliveries_protect on public.stock_deliveries;
create trigger stock_deliveries_protect before update on public.stock_deliveries
  for each row execute function private.protect_columns('division_location_id', 'supplier_id', 'received_by', 'received_at',
                                                        'purchase_order_id');

insert into sync.ownership_rules (table_name, rule, note) values
  ('purchase_orders', 'site', 'Written at the outlet that orders'),
  ('purchase_order_lines', 'site', 'Written with its order');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
-- What an outlet calls an item: its name there, and the size where it has several.
create function private.item_words(p_variant_id uuid, p_outlet_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'variant_id', pv.id,
    'name', coalesce((select coalesce(o.display_name, pr.name) from public.division_offerings o
                      join public.division_locations dl on dl.division_id = o.division_id
                      where o.product_id = pr.id and dl.id = p_outlet_id limit 1), pr.name),
    'size', case when (select count(*) from public.product_variants x
                       where x.product_id = pr.id and x.archived_at is null) > 1 then pv.name end,
    'unit', pv.unit_of_measure)
  from public.product_variants pv join public.products pr on pr.id = pv.product_id
  where pv.id = p_variant_id;
$$;
revoke all on function private.item_words(uuid, uuid) from public, anon, authenticated;

-- What its deliveries brought, by item: `item` is the variant's id, or the name in small letters.
create function private.order_received(p_id uuid)
returns table (item text, variant_id uuid, name text, quantity numeric, unit_cost_cents bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select x.item, (array_agg(x.variant_id))[1], (array_agg(x.name order by x.at desc))[1], sum(x.quantity),
         (array_agg(x.cost order by x.at desc) filter (where x.cost is not null))[1]
  from (
    select m.variant_id::text as item, m.variant_id, null::text as name, m.quantity, private.receipt_cost(m.id) as cost,
           d.received_at as at
    from public.stock_deliveries d
    join public.stock_delivery_lines l on l.delivery_id = d.id
    join public.inventory_movements m on m.id = l.movement_id
    where d.purchase_order_id = p_id and d.cancelled_at is null
    union all
    select lower(e.name), null, e.name, e.quantity, e.unit_cost_cents, d.received_at
    from public.stock_deliveries d join public.stock_delivery_extras e on e.delivery_id = d.id
    where d.purchase_order_id = p_id and d.cancelled_at is null) x
  group by x.item;
$$;
revoke all on function private.order_received(uuid) from public, anon, authenticated;

-- draft, ordered, part (some came), received (all of it), closed (the rest is not coming), cancelled.
create function private.order_status(p public.purchase_orders)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p.cancelled_at is not null then 'cancelled'
    when p.ordered_at is null then 'draft'
    when p.closed_at is not null then 'closed'
    when not exists (select 1 from public.stock_deliveries d where d.purchase_order_id = p.id and d.cancelled_at is null)
      then 'ordered'
    when exists (select 1 from public.purchase_order_lines l
                 left join private.order_received(p.id) r on r.item = coalesce(l.variant_id::text, lower(l.name))
                 where l.order_id = p.id and coalesce(r.quantity, 0) < l.quantity) then 'part'
    else 'received' end;
$$;
revoke all on function private.order_status(public.purchase_orders) from public, anon, authenticated;

create function private.audit_order(p_action text, p public.purchase_orders, p_after jsonb default '{}')
returns void
language sql
security definer
set search_path = ''
as $$
  select private.audit(p_action, 'purchase_order', p.id, null,
                       jsonb_strip_nulls(jsonb_build_object('order', p.number, 'supplier', s.name) || p_after),
                       dl.division_id, dl.location_id)
  from public.suppliers s, public.division_locations dl
  where s.id = p.supplier_id and dl.id = p.division_location_id;
$$;
revoke all on function private.audit_order(text, public.purchase_orders, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Writing
-- ---------------------------------------------------------------------------
-- Writes a new order or changes one, all of it at once. `order` true orders a draft. An order is
-- changed until something came for it.
create function api.save_purchase_order(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_outlet uuid := private.juuid(p, 'outlet_id');
  v_supplier_id uuid := private.juuid(p, 'supplier_id');
  v_new_supplier text := private.jtext(p, 'supplier_name', 120);
  v_expected date := private.jdate(p, 'expected_on');
  v_note text := private.jtext(p, 'note', 500);
  v_version integer := private.jint(p, 'version');
  v_order boolean := coalesce(private.jbool(p, 'order'), false);
  v public.purchase_orders;
  v_is_new boolean;
  v_line record;
  v_item text;
  v_qty numeric;
  v_cost bigint;
  v_words text[] := array[]::text[];
  v_today date;
begin
  perform private.assert_keys(p, array['id', 'outlet_id', 'supplier_id', 'supplier_name', 'expected_on', 'note', 'items',
                                       'version', 'order'], 'a purchase order');
  if v_outlet is null or not (v_outlet = any (private.my_outlets('inventory.order'))) then
    raise exception 'MAKOLA_FORBIDDEN: an order needs inventory.order at this outlet' using errcode = 'P0001';
  end if;
  if v_id is null then
    raise exception 'MAKOLA_INVALID_INPUT: an order needs its id' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_id::text, 0));
  select * into v from public.purchase_orders where id = v_id for update;
  v_is_new := not found;
  if not v_is_new then
    if v.division_location_id <> v_outlet then
      raise exception 'MAKOLA_INVALID_INPUT: this order is another outlet''s' using errcode = 'P0001';
    end if;
    -- A first save sent twice names no version: the second is the same person's, and stands.
    if v_version is distinct from v.version
       and not (v_version is null and v.version = 1 and v.created_by is not distinct from private.my_staff_id()) then
      raise exception 'MAKOLA_INVALID_INPUT: someone else changed this order: reload the page' using errcode = 'P0001';
    end if;
    if private.order_status(v) not in ('draft', 'ordered') then
      raise exception 'MAKOLA_INVALID_INPUT: this order can no longer be changed' using errcode = 'P0001';
    end if;
  end if;

  if (v_supplier_id is null) = (v_new_supplier is null) then
    raise exception 'MAKOLA_INVALID_INPUT: supplier: choose a supplier' using errcode = 'P0001';
  end if;
  if v.ordered_at is not null and v_supplier_id is distinct from v.supplier_id then
    raise exception 'MAKOLA_INVALID_INPUT: supplier: cancel this order to order from someone else' using errcode = 'P0001';
  end if;
  select (now() at time zone l.timezone)::date into v_today
  from public.division_locations dl join public.locations l on l.id = dl.location_id where dl.id = v_outlet;
  if v_expected is distinct from v.expected_on and v_expected < v_today then
    raise exception 'MAKOLA_INVALID_INPUT: expected: choose today or a later day' using errcode = 'P0001';
  end if;
  if coalesce(jsonb_typeof(p -> 'items'), 'null') <> 'array'
     or jsonb_array_length(p -> 'items') not between 1 and 200 then
    raise exception 'MAKOLA_INVALID_INPUT: items: add what to order (up to 200 items)' using errcode = 'P0001';
  end if;
  if (select count(*) <> count(distinct coalesce(i ->> 'variant_id', lower(btrim(i ->> 'name')), i::text))
      from jsonb_array_elements(p -> 'items') i) then
    raise exception 'MAKOLA_INVALID_INPUT: items: an item is listed twice' using errcode = 'P0001';
  end if;

  if v_new_supplier is not null then
    begin
      v_supplier_id := (api.save_supplier(jsonb_build_object('name', v_new_supplier)) ->> 'id')::uuid;
    exception when raise_exception then
      raise exception '%', replace(sqlerrm, 'INPUT: name:', 'INPUT: supplier:') using errcode = 'P0001';
    end;
  elsif v_supplier_id is distinct from v.supplier_id or v_order then
    if not exists (select 1 from public.suppliers s where s.id = v_supplier_id and s.is_active) then
      raise exception 'MAKOLA_INVALID_INPUT: supplier: choose a supplier in use' using errcode = 'P0001';
    end if;
  end if;

  if v_is_new then
    insert into public.purchase_orders (id, division_location_id, supplier_id, expected_on, note, created_by, ordered_by, ordered_at)
    values (v_id, v_outlet, v_supplier_id, v_expected, v_note, private.my_staff_id(),
            case when v_order then private.my_staff_id() end, case when v_order then now() end)
    returning * into v;
  else
    v_order := v_order and v.ordered_at is null;
    update public.purchase_orders
    set supplier_id = v_supplier_id, expected_on = v_expected, note = v_note, version = version + 1,
        ordered_by = case when v_order then private.my_staff_id() else ordered_by end,
        ordered_at = case when v_order then now() else ordered_at end
    where id = v_id returning * into v;
    delete from public.purchase_order_lines where order_id = v_id;
  end if;

  for v_line in
    select i.value as item, i.ordinality as place, private.juuid(i.value, 'variant_id') as variant_id
    from jsonb_array_elements(p -> 'items') with ordinality i order by 2
  loop
    perform private.assert_keys(v_line.item, array['variant_id', 'name', 'quantity', 'unit_cost_cents'], 'an item');
    if v_line.variant_id is null then
      v_item := private.jtext(v_line.item, 'name', 120);
      if v_item is null then
        raise exception 'MAKOLA_INVALID_INPUT: items: say what to order' using errcode = 'P0001';
      end if;
    else
      select i.name into v_item from private.stock_item(v_outlet, v_line.variant_id, 'inventory.order') i;
    end if;
    v_qty := private.stock_quantity(v_line.item, 'quantity', 'the quantity of ' || v_item);
    v_cost := private.jint(v_line.item, 'unit_cost_cents');
    if v_qty <= 0 then
      raise exception 'MAKOLA_INVALID_INPUT: items: the quantity of % is more than 0', v_item using errcode = 'P0001';
    end if;
    if v_cost is not null and (v_cost < 0 or v_cost > 10000000) then
      raise exception 'MAKOLA_INVALID_INPUT: items: the cost of % is between $0 and $100,000', v_item using errcode = 'P0001';
    end if;
    insert into public.purchase_order_lines (order_id, position, variant_id, name, quantity, unit_cost_cents)
    values (v_id, v_line.place, v_line.variant_id, case when v_line.variant_id is null then v_item end, v_qty, v_cost);
    v_words := v_words || (trim_scale(v_qty) || ' ' || v_item);
  end loop;

  -- A draft is nobody's business yet.
  if v.ordered_at is not null then
    perform private.audit_order(case when v_order then 'inventory.order_placed' else 'inventory.order_changed' end, v,
                                jsonb_build_object('items', left(array_to_string(v_words, ', '), 500),
                                                   'expected_on', v.expected_on, 'note', v.note));
  end if;
  return jsonb_build_object('id', v.id, 'number', v.number, 'version', v.version, 'supplier_id', v.supplier_id);
end;
$$;
revoke all on function api.save_purchase_order(jsonb) from public, anon;
grant execute on function api.save_purchase_order(jsonb) to authenticated;

-- `to`: closed (the rest is not coming), open (it is, after all) or cancelled (nothing came; an
-- order needs the reason, a draft does not).
create function api.end_purchase_order(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_to text := private.jtext(p, 'to', 20);
  v_reason text := private.jtext(p, 'reason', 300);
  v public.purchase_orders;
  v_status text;
begin
  perform private.assert_keys(p, array['id', 'to', 'reason'], 'ending an order');
  select * into v from public.purchase_orders where id = private.juuid(p, 'id') for update;
  if not found or not (v.division_location_id = any (private.my_outlets('inventory.view'))) then
    raise exception 'MAKOLA_NOT_FOUND: there is no such order' using errcode = 'P0001';
  end if;
  if not (v.division_location_id = any (private.my_outlets('inventory.order'))) then
    raise exception 'MAKOLA_FORBIDDEN: this needs inventory.order at this outlet' using errcode = 'P0001';
  end if;
  v_status := private.order_status(v);
  if v_to = 'closed' then
    if v_status = 'closed' then return; end if;
    if v_status <> 'part' then
      raise exception 'MAKOLA_INVALID_INPUT: only an order that came in part is closed' using errcode = 'P0001';
    end if;
    update public.purchase_orders set closed_at = now(), version = version + 1 where id = v.id;
    perform private.audit_order('inventory.order_closed', v);
  elsif v_to = 'open' then
    if v_status <> 'closed' then return; end if;
    update public.purchase_orders set closed_at = null, version = version + 1 where id = v.id;
    perform private.audit_order('inventory.order_reopened', v);
  elsif v_to = 'cancelled' then
    if v_status = 'cancelled' then return; end if;
    if v_status not in ('draft', 'ordered') then
      raise exception 'MAKOLA_INVALID_INPUT: some of this order came: close it instead' using errcode = 'P0001';
    end if;
    if v_reason is null and v_status = 'ordered' then
      raise exception 'MAKOLA_INVALID_INPUT: reason: say why' using errcode = 'P0001';
    end if;
    update public.purchase_orders set cancelled_at = now(), cancelled_reason = v_reason, version = version + 1 where id = v.id;
    if v_status = 'ordered' then
      perform private.audit_order('inventory.order_cancelled', v, jsonb_build_object('reason', v_reason));
    end if;
  else
    raise exception 'MAKOLA_INVALID_INPUT: an order is closed, opened or cancelled' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function api.end_purchase_order(jsonb) from public, anon;
grant execute on function api.end_purchase_order(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Reading
-- ---------------------------------------------------------------------------
-- The caller's outlets' orders, newest first, 50 a page. Drafts only for those who order; a
-- draft that was thrown away is not listed. Costs for those who order or pay.
create function api.purchase_orders(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_outlets uuid[] := private.my_outlets('inventory.view');
  v_orders uuid[] := private.my_outlets('inventory.order');
  v_costs uuid[] := v_orders || private.my_outlets('inventory.pay');
  v_show text := coalesce(private.jtext(p, 'show', 20), 'all');
  v_division text := private.jtext(p, 'division', 20);
  v_q text := lower(private.jtext(p, 'q', 80));
  v_page integer := coalesce(private.page_of(p), 1);
begin
  perform private.assert_keys(p, array['show', 'division', 'q', 'page'], 'purchase orders');
  if cardinality(v_outlets) = 0 then
    raise exception 'MAKOLA_FORBIDDEN: stock is for managers' using errcode = 'P0001';
  end if;
  if v_show not in ('all', 'open', 'draft', 'received', 'cancelled') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown kind of order' using errcode = 'P0001';
  end if;
  return (
    with mine as (
      select o as row, private.order_status(o) as status, s.name as supplier, dv.code as division
      from public.purchase_orders o
      join public.suppliers s on s.id = o.supplier_id
      join public.division_locations dl on dl.id = o.division_location_id
      join public.divisions dv on dv.id = dl.division_id
      where o.division_location_id = any (v_outlets)
        and (o.ordered_at is not null or (o.cancelled_at is null and o.division_location_id = any (v_orders)))
        and (v_division is null or dv.code = v_division)
        and (v_q is null or strpos(lower(o.number || ' ' || s.name), v_q) > 0)),
    found as (
      select * from mine
      where v_show = 'all' or v_show = status or (v_show = 'open' and status in ('ordered', 'part'))
         or (v_show = 'received' and status = 'closed')),
    shown as (
      select * from found order by (row).created_at desc, (row).id desc offset (v_page - 1) * 50 limit 50)
    select jsonb_build_object(
      'can_order', cardinality(v_orders) > 0,
      'sees_costs', cardinality(v_costs) > 0,
      'total', (select count(*) from found),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', (s.row).id, 'number', (s.row).number, 'supplier', s.supplier, 'division', s.division, 'status', s.status,
          'at', coalesce((s.row).ordered_at, (s.row).created_at), 'expected_on', (s.row).expected_on,
          'items', l.items,
          'total_cents', case when l.priced = l.items and (s.row).division_location_id = any (v_costs) then l.total end)
          order by (s.row).created_at desc, (s.row).id desc)
        from shown s
        cross join lateral (
          select count(*) as items, count(x.unit_cost_cents) as priced, sum(round(x.quantity * x.unit_cost_cents)) as total
          from public.purchase_order_lines x where x.order_id = (s.row).id) l), '[]'::jsonb)));
end;
$$;
revoke all on function api.purchase_orders(jsonb) from public, anon;
grant execute on function api.purchase_orders(jsonb) to authenticated;

-- One order: what was asked, what came, and what is printed on it.
create function api.purchase_order(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.purchase_orders;
  v_orders boolean;
  v_costs boolean;
begin
  select * into v from public.purchase_orders where id = p_id;
  v_orders := v.division_location_id = any (private.my_outlets('inventory.order'));
  if v.id is null or not (v.division_location_id = any (private.my_outlets('inventory.view')))
     or (v.ordered_at is null and not v_orders) then
    raise exception 'MAKOLA_NOT_FOUND: there is no such order' using errcode = 'P0001';
  end if;
  v_costs := v_orders or v.division_location_id = any (private.my_outlets('inventory.pay'));
  return jsonb_build_object(
    'id', v.id, 'number', v.number, 'version', v.version, 'status', private.order_status(v),
    'outlet_id', v.division_location_id, 'expected_on', v.expected_on, 'note', v.note,
    'created_at', v.created_at, 'ordered_at', v.ordered_at, 'cancelled_reason', v.cancelled_reason,
    'who', (select m.display_name from public.staff_members m where m.id = coalesce(v.ordered_by, v.created_by)),
    'can_order', v_orders, 'sees_costs', v_costs,
    'can_receive', v.division_location_id = any (private.my_outlets('inventory.receive')),
    'division', (select dv.code from public.division_locations dl join public.divisions dv on dv.id = dl.division_id
                 where dl.id = v.division_location_id),
    'supplier', (select jsonb_build_object('id', s.id, 'name', s.name, 'contact_name', s.contact_name, 'phone', s.phone,
                                           'email', s.email, 'account_number', s.account_number)
                 from public.suppliers s where s.id = v.supplier_id),
    'lines', coalesce((
      select jsonb_agg(
        coalesce(private.item_words(l.variant_id, v.division_location_id),
                 jsonb_build_object('variant_id', null, 'name', l.name, 'size', null, 'unit', 'each'))
        || jsonb_build_object('id', l.id, 'quantity', l.quantity, 'received', coalesce(r.quantity, 0),
                              'unit_cost_cents', case when v_costs then l.unit_cost_cents end,
                              'invoice_cost_cents', case when v_costs then r.unit_cost_cents end)
        order by l.position)
      from public.purchase_order_lines l
      left join private.order_received(v.id) r on r.item = coalesce(l.variant_id::text, lower(l.name))
      where l.order_id = v.id), '[]'::jsonb),
    -- Came with it, without being asked for.
    'others', coalesce((
      select jsonb_agg(
        coalesce(private.item_words(r.variant_id, v.division_location_id),
                 jsonb_build_object('variant_id', null, 'name', r.name, 'size', null, 'unit', 'each'))
        || jsonb_build_object('id', r.item, 'received', r.quantity) order by r.item)
      from private.order_received(v.id) r
      where not exists (select 1 from public.purchase_order_lines l
                        where l.order_id = v.id and coalesce(l.variant_id::text, lower(l.name)) = r.item)), '[]'::jsonb),
    'deliveries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'received_at', d.received_at, 'taken_back', d.cancelled_at is not null,
        'who', (select m.display_name from public.staff_members m where m.id = d.received_by)) order by d.received_at desc)
      from public.stock_deliveries d where d.purchase_order_id = v.id), '[]'::jsonb));
end;
$$;
revoke all on function api.purchase_order(uuid) from public, anon;
grant execute on function api.purchase_order(uuid) to authenticated;

-- For Receive items: the outlet's orders still waited for, with what is left of each item and
-- no costs.
create function api.expected_orders(p_outlet_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_outlet_id is null or not (p_outlet_id = any (private.my_outlets('inventory.receive'))) then
    raise exception 'MAKOLA_FORBIDDEN: a delivery needs inventory.receive at this outlet' using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id, 'number', o.number, 'supplier_id', o.supplier_id, 'ordered_at', o.ordered_at, 'expected_on', o.expected_on,
      'lines', (
        select jsonb_agg(
          coalesce(private.item_words(l.variant_id, o.division_location_id),
                   jsonb_build_object('variant_id', null, 'name', l.name, 'size', null, 'unit', 'each'))
          || jsonb_build_object('left', l.quantity - coalesce(r.quantity, 0)) order by l.position)
        from public.purchase_order_lines l
        left join private.order_received(o.id) r on r.item = coalesce(l.variant_id::text, lower(l.name))
        where l.order_id = o.id and l.quantity > coalesce(r.quantity, 0)))
      order by o.ordered_at)
    from public.purchase_orders o
    where o.division_location_id = p_outlet_id and o.ordered_at is not null and o.closed_at is null
      and o.cancelled_at is null and private.order_status(o) in ('ordered', 'part')), '[]'::jsonb);
end;
$$;
revoke all on function api.expected_orders(uuid) from public, anon;
grant execute on function api.expected_orders(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Deliveries that answer an order: as before, with the order's name and its costs beside the invoice's
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION api.receive_delivery(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_outlet uuid := private.juuid(p, 'outlet_id');
  v_supplier_id uuid := private.juuid(p, 'supplier_id');
  v_new_supplier text := private.jtext(p, 'supplier_name', 120);
  v_invoice text := private.jtext(p, 'invoice_number', 60);
  v_total bigint := private.jint(p, 'total_cents');
  v_note text := private.jtext(p, 'note', 500);
  v_order uuid := private.juuid(p, 'order_id');
  v public.stock_deliveries;
  v_item record;
  v_line record;
  v_qty numeric;
  v_cost bigint;
  v_movement uuid;
  v_words text[] := array[]::text[];
  v_path text;
  v_at integer := 0;
begin
  perform private.assert_keys(p, array['id', 'outlet_id', 'supplier_id', 'supplier_name', 'invoice_number',
                                       'total_cents', 'note', 'files', 'items', 'order_id'], 'a delivery');
  if v_outlet is null or not (v_outlet = any (private.my_outlets('inventory.receive'))) then
    raise exception 'MAKOLA_FORBIDDEN: a delivery needs inventory.receive at this outlet' using errcode = 'P0001';
  end if;
  if v_id is null then
    raise exception 'MAKOLA_INVALID_INPUT: a delivery needs its id' using errcode = 'P0001';
  end if;
  -- Submitted twice: the first one stands.
  perform pg_advisory_xact_lock(hashtextextended(v_id::text, 0));
  select * into v from public.stock_deliveries where id = v_id;
  if found then
    if v.division_location_id <> v_outlet or v.received_by is distinct from private.my_staff_id() then
      raise exception 'MAKOLA_INVALID_INPUT: this delivery was recorded already' using errcode = 'P0001';
    end if;
    return jsonb_build_object('id', v.id, 'supplier_id', v.supplier_id);
  end if;

  if (v_supplier_id is null) = (v_new_supplier is null) then
    raise exception 'MAKOLA_INVALID_INPUT: supplier: choose a supplier' using errcode = 'P0001';
  end if;
  if v_total is not null and (v_total < 0 or v_total > 99999999999) then
    raise exception 'MAKOLA_INVALID_INPUT: total: this is not an amount' using errcode = 'P0001';
  end if;
  if coalesce(jsonb_typeof(p -> 'items'), 'null') <> 'array'
     or jsonb_array_length(p -> 'items') not between 1 and 200 then
    raise exception 'MAKOLA_INVALID_INPUT: items: add what arrived (up to 200 items)' using errcode = 'P0001';
  end if;
  if coalesce(jsonb_typeof(p -> 'files'), 'null') not in ('null', 'array')
     or (jsonb_typeof(p -> 'files') = 'array' and jsonb_array_length(p -> 'files') > 10) then
    raise exception 'MAKOLA_INVALID_INPUT: files: an invoice has up to 10 pages' using errcode = 'P0001';
  end if;
  if (select count(i ->> 'variant_id') <> count(distinct i ->> 'variant_id') from jsonb_array_elements(p -> 'items') i) then
    raise exception 'MAKOLA_INVALID_INPUT: items: an item is listed twice' using errcode = 'P0001';
  end if;

  if v_new_supplier is not null then
    begin
      v_supplier_id := (api.save_supplier(jsonb_build_object('name', v_new_supplier)) ->> 'id')::uuid;
    exception when raise_exception then
      raise exception '%', replace(sqlerrm, 'INPUT: name:', 'INPUT: supplier:') using errcode = 'P0001';
    end;
  elsif not exists (select 1 from public.suppliers s where s.id = v_supplier_id and s.is_active) then
    raise exception 'MAKOLA_INVALID_INPUT: supplier: choose a supplier in use' using errcode = 'P0001';
  end if;

  -- Held until the delivery is in, so the order cannot be cancelled in between.
  if v_order is not null then
    perform 1 from public.purchase_orders o
    where o.id = v_order and o.division_location_id = v_outlet and o.supplier_id = v_supplier_id
      and o.ordered_at is not null and o.closed_at is null and o.cancelled_at is null
    for update;
    if not found then
      raise exception 'MAKOLA_INVALID_INPUT: order: this order is no longer open' using errcode = 'P0001';
    end if;
  end if;

  begin
    insert into public.stock_deliveries (id, division_location_id, supplier_id, invoice_number, total_cents, note,
                                         received_by, purchase_order_id)
    values (v_id, v_outlet, v_supplier_id, v_invoice, v_total, v_note, private.my_staff_id(), v_order)
    returning * into v;
  exception when unique_violation then
    raise exception 'MAKOLA_INVALID_INPUT: invoice: this invoice was received already' using errcode = 'P0001';
  end;

  -- In the items' own order, so two deliveries at once never wait for each other.
  for v_line in
    select i.value as item, i.ordinality as place, private.juuid(i.value, 'variant_id') as variant_id
    from jsonb_array_elements(p -> 'items') with ordinality i
    order by 3
  loop
    perform private.assert_keys(v_line.item, array['variant_id', 'name', 'quantity', 'unit_cost_cents'], 'an item');
    if v_line.variant_id is null then
      -- Something that is not sold or not tracked, such as tomatoes for the Kitchen.
      select private.jtext(v_line.item, 'name', 120) as name, null::uuid as inventory_location_id into v_item;
      if v_item.name is null then
        raise exception 'MAKOLA_INVALID_INPUT: items: say what arrived' using errcode = 'P0001';
      end if;
    else
      select i.name, i.inventory_location_id into v_item
      from private.stock_item(v_outlet, v_line.variant_id, 'inventory.receive') i;
    end if;
    v_qty := private.stock_quantity(v_line.item, 'quantity', 'the quantity of ' || v_item.name);
    v_cost := private.jint(v_line.item, 'unit_cost_cents');
    if v_qty <= 0 then
      raise exception 'MAKOLA_INVALID_INPUT: items: the quantity of % is more than 0', v_item.name using errcode = 'P0001';
    end if;
    if v_cost is not null and (v_cost < 0 or v_cost > 10000000) then
      raise exception 'MAKOLA_INVALID_INPUT: items: the cost of % is between $0 and $100,000', v_item.name
        using errcode = 'P0001';
    end if;
    if v_line.variant_id is null then
      insert into public.stock_delivery_extras (delivery_id, position, name, quantity, unit_cost_cents)
      values (v_id, v_line.place, v_item.name, v_qty, v_cost);
    else
      perform private.lock_level(v_item.inventory_location_id, v_line.variant_id);
      v_movement := private.apply_movement(v_item.inventory_location_id, v_line.variant_id, v_qty, 'receipt', true, null,
                                           'Invoice ' || v_invoice, v_cost, v_supplier_id);
      insert into public.stock_delivery_lines (movement_id, delivery_id, position)
      values (v_movement, v_id, v_line.place);
    end if;
    v_words := v_words || (trim_scale(v_qty) || ' ' || v_item.name);
  end loop;

  for v_path in select jsonb_array_elements_text(case when jsonb_typeof(p -> 'files') = 'array' then p -> 'files'
                                                      else '[]'::jsonb end)
  loop
    v_at := v_at + 1;
    if private.outlet_of_invoice(v_path) is distinct from v_outlet
       or not exists (select 1 from storage.objects o where o.bucket_id = 'stock-invoices' and o.name = v_path)
       or exists (select 1 from public.stock_delivery_files f where f.storage_path = v_path) then
      raise exception 'MAKOLA_INVALID_INPUT: files: the invoice was not uploaded' using errcode = 'P0001';
    end if;
    insert into public.stock_delivery_files (delivery_id, position, storage_path, content_type)
    values (v_id, v_at, v_path, case when v_path like '%.pdf' then 'application/pdf' else 'image/webp' end);
  end loop;

  perform private.audit_delivery('inventory.delivery_received', v,
                                 jsonb_build_object('items', left(array_to_string(v_words, ', '), 500),
                                                    'total_cents', v_total, 'note', v_note,
                                                    'order', (select o.number from public.purchase_orders o where o.id = v_order)));
  return jsonb_build_object('id', v.id, 'supplier_id', v.supplier_id);
end;
$$;

CREATE OR REPLACE FUNCTION api.delivery(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v public.stock_deliveries;
  v_pays boolean;
begin
  select * into v from public.stock_deliveries where id = p_id;
  if not found or not (v.division_location_id = any (private.my_outlets('inventory.view'))) then
    raise exception 'MAKOLA_NOT_FOUND: there is no such delivery' using errcode = 'P0001';
  end if;
  v_pays := v.division_location_id = any (private.my_outlets('inventory.pay'));
  return jsonb_build_object(
    'id', v.id, 'received_at', v.received_at, 'invoice_number', v.invoice_number, 'note', v.note,
    'supplier', (select s.name from public.suppliers s where s.id = v.supplier_id),
    'division', (select dv.code from public.division_locations dl join public.divisions dv on dv.id = dl.division_id
                 where dl.id = v.division_location_id),
    'who', (select m.display_name from public.staff_members m where m.id = v.received_by),
    'cancelled_reason', v.cancelled_reason,
    'order', (select jsonb_build_object('id', o.id, 'number', o.number) from public.purchase_orders o
              where o.id = v.purchase_order_id),
    'can_pay', v_pays, 'can_cancel', v.division_location_id = any (private.my_outlets('inventory.adjust')),
    'status', case when v_pays or v.cancelled_at is not null then private.delivery_status(v) end,
    'total_cents', case when v_pays then v.total_cents end,
    'paid_cents', case when v_pays then private.delivery_paid(v.id) end,
    'files', coalesce((select jsonb_agg(f.storage_path order by f.position)
                       from public.stock_delivery_files f where f.delivery_id = v.id), '[]'::jsonb),
    'lines', coalesce((
      select jsonb_agg(x.line order by x.position)
      from (
        select l.position, jsonb_build_object(
          'id', m.id, 'in_stock', true,
          'name', coalesce((select coalesce(o.display_name, pr.name) from public.division_offerings o
                            join public.division_locations dl on dl.division_id = o.division_id
                            where o.product_id = pr.id and dl.id = v.division_location_id limit 1), pr.name),
          'size', case when (select count(*) from public.product_variants x
                             where x.product_id = pr.id and x.archived_at is null) > 1 then pv.name end,
          'quantity', m.quantity, 'unit', pv.unit_of_measure, 'unit_cost_cents', private.receipt_cost(m.id),
          'ordered_cost_cents', case when v_pays then (
            select o.unit_cost_cents from public.purchase_order_lines o
            where o.order_id = v.purchase_order_id and o.variant_id = m.variant_id) end) as line
        from public.stock_delivery_lines l
        join public.inventory_movements m on m.id = l.movement_id
        join public.product_variants pv on pv.id = m.variant_id
        join public.products pr on pr.id = pv.product_id
        where l.delivery_id = v.id
        union all
        select e.position, jsonb_build_object('id', e.id, 'in_stock', false, 'name', e.name, 'size', null,
                                              'quantity', e.quantity, 'unit', 'each', 'unit_cost_cents', e.unit_cost_cents,
                                              'ordered_cost_cents', case when v_pays then (
                                                select o.unit_cost_cents from public.purchase_order_lines o
                                                where o.order_id = v.purchase_order_id and lower(o.name) = lower(e.name)) end)
        from public.stock_delivery_extras e where e.delivery_id = v.id) x), '[]'::jsonb),
    'payments', case when v_pays then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', y.id, 'amount_cents', y.amount_cents, 'method', y.method, 'paid_on', y.paid_on, 'reference', y.reference,
        'who', (select m.display_name from public.staff_members m where m.id = y.recorded_by))
        order by y.paid_on, y.created_at)
      from public.stock_delivery_payments y where y.delivery_id = v.id and y.removed_at is null), '[]'::jsonb)
      else '[]'::jsonb end);
end;
$$;
