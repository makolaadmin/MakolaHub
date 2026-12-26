-- 0147: the weekly pay run, invoices that never came, and checks waiting for their supplier (ADR-134).
--
-- At the shop a cashier takes a delivery in and the manager pays the week's invoices, mostly
-- by check, which waits at the shop until the supplier collects it. Invoices went missing
-- between the two, and nothing said whether a check written was still in the drawer.
--
-- 1. api.pay_run: what the person may pay, by supplier, oldest first; the deliveries with no
--    invoice; and the checks not yet collected. Its counts feed the Dashboard.
-- 2. api.pay_suppliers: one payment for several of a supplier's invoices (one check), spread
--    over them oldest first. Its rows share batch_id, the check's id.
-- 3. A check payment recorded from now on waits for pickup until api.check_picked_up says who
--    took it. Check payments recorded before this have no pickup state.
-- 4. api.add_delivery_invoice: the invoice scanned after the delivery was recorded, by those who
--    take deliveries in or pay them. Its pages are added to any already there.
--
-- A payment is still a record: no money moves (ADR-112).

alter table public.stock_delivery_payments
  add column batch_id uuid,
  add column waiting_pickup boolean not null default false,
  add column picked_up_at timestamptz,
  add column picked_up_by uuid references public.staff_members (id),
  add column picked_up_name text check (picked_up_name = btrim(picked_up_name)
                                        and char_length(picked_up_name) between 1 and 80),
  add constraint stock_delivery_payments_pickup_check check (
    (not waiting_pickup or (method = 'check' and picked_up_at is null))
    and (picked_up_at is not null or (picked_up_by is null and picked_up_name is null))
    and (picked_up_at is null or method = 'check'));

comment on column public.stock_delivery_payments.batch_id is
  'The payment it was part of when one check paid several invoices (api.pay_suppliers); null for one invoice';
comment on column public.stock_delivery_payments.waiting_pickup is
  'A check written and kept at the shop until the supplier collects it (ADR-134)';
comment on column public.stock_delivery_payments.picked_up_name is 'Who took the check, as the person handing it over typed it';

create index stock_delivery_payments_batch on public.stock_delivery_payments (batch_id) where batch_id is not null;
create index stock_delivery_payments_waiting on public.stock_delivery_payments (delivery_id) where waiting_pickup;

-- The pay run's outlets: what the person may pay, and where they may add an invoice or hand
-- over a check (taking deliveries in, or paying them).
create function private.pay_run_hands()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct x), '{}')
  from unnest(private.my_outlets('inventory.receive') || private.my_outlets('inventory.pay')) x;
$$;
revoke all on function private.pay_run_hands() from public, anon, authenticated;

-- The day at a delivery's outlet.
create function private.outlet_today(p_division_location_id uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone l.timezone)::date from public.division_locations dl
  join public.locations l on l.id = dl.location_id where dl.id = p_division_location_id;
$$;
revoke all on function private.outlet_today(uuid) from public, anon, authenticated;

-- Those who pay may add an invoice too, so its pages may be stored by them.
create or replace function private.can_write_invoice(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.outlet_of_invoice(p_name) = any (private.pay_run_hands()), false);
$$;

-- Payments made from now on with a check wait for pickup (rows a site sends are kept as they are:
-- guard_triggers below skips the trigger while syncing).
create or replace function private.check_waits()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.waiting_pickup := new.method = 'check' and new.picked_up_at is null;
  return new;
end;
$$;
revoke all on function private.check_waits() from public, anon, authenticated;

create trigger stock_delivery_payments_check_waits before insert on public.stock_delivery_payments
  for each row execute function private.check_waits();

create function api.pay_run()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_pays uuid[] := private.my_outlets('inventory.pay');
  v_hands uuid[] := private.pay_run_hands();
begin
  if cardinality(v_hands) = 0 then
    raise exception 'MAKOLA_FORBIDDEN: the pay run is for those who take deliveries in or pay them' using errcode = 'P0001';
  end if;
  return (
    with owed as (
      select d.*, private.delivery_paid(d.id) as paid,
             exists (select 1 from public.stock_delivery_files f where f.delivery_id = d.id) as has_invoice
      from public.stock_deliveries d
      where d.division_location_id = any (v_pays) and d.cancelled_at is null
        and private.delivery_status(d) in ('unpaid', 'part_paid')),
    missing as (
      select d.* from public.stock_deliveries d
      where d.division_location_id = any (v_hands) and d.cancelled_at is null
        and not exists (select 1 from public.stock_delivery_files f where f.delivery_id = d.id)),
    checks as (
      select coalesce(y.batch_id, y.id) as id, min(y.paid_on) as paid_on, min(y.reference) as reference,
             min(d.supplier_id::text)::uuid as supplier_id, count(*) as invoices, sum(y.amount_cents) as amount_cents,
             bool_and(d.division_location_id = any (v_pays)) as pays, min(y.recorded_by::text)::uuid as recorded_by
      from public.stock_delivery_payments y
      join public.stock_deliveries d on d.id = y.delivery_id
      where y.waiting_pickup and y.removed_at is null and d.division_location_id = any (v_hands)
      group by coalesce(y.batch_id, y.id))
    select jsonb_build_object(
      'can_pay', cardinality(v_pays) > 0,
      'counts', jsonb_build_object('to_pay', (select count(distinct supplier_id) from owed),
                                   'missing', (select count(*) from missing),
                                   'checks', (select count(*) from checks)),
      'suppliers', coalesce((
        select jsonb_agg(s.row order by s.oldest, s.name)
        from (
          select o.supplier_id, min(o.received_at) as oldest, sp.name, jsonb_build_object(
            'id', o.supplier_id, 'name', sp.name, 'oldest', min(o.received_at),
            'owed_cents', coalesce(sum(o.total_cents - o.paid) filter (where o.total_cents is not null), 0),
            'unknown', count(*) filter (where o.total_cents is null),
            'missing', count(*) filter (where not o.has_invoice),
            'deliveries', jsonb_agg(jsonb_build_object(
              'id', o.id, 'received_at', o.received_at, 'invoice_number', o.invoice_number,
              'division', (select dv.code from public.division_locations dl join public.divisions dv on dv.id = dl.division_id
                           where dl.id = o.division_location_id),
              'total_cents', o.total_cents, 'paid_cents', o.paid, 'has_invoice', o.has_invoice)
              order by o.received_at, o.id)) as row
          from owed o join public.suppliers sp on sp.id = o.supplier_id
          group by o.supplier_id, sp.name) s), '[]'::jsonb),
      'missing', coalesce((
        select jsonb_agg(x.row order by x.received_at desc, x.id desc)
        from (
          select m.id, m.received_at, jsonb_build_object(
            'id', m.id, 'received_at', m.received_at, 'outlet_id', m.division_location_id,
            'supplier', (select sp.name from public.suppliers sp where sp.id = m.supplier_id),
            'division', (select dv.code from public.division_locations dl join public.divisions dv on dv.id = dl.division_id
                         where dl.id = m.division_location_id),
            'who', (select sm.display_name from public.staff_members sm where sm.id = m.received_by)) as row
          from missing m order by m.received_at desc, m.id desc limit 200) x), '[]'::jsonb),
      'checks', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', c.id, 'paid_on', c.paid_on, 'reference', c.reference, 'invoices', c.invoices,
          'supplier', (select sp.name from public.suppliers sp where sp.id = c.supplier_id),
          'amount_cents', case when c.pays then c.amount_cents end,
          'who', (select sm.display_name from public.staff_members sm where sm.id = c.recorded_by))
          order by c.paid_on, c.id)
        from checks c), '[]'::jsonb)));
end;
$$;
revoke all on function api.pay_run() from public, anon;
grant execute on function api.pay_run() to authenticated;

create function api.pay_suppliers(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_supplier uuid := private.juuid(p, 'supplier_id');
  v_amount bigint := private.jint(p, 'amount_cents');
  v_method text := private.jtext(p, 'method', 20);
  v_on date := private.jdate(p, 'paid_on');
  v_reference text := private.jtext(p, 'reference', 80);
  v_rows jsonb := case when jsonb_typeof(p -> 'deliveries') = 'array' then p -> 'deliveries' else '[]'::jsonb end;
  v public.stock_deliveries;
  v_row record;
  v_ids uuid[] := '{}';
  v_totals bigint[] := '{}';
  v_lefts bigint[] := '{}';
  v_paid bigint;
  v_owed bigint := 0;
  v_rest bigint;
  v_part bigint;
  v_count integer := 0;
begin
  perform private.assert_keys(p, array['id', 'supplier_id', 'amount_cents', 'method', 'paid_on', 'reference',
                                       'deliveries'], 'a payment');
  if v_id is null or v_supplier is null then
    raise exception 'MAKOLA_INVALID_INPUT: a payment needs its id and supplier' using errcode = 'P0001';
  end if;
  -- Sent twice: the first one stands.
  perform pg_advisory_xact_lock(hashtextextended(v_id::text, 0));
  if exists (select 1 from public.stock_delivery_payments y where y.batch_id = v_id) then
    return jsonb_build_object('paid', (select count(*) from public.stock_delivery_payments y where y.batch_id = v_id));
  end if;
  if jsonb_array_length(v_rows) = 0 or jsonb_array_length(v_rows) > 100 then
    raise exception 'MAKOLA_INVALID_INPUT: choose the invoices this pays' using errcode = 'P0001';
  end if;
  if (select count(distinct x ->> 'id') from jsonb_array_elements(v_rows) x) <> jsonb_array_length(v_rows) then
    raise exception 'MAKOLA_INVALID_INPUT: an invoice is listed twice' using errcode = 'P0001';
  end if;
  if v_method is null or v_method not in ('cash', 'check', 'card', 'bank', 'zelle', 'other') then
    raise exception 'MAKOLA_INVALID_INPUT: method: say how it was paid' using errcode = 'P0001';
  end if;
  if v_method = 'check' and v_reference is null then
    raise exception 'MAKOLA_INVALID_INPUT: reference: enter the check number' using errcode = 'P0001';
  end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'MAKOLA_INVALID_INPUT: amount: enter what was paid' using errcode = 'P0001';
  end if;

  -- Oldest first, each locked and checked.
  for v_row in
    select d.id, private.jint(x, 'total_cents') as total
    from jsonb_array_elements(v_rows) x
    left join public.stock_deliveries d on d.id = private.juuid(x, 'id')
    order by d.received_at, d.id
  loop
    v := private.delivery_for(v_row.id, 'inventory.pay');
    if v.supplier_id <> v_supplier then
      raise exception 'MAKOLA_INVALID_INPUT: these invoices are not all from this supplier' using errcode = 'P0001';
    end if;
    if v.cancelled_at is not null then
      raise exception 'MAKOLA_INVALID_INPUT: a delivery was taken back' using errcode = 'P0001';
    end if;
    v_paid := private.delivery_paid(v.id);
    if v_row.total is null or v_row.total < 0 or v_row.total > 99999999999 then
      raise exception 'MAKOLA_INVALID_INPUT: total: enter each invoice''s total' using errcode = 'P0001';
    end if;
    if v_row.total < v_paid then
      raise exception 'MAKOLA_INVALID_INPUT: total: more than an invoice''s total was paid already' using errcode = 'P0001';
    end if;
    if v_on is null or v_on > private.outlet_today(v.division_location_id) then
      raise exception 'MAKOLA_INVALID_INPUT: paid_on: choose today or an earlier day' using errcode = 'P0001';
    end if;
    v_ids := v_ids || v.id;
    v_totals := v_totals || v_row.total;
    v_lefts := v_lefts || (v_row.total - v_paid);
    v_owed := v_owed + v_row.total - v_paid;
  end loop;
  if v_amount > v_owed then
    raise exception 'MAKOLA_INVALID_INPUT: amount: this is more than is owed' using errcode = 'P0001';
  end if;

  v_rest := v_amount;
  for i in 1 .. cardinality(v_ids) loop
    update public.stock_deliveries set total_cents = v_totals[i]
    where id = v_ids[i] and total_cents is distinct from v_totals[i];
    select * into v from public.stock_deliveries where id = v_ids[i];
    v_part := least(v_lefts[i], v_rest);
    continue when v_part <= 0;
    insert into public.stock_delivery_payments (id, delivery_id, amount_cents, method, paid_on, reference, recorded_by,
                                                batch_id)
    values (public.uuid_v7(), v.id, v_part, v_method, v_on, v_reference, private.my_staff_id(), v_id);
    perform private.audit_delivery('inventory.delivery_paid', v,
                                   jsonb_build_object('amount_cents', v_part, 'method', v_method, 'paid_on', v_on,
                                                      'total_cents', v_totals[i], 'reference', v_reference,
                                                      'batch', v_id, 'batch_cents', v_amount));
    v_rest := v_rest - v_part;
    v_count := v_count + 1;
  end loop;
  return jsonb_build_object('paid', v_count);
end;
$$;
revoke all on function api.pay_suppliers(jsonb) from public, anon;
grant execute on function api.pay_suppliers(jsonb) to authenticated;

create function api.check_picked_up(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_check uuid := private.juuid(p, 'id');
  v_name text := private.jtext(p, 'name', 80);
  v_hands uuid[] := private.pay_run_hands();
  v_row record;
begin
  perform private.assert_keys(p, array['id', 'name'], 'a check picked up');
  -- Locked, and only those the person may see; none at all ends as no such check.
  perform 1 from public.stock_delivery_payments y
  where coalesce(y.batch_id, y.id) = v_check and y.removed_at is null for update;
  if not exists (
    select 1 from public.stock_delivery_payments y join public.stock_deliveries d on d.id = y.delivery_id
    where coalesce(y.batch_id, y.id) = v_check and y.removed_at is null and y.method = 'check'
      and d.division_location_id = any (v_hands)) then
    raise exception 'MAKOLA_NOT_FOUND: there is no such check' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.stock_delivery_payments y join public.stock_deliveries d on d.id = y.delivery_id
    where coalesce(y.batch_id, y.id) = v_check and y.removed_at is null
      and not (d.division_location_id = any (v_hands))) then
    raise exception 'MAKOLA_FORBIDDEN: this check pays an outlet you do not work for' using errcode = 'P0001';
  end if;
  if v_name is null then
    raise exception 'MAKOLA_INVALID_INPUT: name: say who took it' using errcode = 'P0001';
  end if;
  for v_row in
    update public.stock_delivery_payments y
    set waiting_pickup = false, picked_up_at = now(), picked_up_by = private.my_staff_id(), picked_up_name = v_name
    where coalesce(y.batch_id, y.id) = v_check and y.removed_at is null and y.waiting_pickup
    returning y.delivery_id, y.reference
  loop
    perform private.audit_delivery('inventory.check_picked_up', d,
                                   jsonb_build_object('reference', v_row.reference, 'picked_up_by', v_name))
    from public.stock_deliveries d where d.id = v_row.delivery_id;
  end loop;
end;
$$;
revoke all on function api.check_picked_up(jsonb) from public, anon;
grant execute on function api.check_picked_up(jsonb) to authenticated;

create function api.add_delivery_invoice(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.stock_deliveries;
  v_files jsonb := case when jsonb_typeof(p -> 'files') = 'array' then p -> 'files' else '[]'::jsonb end;
  v_path text;
  v_at integer;
  v_added integer := 0;
begin
  perform private.assert_keys(p, array['delivery_id', 'files'], 'an invoice');
  select * into v from public.stock_deliveries where id = private.juuid(p, 'delivery_id') for update;
  if not found or not (v.division_location_id = any (private.pay_run_hands())) then
    raise exception 'MAKOLA_NOT_FOUND: there is no such delivery' using errcode = 'P0001';
  end if;
  if v.cancelled_at is not null then
    raise exception 'MAKOLA_INVALID_INPUT: this delivery was taken back' using errcode = 'P0001';
  end if;
  if jsonb_array_length(v_files) = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: files: scan the invoice' using errcode = 'P0001';
  end if;
  select coalesce(max(f.position), 0) into v_at from public.stock_delivery_files f where f.delivery_id = v.id;
  for v_path in select jsonb_array_elements_text(v_files) loop
    -- Sent twice: a page already on this delivery is skipped.
    continue when exists (select 1 from public.stock_delivery_files f where f.storage_path = v_path and f.delivery_id = v.id);
    if private.outlet_of_invoice(v_path) is distinct from v.division_location_id
       or not exists (select 1 from storage.objects o where o.bucket_id = 'stock-invoices' and o.name = v_path)
       or exists (select 1 from public.stock_delivery_files f where f.storage_path = v_path) then
      raise exception 'MAKOLA_INVALID_INPUT: files: the invoice was not uploaded' using errcode = 'P0001';
    end if;
    v_at := v_at + 1;
    if v_at > 10 then
      raise exception 'MAKOLA_INVALID_INPUT: files: an invoice has up to 10 pages' using errcode = 'P0001';
    end if;
    insert into public.stock_delivery_files (delivery_id, position, storage_path, content_type)
    values (v.id, v_at, v_path, case when v_path like '%.pdf' then 'application/pdf' else 'image/webp' end);
    v_added := v_added + 1;
  end loop;
  if v_added > 0 then
    perform private.audit_delivery('inventory.delivery_invoice_added', v, jsonb_build_object('pages', v_added));
  end if;
end;
$$;
revoke all on function api.add_delivery_invoice(jsonb) from public, anon;
grant execute on function api.add_delivery_invoice(jsonb) to authenticated;

-- One delivery (0126), now with its outlet, whether an invoice may be added, and where each
-- check stands.
create or replace function api.delivery(p_id uuid)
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
    'outlet_id', v.division_location_id,
    'supplier', (select s.name from public.suppliers s where s.id = v.supplier_id),
    'division', (select dv.code from public.division_locations dl join public.divisions dv on dv.id = dl.division_id
                 where dl.id = v.division_location_id),
    'who', (select m.display_name from public.staff_members m where m.id = v.received_by),
    'cancelled_reason', v.cancelled_reason,
    'order', (select jsonb_build_object('id', o.id, 'number', o.number) from public.purchase_orders o
              where o.id = v.purchase_order_id),
    'can_pay', v_pays, 'can_cancel', v.division_location_id = any (private.my_outlets('inventory.adjust')),
    'can_add_invoice', v.cancelled_at is null and v.division_location_id = any (private.pay_run_hands()),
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
        'who', (select m.display_name from public.staff_members m where m.id = y.recorded_by),
        'waiting_pickup', y.waiting_pickup, 'picked_up_at', y.picked_up_at, 'picked_up_name', y.picked_up_name,
        'invoices', case when y.batch_id is null then 1 else (
          select count(*) from public.stock_delivery_payments z where z.batch_id = y.batch_id and z.removed_at is null) end)
        order by y.paid_on, y.created_at)
      from public.stock_delivery_payments y where y.delivery_id = v.id and y.removed_at is null), '[]'::jsonb)
      else '[]'::jsonb end);
end;
$$;

select sync.guard_triggers();
