-- Finance → Overview (ADR-117): the admin's money at a glance, each figure from the page it
-- links to. Today's and this month's takings are Transactions' own summary for those days
-- (api.finance_transactions); what waits for the bank is Payouts' (api.finance_payouts); the
-- refunds that need the admin are Refunds' (api.finance_refunds). The days and the ways of
-- paying are read with the same rules as Transactions, and pgTAP holds them to it.

create function api.finance_overview(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_loc public.locations;
  v_today date;
  v_month date;
  v_start date;
  v_where jsonb;
  v_payouts jsonb;
  v_moves jsonb;
begin
  perform private.assert_keys(p, array['location_id'], 'the overview');
  perform private.require_finance();
  v_loc := private.finance_location(private.juuid(p, 'location_id'));
  v_today := private.location_today(v_loc.id);
  v_month := date_trunc('month', v_today::timestamp)::date;
  -- The chart's fourteen days and the month, whichever reaches further back.
  v_start := least(v_month, v_today - 13);
  v_where := jsonb_build_object('location_id', v_loc.id, 'per_page', 1);
  v_payouts := api.finance_payouts(jsonb_build_object('location_id', v_loc.id, 'per_page', 1));

  -- Money that went through and went back, per local day and way, as Transactions reads it.
  with moves as (
    select (pm.succeeded_at at time zone v_loc.timezone)::date as day, pm.method::text as method,
           pm.amount_cents as taken, 0::bigint as back, 1 as payments
    from public.payments pm
    join public.orders o on o.id = pm.order_id
    where o.location_id = v_loc.id and pm.status = 'succeeded' and pm.method <> 'pay_at_pickup'
      and pm.succeeded_at >= v_start::timestamp at time zone v_loc.timezone
    union all
    select (r.settled_at at time zone v_loc.timezone)::date, coalesce(r.method, pm.method)::text, 0, r.amount_cents, 0
    from public.refunds r
    join public.payments pm on pm.id = r.payment_id
    join public.orders o on o.id = r.order_id
    where o.location_id = v_loc.id and r.status = 'succeeded'
      and r.settled_at >= v_start::timestamp at time zone v_loc.timezone
  )
  select jsonb_build_object(
    'days', (select coalesce(jsonb_agg(jsonb_build_object(
                      'date', d.day, 'net_cents', coalesce(x.net, 0), 'payments', coalesce(x.payments, 0))
                    order by d.day), '[]'::jsonb)
             from (select (v_today - g)::date as day from generate_series(0, 13) g) d
             left join (select m.day, sum(m.taken - m.back) as net, sum(m.payments) as payments
                        from moves m group by m.day) x on x.day = d.day),
    'methods', (select coalesce(jsonb_agg(jsonb_build_object(
                         'method', x.method, 'taken_cents', x.taken, 'back_cents', x.back,
                         'net_cents', x.taken - x.back)
                       order by array_position(array['cash', 'card_present', 'check', 'direct_pay', 'ebt_snap',
                                                     'card_online', 'other'], x.method)), '[]'::jsonb)
                from (select m.method, sum(m.taken) as taken, sum(m.back) as back
                      from moves m where m.day >= v_month and m.day <= v_today group by m.method) x))
  into v_moves
  from (select 1) one;

  return jsonb_build_object(
    'location', jsonb_build_object('id', v_loc.id, 'name', v_loc.name, 'today', v_today),
    'month', v_month,
    'today_summary', api.finance_transactions(v_where || jsonb_build_object('from', v_today, 'to', v_today)) -> 'summary',
    'month_summary', api.finance_transactions(v_where || jsonb_build_object('from', v_month, 'to', v_today)) -> 'summary',
    'days', v_moves -> 'days',
    'methods', v_moves -> 'methods',
    'waiting', v_payouts -> 'methods',
    'refunds', api.finance_refunds(jsonb_build_object('location_id', v_loc.id, 'per_page', 1)) -> 'overview',
    -- The latest live deposits, each with what the till took on its days now.
    'deposits', (select coalesce(jsonb_agg(x.row order by x.deposited_on desc, x.created_at desc), '[]'::jsonb)
                 from (select d.deposited_on, d.created_at, jsonb_build_object(
                         'id', d.id, 'method', d.method, 'covers_from', d.covers_from, 'covers_to', d.covers_to,
                         'deposited_on', d.deposited_on, 'amount_cents', d.amount_cents,
                         'expected_cents', private.takings(v_loc.id, d.method, d.covers_from, d.covers_to)) as row
                       from public.bank_deposits d
                       where d.location_id = v_loc.id and d.voided_at is null
                       order by d.deposited_on desc, d.created_at desc
                       limit 5) x));
end;
$$;
revoke all on function api.finance_overview(jsonb) from public, anon;
grant execute on function api.finance_overview(jsonb) to authenticated;
