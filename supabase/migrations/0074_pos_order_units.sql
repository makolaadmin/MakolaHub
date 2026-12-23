-- Selling by weight at the till (ADR-088): an order's items say what their quantity counts,
-- so the till shows "1.35 lb Goat Meat" and not "1.35x Goat Meat". Nothing else changes:
-- prices, stock and the "weighed items are sold at the counter only" rule were already here.
CREATE OR REPLACE FUNCTION private.pos_order_json(p_order_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
                             'unit', i.unit_of_measure,
                             'line_total_cents', i.line_total_cents, 'note', i.notes,
                             'modifiers', (select coalesce(jsonb_agg(m.option_name order by m.id), '[]'::jsonb)
                                           from public.order_item_modifiers m where m.order_item_id = i.id))
                             order by i.line_number), '[]'::jsonb)
                           from public.order_items i where i.fulfillment_group_id = g.id))
               order by g.label), '[]'::jsonb)
               from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
               where g.order_id = o.id))
  from public.orders o where o.id = p_order_id;
$function$;
