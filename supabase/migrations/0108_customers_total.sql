-- Admin → Customers shows page numbers (owner request, 2026-12-24): api.staff_customers also
-- returns `total`, how many customers match the search and filters. Nothing else changes;
-- `more` stays for the app version that runs until the new one is deployed.
create or replace function api.staff_customers(p_query text default null, p_blocked_only boolean default false,
                                               p_offset integer default 0, p_kind text default null)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_outlets uuid[];
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
  v_like text;
  v_digits text;
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_rows jsonb;
  v_total integer;
begin
  perform private.require_customer_viewer();
  v_outlets := private.my_outlets('orders.view');
  if v_query is not null and char_length(v_query) > 80 then
    raise exception 'MAKOLA_INVALID_INPUT: the search is too long' using errcode = 'P0001';
  end if;
  if p_kind is not null and p_kind not in ('account', 'guest', 'till', 'partner') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown customer type' using errcode = 'P0001';
  end if;
  v_like := '%' || replace(replace(replace(coalesce(v_query, ''), '\', ''), '%', ''), '_', '') || '%';
  v_digits := regexp_replace(coalesce(v_query, ''), '[^0-9]', '', 'g');

  with matches as materialized (
    select c.id, c.full_name, c.email, c.phone_e164, c.auth_user_id, c.created_via, c.created_at, c.blocked_at
    from public.customers c
    where c.merged_into_id is null
      and (not coalesce(p_blocked_only, false) or c.blocked_at is not null)
      -- The type as Admin shows it (customerKind): an account first, else how the record began.
      and (p_kind is null
           or (p_kind = 'account' and c.auth_user_id is not null)
           or (p_kind = 'till' and c.auth_user_id is null and c.created_via = 'pos')
           or (p_kind = 'partner' and c.auth_user_id is null and c.created_via = 'integration')
           or (p_kind = 'guest' and c.auth_user_id is null
               and c.created_via not in ('pos', 'integration')))
      and (v_query is null
           or c.full_name ilike v_like
           or c.email::text ilike v_like
           or (char_length(v_digits) >= 3 and c.phone_e164 like '%' || v_digits || '%'))
  ), page as (
    select c.*, s.orders, s.last_order_at
    from matches c
    left join lateral (
      select count(distinct o.id)::integer as orders, max(o.placed_at) as last_order_at
      from public.orders o
      join public.customers m on m.id = o.customer_id
      where (m.id = c.id or m.merged_into_id = c.id)
        and exists (select 1 from public.fulfillment_groups g
                    where g.order_id = o.id and g.division_location_id = any (v_outlets))
    ) s on true
    order by s.last_order_at desc nulls last, c.created_at desc, c.id
    offset v_offset
    limit 50
  )
  select (select count(*) from matches)::integer,
         coalesce(jsonb_agg(jsonb_build_object(
             'id', r.id, 'name', r.full_name, 'email', r.email, 'phone', r.phone_e164,
             'has_account', r.auth_user_id is not null, 'created_via', r.created_via,
             'created_at', r.created_at, 'blocked', r.blocked_at is not null,
             'orders', coalesce(r.orders, 0), 'last_order_at', r.last_order_at)
           order by r.last_order_at desc nulls last, r.created_at desc, r.id), '[]')
  into v_total, v_rows
  from page r;

  return jsonb_build_object(
    'customers', v_rows,
    'total', v_total,
    'more', v_total > v_offset + 50,
    'can_manage', cardinality(private.my_outlets('customers.manage')) > 0
  );
end;
$$;
