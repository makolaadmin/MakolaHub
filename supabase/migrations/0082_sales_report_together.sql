-- Reports for the Kitchen and the Store together (ADR-093; ADR-078). One body, two doors:
--   api.sales_report(outlet, from, to)            one outlet, as before;
--   api.sales_report_together(outlets, from, to)  several outlets added up.
-- Money, items, payments, refunds and cancellations of several outlets are exactly the sum of each
-- outlet's own report. Counts of orders are not: an order with a Kitchen and a Store part is one
-- order here and one in each outlet's report. Prep times are taken over every part, because a
-- median or a 90th percentile cannot be worked out from two outlets' results.
-- New in both: the division of an item and of a cancellation, and the divisions of a refund.

create function private.sales_report_for(p_outlet_ids uuid[], p_from date, p_to date)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_outlet record;
  v_from timestamptz;
  v_to timestamptz;
  v_summary jsonb;
  v_days jsonb;
  v_items jsonb;
  v_channels jsonb;
  v_payments jsonb;
  v_refunds jsonb;
  v_cashiers jsonb;
  v_prep jsonb;
  v_cancellations jsonb;
begin
  -- Every outlet asked for, not some of them: a null or an unknown one is refused too.
  if coalesce(cardinality(p_outlet_ids), 0) = 0 or private.my_staff_id() is null
     or not coalesce(p_outlet_ids <@ (select private.my_outlets('reports.view'))::uuid[], false) then
    raise exception 'MAKOLA_FORBIDDEN: reports need reports.view at this outlet' using errcode = 'P0001';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'MAKOLA_INVALID_INPUT: choose a start day on or before the end day' using errcode = 'P0001';
  end if;
  if p_to - p_from > 366 then
    raise exception 'MAKOLA_INVALID_INPUT: a report covers at most 367 days' using errcode = 'P0001';
  end if;

  select case when count(*) = 1 then min(dl.id::text) end as id,
         min(dl.currency) as currency, min(l.timezone) as timezone,
         count(distinct dl.currency) = 1 and count(distinct l.timezone) = 1 as alike,
         string_agg(distinct l.name, ' and ') as location_name,
         string_agg(distinct d.name, ' and ') as division_name
  into v_outlet
  from public.division_locations dl
  join public.locations l on l.id = dl.location_id
  join public.divisions d on d.id = dl.division_id
  where dl.id = any (p_outlet_ids);
  -- Money in two currencies cannot be added, and a local day needs one time zone.
  if not v_outlet.alike then
    raise exception 'MAKOLA_INVALID_INPUT: these outlets differ in currency or time zone' using errcode = 'P0001';
  end if;

  -- Local days: from the start of p_from to the start of the day after p_to, in the outlets' zone.
  v_from := p_from::timestamp at time zone v_outlet.timezone;
  v_to := (p_to + 1)::timestamp at time zone v_outlet.timezone;

  -- Summary. An order with a part at two of the outlets is one order.
  select jsonb_build_object(
           'orders', count(distinct g.order_id),
           'gross_cents', coalesce(sum(g.subtotal_cents), 0),
           'discount_cents', coalesce(sum(g.discount_cents), 0),
           'net_cents', coalesce(sum(g.subtotal_cents - g.discount_cents), 0),
           'tax_cents', coalesce(sum(g.tax_cents), 0),
           'fee_cents', coalesce(sum(g.fee_cents), 0),
           'tip_cents', coalesce(sum(g.tip_cents), 0),
           'total_cents', coalesce(sum(g.total_cents), 0),
           'avg_order_cents', case when count(*) = 0 then 0
                                   else round(sum(g.subtotal_cents - g.discount_cents)::numeric / count(distinct g.order_id))::bigint end,
           'prep_avg_seconds', round(avg(extract(epoch from g.ready_at - g.accepted_at))
                                       filter (where g.accepted_at is not null and g.ready_at >= g.accepted_at))::bigint)
  into v_summary
  from private.groups_net g
  where g.division_location_id = any (p_outlet_ids) and g.status = 'completed'
    and g.completed_at >= v_from and g.completed_at < v_to;

  -- By day, every day in the range, zeros included.
  select coalesce(jsonb_agg(jsonb_build_object(
           'date', d.day,
           'orders', coalesce(s.orders, 0),
           'net_cents', coalesce(s.net, 0),
           'tax_cents', coalesce(s.tax, 0),
           'total_cents', coalesce(s.total, 0),
           'prep_avg_seconds', s.prep) order by d.day), '[]'::jsonb)
  into v_days
  from generate_series(p_from, p_to, interval '1 day') d0(ts)
  cross join lateral (select d0.ts::date as day) d
  left join (
    select (g.completed_at at time zone v_outlet.timezone)::date as day,
           count(distinct g.order_id) as orders,
           sum(g.subtotal_cents - g.discount_cents) as net,
           sum(g.tax_cents) as tax,
           sum(g.total_cents) as total,
           round(avg(extract(epoch from g.ready_at - g.accepted_at))
                   filter (where g.accepted_at is not null and g.ready_at >= g.accepted_at))::bigint as prep
    from private.groups_net g
    where g.division_location_id = any (p_outlet_ids) and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
    group by 1
  ) s on s.day = d.day;

  -- By item: one row per division, product and variant, named by its latest sale.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.net_cents desc, x.name, x.variant_name, x.division), '[]'::jsonb)
  into v_items
  from (
    select d.code as division, i.product_id, i.variant_id,
           (array_agg(i.product_name order by i.created_at desc, i.id))[1] as name,
           (array_agg(i.variant_name order by i.created_at desc, i.id))[1] as variant_name,
           sum(i.quantity) as quantity,
           sum(i.line_subtotal_cents) as gross_cents,
           sum(i.line_discount_cents + i.order_discount_alloc_cents) as discount_cents,
           sum(i.line_subtotal_cents - i.line_discount_cents - i.order_discount_alloc_cents) as net_cents,
           sum(i.tax_cents) as tax_cents
    from private.groups_net g
    join private.items_net i on i.fulfillment_group_id = g.id
    join public.divisions d on d.id = g.division_id
    where g.division_location_id = any (p_outlet_ids) and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
    group by d.code, i.product_id, i.variant_id
  ) x;

  -- By channel.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.net_cents desc, x.channel), '[]'::jsonb)
  into v_channels
  from (
    select o.channel::text as channel, count(distinct g.order_id) as orders,
           sum(g.subtotal_cents - g.discount_cents) as net_cents,
           sum(g.total_cents) as total_cents
    from private.groups_net g
    join public.orders o on o.id = g.order_id
    where g.division_location_id = any (p_outlet_ids) and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
    group by o.channel
  ) x;

  -- Payments: how the completed sales were paid. Each group gets its share of what was paid on its
  -- order (by group total), and that share is split across the order's payments by amount.
  -- Whatever no payment covers is 'unpaid'.
  with grp as (
    select g.id, g.order_id, g.total_cents
    from private.groups_net g
    where g.division_location_id = any (p_outlet_ids) and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
  ),
  pays as (
    select grp.id as group_id, grp.order_id, grp.total_cents,
           pay.methods, pay.amounts, coalesce(pay.paid, 0)::bigint as paid,
           sib.ids, sib.totals, o.total_cents as order_total
    from grp
    join public.orders o on o.id = grp.order_id
    cross join lateral (
      select array_agg(p.method::text order by p.created_at, p.id) as methods,
             array_agg(p.amount_cents order by p.created_at, p.id) as amounts,
             sum(p.amount_cents) as paid
      from public.payments p
      where p.order_id = grp.order_id and p.method <> 'pay_at_pickup'
        and p.status in ('succeeded', 'refunded', 'partially_refunded')
    ) pay
    cross join lateral (
      select array_agg(s.id order by s.id) as ids, array_agg(s.total_cents order by s.id) as totals
      from private.groups_net s where s.order_id = grp.order_id
    ) sib
  ),
  shares as (
    select p.group_id, p.order_id, p.total_cents, p.methods, p.amounts,
           least(p.total_cents,
                 (private.split_cents(least(p.paid, p.order_total), p.totals))[array_position(p.ids, p.group_id)])
             as group_paid
    from pays p
  ),
  lines as (
    select s.order_id, m.method, m.cents
    from shares s
    cross join lateral (
      select u.method, u.cents
      from unnest(s.methods, private.split_cents(s.group_paid, coalesce(s.amounts, '{}'::bigint[])))
             as u(method, cents)
    ) m
    union all
    select s.order_id, 'unpaid', s.total_cents - s.group_paid from shares s
  )
  select coalesce(jsonb_agg(jsonb_build_object('method', x.method, 'orders', x.orders, 'amount_cents', x.cents)
                            order by x.method = 'unpaid', x.cents desc, x.method), '[]'::jsonb)
  into v_payments
  from (
    select l.method, count(distinct l.order_id) as orders, sum(l.cents) as cents
    from lines l where l.cents > 0
    group by l.method
  ) x;

  -- Refunds settled in the range, on orders with a group at one of the outlets; each refund is split
  -- across the order's groups by group total and the outlets keep their shares. A refund that falls
  -- on a completed and on a cancelled part is two rows, so both totals stay exact.
  with r as (
    select f.id, f.amount_cents, f.reason, f.kind::text as kind, f.settled_at, o.order_ref, o.display_number,
           f.order_item_removal_id is not null as taken_out,
           sib.ids, sib.totals, sib.outlet_ids, sib.statuses, sib.divisions
    from public.refunds f
    join public.orders o on o.id = f.order_id
    cross join lateral (
      select array_agg(s.id order by s.id) as ids, array_agg(s.total_cents order by s.id) as totals,
             array_agg(s.division_location_id order by s.id) as outlet_ids,
             array_agg(s.status::text order by s.id) as statuses,
             array_agg(d.code order by s.id) as divisions
      from public.fulfillment_groups s
      join public.divisions d on d.id = s.division_id
      where s.order_id = f.order_id and (f.fulfillment_group_id is null or s.id = f.fulfillment_group_id)
    ) sib
    where f.status = 'succeeded' and f.settled_at >= v_from and f.settled_at < v_to
      and p_outlet_ids && sib.outlet_ids
  ),
  mine as (
    select r.id, r.reason, r.kind, r.settled_at, r.order_ref, r.display_number, r.taken_out,
           sum(part.cents)::bigint as cents,
           part.status = 'completed' as on_completed,
           array_agg(distinct part.division) as divisions
    from r
    cross join lateral (
      select u.cents, u.outlet_id, u.status, u.division
      from unnest(private.split_cents(r.amount_cents, r.totals), r.outlet_ids, r.statuses, r.divisions)
             as u(cents, outlet_id, status, division)
    ) part
    where part.outlet_id = any (p_outlet_ids)
    group by r.id, r.reason, r.kind, r.settled_at, r.order_ref, r.display_number, r.taken_out,
             part.status = 'completed'
  )
  select jsonb_build_object(
           -- Items taken out are already left out of the sales above (ADR-090).
           'completed_cents', coalesce(sum(m.cents) filter (where m.on_completed and not m.taken_out), 0),
           'other_cents', coalesce(sum(m.cents) filter (where not m.on_completed and not m.taken_out), 0),
           'taken_out_cents', coalesce(sum(m.cents) filter (where m.taken_out), 0),
           'count', count(distinct m.id),
           'list', coalesce((select jsonb_agg(jsonb_build_object(
                                'refund_id', l.id, 'order_ref', l.order_ref, 'display_number', l.display_number,
                                'settled_at', l.settled_at, 'kind', l.kind, 'reason', l.reason,
                                'amount_cents', l.cents, 'on_completed_sale', l.on_completed,
                                'taken_out', l.taken_out, 'divisions', l.divisions)
                              order by l.settled_at desc, l.id, l.on_completed desc)
                             from (select * from mine order by settled_at desc, id, on_completed desc limit 200) l), '[]'::jsonb),
           'truncated', count(*) > 200)
  into v_refunds
  from mine m;

  -- Cashiers: till sales by the staff member who rang them up.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.net_cents desc, x.name), '[]'::jsonb)
  into v_cashiers
  from (
    select o.assisted_by_staff_id as staff_id,
           coalesce(sm.display_name, 'Unknown') as name,
           count(distinct g.order_id) as orders,
           sum(g.subtotal_cents - g.discount_cents) as net_cents,
           sum(g.total_cents) as total_cents,
           round(sum(g.subtotal_cents - g.discount_cents)::numeric / count(distinct g.order_id))::bigint as avg_order_cents
    from private.groups_net g
    join public.orders o on o.id = g.order_id
    left join public.staff_members sm on sm.id = o.assisted_by_staff_id
    where g.division_location_id = any (p_outlet_ids) and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
      and o.channel = 'pos'
    group by o.assisted_by_staff_id, sm.display_name
  ) x;

  -- Prep time: accepted to ready, for completed groups that have both. Each part is timed by itself.
  select jsonb_build_object(
           'count', count(*),
           'avg_seconds', round(avg(x.s))::bigint,
           'median_seconds', round(percentile_cont(0.5) within group (order by x.s))::bigint,
           'p90_seconds', round(percentile_cont(0.9) within group (order by x.s))::bigint,
           'max_seconds', round(max(x.s))::bigint)
  into v_prep
  from (
    select extract(epoch from g.ready_at - g.accepted_at) as s
    from private.groups_net g
    where g.division_location_id = any (p_outlet_ids) and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
      and g.accepted_at is not null and g.ready_at >= g.accepted_at
  ) x;

  -- Cancellations: groups cancelled in the range, who cancelled them and why.
  with c as (
    select g.id, g.order_id, d.code as division, g.total_cents, g.cancelled_at, coalesce(nullif(btrim(g.cancel_reason), ''), 'No reason given') as reason,
           o.order_ref, o.display_number, o.channel::text as channel,
           coalesce(e.actor_kind::text, 'system') as who,
           case e.actor_kind when 'staff' then sm.display_name when 'device' then dv.name end as who_name
    from private.groups_net g
    join public.orders o on o.id = g.order_id
    join public.divisions d on d.id = g.division_id
    left join lateral (
      select ev.actor_kind, ev.actor_id, ev.device_id
      from public.order_events ev
      where ev.fulfillment_group_id = g.id and ev.to_status = 'cancelled'
      order by ev.created_at desc, ev.id
      limit 1
    ) e on true
    left join public.staff_members sm on e.actor_kind = 'staff' and sm.id = e.actor_id
    left join public.devices dv on e.actor_kind = 'device' and dv.id = e.device_id
    where g.division_location_id = any (p_outlet_ids) and g.status = 'cancelled'
      and g.cancelled_at >= v_from and g.cancelled_at < v_to
  )
  select jsonb_build_object(
           'count', (select count(distinct order_id) from c),
           'total_cents', (select coalesce(sum(total_cents), 0) from c),
           'by_who', (select coalesce(jsonb_agg(jsonb_build_object('who', w.who, 'count', w.n, 'total_cents', w.t)
                                                order by w.n desc, w.who), '[]'::jsonb)
                      from (select who, count(distinct order_id) n, sum(total_cents) t from c group by who) w),
           'by_reason', (select coalesce(jsonb_agg(jsonb_build_object('reason', w.reason, 'count', w.n, 'total_cents', w.t)
                                                   order by w.n desc, w.reason), '[]'::jsonb)
                         from (select reason, count(distinct order_id) n, sum(total_cents) t from c group by reason) w),
           'list', (select coalesce(jsonb_agg(jsonb_build_object(
                                      'group_id', l.id, 'order_ref', l.order_ref, 'display_number', l.display_number,
                                      'channel', l.channel, 'cancelled_at', l.cancelled_at, 'who', l.who,
                                      'who_name', l.who_name, 'reason', l.reason, 'total_cents', l.total_cents,
                                      'division', l.division)
                                    order by l.cancelled_at desc, l.id), '[]'::jsonb)
                    from (select * from c order by cancelled_at desc, id limit 200) l),
           'truncated', (select count(*) > 200 from c))
  into v_cancellations;

  return jsonb_build_object(
    'outlet', jsonb_build_object('id', v_outlet.id, 'division', v_outlet.division_name,
                                 'location', v_outlet.location_name, 'currency', v_outlet.currency,
                                 'timezone', v_outlet.timezone),
    'from', p_from,
    'to', p_to,
    'generated_at', now(),
    'summary', v_summary || jsonb_build_object(
                 'refund_cents', (v_refunds ->> 'completed_cents')::bigint,
                 'total_after_refunds_cents', (v_summary ->> 'total_cents')::bigint
                                              - (v_refunds ->> 'completed_cents')::bigint,
                 'cancelled_count', (v_cancellations ->> 'count')::bigint),
    'days', v_days,
    'items', v_items,
    'channels', v_channels,
    'payments', v_payments,
    'refunds', v_refunds,
    'cashiers', v_cashiers,
    'prep', v_prep,
    'cancellations', v_cancellations);
end;
$$;

revoke all on function private.sales_report_for(uuid[], date, date) from public, anon, authenticated;

-- Same signature, same grants (authenticated only, 0052).
create or replace function api.sales_report(p_division_location_id uuid, p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.sales_report_for(array[p_division_location_id], p_from, p_to);
$$;

create function api.sales_report_together(p_outlet_ids uuid[], p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.sales_report_for(p_outlet_ids, p_from, p_to);
$$;

revoke all on function api.sales_report_together(uuid[], date, date) from public, anon;
grant execute on function api.sales_report_together(uuid[], date, date) to authenticated;
