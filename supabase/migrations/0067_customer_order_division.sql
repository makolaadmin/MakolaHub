-- The customer page links each order to its own section of Admin (M5.1, ADR-083): the order
-- rows carry the division's code beside its name. Nothing else changes.

create or replace function api.staff_customer(p_customer_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.customers;
  v_outlets uuid[];
  v_ids uuid[];
  v_me uuid := private.my_staff_id();
begin
  perform private.require_customer_viewer();
  select * into v from public.customers where id = p_customer_id;
  if v.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no such customer' using errcode = 'P0001';
  end if;
  if v.merged_into_id is not null then
    return jsonb_build_object('merged_into', v.merged_into_id);
  end if;
  v_outlets := private.my_outlets('orders.view');
  select array_agg(c.id) into v_ids from public.customers c where c.id = v.id or c.merged_into_id = v.id;

  return jsonb_build_object(
    'id', v.id,
    'name', v.full_name,
    'email', v.email,
    'phone', v.phone_e164,
    'has_account', v.auth_user_id is not null,
    'created_via', v.created_via,
    'created_at', v.created_at,
    'guest_records', cardinality(v_ids) - 1,
    'blocked_at', v.blocked_at,
    'blocked_reason', v.blocked_reason,
    'blocked_by', case when v.blocked_at is not null then (
      select s.display_name from public.audit_logs a
      join public.staff_members s on s.auth_user_id = a.actor_id
      where a.entity_type = 'customer' and a.entity_id = v.id and a.action = 'customer.blocked'
      order by a.occurred_at desc limit 1) end,
    'can_manage', cardinality(private.my_outlets('customers.manage')) > 0,
    'stats', (
      select jsonb_build_object(
        'orders', count(distinct g.order_id),
        'spent_cents', coalesce(sum(g.total_cents) filter (where g.status <> 'cancelled'), 0),
        'not_collected', count(*) filter (where g.status = 'cancelled' and g.cancel_reason = 'Not collected'),
        'first_order_at', min(o.placed_at))
      from public.orders o
      join public.fulfillment_groups g on g.order_id = o.id
      where o.customer_id = any (v_ids) and g.division_location_id = any (v_outlets)),
    'orders', coalesce((
      select jsonb_agg(x.row order by x.placed_at desc)
      from (
        select o.placed_at, jsonb_build_object(
          'group_id', g.id, 'number', o.display_number, 'order_ref', o.order_ref,
          'placed_at', o.placed_at, 'channel', o.channel, 'division', d.name, 'division_code', d.code,
          'status', g.status, 'total_cents', g.total_cents, 'payment_status', o.payment_status,
          'cancel_reason', g.cancel_reason) as row
        from public.orders o
        join public.fulfillment_groups g on g.order_id = o.id
        join public.divisions d on d.id = g.division_id
        where o.customer_id = any (v_ids) and g.division_location_id = any (v_outlets)
        order by o.placed_at desc
        limit 50
      ) x), '[]'),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', n.id, 'body', n.body, 'author', s.display_name, 'created_at', n.created_at,
               'mine', n.author_staff_id = v_me) order by n.created_at desc)
      from public.customer_notes n
      join public.staff_members s on s.id = n.author_staff_id
      where n.customer_id = v.id), '[]')
  );
end;
$function$;
