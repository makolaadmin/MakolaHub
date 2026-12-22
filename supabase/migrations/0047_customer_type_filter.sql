-- Admin → Customers: a Type filter beside the search (owner request, 2026-12-21).
-- api.staff_customers gains p_kind ('account' | 'guest' | 'till' | 'partner'), matching the
-- type Admin shows. Everything else is as in 0042: the same permission, search, order and
-- paging. The old three-argument function is replaced so calls stay unambiguous.

drop function api.staff_customers(text, boolean, integer);

create function api.staff_customers(p_query text default null, p_blocked_only boolean default false,
                                     p_offset integer default 0, p_kind text default null)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path = ''
as $$
declare
  v_outlets uuid[];
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
  v_like text;
  v_digits text;
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_rows jsonb;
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

  select coalesce(jsonb_agg(r.row order by r.last_order_at desc nulls last, r.created_at desc, r.id), '[]')
  into v_rows
  from (
    select c.id, c.created_at, s.last_order_at,
           jsonb_build_object(
             'id', c.id, 'name', c.full_name, 'email', c.email, 'phone', c.phone_e164,
             'has_account', c.auth_user_id is not null, 'created_via', c.created_via,
             'created_at', c.created_at, 'blocked', c.blocked_at is not null,
             'orders', coalesce(s.orders, 0), 'last_order_at', s.last_order_at) as row
    from public.customers c
    left join lateral (
      select count(distinct o.id)::integer as orders, max(o.placed_at) as last_order_at
      from public.orders o
      join public.customers m on m.id = o.customer_id
      where (m.id = c.id or m.merged_into_id = c.id)
        and exists (select 1 from public.fulfillment_groups g
                    where g.order_id = o.id and g.division_location_id = any (v_outlets))
    ) s on true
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
    order by s.last_order_at desc nulls last, c.created_at desc, c.id
    offset v_offset
    limit 51
  ) r;

  return jsonb_build_object(
    'customers', coalesce((select jsonb_agg(e) from jsonb_array_elements(v_rows) with ordinality x(e, n) where n <= 50), '[]'),
    'more', jsonb_array_length(v_rows) > 50,
    'can_manage', cardinality(private.my_outlets('customers.manage')) > 0
  );
end;
$$;

revoke all on function api.staff_customers(text, boolean, integer, text) from public, anon, authenticated;
grant execute on function api.staff_customers(text, boolean, integer, text) to authenticated;
