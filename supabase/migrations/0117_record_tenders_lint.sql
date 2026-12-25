-- Lint only (pnpm db:lint, which CI runs): record_tenders starts its list of payment ids
-- from an empty uuid array instead of the text '{}'. The function is otherwise as in 0102;
-- create or replace keeps its owner and grants.

create or replace function private.record_tenders(p_order_id uuid, p_tenders jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_order public.orders := private.require_counter_payment(p_order_id);
  v_due bigint;
  t jsonb;
  v_ids uuid[] := array[]::uuid[];
  v_group uuid;
begin
  if exists (select 1 from jsonb_array_elements(p_tenders) e where e ->> 'method' = 'ebt_snap') then
    raise exception 'MAKOLA_INVALID_INPUT: EBT SNAP pays for a new sale, not for an earlier order' using errcode = 'P0001';
  end if;
  -- What is owed now: cancelled parts and items taken out are not paid for (ADR-090).
  v_due := private.order_due_cents(p_order_id);
  if v_due <= 0 then
    raise exception 'MAKOLA_INVALID_INPUT: the order is already paid' using errcode = 'P0001';
  end if;
  if (select sum((e ->> 'amount_cents')::bigint) from jsonb_array_elements(p_tenders) e) is distinct from v_due then
    raise exception 'MAKOLA_INVALID_INPUT: the payment must be the full % cents', v_due using errcode = 'P0001';
  end if;

  update public.payments set status = 'cancelled'
  where order_id = p_order_id and method = 'pay_at_pickup' and status = 'pending';
  for t in select value from jsonb_array_elements(p_tenders) loop
    v_ids := v_ids || private.insert_tender(v_order, (t ->> 'method')::public.payment_method,
                                            (t ->> 'amount_cents')::bigint, (t ->> 'received_cents')::bigint,
                                            private.jtext(t, 'reference', 40), private.jtext(t, 'sent_with', 20),
                                            private.jtext(t, 'receipt_number', 40), private.jtext(t, 'payer_phone', 20));
  end loop;

  perform private.route_print_jobs('on_payment', p_order_id);
  for v_group in select id from public.fulfillment_groups where order_id = p_order_id loop
    perform private.signal_group(v_group);
  end loop;
  return jsonb_build_object(
    'payment_id', v_ids[1],
    'payment_status', (select o.payment_status from public.orders o where o.id = p_order_id),
    'change_cents', (select sum(p.change_cents) from public.payments p where p.id = any (v_ids)));
end;
$function$;
