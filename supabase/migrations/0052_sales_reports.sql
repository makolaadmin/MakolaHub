-- M3.4 Reports (ADR-078): one read-only report function for an outlet and a range of local days.
--
-- What counts as a sale (owner decision): a fulfilment group that was handed over (status
-- 'completed'), on the local day it was handed over. Open, held and cancelled groups are not sales.
-- Cancelled groups are reported apart, under Cancellations.
--
-- Money comes from the stored order figures only. Nothing is recomputed from the catalogue:
--   gross = subtotal, discounts = discount, net = gross - discounts, total = net + tax + fee + tip.
-- private.check_order_totals already guarantees that a group's subtotal, discount and tax equal the
-- sums of its order_items, so the item table reconciles with the summary to the cent.
--
-- Shared order money (a payment or a refund covers the whole order, and an order can hold groups
-- from several outlets) is split across the order's groups by group total with
-- private.split_cents: largest remainder, so the parts always add back to the whole.

create function private.split_cents(p_total bigint, p_weights bigint[])
returns bigint[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_n integer := coalesce(cardinality(p_weights), 0);
  v_sum numeric := 0;
  v_out bigint[];
  v_left bigint;
  v_pick integer;
begin
  if v_n = 0 then
    return '{}'::bigint[];
  end if;
  if p_total is null or p_total < 0 then
    raise exception 'MAKOLA_INVALID_INPUT: split a total of zero or more cents' using errcode = 'P0001';
  end if;
  for v_i in 1 .. v_n loop
    if p_weights[v_i] is null or p_weights[v_i] < 0 then
      raise exception 'MAKOLA_INVALID_INPUT: weights are zero or more' using errcode = 'P0001';
    end if;
    v_sum := v_sum + p_weights[v_i];
  end loop;
  v_out := array_fill(0::bigint, array[v_n]);
  if v_sum = 0 or p_total = 0 then
    return v_out;
  end if;
  for v_i in 1 .. v_n loop
    v_out[v_i] := floor(p_total::numeric * p_weights[v_i] / v_sum)::bigint;
  end loop;
  v_left := p_total - (select sum(x) from unnest(v_out) x);
  -- The cents left over go to the largest remainders; ties go to the earlier weight.
  for v_pick in
    select r.i
    from unnest(p_weights) with ordinality r(w, i)
    order by mod(p_total::numeric * r.w, v_sum) desc, r.i
    limit v_left
  loop
    v_out[v_pick] := v_out[v_pick] + 1;
  end loop;
  return v_out;
end;
$$;

revoke all on function private.split_cents(bigint, bigint[]) from public, anon, authenticated;

-- Reports read completed and cancelled groups by outlet and time, and refunds by settlement time.
create index fulfillment_groups_completed_report_idx
  on public.fulfillment_groups (division_location_id, completed_at) where status = 'completed';
create index fulfillment_groups_cancelled_report_idx
  on public.fulfillment_groups (division_location_id, cancelled_at) where status = 'cancelled';
create index refunds_settled_report_idx
  on public.refunds (settled_at) where status = 'succeeded';

create function api.sales_report(p_division_location_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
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
  if p_division_location_id is null or private.my_staff_id() is null
     or not (p_division_location_id = any ((select private.my_outlets('reports.view'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: reports need reports.view at this outlet' using errcode = 'P0001';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'MAKOLA_INVALID_INPUT: choose a start day on or before the end day' using errcode = 'P0001';
  end if;
  if p_to - p_from > 366 then
    raise exception 'MAKOLA_INVALID_INPUT: a report covers at most 367 days' using errcode = 'P0001';
  end if;

  select dl.id, dl.currency, l.timezone, l.name as location_name, d.name as division_name
  into v_outlet
  from public.division_locations dl
  join public.locations l on l.id = dl.location_id
  join public.divisions d on d.id = dl.division_id
  where dl.id = p_division_location_id;

  -- Local days: from the start of p_from to the start of the day after p_to, in the outlet's zone.
  v_from := p_from::timestamp at time zone v_outlet.timezone;
  v_to := (p_to + 1)::timestamp at time zone v_outlet.timezone;

  -- Summary.
  select jsonb_build_object(
           'orders', count(*),
           'gross_cents', coalesce(sum(g.subtotal_cents), 0),
           'discount_cents', coalesce(sum(g.discount_cents), 0),
           'net_cents', coalesce(sum(g.subtotal_cents - g.discount_cents), 0),
           'tax_cents', coalesce(sum(g.tax_cents), 0),
           'fee_cents', coalesce(sum(g.fee_cents), 0),
           'tip_cents', coalesce(sum(g.tip_cents), 0),
           'total_cents', coalesce(sum(g.total_cents), 0),
           'avg_order_cents', case when count(*) = 0 then 0
                                   else round(sum(g.subtotal_cents - g.discount_cents)::numeric / count(*))::bigint end,
           'prep_avg_seconds', round(avg(extract(epoch from g.ready_at - g.accepted_at))
                                       filter (where g.accepted_at is not null and g.ready_at >= g.accepted_at))::bigint)
  into v_summary
  from public.fulfillment_groups g
  where g.division_location_id = p_division_location_id and g.status = 'completed'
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
           count(*) as orders,
           sum(g.subtotal_cents - g.discount_cents) as net,
           sum(g.tax_cents) as tax,
           sum(g.total_cents) as total,
           round(avg(extract(epoch from g.ready_at - g.accepted_at))
                   filter (where g.accepted_at is not null and g.ready_at >= g.accepted_at))::bigint as prep
    from public.fulfillment_groups g
    where g.division_location_id = p_division_location_id and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
    group by 1
  ) s on s.day = d.day;

  -- By item: one row per product and variant, named by its latest sale.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.net_cents desc, x.name, x.variant_name), '[]'::jsonb)
  into v_items
  from (
    select i.product_id, i.variant_id,
           (array_agg(i.product_name order by i.created_at desc, i.id))[1] as name,
           (array_agg(i.variant_name order by i.created_at desc, i.id))[1] as variant_name,
           sum(i.quantity) as quantity,
           sum(i.line_subtotal_cents) as gross_cents,
           sum(i.line_discount_cents + i.order_discount_alloc_cents) as discount_cents,
           sum(i.line_subtotal_cents - i.line_discount_cents - i.order_discount_alloc_cents) as net_cents,
           sum(i.tax_cents) as tax_cents
    from public.fulfillment_groups g
    join public.order_items i on i.fulfillment_group_id = g.id
    where g.division_location_id = p_division_location_id and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
    group by i.product_id, i.variant_id
  ) x;

  -- By channel.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.net_cents desc, x.channel), '[]'::jsonb)
  into v_channels
  from (
    select o.channel::text as channel, count(*) as orders,
           sum(g.subtotal_cents - g.discount_cents) as net_cents,
           sum(g.total_cents) as total_cents
    from public.fulfillment_groups g
    join public.orders o on o.id = g.order_id
    where g.division_location_id = p_division_location_id and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
    group by o.channel
  ) x;

  -- Payments: how the completed sales were paid. Each group gets its share of what was paid on its
  -- order (by group total), and that share is split across the order's payments by amount.
  -- Whatever no payment covers is 'unpaid'.
  with grp as (
    select g.id, g.order_id, g.total_cents
    from public.fulfillment_groups g
    where g.division_location_id = p_division_location_id and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
  ),
  pays as (
    select grp.id as group_id, grp.total_cents,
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
      from public.fulfillment_groups s where s.order_id = grp.order_id
    ) sib
  ),
  shares as (
    select p.group_id, p.total_cents, p.methods, p.amounts,
           least(p.total_cents,
                 (private.split_cents(least(p.paid, p.order_total), p.totals))[array_position(p.ids, p.group_id)])
             as group_paid
    from pays p
  ),
  lines as (
    select s.group_id, m.method, m.cents
    from shares s
    cross join lateral (
      select u.method, u.cents
      from unnest(s.methods, private.split_cents(s.group_paid, coalesce(s.amounts, '{}'::bigint[])))
             as u(method, cents)
    ) m
    union all
    select s.group_id, 'unpaid', s.total_cents - s.group_paid from shares s
  )
  select coalesce(jsonb_agg(jsonb_build_object('method', x.method, 'orders', x.orders, 'amount_cents', x.cents)
                            order by x.method = 'unpaid', x.cents desc, x.method), '[]'::jsonb)
  into v_payments
  from (
    select l.method, count(distinct l.group_id) as orders, sum(l.cents) as cents
    from lines l where l.cents > 0
    group by l.method
  ) x;

  -- Refunds settled in the range, on orders with a group at this outlet; each refund is split
  -- across the order's groups by group total and this outlet keeps its share.
  with r as (
    select f.id, f.amount_cents, f.reason, f.kind::text as kind, f.settled_at, o.order_ref, o.display_number,
           sib.ids, sib.totals, sib.outlet_ids, sib.statuses
    from public.refunds f
    join public.orders o on o.id = f.order_id
    cross join lateral (
      select array_agg(s.id order by s.id) as ids, array_agg(s.total_cents order by s.id) as totals,
             array_agg(s.division_location_id order by s.id) as outlet_ids,
             array_agg(s.status::text order by s.id) as statuses
      from public.fulfillment_groups s where s.order_id = f.order_id
    ) sib
    where f.status = 'succeeded' and f.settled_at >= v_from and f.settled_at < v_to
      and p_division_location_id = any (sib.outlet_ids)
  ),
  mine as (
    select r.id, r.reason, r.kind, r.settled_at, r.order_ref, r.display_number,
           sum(part.cents)::bigint as cents,
           bool_or(part.status = 'completed') as on_completed
    from r
    cross join lateral (
      select u.cents, u.outlet_id, u.status
      from unnest(private.split_cents(r.amount_cents, r.totals), r.outlet_ids, r.statuses) as u(cents, outlet_id, status)
    ) part
    where part.outlet_id = p_division_location_id
    group by r.id, r.reason, r.kind, r.settled_at, r.order_ref, r.display_number
  )
  select jsonb_build_object(
           'completed_cents', coalesce(sum(m.cents) filter (where m.on_completed), 0),
           'other_cents', coalesce(sum(m.cents) filter (where not m.on_completed), 0),
           'count', count(*),
           'list', coalesce((select jsonb_agg(jsonb_build_object(
                                'refund_id', l.id, 'order_ref', l.order_ref, 'display_number', l.display_number,
                                'settled_at', l.settled_at, 'kind', l.kind, 'reason', l.reason,
                                'amount_cents', l.cents, 'on_completed_sale', l.on_completed)
                              order by l.settled_at desc, l.id)
                             from (select * from mine order by settled_at desc, id limit 200) l), '[]'::jsonb),
           'truncated', count(*) > 200)
  into v_refunds
  from mine m;

  -- Cashiers: till sales by the staff member who rang them up.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.net_cents desc, x.name), '[]'::jsonb)
  into v_cashiers
  from (
    select o.assisted_by_staff_id as staff_id,
           coalesce(sm.display_name, 'Unknown') as name,
           count(*) as orders,
           sum(g.subtotal_cents - g.discount_cents) as net_cents,
           sum(g.total_cents) as total_cents,
           round(sum(g.subtotal_cents - g.discount_cents)::numeric / count(*))::bigint as avg_order_cents
    from public.fulfillment_groups g
    join public.orders o on o.id = g.order_id
    left join public.staff_members sm on sm.id = o.assisted_by_staff_id
    where g.division_location_id = p_division_location_id and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
      and o.channel = 'pos'
    group by o.assisted_by_staff_id, sm.display_name
  ) x;

  -- Prep time: accepted to ready, for completed groups that have both.
  select jsonb_build_object(
           'count', count(*),
           'avg_seconds', round(avg(x.s))::bigint,
           'median_seconds', round(percentile_cont(0.5) within group (order by x.s))::bigint,
           'p90_seconds', round(percentile_cont(0.9) within group (order by x.s))::bigint,
           'max_seconds', round(max(x.s))::bigint)
  into v_prep
  from (
    select extract(epoch from g.ready_at - g.accepted_at) as s
    from public.fulfillment_groups g
    where g.division_location_id = p_division_location_id and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
      and g.accepted_at is not null and g.ready_at >= g.accepted_at
  ) x;

  -- Cancellations: groups cancelled in the range, who cancelled them and why.
  with c as (
    select g.id, g.total_cents, g.cancelled_at, coalesce(nullif(btrim(g.cancel_reason), ''), 'No reason given') as reason,
           o.order_ref, o.display_number, o.channel::text as channel,
           coalesce(e.actor_kind::text, 'system') as who,
           case e.actor_kind when 'staff' then sm.display_name when 'device' then dv.name end as who_name
    from public.fulfillment_groups g
    join public.orders o on o.id = g.order_id
    left join lateral (
      select ev.actor_kind, ev.actor_id, ev.device_id
      from public.order_events ev
      where ev.fulfillment_group_id = g.id and ev.to_status = 'cancelled'
      order by ev.created_at desc, ev.id
      limit 1
    ) e on true
    left join public.staff_members sm on e.actor_kind = 'staff' and sm.id = e.actor_id
    left join public.devices dv on e.actor_kind = 'device' and dv.id = e.device_id
    where g.division_location_id = p_division_location_id and g.status = 'cancelled'
      and g.cancelled_at >= v_from and g.cancelled_at < v_to
  )
  select jsonb_build_object(
           'count', (select count(*) from c),
           'total_cents', (select coalesce(sum(total_cents), 0) from c),
           'by_who', (select coalesce(jsonb_agg(jsonb_build_object('who', w.who, 'count', w.n, 'total_cents', w.t)
                                                order by w.n desc, w.who), '[]'::jsonb)
                      from (select who, count(*) n, sum(total_cents) t from c group by who) w),
           'by_reason', (select coalesce(jsonb_agg(jsonb_build_object('reason', w.reason, 'count', w.n, 'total_cents', w.t)
                                                   order by w.n desc, w.reason), '[]'::jsonb)
                         from (select reason, count(*) n, sum(total_cents) t from c group by reason) w),
           'list', (select coalesce(jsonb_agg(jsonb_build_object(
                                      'group_id', l.id, 'order_ref', l.order_ref, 'display_number', l.display_number,
                                      'channel', l.channel, 'cancelled_at', l.cancelled_at, 'who', l.who,
                                      'who_name', l.who_name, 'reason', l.reason, 'total_cents', l.total_cents)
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

revoke all on function api.sales_report(uuid, date, date) from public, anon;
grant execute on function api.sales_report(uuid, date, date) to authenticated;
