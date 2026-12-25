-- The Dashboard's and the bell's order figures, counted in the database (ADR-132). They were
-- counted from api.division_orders, which returns at most 200 parts: with more open than that,
-- "New orders to accept" and "Orders past their time" came out too low, and a busy day's
-- "Orders today" too. This counts the same parts with the same rules and no limit:
--   * the outlets the caller may see orders at (orders.view), and an order paid online only once
--     its payment is confirmed (ADR-074), as division_orders;
--   * today, online, counter: orders placed since `since`, a mixed order once, cancelled parts
--     left out; online by channel, everything else at the counter;
--   * fresh: parts waiting to be accepted; in_progress: accepted or being prepared;
--   * ready: ready or out for delivery; unknown: those nobody marked collected (ADR-103);
--   * late: not ready yet and past their time: the pickup time, or for "as soon as possible"
--     from when the kitchen took it (accepted, else placed) plus its prep estimate.
create function api.division_order_counts(p jsonb default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_outlets uuid[] := private.my_outlets('orders.view');
  v_since timestamptz;
  v_result jsonb;
begin
  perform private.assert_keys(coalesce(p, '{}'), array['since'], 'filters');
  v_since := coalesce(private.jtimestamp(p, 'since'), now() - interval '24 hours');

  with parts as (
    select o.id as order_id, o.channel, o.placed_at, g.status, g.unknown_at,
           coalesce(g.scheduled_for,
                    coalesce(g.accepted_at, o.placed_at) + make_interval(mins => coalesce(g.prep_estimate_minutes, 0)))
             as due_at
    from public.fulfillment_groups g
    join public.orders o on o.id = g.order_id
    where g.division_location_id = any (v_outlets)
      and (o.placed_at >= v_since or g.status not in ('completed', 'cancelled'))
      and (not o.pay_online or o.paid_online_at is not null)
  ), placed as (
    select distinct order_id, channel from parts where placed_at >= v_since and status <> 'cancelled'
  )
  select jsonb_build_object(
    'today', (select count(*) from placed),
    'online', (select count(*) from placed where channel = 'online'),
    'counter', (select count(*) from placed where channel <> 'online'),
    'fresh', count(*) filter (where status = 'pending'),
    'in_progress', count(*) filter (where status in ('accepted', 'preparing')),
    'ready', count(*) filter (where status in ('ready', 'out_for_delivery')),
    'unknown', count(*) filter (where status in ('ready', 'out_for_delivery') and unknown_at is not null),
    'late', count(*) filter (where status in ('pending', 'accepted', 'preparing') and due_at < now())
  ) into v_result
  from parts;
  return v_result;
end;
$$;

comment on function api.division_order_counts(jsonb) is
  'Order figures for the Dashboard and the bell, as division_orders counts them but with no row limit (ADR-132).';

revoke all on function api.division_order_counts(jsonb) from public, anon;
grant execute on function api.division_order_counts(jsonb) to authenticated;
