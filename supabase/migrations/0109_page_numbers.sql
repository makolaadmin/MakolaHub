-- Page numbers under Admin's lists (owner request, 2026-12-24; UI_UX §4.6a).
--
-- * api.audit_log and api.stock_activity take `page` (from 1, 50 a page) and then also return
--   `total`, how many entries match. `before…` and `more` keep working for the app version that
--   runs until the new one is deployed.
-- * api.stock_activity also takes `outlet_ids`, so the Kitchen's and the Store's changes are one
--   list with one count; each row says its outlet. Every outlet needs inventory.view, as before.
-- * api.staff_customer returns the last 500 orders instead of 50, shown in pages.

-- The page a list is asked for; null when the caller does not page by number.
create function private.page_of(p jsonb) returns integer
language plpgsql immutable
set search_path = ''
as $$
begin
  if p -> 'page' is null or jsonb_typeof(p -> 'page') = 'null' then
    return null;
  end if;
  if jsonb_typeof(p -> 'page') <> 'number' or (p ->> 'page') !~ '^[1-9][0-9]{0,4}$' then
    raise exception 'MAKOLA_INVALID_INPUT: page is a number from 1' using errcode = 'P0001';
  end if;
  return (p ->> 'page')::integer;
end;
$$;
revoke all on function private.page_of(jsonb) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION api.audit_log(p jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_area text := private.jtext(p, 'area', 30);
  v_staff uuid := private.juuid(p, 'staff_id');
  v_from_day text := private.jtext(p, 'from', 10);
  v_to_day text := private.jtext(p, 'to', 10);
  v_before_at timestamptz := private.jtimestamp(p, 'before_at');
  v_before_id uuid := private.juuid(p, 'before_id');
  v_page integer := private.page_of(p);
  v_total integer;
  v_tz text := coalesce((select l.timezone from public.locations l order by l.id limit 1), 'UTC');
  v_from timestamptz;
  v_to timestamptz;
  v_actor uuid;
  v_rows jsonb;
begin
  perform private.assert_keys(p, array['area', 'staff_id', 'from', 'to', 'before_at', 'before_id', 'page'], 'the audit log');
  if private.my_staff_id() is null or not private.has_platform_permission('audit.view') then
    raise exception 'MAKOLA_FORBIDDEN: the audit log is for the admin, with the authenticator code'
      using errcode = 'P0001';
  end if;
  if v_area is not null and v_area !~ '^[a-z_]+$' then
    raise exception 'MAKOLA_INVALID_INPUT: unknown area' using errcode = 'P0001';
  end if;
  if (v_from_day is not null and v_from_day !~ '^\d{4}-\d{2}-\d{2}$')
     or (v_to_day is not null and v_to_day !~ '^\d{4}-\d{2}-\d{2}$') then
    raise exception 'MAKOLA_INVALID_INPUT: dates are YYYY-MM-DD' using errcode = 'P0001';
  end if;
  if (v_before_at is null) <> (v_before_id is null) then
    raise exception 'MAKOLA_INVALID_INPUT: before_at and before_id go together' using errcode = 'P0001';
  end if;
  begin
    v_from := v_from_day::date::timestamp at time zone v_tz;
    v_to := (v_to_day::date + 1)::timestamp at time zone v_tz;
  exception when others then
    raise exception 'MAKOLA_INVALID_INPUT: that is not a date' using errcode = 'P0001';
  end;
  if v_staff is not null then
    select s.auth_user_id into v_actor from public.staff_members s where s.id = v_staff;
  end if;

  if v_page is not null then
    select count(*) into v_total from public.audit_logs a
    where (v_area is null or a.action like v_area || '.%')
      and (v_staff is null or (a.actor_kind = 'staff' and a.actor_id = v_actor)
           or (a.actor_kind = 'system' and a.entity_type = 'staff_member' and a.entity_id = v_staff
               and a.action in ('staff.signed_in', 'staff.signed_out')))
      and (v_from is null or a.occurred_at >= v_from)
      and (v_to is null or a.occurred_at < v_to);
  end if;

  select coalesce(jsonb_agg(x.r order by x.at desc, x.id desc), '[]'::jsonb) into v_rows
  from (
    select a.occurred_at as at, a.id, jsonb_build_object(
      'id', a.id, 'at', a.occurred_at, 'action', a.action, 'entity_type', a.entity_type, 'entity_id', a.entity_id,
      'actor_kind', a.actor_kind,
      'who', case a.actor_kind
               when 'staff' then coalesce((select s.display_name from public.staff_members s
                                           where s.auth_user_id = a.actor_id), 'Staff')
               when 'device' then coalesce((select d.name from public.devices d where d.id = a.actor_id), 'Device')
               when 'customer' then 'Customer'
               -- A sign-in or sign-out is written before (or after) the session: name the person.
               else coalesce((select s.display_name from public.staff_members s
                              where a.entity_type = 'staff_member' and s.id = a.entity_id
                                and a.action in ('staff.signed_in', 'staff.signed_out')), 'System') end,
      'device', (select d.name from public.devices d where d.id = a.device_id and a.actor_kind <> 'device'),
      'division', (select dv.name from public.divisions dv where dv.id = a.division_id),
      'before', a.before, 'after', a.after) as r
    from public.audit_logs a
    where (v_area is null or a.action like v_area || '.%')
      and (v_staff is null or (a.actor_kind = 'staff' and a.actor_id = v_actor)
           or (a.actor_kind = 'system' and a.entity_type = 'staff_member' and a.entity_id = v_staff
               and a.action in ('staff.signed_in', 'staff.signed_out')))
      and (v_from is null or a.occurred_at >= v_from)
      and (v_to is null or a.occurred_at < v_to)
      and (v_before_at is null or (a.occurred_at, a.id) < (v_before_at, v_before_id))
    order by a.occurred_at desc, a.id desc
    offset (coalesce(v_page, 1) - 1) * 50
    limit 50) x;

  return jsonb_build_object(
    'entries', v_rows,
    'more', jsonb_array_length(v_rows) = 50,
    'total', v_total,
    'timezone', v_tz,
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.display_name) order by s.display_name, s.id)
      from public.staff_members s), '[]'::jsonb));
end;
$$;

CREATE OR REPLACE FUNCTION api.stock_activity(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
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
  if v_kind is not null and v_kind not in ('receipt', 'adjustment', 'count', 'sale') then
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
      'quantity', m.quantity, 'unit', v.unit_of_measure, 'reason', m.reason, 'note', m.note, 'unit_cost_cents', m.unit_cost_cents,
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
           or m.reason::text = v_kind)
      and (v_before is null or m.created_at < v_before)
    order by m.created_at desc, m.id desc
    offset (coalesce(v_page, 1) - 1) * 50
    limit 50) x;
  return jsonb_build_object('rows', v_rows, 'more', jsonb_array_length(v_rows) = 50, 'total', v_total);
end;
$$;

CREATE OR REPLACE FUNCTION api.staff_customer(p_customer_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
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
        limit 500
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
$$;
