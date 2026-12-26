-- The supplier pay run (ADR-134): MAK-016 and MAK-017 of the 2026-12-26 audit (ADR-140).
--
-- MAK-016. The "listed twice" check counted distinct id strings, but ids are read in
-- any letter case, so one invoice written in two cases was paid twice ($100.00
-- recorded on a $50.00 invoice). Now the check counts the ids as read, an id that
-- cannot be read is refused, and what is left on each invoice is read again from
-- its payments just before its part is recorded.
--
-- MAK-017. Every invoice in a batch had its total overwritten with the browser's
-- value, before the "no part" skip and so without an audit row: a debt could be
-- written down to nothing and the invoice marked paid. ADR-134 point 3 lets the pay
-- run type "the total of any invoice that has none". Now only a missing total is
-- filled in, each one audited (inventory.delivery_checked, with the batch); a known
-- total that differs is refused and is changed through Check delivery.
--
-- Otherwise as in 0147.

create or replace function api.pay_suppliers(p jsonb)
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
  v_ids uuid[] := array[]::uuid[];
  v_totals bigint[] := array[]::bigint[];
  v_paid bigint;
  v_owed bigint := 0;
  v_rest bigint;
  v_part bigint;
  v_count integer := 0;
  v_set integer;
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
  -- Judged on the ids as read, so one invoice written in two letter cases is still one (MAK-016).
  if exists (select 1 from jsonb_array_elements(v_rows) x where private.juuid(x, 'id') is null) then
    raise exception 'MAKOLA_INVALID_INPUT: choose the invoices this pays' using errcode = 'P0001';
  end if;
  if (select count(distinct private.juuid(x, 'id')) from jsonb_array_elements(v_rows) x) <> jsonb_array_length(v_rows) then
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
    -- The pay run fills in a missing total only (ADR-134 point 3); a known one changes
    -- through Check delivery, which audits it (MAK-017).
    if v.total_cents is not null and v_row.total is distinct from v.total_cents then
      raise exception 'MAKOLA_INVALID_INPUT: total: an invoice''s total is changed in Check delivery' using errcode = 'P0001';
    end if;
    if v_on is null or v_on > private.outlet_today(v.division_location_id) then
      raise exception 'MAKOLA_INVALID_INPUT: paid_on: choose today or an earlier day' using errcode = 'P0001';
    end if;
    v_ids := v_ids || v.id;
    v_totals := v_totals || v_row.total;
    v_owed := v_owed + v_row.total - v_paid;
  end loop;
  if v_amount > v_owed then
    raise exception 'MAKOLA_INVALID_INPUT: amount: this is more than is owed' using errcode = 'P0001';
  end if;

  v_rest := v_amount;
  for i in 1 .. cardinality(v_ids) loop
    update public.stock_deliveries set total_cents = v_totals[i]
    where id = v_ids[i] and total_cents is null;
    get diagnostics v_set = row_count;
    select * into v from public.stock_deliveries where id = v_ids[i];
    if v_set > 0 then
      -- Every total entered here is audited, whether or not the invoice gets a part.
      perform private.audit_delivery('inventory.delivery_checked', v,
                                     jsonb_build_object('total_cents', v_totals[i], 'total_before', null,
                                                        'pay_run', true, 'batch', v_id));
    end if;
    -- What is left, read again from the payments themselves (each delivery is locked).
    v_part := least(v.total_cents - private.delivery_paid(v.id), v_rest);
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
