-- Finance → Refunds (ADR-114): each refund also gives its location's own day, so the list
-- shows the same date on the server and in the browser.
create or replace function private.refund_row(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', r.id, 'order_id', r.order_id, 'order_ref', o.order_ref, 'display_number', o.display_number,
    'group_id', coalesce(r.fulfillment_group_id,
                         (select g.id from public.fulfillment_groups g where g.order_id = o.id order by g.label, g.id limit 1)),
    'part', (select d.name from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
             where g.id = r.fulfillment_group_id),
    'provider', r.provider, 'method', coalesce(r.method, p.method), 'paid_with', p.method,
    'kind', r.kind, 'status', r.status, 'state', private.refund_state(r.status, a.attempts),
    'amount_cents', r.amount_cents, 'reason', r.reason,
    'failure', coalesce(r.failure_message, a.last_error), 'attempts', coalesce(a.attempts, 0),
    'by', (select s.display_name from public.staff_members s where s.id = r.requested_by_staff_id),
    'created_at', r.created_at, 'settled_at', r.settled_at,
    'day', (r.created_at at time zone l.timezone)::date,
    'replaces', r.replaces_refund_id,
    'replaced_by', (select x.id from public.refunds x where x.replaces_refund_id = r.id))
  from public.refunds r
  join public.orders o on o.id = r.order_id
  join public.locations l on l.id = o.location_id
  join public.payments p on p.id = r.payment_id
  left join private.refund_attempts a on a.refund_id = r.id
  where r.id = p_id;
$$;
