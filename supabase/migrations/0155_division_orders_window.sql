-- Admin → Orders for a past day (MAK-005 of the 2026-12-26 audit, ADR-139).
--
-- api.division_orders took only a start ("since") and at most 200 rows, open ones
-- first and then the newest. The page asked for everything since the start of the
-- chosen day and kept that day's rows, so for any day followed by more than 200
-- order parts every row returned was newer and the day showed empty (23 December:
-- 0 of its 316 parts). The tab counts and the export used the same cut rows.
--
-- Now, with the same rights (orders.view at the outlet) and the same rows:
--   * until: rows placed before it only (open rows too: an open row placed after
--     the window is not that window's);
--   * offset: the next page, in a fixed order (open first, then the newest, then
--     the part's label and id, so pages never overlap or skip at rest);
--   * limit: up to 1,000 a page (was 200). The app pages to the end.

create or replace function api.division_orders(p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_outlets uuid[] := private.my_outlets('orders.view');
  v_outlet uuid;
  v_statuses public.fulfillment_status[];
  v_since timestamptz;
  v_until timestamptz;
  v_limit integer;
  v_offset integer;
begin
  perform private.assert_keys(coalesce(p, '{}'),
                              array['division_location_id', 'statuses', 'since', 'until', 'limit', 'offset'], 'filters');
  v_outlet := private.juuid(p, 'division_location_id');
  v_since := coalesce(private.jtimestamp(p, 'since'), now() - interval '24 hours');
  v_until := private.jtimestamp(p, 'until');
  v_limit := least(greatest(coalesce(private.jint(p, 'limit'), 100), 1), 1000);
  v_offset := greatest(coalesce(private.jint(p, 'offset'), 0), 0);
  if v_until is not null and v_until <= v_since then
    raise exception 'MAKOLA_INVALID_INPUT: until must be after since' using errcode = 'P0001';
  end if;
  if p ? 'statuses' then
    if exists (select 1 from jsonb_array_elements_text(private.jarray(p, 'statuses', 8)) s
               where not s = any (enum_range(null::public.fulfillment_status)::text[])) then
      raise exception 'MAKOLA_INVALID_INPUT: unknown status' using errcode = 'P0001';
    end if;
    select array_agg(s::public.fulfillment_status) into v_statuses
    from jsonb_array_elements_text(p -> 'statuses') s;
  end if;
  if v_outlet is not null then
    if not v_outlet = any (v_outlets) then
      raise exception 'MAKOLA_FORBIDDEN: you cannot see this outlet''s orders' using errcode = 'P0001';
    end if;
    v_outlets := array[v_outlet];
  end if;

  return coalesce((
    select jsonb_agg(x.j order by x.placed_at, x.label)
    from (
      select o.placed_at, g.label,
             private.group_json(g.id, true) || jsonb_build_object(
               'order_id', o.id, 'order_ref', o.order_ref, 'display_number', o.display_number,
               'channel', o.channel, 'placed_at', o.placed_at, 'contact_name', o.contact_name,
               'customer_note', o.customer_note, 'related_order_id', o.related_order_id,
               'other_groups', (select count(*) from public.fulfillment_groups x
                                where x.order_id = o.id and x.id <> g.id)) as j
      from public.fulfillment_groups g
      join public.orders o on o.id = g.order_id
      where g.division_location_id = any (v_outlets)
        and (v_statuses is null or g.status = any (v_statuses))
        and (o.placed_at >= v_since or g.status not in ('completed', 'cancelled'))
        and (v_until is null or o.placed_at < v_until)
        and (not o.pay_online or o.paid_online_at is not null)  -- ADR-074
      -- Open groups first, then the newest; label and id make the order total, for paging.
      order by (g.status in ('completed', 'cancelled')), o.placed_at desc, g.label desc, g.id desc
      limit v_limit offset v_offset
    ) x), '[]');
end;
$$;
