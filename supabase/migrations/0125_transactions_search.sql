-- Finance → Transactions (ADR-116): a search. One box finds an order by its number ("5217",
-- "#5217") or part of its reference, a check's or direct payment's reference, the person who
-- took or gave back the money, or words of a refund's reason. The function is 0123's with the
-- `q` key and its condition added.

create or replace function api.finance_transactions(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_loc public.locations;
  v_today date;
  v_day_from date := private.jdate(p, 'from');
  v_day_to date := private.jdate(p, 'to');
  v_type text := private.jtext(p, 'type', 20);
  v_method text := private.jtext(p, 'method', 20);
  v_division text := private.jtext(p, 'division', 40);
  v_staff uuid := private.juuid(p, 'staff_id');
  v_q text := nullif(btrim(coalesce(private.jtext(p, 'q', 80), '')), '');
  v_like text;
  v_number text;
  v_all boolean := coalesce(private.jbool(p, 'all'), false);
  v_page integer := coalesce(private.page_of(p), 1);
  v_per integer := least(greatest(coalesce(private.jint(p, 'per_page'), 50), 1), 100)::integer;
  v_from timestamptz;
  v_to timestamptz;
  v_summary jsonb;
  v_rows jsonb;
  v_total integer;
begin
  perform private.assert_keys(p, array['location_id', 'from', 'to', 'type', 'method', 'division', 'staff_id', 'q',
                                       'page', 'per_page', 'all'], 'transactions');
  perform private.require_finance();
  v_loc := private.finance_location(private.juuid(p, 'location_id'));
  v_today := private.location_today(v_loc.id);
  v_day_from := coalesce(v_day_from, v_day_to, v_today);
  v_day_to := coalesce(v_day_to, greatest(v_day_from, v_today));
  if v_day_to < v_day_from then
    raise exception 'MAKOLA_INVALID_INPUT: to: the last day comes after the first' using errcode = 'P0001';
  end if;
  if v_day_to - v_day_from > 366 then
    raise exception 'MAKOLA_INVALID_INPUT: from: choose at most a year of days' using errcode = 'P0001';
  end if;
  if v_type is not null and v_type not in ('payment', 'refund') then
    raise exception 'MAKOLA_INVALID_INPUT: type: choose payments or refunds' using errcode = 'P0001';
  end if;
  if v_method is not null
     and v_method not in ('cash', 'card_present', 'card_online', 'check', 'direct_pay', 'ebt_snap', 'other') then
    raise exception 'MAKOLA_INVALID_INPUT: method: choose a way of paying' using errcode = 'P0001';
  end if;
  if v_division is not null and not exists (select 1 from public.divisions d where d.code = v_division) then
    raise exception 'MAKOLA_INVALID_INPUT: division: choose a division' using errcode = 'P0001';
  end if;
  v_from := v_day_from::timestamp at time zone v_loc.timezone;
  -- The search: an order (its number, with or without #, or part of its reference), a check's or
  -- direct payment's reference, the person, or a refund's reason. Wildcards are typed as text.
  v_like := '%' || replace(replace(replace(coalesce(v_q, ''), '\', ''), '%', ''), '_', '') || '%';
  v_number := regexp_replace(coalesce(v_q, ''), '^#', '');
  v_to := (v_day_to + 1)::timestamp at time zone v_loc.timezone;

  with moves as (
    select x.* from (
      select 'payment' as kind, pm.id, pm.order_id, pm.method::text as method, pm.amount_cents as cents,
             pm.succeeded_at as at, pm.collected_by_staff_id as staff_id, null::text as reason, pm.reference
      from public.payments pm
      join public.orders o on o.id = pm.order_id
      where o.location_id = v_loc.id and pm.status = 'succeeded' and pm.method <> 'pay_at_pickup'
        and pm.succeeded_at >= v_from and pm.succeeded_at < v_to
      union all
      select 'refund', r.id, r.order_id, coalesce(r.method, pm.method)::text, -r.amount_cents, r.settled_at,
             r.requested_by_staff_id, r.reason, null
      from public.refunds r
      join public.payments pm on pm.id = r.payment_id
      join public.orders o on o.id = r.order_id
      where o.location_id = v_loc.id and r.status = 'succeeded'
        and r.settled_at >= v_from and r.settled_at < v_to
    ) x
    where (v_method is null or x.method = v_method)
      and (v_staff is null or x.staff_id = v_staff)
      and (v_q is null
           or x.reference ilike v_like or x.reason ilike v_like
           or exists (select 1 from public.orders so where so.id = x.order_id
                      and (so.display_number = v_number or so.order_ref ilike v_like))
           or exists (select 1 from public.staff_members ss where ss.id = x.staff_id and ss.display_name ilike v_like))
      and (v_division is null or exists (
            select 1 from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
            where g.order_id = x.order_id and d.code = v_division))
  ),
  shown as (
    select * from moves m where v_type is null or m.kind = v_type
  ),
  page as (
    select * from shown
    order by at desc, id desc
    limit case when v_all then 10000 else v_per end
    offset case when v_all then 0 else (v_page - 1) * v_per end
  )
  select
    -- The cards: every filter but the type, so each card keeps its figure when it is the filter.
    (select jsonb_build_object(
              'payments', count(*) filter (where m.kind = 'payment'),
              'payments_cents', coalesce(sum(m.cents) filter (where m.kind = 'payment'), 0),
              'refunds', count(*) filter (where m.kind = 'refund'),
              'refunds_cents', coalesce(-sum(m.cents) filter (where m.kind = 'refund'), 0),
              'net_cents', coalesce(sum(m.cents), 0))
     from moves m),
    (select count(*) from shown),
    (select coalesce(jsonb_agg(jsonb_build_object(
              'id', m.id, 'kind', m.kind, 'order_id', m.order_id, 'order_ref', o.order_ref,
              'display_number', o.display_number,
              'group_id', (select g.id from public.fulfillment_groups g where g.order_id = m.order_id
                           order by g.label, g.id limit 1),
              'divisions', (select coalesce(jsonb_agg(distinct d.code), '[]'::jsonb)
                            from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
                            where g.order_id = m.order_id),
              'channel', o.channel, 'method', m.method, 'amount_cents', m.cents,
              'at', to_char(m.at at time zone v_loc.timezone, 'YYYY-MM-DD"T"HH24:MI:SS'),
              'by', s.display_name, 'reason', m.reason, 'reference', m.reference)
            order by m.at desc, m.id desc), '[]'::jsonb)
     from page m
     join public.orders o on o.id = m.order_id
     left join public.staff_members s on s.id = m.staff_id)
  into v_summary, v_total, v_rows;

  return jsonb_build_object(
    'location', jsonb_build_object('id', v_loc.id, 'name', v_loc.name, 'today', v_today),
    'from', v_day_from, 'to', v_day_to,
    'summary', v_summary,
    'transactions', v_rows,
    'total', v_total,
    'truncated', v_all and v_total > 10000,
    'divisions', (select coalesce(jsonb_agg(jsonb_build_object('code', d.code, 'name', d.name) order by d.code), '[]'::jsonb)
                  from public.division_locations dl join public.divisions d on d.id = dl.division_id
                  where dl.location_id = v_loc.id),
    -- Everyone who ever took or gave back money here, for the filter.
    'staff', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.display_name)
                                        order by s.display_name, s.id), '[]'::jsonb)
              from public.staff_members s
              where exists (select 1 from public.payments pm join public.orders o on o.id = pm.order_id
                            where pm.collected_by_staff_id = s.id and o.location_id = v_loc.id)
                 or exists (select 1 from public.refunds r join public.orders o on o.id = r.order_id
                            where r.requested_by_staff_id = s.id and o.location_id = v_loc.id)));
end;
$$;
revoke all on function api.finance_transactions(jsonb) from public, anon;
grant execute on function api.finance_transactions(jsonb) to authenticated;
