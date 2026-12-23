-- One order, two parts (M5.4, ADR-090): fixes found by its tests after 0078 was applied.

-- The deadline job marks a part not collected as keeping its charge.
insert into private.mutable_columns (table_name, column_name) values ('fulfillment_groups', 'charge_kept')
on conflict do nothing;

-- A refund of one part from the order page: which parts this person may refund, and how much.
CREATE OR REPLACE FUNCTION "api"."order_payments"("p_order_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_outlets uuid[];
  v_order public.orders;
  v_card public.payments;
begin
  select array_agg(division_location_id) into v_outlets from public.fulfillment_groups where order_id = p_order_id;
  if private.my_staff_id() is null or v_outlets is null
     or not (v_outlets && private.my_outlets('orders.view') or v_outlets && private.my_outlets('payments.view')) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot see this order''s payments' using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where id = p_order_id;
  select * into v_card from public.payments
  where order_id = p_order_id and method = 'card_online' and status = 'succeeded'
  order by succeeded_at desc limit 1;

  return jsonb_build_object(
    'order_id', v_order.id,
    'pay_online', v_order.pay_online,
    'payment_status', v_order.payment_status,
    'total_cents', v_order.total_cents,
    'owed_cents', private.order_owed_cents(v_order.id),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', p.id, 'method', p.method, 'status', p.status, 'amount_cents', p.amount_cents,
                   'currency', p.currency, 'card_brand', p.card_brand, 'card_last4', p.card_last4, 'wallet', p.wallet,
                   'provider_state', p.provider_state, 'livemode', p.livemode, 'expires_at', p.expires_at,
                   'failure_message', p.failure_message, 'created_at', p.created_at, 'succeeded_at', p.succeeded_at,
                   'collected_by', (select s.display_name from public.staff_members s where s.id = p.collected_by_staff_id))
                   order by p.created_at), '[]')
                 from public.payments p where p.order_id = p_order_id),
    'refunds', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', r.id, 'kind', r.kind, 'status', r.status, 'amount_cents', r.amount_cents,
                  'currency', r.currency, 'reason', r.reason, 'failure_message', r.failure_message,
                  'part', (select d.name from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
                           where g.id = r.fulfillment_group_id),
                  'requested_by', (select s.display_name from public.staff_members s where s.id = r.requested_by_staff_id),
                  'created_at', r.created_at, 'settled_at', r.settled_at,
                  'attempts', a.attempts, 'last_error', a.last_error,
                  'stuck', r.status = 'failed' or (r.status in ('requested', 'sent') and coalesce(a.attempts, 0) >= 3))
                  order by r.created_at), '[]')
                from public.refunds r left join private.refund_attempts a on a.refund_id = r.id
                where r.order_id = p_order_id),
    'disputes', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', d.id, 'status', d.status, 'reason', d.reason, 'amount_cents', d.amount_cents,
                   'opened_at', d.opened_at) order by d.opened_at), '[]')
                 from public.payment_disputes d where d.order_id = p_order_id),
    'refundable_cents', case when v_card.id is null then 0
                             else greatest(v_card.amount_cents - private.refund_committed(v_card.id), 0) end,
    'can_refund', v_card.id is not null and v_outlets <@ private.my_outlets('payments.refund'),
    -- The parts this person may refund on their own (ADR-090): each up to what it still holds.
    'refundable_parts', case when v_card.id is null then '[]'::jsonb else (
      select coalesce(jsonb_agg(jsonb_build_object(
               'group_id', g.id, 'division', d.name,
               'refundable_cents', greatest(least(
                 v_card.amount_cents - private.refund_committed(v_card.id),
                 g.total_cents - (select r.total_cents from private.group_removed(g.id) r)
                 - coalesce((select sum(f.amount_cents) from public.refunds f
                             where f.fulfillment_group_id = g.id and f.order_item_removal_id is null
                               and f.status in ('requested', 'sent', 'succeeded')), 0)), 0))
             order by g.label), '[]'::jsonb)
      from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
      where g.order_id = p_order_id and g.division_location_id = any (private.my_outlets('payments.refund'))) end
  );
end;
$$;
