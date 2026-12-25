-- Reports: the hours of one day (ADR-120; ADR-078, ADR-093). The chart opens a bar into its parts:
-- a month into days (api.sales_report_together already gives them) and a day into the hours below.
-- Same sales, same local day and same permission as the report, so the hours add up to their day:
-- money to the cent, and orders too, because an order whose parts were handed over in two hours
-- counts once, in the first. Empty hours are included. The day the clocks change has 23 or 25.

create function api.sales_hours_together(p_outlet_ids uuid[], p_day date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_timezone text;
  v_zones int;
  v_from timestamptz;
  v_to timestamptz;
  v_hours jsonb;
begin
  -- Every outlet asked for, not some of them, as in private.sales_report_for.
  if coalesce(cardinality(p_outlet_ids), 0) = 0 or private.my_staff_id() is null
     or not coalesce(p_outlet_ids <@ (select private.my_outlets('reports.view'))::uuid[], false) then
    raise exception 'MAKOLA_FORBIDDEN: reports need reports.view at this outlet' using errcode = 'P0001';
  end if;
  if p_day is null then
    raise exception 'MAKOLA_INVALID_INPUT: choose a day' using errcode = 'P0001';
  end if;

  select min(l.timezone), count(distinct l.timezone) into v_timezone, v_zones
  from public.division_locations dl
  join public.locations l on l.id = dl.location_id
  where dl.id = any (p_outlet_ids);
  if v_zones <> 1 then
    raise exception 'MAKOLA_INVALID_INPUT: these outlets differ in time zone' using errcode = 'P0001';
  end if;

  v_from := p_day::timestamp at time zone v_timezone;
  v_to := (p_day + 1)::timestamp at time zone v_timezone;

  select jsonb_agg(jsonb_build_object(
           'starts_at', v_from + h.n * interval '1 hour',
           'orders', coalesce(s.orders, 0),
           'net_cents', coalesce(s.net, 0),
           'tax_cents', coalesce(s.tax, 0),
           'total_cents', coalesce(s.total, 0),
           'prep_avg_seconds', s.prep) order by h.n)
  into v_hours
  from generate_series(0, ceil(extract(epoch from v_to - v_from) / 3600)::int - 1) h(n)
  left join (
    select x.n,
           count(distinct x.order_id) filter (where x.n = x.first_n) as orders,
           sum(x.subtotal_cents - x.discount_cents) as net,
           sum(x.tax_cents) as tax,
           sum(x.total_cents) as total,
           round(avg(extract(epoch from x.ready_at - x.accepted_at))
                   filter (where x.accepted_at is not null and x.ready_at >= x.accepted_at))::bigint as prep
    from (
      select p.*, min(p.n) over (partition by p.order_id) as first_n
      from (
        select g.order_id, g.subtotal_cents, g.discount_cents, g.tax_cents, g.total_cents, g.accepted_at, g.ready_at,
               floor(extract(epoch from g.completed_at - v_from) / 3600)::int as n
        from private.groups_net g
        where g.division_location_id = any (p_outlet_ids) and g.status = 'completed'
          and g.completed_at >= v_from and g.completed_at < v_to
      ) p
    ) x
    group by x.n
  ) s on s.n = h.n;

  return v_hours;
end;
$$;

revoke all on function api.sales_hours_together(uuid[], date) from public, anon;
grant execute on function api.sales_hours_together(uuid[], date) to authenticated;
