-- Receive items (ADR-112): a delivery is recorded once, with its supplier, its invoice (the
-- pictures, the number and the total) and everything that arrived. Managers pay it later.
--
-- * inventory.receive records a delivery; its stock goes in through the one writer
--   (private.apply_movement), all of it or none.
-- * inventory.pay (new, managers, with the authenticator code) sees what is owed and records
--   payments. A payment here is a record: no money moves.
-- * inventory.adjust takes a delivery back when it was recorded wrongly: its stock comes off
--   again, and it stays in the history.
-- * A delivery is one outlet's, so the Store's manager never sees what the Kitchen bought.

-- ---------------------------------------------------------------------------
-- 1. The permission
-- ---------------------------------------------------------------------------
insert into public.permissions (key, module, label, description, scope, is_sensitive, requires_mfa, needs, apps) values
  ('inventory.pay', 'inventory', 'Pay suppliers', 'See what is owed for deliveries and record payments to suppliers',
   'outlet', true, true, '{inventory.view}', '{admin.access}');
insert into public.role_permissions (role_id, permission_key)
select r.id, 'inventory.pay' from public.roles r where r.key in ('platform_admin', 'division_manager');

-- ---------------------------------------------------------------------------
-- 2. The tables
-- ---------------------------------------------------------------------------
create table public.stock_deliveries (
  -- Made by the form, so a second press of Submit finds the first one's delivery.
  id uuid primary key,
  division_location_id uuid not null references public.division_locations (id),
  supplier_id uuid not null references public.suppliers (id),
  invoice_number text check (invoice_number = btrim(invoice_number) and char_length(invoice_number) between 1 and 60),
  -- What the invoice asks for; empty until someone reads it off.
  total_cents bigint check (total_cents between 0 and 99999999999),
  note text check (char_length(note) between 1 and 500),
  received_by uuid references public.staff_members (id),
  received_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid references public.staff_members (id),
  cancelled_reason text check (char_length(cancelled_reason) between 1 and 300),
  owner_site_id uuid default private.deployment_site_id() references public.sites (id),
  origin public.record_origin not null default private.deployment_origin(),
  check ((cancelled_at is null) = (cancelled_reason is null))
);
-- The same invoice twice would be paid twice.
create unique index stock_deliveries_invoice_idx
  on public.stock_deliveries (division_location_id, supplier_id, lower(invoice_number))
  where invoice_number is not null and cancelled_at is null;
create index stock_deliveries_supplier_idx on public.stock_deliveries (supplier_id, received_at desc);
create index stock_deliveries_received_by_idx on public.stock_deliveries (received_by);
create index stock_deliveries_cancelled_by_idx on public.stock_deliveries (cancelled_by);
create index stock_deliveries_owner_site_idx on public.stock_deliveries (owner_site_id);

-- What arrived: the quantity and the cost are the movement's.
create table public.stock_delivery_lines (
  movement_id uuid primary key references public.inventory_movements (id),
  delivery_id uuid not null references public.stock_deliveries (id),
  position integer not null check (position > 0),
  unique (delivery_id, position)
);

create table public.stock_delivery_files (
  id uuid primary key default public.uuid_v7(),
  delivery_id uuid not null references public.stock_deliveries (id),
  position integer not null check (position > 0),
  storage_path text not null unique check (char_length(storage_path) <= 200),
  content_type text not null check (content_type in ('image/webp', 'application/pdf')),
  created_at timestamptz not null default now(),
  unique (delivery_id, position)
);

create table public.stock_delivery_payments (
  id uuid primary key,
  delivery_id uuid not null references public.stock_deliveries (id),
  amount_cents bigint not null check (amount_cents between 1 and 99999999999),
  method text not null check (method in ('cash', 'check', 'card', 'bank', 'zelle', 'other')),
  paid_on date not null,
  reference text check (char_length(reference) between 1 and 80),
  recorded_by uuid references public.staff_members (id),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references public.staff_members (id),
  removed_reason text check (char_length(removed_reason) between 1 and 300),
  check ((removed_at is null) = (removed_reason is null))
);
create index stock_delivery_payments_delivery_idx on public.stock_delivery_payments (delivery_id);
create index stock_delivery_payments_recorded_by_idx on public.stock_delivery_payments (recorded_by);
create index stock_delivery_payments_removed_by_idx on public.stock_delivery_payments (removed_by);

-- Reached only through the functions below.
alter table public.stock_deliveries enable row level security;
alter table public.stock_delivery_lines enable row level security;
alter table public.stock_delivery_files enable row level security;
alter table public.stock_delivery_payments enable row level security;
revoke all on public.stock_deliveries, public.stock_delivery_lines, public.stock_delivery_files,
              public.stock_delivery_payments from anon, authenticated;

create trigger stock_deliveries_no_delete before delete on public.stock_deliveries
  for each row execute function private.reject_delete();
create trigger stock_delivery_payments_no_delete before delete on public.stock_delivery_payments
  for each row execute function private.reject_delete();
create trigger stock_delivery_lines_fixed before update or delete on public.stock_delivery_lines
  for each row execute function private.reject_change();
create trigger stock_delivery_files_fixed before update or delete on public.stock_delivery_files
  for each row execute function private.reject_change();
create trigger stock_deliveries_protect before update on public.stock_deliveries
  for each row execute function private.protect_columns('division_location_id', 'supplier_id', 'received_by', 'received_at');
create trigger stock_delivery_payments_protect before update on public.stock_delivery_payments
  for each row execute function private.protect_columns('delivery_id', 'amount_cents', 'method', 'paid_on', 'recorded_by');
create trigger stock_deliveries_owner before insert or update or delete on public.stock_deliveries
  for each row execute function private.assert_owner();

insert into sync.ownership_rules (table_name, rule, note) values
  ('stock_deliveries', 'site', 'Received at the outlet, with its stock movements'),
  ('stock_delivery_lines', 'site', 'Written with its delivery'),
  ('stock_delivery_files', 'site', 'Written with its delivery'),
  ('stock_delivery_payments', 'site', 'Kept with its delivery');

-- ---------------------------------------------------------------------------
-- 3. The invoices' bucket
-- ---------------------------------------------------------------------------
-- Private: deliveries/{outlet}/{uuid}.{webp|pdf}. Whoever receives at the outlet adds one;
-- whoever sees its stock opens it, through a short signed link.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('stock-invoices', 'stock-invoices', false, 4194304, array['image/webp', 'application/pdf'])
on conflict (id) do nothing;

create function private.outlet_of_invoice(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case when p_name ~ '^deliveries/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|pdf)$'
              then split_part(p_name, '/', 2)::uuid end;
$$;
revoke all on function private.outlet_of_invoice(text) from public, anon;
grant execute on function private.outlet_of_invoice(text) to authenticated;

create function private.can_write_invoice(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.outlet_of_invoice(p_name) = any (private.my_outlets('inventory.receive')), false);
$$;
revoke all on function private.can_write_invoice(text) from public, anon;
grant execute on function private.can_write_invoice(text) to authenticated;

create function private.can_read_invoice(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.stock_delivery_files f
    join public.stock_deliveries d on d.id = f.delivery_id
    where f.storage_path = p_name and d.division_location_id = any (private.my_outlets('inventory.view')));
$$;
revoke all on function private.can_read_invoice(text) from public, anon;
grant execute on function private.can_read_invoice(text) to authenticated;

create policy stock_invoices_read on storage.objects for select to authenticated
  using (bucket_id = 'stock-invoices' and private.can_read_invoice(name));
create policy stock_invoices_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'stock-invoices' and private.can_write_invoice(name));

-- ---------------------------------------------------------------------------
-- 4. Helpers
-- ---------------------------------------------------------------------------
create function private.delivery_paid(p_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(p.amount_cents), 0)::bigint from public.stock_delivery_payments p
  where p.delivery_id = p_id and p.removed_at is null;
$$;
revoke all on function private.delivery_paid(uuid) from public, anon, authenticated;

-- Taken back, paid (also when nothing was asked for), part_paid or unpaid.
create function private.delivery_status(p public.stock_deliveries)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when p.cancelled_at is not null then 'cancelled'
              when p.total_cents <= private.delivery_paid(p.id) then 'paid'
              when private.delivery_paid(p.id) > 0 then 'part_paid'
              else 'unpaid' end;
$$;
revoke all on function private.delivery_status(public.stock_deliveries) from public, anon, authenticated;

-- A receipt that counts: not one of a delivery that was taken back.
create function private.receipt_stands(p_movement_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.stock_delivery_lines l join public.stock_deliveries d on d.id = l.delivery_id
    where l.movement_id = p_movement_id and d.cancelled_at is not null);
$$;
revoke all on function private.receipt_stands(uuid) from public, anon, authenticated;

-- The delivery, locked, when the caller holds the permission at its outlet.
create function private.delivery_for(p_id uuid, p_permission text)
returns public.stock_deliveries
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.stock_deliveries;
begin
  select * into v from public.stock_deliveries where id = p_id for update;
  if not found or not (v.division_location_id = any (private.my_outlets('inventory.view'))) then
    raise exception 'MAKOLA_NOT_FOUND: there is no such delivery' using errcode = 'P0001';
  end if;
  if not (v.division_location_id = any (private.my_outlets(p_permission))) then
    raise exception 'MAKOLA_FORBIDDEN: this needs % at this outlet', p_permission using errcode = 'P0001';
  end if;
  return v;
end;
$$;
revoke all on function private.delivery_for(uuid, text) from public, anon, authenticated;

create function private.audit_delivery(p_action text, p public.stock_deliveries, p_after jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  select private.audit(p_action, 'stock_delivery', p.id, null,
                       jsonb_strip_nulls(jsonb_build_object('supplier', s.name, 'invoice', p.invoice_number) || p_after),
                       dl.division_id, dl.location_id)
  from public.suppliers s, public.division_locations dl
  where s.id = p.supplier_id and dl.id = p.division_location_id;
$$;
revoke all on function private.audit_delivery(text, public.stock_deliveries, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Receiving
-- ---------------------------------------------------------------------------
create function api.receive_delivery(p jsonb)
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
  v_invoice text := private.jtext(p, 'invoice_number', 60);
  v_total bigint := private.jint(p, 'total_cents');
  v_note text := private.jtext(p, 'note', 500);
  v public.stock_deliveries;
  v_item record;
  v_line record;
  v_qty numeric;
  v_cost bigint;
  v_movement uuid;
  v_words text[] := '{}';
  v_path text;
  v_at integer := 0;
begin
  perform private.assert_keys(p, array['id', 'outlet_id', 'supplier_id', 'supplier_name', 'invoice_number',
                                       'total_cents', 'note', 'files', 'items'], 'a delivery');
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
  if (select count(*) <> count(distinct i ->> 'variant_id') from jsonb_array_elements(p -> 'items') i) then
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

  begin
    insert into public.stock_deliveries (id, division_location_id, supplier_id, invoice_number, total_cents, note,
                                         received_by)
    values (v_id, v_outlet, v_supplier_id, v_invoice, v_total, v_note, private.my_staff_id())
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
    perform private.assert_keys(v_line.item, array['variant_id', 'quantity', 'unit_cost_cents'], 'an item');
    select * into v_item from private.stock_item(v_outlet, v_line.variant_id, 'inventory.receive');
    v_qty := private.stock_quantity(v_line.item, 'quantity', 'the quantity of ' || v_item.name);
    v_cost := private.jint(v_line.item, 'unit_cost_cents');
    if v_qty <= 0 then
      raise exception 'MAKOLA_INVALID_INPUT: items: the quantity of % is more than 0', v_item.name using errcode = 'P0001';
    end if;
    if v_cost is not null and (v_cost < 0 or v_cost > 10000000) then
      raise exception 'MAKOLA_INVALID_INPUT: items: the cost of % is between $0 and $100,000', v_item.name
        using errcode = 'P0001';
    end if;
    perform private.lock_level(v_item.inventory_location_id, v_line.variant_id);
    v_movement := private.apply_movement(v_item.inventory_location_id, v_line.variant_id, v_qty, 'receipt', true, null,
                                         'Invoice ' || v_invoice, v_cost, v_supplier_id);
    insert into public.stock_delivery_lines (movement_id, delivery_id, position)
    values (v_movement, v_id, v_line.place);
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
                                                    'total_cents', v_total, 'note', v_note));
  return jsonb_build_object('id', v.id, 'supplier_id', v.supplier_id);
end;
$$;
revoke all on function api.receive_delivery(jsonb) from public, anon;
grant execute on function api.receive_delivery(jsonb) to authenticated;

-- Recorded wrongly (another supplier, the wrong number, twice): its stock comes off again and
-- the delivery stays in the history. Not once something was paid for it.
create function api.cancel_delivery(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.stock_deliveries := private.delivery_for(private.juuid(p, 'id'), 'inventory.adjust');
  v_reason text := private.jtext(p, 'reason', 300);
  v_line record;
begin
  perform private.assert_keys(p, array['id', 'reason'], 'taking a delivery back');
  if v.cancelled_at is not null then
    return;
  end if;
  if v_reason is null then
    raise exception 'MAKOLA_INVALID_INPUT: reason: say why' using errcode = 'P0001';
  end if;
  if private.delivery_paid(v.id) > 0 then
    raise exception 'MAKOLA_INVALID_INPUT: remove its payments first' using errcode = 'P0001';
  end if;
  update public.stock_deliveries
  set cancelled_at = now(), cancelled_by = private.my_staff_id(), cancelled_reason = v_reason
  where id = v.id;
  for v_line in
    select m.inventory_location_id, m.variant_id, m.quantity
    from public.stock_delivery_lines l join public.inventory_movements m on m.id = l.movement_id
    where l.delivery_id = v.id order by m.variant_id
  loop
    perform private.lock_level(v_line.inventory_location_id, v_line.variant_id);
    -- Below zero when some of it was sold: the shelf count is then wrong, and shows it.
    perform private.apply_movement(v_line.inventory_location_id, v_line.variant_id, -v_line.quantity, 'adjustment',
                                   true, null, left('Delivery taken back: ' || v_reason, 500));
  end loop;
  perform private.audit_delivery('inventory.delivery_cancelled', v, jsonb_build_object('reason', v_reason));
end;
$$;
revoke all on function api.cancel_delivery(jsonb) from public, anon;
grant execute on function api.cancel_delivery(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Paying
-- ---------------------------------------------------------------------------
-- Records a payment, all or part of what is owed, and the invoice's total when it was left
-- out or misread.
create function api.pay_delivery(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.stock_deliveries := private.delivery_for(private.juuid(p, 'delivery_id'), 'inventory.pay');
  v_id uuid := private.juuid(p, 'id');
  v_total bigint := private.jint(p, 'total_cents');
  v_amount bigint := private.jint(p, 'amount_cents');
  v_method text := private.jtext(p, 'method', 20);
  v_on date := private.jdate(p, 'paid_on');
  v_paid bigint := private.delivery_paid(v.id);
  v_today date := (select (now() at time zone l.timezone)::date from public.division_locations dl
                   join public.locations l on l.id = dl.location_id where dl.id = v.division_location_id);
begin
  perform private.assert_keys(p, array['id', 'delivery_id', 'total_cents', 'amount_cents', 'method', 'paid_on',
                                       'reference'], 'a payment');
  if v_id is null then
    raise exception 'MAKOLA_INVALID_INPUT: a payment needs its id' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.stock_delivery_payments x where x.id = v_id and x.delivery_id = v.id) then
    return jsonb_build_object('status', private.delivery_status(v));
  end if;
  if v.cancelled_at is not null then
    raise exception 'MAKOLA_INVALID_INPUT: this delivery was taken back' using errcode = 'P0001';
  end if;
  if v_total is null or v_total < 0 or v_total > 99999999999 then
    raise exception 'MAKOLA_INVALID_INPUT: total: enter the invoice total' using errcode = 'P0001';
  end if;
  if v_total < v_paid then
    raise exception 'MAKOLA_INVALID_INPUT: total: more than this was paid already' using errcode = 'P0001';
  end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'MAKOLA_INVALID_INPUT: amount: enter what was paid' using errcode = 'P0001';
  end if;
  if v_paid + v_amount > v_total then
    raise exception 'MAKOLA_INVALID_INPUT: amount: this is more than is owed' using errcode = 'P0001';
  end if;
  if v_method is null or v_method not in ('cash', 'check', 'card', 'bank', 'zelle', 'other') then
    raise exception 'MAKOLA_INVALID_INPUT: method: say how it was paid' using errcode = 'P0001';
  end if;
  if v_on is null or v_on > v_today then
    raise exception 'MAKOLA_INVALID_INPUT: paid_on: choose today or an earlier day' using errcode = 'P0001';
  end if;
  update public.stock_deliveries set total_cents = v_total where id = v.id returning * into v;
  insert into public.stock_delivery_payments (id, delivery_id, amount_cents, method, paid_on, reference, recorded_by)
  values (v_id, v.id, v_amount, v_method, v_on, private.jtext(p, 'reference', 80), private.my_staff_id());
  perform private.audit_delivery('inventory.delivery_paid', v,
                                 jsonb_build_object('amount_cents', v_amount, 'method', v_method, 'paid_on', v_on,
                                                    'total_cents', v_total,
                                                    'reference', private.jtext(p, 'reference', 80)));
  return jsonb_build_object('status', private.delivery_status(v));
end;
$$;
revoke all on function api.pay_delivery(jsonb) from public, anon;
grant execute on function api.pay_delivery(jsonb) to authenticated;

-- A payment recorded by mistake: it no longer counts, and stays with its reason.
create function api.remove_delivery_payment(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.stock_delivery_payments;
  v public.stock_deliveries;
  v_reason text := private.jtext(p, 'reason', 300);
begin
  perform private.assert_keys(p, array['id', 'reason'], 'removing a payment');
  select * into v_payment from public.stock_delivery_payments where id = private.juuid(p, 'id');
  -- No such payment ends as no such delivery.
  v := private.delivery_for(v_payment.delivery_id, 'inventory.pay');
  if v_reason is null then
    raise exception 'MAKOLA_INVALID_INPUT: reason: say why' using errcode = 'P0001';
  end if;
  update public.stock_delivery_payments
  set removed_at = now(), removed_by = private.my_staff_id(), removed_reason = v_reason
  where id = v_payment.id and removed_at is null;
  if found then
    perform private.audit_delivery('inventory.payment_removed', v,
                                   jsonb_build_object('amount_cents', v_payment.amount_cents, 'reason', v_reason));
  end if;
end;
$$;
revoke all on function api.remove_delivery_payment(jsonb) from public, anon;
grant execute on function api.remove_delivery_payment(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Reading
-- ---------------------------------------------------------------------------
-- A supplier's deliveries at the caller's outlets, newest first, 50 a page; `to_pay` keeps
-- those still owed. Money only where the caller pays.
create function api.deliveries(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_supplier uuid := private.juuid(p, 'supplier_id');
  v_to_pay boolean := coalesce(private.jbool(p, 'to_pay'), false);
  v_page integer := coalesce(private.page_of(p), 1);
  v_outlets uuid[] := private.my_outlets('inventory.view');
  v_pays uuid[] := private.my_outlets('inventory.pay');
begin
  perform private.assert_keys(p, array['supplier_id', 'to_pay', 'page'], 'deliveries');
  if cardinality(v_outlets) = 0 then
    raise exception 'MAKOLA_FORBIDDEN: stock is for managers' using errcode = 'P0001';
  end if;
  return (
    with found as (
      select d as row, private.delivery_status(d) as status, d.division_location_id = any (v_pays) as pays
      from public.stock_deliveries d
      where d.supplier_id = v_supplier and d.division_location_id = any (v_outlets)
        and (not v_to_pay or (d.division_location_id = any (v_pays)
                              and private.delivery_status(d) in ('unpaid', 'part_paid')))),
    shown as (
      select * from found order by (row).received_at desc, (row).id desc offset (v_page - 1) * 50 limit 50)
    select jsonb_build_object(
      'total', (select count(*) from found),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', (s.row).id, 'received_at', (s.row).received_at, 'invoice_number', (s.row).invoice_number,
          'division', (select dv.code from public.division_locations dl join public.divisions dv on dv.id = dl.division_id
                       where dl.id = (s.row).division_location_id),
          'items', (select count(*) from public.stock_delivery_lines l where l.delivery_id = (s.row).id),
          'who', (select m.display_name from public.staff_members m where m.id = (s.row).received_by),
          'status', case when s.pays or s.status = 'cancelled' then s.status end,
          'total_cents', case when s.pays then (s.row).total_cents end,
          'paid_cents', case when s.pays then private.delivery_paid((s.row).id) end)
          order by (s.row).received_at desc, (s.row).id desc)
        from shown s), '[]'::jsonb)));
end;
$$;
revoke all on function api.deliveries(jsonb) from public, anon;
grant execute on function api.deliveries(jsonb) to authenticated;

-- One delivery: what arrived, its invoice's pages and, for those who pay, its payments.
create function api.delivery(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
    'can_pay', v_pays, 'can_cancel', v.division_location_id = any (private.my_outlets('inventory.adjust')),
    'status', case when v_pays or v.cancelled_at is not null then private.delivery_status(v) end,
    'total_cents', case when v_pays then v.total_cents end,
    'paid_cents', case when v_pays then private.delivery_paid(v.id) end,
    'files', coalesce((select jsonb_agg(f.storage_path order by f.position)
                       from public.stock_delivery_files f where f.delivery_id = v.id), '[]'::jsonb),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'name', coalesce((select coalesce(o.display_name, pr.name) from public.division_offerings o
                          join public.division_locations dl on dl.division_id = o.division_id
                          where o.product_id = pr.id and dl.id = v.division_location_id limit 1), pr.name),
        'size', case when (select count(*) from public.product_variants x
                           where x.product_id = pr.id and x.archived_at is null) > 1 then pv.name end,
        'quantity', m.quantity, 'unit', pv.unit_of_measure, 'unit_cost_cents', m.unit_cost_cents) order by l.position)
      from public.stock_delivery_lines l
      join public.inventory_movements m on m.id = l.movement_id
      join public.product_variants pv on pv.id = m.variant_id
      join public.products pr on pr.id = pv.product_id
      where l.delivery_id = v.id), '[]'::jsonb),
    'payments', case when v_pays then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', y.id, 'amount_cents', y.amount_cents, 'method', y.method, 'paid_on', y.paid_on, 'reference', y.reference,
        'who', (select m.display_name from public.staff_members m where m.id = y.recorded_by))
        order by y.paid_on, y.created_at)
      from public.stock_delivery_payments y where y.delivery_id = v.id and y.removed_at is null), '[]'::jsonb)
      else '[]'::jsonb end);
end;
$$;
revoke all on function api.delivery(uuid) from public, anon;
grant execute on function api.delivery(uuid) to authenticated;

-- As in 0106, without deliveries that were taken back, and with what is owed: the known sum,
-- and how many deliveries still wait for their total.
create or replace function api.suppliers()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_outlets uuid[] := private.my_outlets('inventory.view');
  v_pays uuid[] := private.my_outlets('inventory.pay');
begin
  perform private.require_suppliers();
  return jsonb_build_object(
    'can_edit', private.can_edit_suppliers(),
    'sees_stock', cardinality(v_outlets) > 0,
    'can_pay', cardinality(v_pays) > 0,
    'suppliers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'contact_name', s.contact_name, 'phone', s.phone, 'email', s.email,
        'is_active', s.is_active, 'items', coalesce(r.items, 0), 'last_received_at', r.last_at,
        'owing_cents', coalesce(o.owing, 0), 'without_total', coalesce(o.without_total, 0))
        order by lower(s.name))
      from public.suppliers s
      left join (
        select m.supplier_id, count(distinct m.variant_id) as items, max(m.created_at) as last_at
        from public.inventory_movements m
        join public.inventory_locations il on il.id = m.inventory_location_id
        where m.supplier_id is not null and il.division_location_id = any (v_outlets) and private.receipt_stands(m.id)
        group by m.supplier_id) r on r.supplier_id = s.id
      left join (
        select d.supplier_id, sum(greatest(d.total_cents - private.delivery_paid(d.id), 0)) as owing,
               count(*) filter (where d.total_cents is null) as without_total
        from public.stock_deliveries d
        where d.cancelled_at is null and d.division_location_id = any (v_pays)
        group by d.supplier_id) o on o.supplier_id = s.id), '[]'::jsonb));
end;
$$;

-- As in 0106: whether the caller pays, and nothing from deliveries that were taken back.
CREATE OR REPLACE FUNCTION api.supplier(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    'can_pay', cardinality(private.my_outlets('inventory.pay')) > 0,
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
        where m.supplier_id = v.id and il.division_location_id = any (v_outlets) and private.receipt_stands(m.id)
        group by m.variant_id, il.division_location_id) x
      join public.product_variants pv on pv.id = x.variant_id
      join public.products pr on pr.id = pv.product_id
      join public.division_locations dl on dl.id = x.division_location_id
      join public.divisions d on d.id = dl.division_id), '[]'::jsonb));
end;
$function$;

-- As in 0106, with the codes a scanner reads.
CREATE OR REPLACE FUNCTION api.stock_levels(p_outlet_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        'barcode', v.barcode, 'sku', v.sku, 'mode', o.inventory_mode, 'status', o.status, 'unit', v.unit_of_measure,
        'on_hand', coalesce(l.on_hand, 0), 'low_stock_at', l.low_stock_at, 'updated_at', l.updated_at,
        'supplier_id', (select m.supplier_id from public.inventory_movements m
                        where m.inventory_location_id = ol.inventory_location_id and m.variant_id = v.id
                          and m.supplier_id is not null and private.receipt_stands(m.id)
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
$function$;
