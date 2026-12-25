-- Transfers (ADR-119): stock that moves between the Kitchen and the Store without being sold.
--
-- * Both are at one location, so a transfer happens at once: no request, no approval, nothing on
--   the way. Between two locations it will need that, and is refused for now.
-- * It leaves the stock of the outlet that counts it. It is added at the other one when that one
--   counts the item too; when it does not (rice for the pot), it was used there.
-- * inventory.adjust (managers, with the authenticator code) at the outlet it leaves writes it and
--   undoes it: that shelf's count is theirs. Whoever sees either outlet's stock sees it.
-- * What it cost is read, not kept: the last price paid before it. Prices are often typed from the
--   invoice after the goods are in, and the transfer then has them too.

create table public.stock_transfers (
  -- Made by the form, so a second press finds the first one's transfer.
  id uuid primary key,
  from_outlet_id uuid not null references public.division_locations (id),
  to_outlet_id uuid not null references public.division_locations (id),
  note text check (char_length(note) between 1 and 300),
  created_by uuid references public.staff_members (id),
  created_at timestamptz not null default now(),
  undone_by uuid references public.staff_members (id),
  undone_at timestamptz,
  owner_site_id uuid default private.deployment_site_id() references public.sites (id),
  origin public.record_origin not null default private.deployment_origin(),
  check (from_outlet_id <> to_outlet_id)
);
create index stock_transfers_from_idx on public.stock_transfers (from_outlet_id, created_at desc);
create index stock_transfers_to_idx on public.stock_transfers (to_outlet_id, created_at desc);
create index stock_transfers_created_by_idx on public.stock_transfers (created_by);
create index stock_transfers_undone_by_idx on public.stock_transfers (undone_by);
create index stock_transfers_owner_site_idx on public.stock_transfers (owner_site_id);

create table public.stock_transfer_lines (
  out_movement_id uuid primary key references public.inventory_movements (id),
  -- Null: the other outlet does not count this item.
  in_movement_id uuid unique references public.inventory_movements (id),
  transfer_id uuid not null references public.stock_transfers (id),
  position integer not null check (position > 0),
  owner_site_id uuid default private.deployment_site_id() references public.sites (id),
  origin public.record_origin not null default private.deployment_origin(),
  unique (transfer_id, position)
);
create index stock_transfer_lines_owner_site_idx on public.stock_transfer_lines (owner_site_id);

-- Reached only through the functions below.
alter table public.stock_transfers enable row level security;
alter table public.stock_transfer_lines enable row level security;
revoke all on public.stock_transfers, public.stock_transfer_lines from anon, authenticated;

create trigger stock_transfers_no_delete before delete on public.stock_transfers
  for each row execute function private.reject_delete();
create trigger stock_transfers_protect before update on public.stock_transfers
  for each row execute function private.protect_columns('from_outlet_id', 'to_outlet_id', 'note', 'created_by', 'created_at');
create trigger stock_transfers_owner before insert or update or delete on public.stock_transfers
  for each row execute function private.assert_owner();
create trigger stock_transfer_lines_append_only before update or delete on public.stock_transfer_lines
  for each row execute function private.reject_change();
create trigger stock_transfer_lines_owner before insert or update or delete on public.stock_transfer_lines
  for each row execute function private.assert_owner();

insert into sync.ownership_rules (table_name, rule, note) values
  ('stock_transfers', 'site', 'Written where the stock is'),
  ('stock_transfer_lines', 'site', 'Written with its transfer');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
-- Where an outlet counts an item; null when it does not.
create function private.counted_at(p_outlet_id uuid, p_variant_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select ol.inventory_location_id
  from public.product_variants v
  join public.division_offerings o on o.product_id = v.product_id
  join public.offering_locations ol on ol.offering_id = o.id and ol.division_location_id = p_outlet_id
  where v.id = p_variant_id and o.inventory_mode <> 'untracked' and o.status <> 'archived'
  limit 1;
$$;
revoke all on function private.counted_at(uuid, uuid) from public, anon, authenticated;

-- What one of an item last cost before a moment: at that outlet, or else at the location (what the
-- Kitchen gives back came from the Store). Null when no price was entered.
create function private.cost_before(p_inventory_location_id uuid, p_variant_id uuid, p_at timestamptz)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select private.receipt_cost(m.id)
  from public.inventory_locations mine
  join public.inventory_locations il on il.location_id = mine.location_id
  join public.inventory_movements m on m.inventory_location_id = il.id
  where mine.id = p_inventory_location_id and m.variant_id = p_variant_id and m.reason = 'receipt'
    and m.created_at <= p_at and private.receipt_cost(m.id) is not null and private.receipt_stands(m.id)
  order by (il.id = mine.id) desc, m.created_at desc, m.id desc
  limit 1;
$$;
revoke all on function private.cost_before(uuid, uuid, timestamptz) from public, anon, authenticated;

create function private.audit_transfer(p_action text, p public.stock_transfers, p_items text)
returns void
language sql
security definer
set search_path = ''
as $$
  select private.audit(p_action, 'stock_transfer', p.id, null,
                       jsonb_strip_nulls(jsonb_build_object('from', initcap(f.code), 'to', initcap(t.code), 'items', p_items, 'note', p.note)),
                       fl.division_id, fl.location_id)
  from public.division_locations fl join public.divisions f on f.id = fl.division_id,
       public.division_locations tl join public.divisions t on t.id = tl.division_id
  where fl.id = p.from_outlet_id and tl.id = p.to_outlet_id;
$$;
revoke all on function private.audit_transfer(text, public.stock_transfers, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Writing
-- ---------------------------------------------------------------------------
create function api.transfer_stock(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_from uuid := private.juuid(p, 'from_outlet_id');
  v_to uuid := private.juuid(p, 'to_outlet_id');
  v_note text := private.jtext(p, 'note', 300);
  v public.stock_transfers;
  v_from_name text;
  v_to_name text;
  v_line record;
  v_item record;
  v_qty numeric;
  v_level public.inventory_levels;
  v_added uuid;
  v_out uuid;
  v_in uuid;
  v_words text[] := array[]::text[];
begin
  perform private.assert_keys(p, array['id', 'from_outlet_id', 'to_outlet_id', 'note', 'items'], 'a transfer');
  if v_from is null or not (v_from = any (private.my_outlets('inventory.adjust'))) then
    raise exception 'MAKOLA_FORBIDDEN: a transfer needs inventory.adjust where it leaves' using errcode = 'P0001';
  end if;
  if v_id is null then
    raise exception 'MAKOLA_INVALID_INPUT: a transfer needs its id' using errcode = 'P0001';
  end if;
  -- Saved twice: the first one stands.
  perform pg_advisory_xact_lock(hashtextextended(v_id::text, 0));
  select * into v from public.stock_transfers where id = v_id;
  if found then
    if v.from_outlet_id <> v_from or v.created_by is distinct from private.my_staff_id() then
      raise exception 'MAKOLA_INVALID_INPUT: this transfer was recorded already' using errcode = 'P0001';
    end if;
    return jsonb_build_object('id', v.id);
  end if;

  select initcap(fd.code), initcap(td.code) into v_from_name, v_to_name
  from public.division_locations f join public.divisions fd on fd.id = f.division_id
  join public.division_locations t on t.location_id = f.location_id and t.id <> f.id and t.is_active
  join public.divisions td on td.id = t.division_id
  where f.id = v_from and t.id = v_to;
  if not found then
    raise exception 'MAKOLA_INVALID_INPUT: choose where it goes, at the same location' using errcode = 'P0001';
  end if;
  if coalesce(jsonb_typeof(p -> 'items'), 'null') <> 'array'
     or jsonb_array_length(p -> 'items') not between 1 and 200 then
    raise exception 'MAKOLA_INVALID_INPUT: items: add what moves (up to 200 items)' using errcode = 'P0001';
  end if;
  if (select count(*) <> count(distinct lower(i ->> 'variant_id')) from jsonb_array_elements(p -> 'items') i) then
    raise exception 'MAKOLA_INVALID_INPUT: items: an item is listed twice' using errcode = 'P0001';
  end if;

  insert into public.stock_transfers (id, from_outlet_id, to_outlet_id, note, created_by)
  values (v_id, v_from, v_to, v_note, private.my_staff_id())
  returning * into v;

  -- In the items' own order, and each item's two counts in theirs, so two at once never wait for each other.
  for v_line in
    select i.value as item, i.ordinality as place, private.juuid(i.value, 'variant_id') as variant_id
    from jsonb_array_elements(p -> 'items') with ordinality i
    order by 3
  loop
    perform private.assert_keys(v_line.item, array['variant_id', 'quantity'], 'an item');
    select * into v_item from private.stock_item(v_from, v_line.variant_id, 'inventory.adjust');
    v_qty := private.stock_quantity(v_line.item, 'quantity', 'the quantity of ' || v_item.name);
    if v_qty <= 0 then
      raise exception 'MAKOLA_INVALID_INPUT: items: the quantity of % is more than 0', v_item.name using errcode = 'P0001';
    end if;
    v_added := private.counted_at(v_to, v_line.variant_id);
    perform private.lock_level(x.at, v_line.variant_id)
    from (select unnest(array_remove(array[v_item.inventory_location_id, v_added], null)) as at order by 1) x;
    v_level := private.lock_level(v_item.inventory_location_id, v_line.variant_id);
    if v_level.on_hand < v_qty and v_item.mode = 'tracked' then
      raise exception 'MAKOLA_INVALID_INPUT: items: only % of % on hand', trim_scale(v_level.on_hand), v_item.name
        using errcode = 'P0001';
    end if;
    v_out := private.apply_movement(v_item.inventory_location_id, v_line.variant_id, -v_qty, 'transfer_out', true, null,
                                    'To the ' || v_to_name || coalesce(': ' || v_note, ''));
    v_in := case when v_added is not null then
              private.apply_movement(v_added, v_line.variant_id, v_qty, 'transfer_in', true, null,
                                     'From the ' || v_from_name || coalesce(': ' || v_note, '')) end;
    insert into public.stock_transfer_lines (out_movement_id, in_movement_id, transfer_id, position)
    values (v_out, v_in, v_id, v_line.place);
    v_words := v_words || (trim_scale(v_qty) || ' ' || v_item.name);
  end loop;

  perform private.audit_transfer('inventory.transferred', v, left(array_to_string(v_words, ', '), 500));
  return jsonb_build_object('id', v.id);
end;
$$;
revoke all on function api.transfer_stock(jsonb) from public, anon;
grant execute on function api.transfer_stock(jsonb) to authenticated;

-- Recorded by mistake: everything goes back, all of it at once.
create function api.undo_transfer(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.juuid(p, 'id');
  v public.stock_transfers;
  v_line record;
begin
  perform private.assert_keys(p, array['id'], 'undoing a transfer');
  select * into v from public.stock_transfers where id = v_id for update;
  if not found or not (array[v.from_outlet_id, v.to_outlet_id] && private.my_outlets('inventory.view')) then
    raise exception 'MAKOLA_NOT_FOUND: there is no such transfer' using errcode = 'P0001';
  end if;
  if not (v.from_outlet_id = any (private.my_outlets('inventory.adjust'))) then
    raise exception 'MAKOLA_FORBIDDEN: this needs inventory.adjust where it left' using errcode = 'P0001';
  end if;
  if v.undone_at is not null then
    return;
  end if;
  update public.stock_transfers set undone_at = now(), undone_by = private.my_staff_id() where id = v_id returning * into v;
  for v_line in
    select m.variant_id, m.quantity, m.inventory_location_id as away, i.inventory_location_id as added
    from public.stock_transfer_lines l
    join public.inventory_movements m on m.id = l.out_movement_id
    left join public.inventory_movements i on i.id = l.in_movement_id
    where l.transfer_id = v_id order by m.variant_id
  loop
    perform private.lock_level(x.at, v_line.variant_id)
    from (select unnest(array_remove(array[v_line.away, v_line.added], null)) as at order by 1) x;
    perform private.apply_movement(v_line.away, v_line.variant_id, -v_line.quantity, 'transfer_in', true, null,
                                   'Transfer undone');
    if v_line.added is not null then
      -- Below zero when some of it was sold: the shelf count is then wrong, and shows it.
      perform private.apply_movement(v_line.added, v_line.variant_id, v_line.quantity, 'transfer_out', true, null,
                                     'Transfer undone');
    end if;
  end loop;
  perform private.audit_transfer('inventory.transfer_undone', v, null);
end;
$$;
revoke all on function api.undo_transfer(jsonb) from public, anon;
grant execute on function api.undo_transfer(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Reading
-- ---------------------------------------------------------------------------
-- `from`: where the person may move stock from, and where to. Costs as on purchase orders: for
-- those who order or pay at the outlet it left.
create function api.stock_transfers(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_outlets uuid[] := private.my_outlets('inventory.view');
  v_adjust uuid[] := private.my_outlets('inventory.adjust');
  v_costs uuid[] := private.my_outlets('inventory.order') || private.my_outlets('inventory.pay');
  v_from text := private.jtext(p, 'from', 20);
  v_q text := lower(private.jtext(p, 'q', 80));
  v_page integer := coalesce(private.page_of(p), 1);
begin
  perform private.assert_keys(p, array['from', 'q', 'page'], 'transfers');
  if cardinality(v_outlets) = 0 then
    raise exception 'MAKOLA_FORBIDDEN: stock is for managers' using errcode = 'P0001';
  end if;
  return (
    with found as (
      select t as row, fd.code as from_code, td.code as to_code
      from public.stock_transfers t
      join public.division_locations f on f.id = t.from_outlet_id join public.divisions fd on fd.id = f.division_id
      join public.division_locations o on o.id = t.to_outlet_id join public.divisions td on td.id = o.division_id
      where array[t.from_outlet_id, t.to_outlet_id] && v_outlets
        and (v_from is null or fd.code = v_from)
        and (v_q is null or exists (
          select 1 from public.stock_transfer_lines l join public.inventory_movements m on m.id = l.out_movement_id
          cross join lateral (select private.item_words(m.variant_id, t.from_outlet_id) as w) i
          where l.transfer_id = t.id and strpos(lower(concat_ws(' ', i.w ->> 'name', i.w ->> 'size')), v_q) > 0))),
    shown as (
      select * from found order by (row).created_at desc, (row).id desc offset (v_page - 1) * 50 limit 50)
    select jsonb_build_object(
      'sees_costs', cardinality(v_costs) > 0,
      'total', (select count(*) from found),
      'from', coalesce((
        select jsonb_agg(jsonb_build_object('outlet_id', f.id, 'division', fd.code, 'to', x.rows) order by fd.code)
        from public.division_locations f join public.divisions fd on fd.id = f.division_id
        cross join lateral (
          select jsonb_agg(jsonb_build_object('outlet_id', o.id, 'division', td.code) order by td.code) as rows
          from public.division_locations o join public.divisions td on td.id = o.division_id
          where o.location_id = f.location_id and o.id <> f.id and o.is_active) x
        where f.id = any (v_adjust) and x.rows is not null), '[]'::jsonb),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', (s.row).id, 'at', (s.row).created_at, 'from', s.from_code, 'to', s.to_code,
          'items', l.items, 'first', l.first,
          'who', (select m.display_name from public.staff_members m where m.id = (s.row).created_by),
          'undone', (s.row).undone_at is not null,
          'total_cents', case when l.priced = l.items and (s.row).from_outlet_id = any (v_costs) then l.total end)
          order by (s.row).created_at desc, (s.row).id desc)
        from shown s
        cross join lateral (
          select count(*) as items, count(c.cents) as priced, sum(round(-m.quantity * c.cents)) as total,
                 (array_agg(private.item_words(m.variant_id, (s.row).from_outlet_id) order by x.position))[1] as first
          from public.stock_transfer_lines x join public.inventory_movements m on m.id = x.out_movement_id
          cross join lateral (
            select private.cost_before(m.inventory_location_id, m.variant_id, m.created_at) as cents) c
          where x.transfer_id = (s.row).id) l), '[]'::jsonb)));
end;
$$;
revoke all on function api.stock_transfers(jsonb) from public, anon;
grant execute on function api.stock_transfers(jsonb) to authenticated;

create function api.stock_transfer(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.stock_transfers;
  v_costs boolean;
begin
  select * into v from public.stock_transfers where id = p_id;
  if not found or not (array[v.from_outlet_id, v.to_outlet_id] && private.my_outlets('inventory.view')) then
    raise exception 'MAKOLA_NOT_FOUND: there is no such transfer' using errcode = 'P0001';
  end if;
  v_costs := v.from_outlet_id = any (private.my_outlets('inventory.order') || private.my_outlets('inventory.pay'));
  return jsonb_build_object(
    'id', v.id, 'at', v.created_at, 'note', v.note,
    'from', (select d.code from public.division_locations o join public.divisions d on d.id = o.division_id
             where o.id = v.from_outlet_id),
    'to', (select d.code from public.division_locations o join public.divisions d on d.id = o.division_id
           where o.id = v.to_outlet_id),
    'who', (select s.display_name from public.staff_members s where s.id = v.created_by),
    'undone_at', v.undone_at,
    'undone_who', (select s.display_name from public.staff_members s where s.id = v.undone_by),
    'can_undo', v.undone_at is null and v.from_outlet_id = any (private.my_outlets('inventory.adjust')),
    'sees_costs', v_costs,
    'lines', (
      select jsonb_agg(private.item_words(m.variant_id, v.from_outlet_id) || jsonb_build_object(
        'quantity', -m.quantity, 'added', l.in_movement_id is not null,
        'unit_cost_cents', case when v_costs then private.cost_before(m.inventory_location_id, m.variant_id, m.created_at) end)
        order by l.position)
      from public.stock_transfer_lines l join public.inventory_movements m on m.id = l.out_movement_id
      where l.transfer_id = v.id));
end;
$$;
revoke all on function api.stock_transfer(uuid) from public, anon;
grant execute on function api.stock_transfer(uuid) to authenticated;

-- The history can show transfers alone; the rest of the function is as it was.
CREATE OR REPLACE FUNCTION api.stock_activity(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_outlets uuid[];
  v_variant uuid := private.juuid(p, 'variant_id');
  v_supplier uuid := private.juuid(p, 'supplier_id');
  v_kind text := private.jtext(p, 'kind', 20);
  v_before timestamptz := private.jtimestamp(p, 'before');
  v_page integer := private.page_of(p);
  v_total integer;
  v_rows jsonb;
begin
  perform private.assert_keys(p, array['outlet_id', 'outlet_ids', 'variant_id', 'supplier_id', 'kind', 'before', 'page'], 'stock activity');
  -- One outlet, or several as one list (the Kitchen's and the Store's together).
  if jsonb_typeof(p -> 'outlet_ids') = 'array' then
    begin
      select array_agg(distinct x::uuid) into v_outlets from jsonb_array_elements_text(p -> 'outlet_ids') x;
    exception when invalid_text_representation then
      raise exception 'MAKOLA_INVALID_INPUT: outlet_ids are ids' using errcode = 'P0001';
    end;
  else
    v_outlets := array_remove(array[private.juuid(p, 'outlet_id')], null);
  end if;
  if coalesce(cardinality(v_outlets), 0) = 0 or array_position(v_outlets, null) is not null
     or not (v_outlets <@ coalesce(private.my_outlets('inventory.view'), '{}')) then
    raise exception 'MAKOLA_FORBIDDEN: stock is for managers' using errcode = 'P0001';
  end if;
  if v_kind is not null and v_kind not in ('receipt', 'adjustment', 'count', 'sale', 'transfer') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown kind of stock change' using errcode = 'P0001';
  end if;
  if v_page is not null then
    select count(*) into v_total
    from public.inventory_movements m
    join public.inventory_locations il on il.id = m.inventory_location_id and il.division_location_id = any (v_outlets)
    where (v_variant is null or m.variant_id = v_variant)
      and (v_supplier is null or m.supplier_id = v_supplier)
      and (v_kind is null
           or (v_kind = 'adjustment' and m.reason in ('adjustment', 'waste'))
           or (v_kind = 'sale' and m.reason in ('sale', 'return'))
           or (v_kind = 'transfer' and m.reason in ('transfer_in', 'transfer_out'))
           or m.reason::text = v_kind);
  end if;
  select coalesce(jsonb_agg(x.r order by x.at desc, x.id desc), '[]'::jsonb) into v_rows
  from (
    select m.created_at as at, m.id, jsonb_build_object(
      'id', m.id, 'at', m.created_at, 'outlet_id', il.division_location_id, 'variant_id', m.variant_id,
      'name', coalesce((select coalesce(o.display_name, pr.name) from public.division_offerings o
                        join public.offering_locations ol on ol.offering_id = o.id
                        where o.product_id = pr.id and ol.inventory_location_id = m.inventory_location_id
                        limit 1), pr.name),
      'size', case when (select count(*) from public.product_variants x
                         where x.product_id = pr.id and x.archived_at is null) > 1 then v.name end,
      'quantity', m.quantity, 'unit', v.unit_of_measure, 'reason', m.reason, 'note', m.note, 'unit_cost_cents', case when m.reason = 'receipt' then private.receipt_cost(m.id) else m.unit_cost_cents end,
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
    join public.inventory_locations il on il.id = m.inventory_location_id and il.division_location_id = any (v_outlets)
    join public.product_variants v on v.id = m.variant_id
    join public.products pr on pr.id = v.product_id
    where (v_variant is null or m.variant_id = v_variant)
      and (v_supplier is null or m.supplier_id = v_supplier)
      and (v_kind is null
           or (v_kind = 'adjustment' and m.reason in ('adjustment', 'waste'))
           or (v_kind = 'sale' and m.reason in ('sale', 'return'))
           or (v_kind = 'transfer' and m.reason in ('transfer_in', 'transfer_out'))
           or m.reason::text = v_kind)
      and (v_before is null or m.created_at < v_before)
    order by m.created_at desc, m.id desc
    offset (coalesce(v_page, 1) - 1) * 50
    limit 50) x;
  return jsonb_build_object('rows', v_rows, 'more', jsonb_array_length(v_rows) = 50, 'total', v_total);
end;
$function$;
