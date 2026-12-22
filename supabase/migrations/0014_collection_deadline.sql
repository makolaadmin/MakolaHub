-- Collection deadline and pickup reminder (ADR-052; roadmap M2.5).
--
-- A pickup order that is ready but never collected costs the Kitchen the food.
-- Each outlet sets how long a ready order waits: `collection_deadline_minutes`,
-- counted from the later of the ready time and the chosen pickup time. Halfway
-- through, the customer gets one reminder (through the notification outbox);
-- after the deadline the group is cancelled as "Not collected".
--
-- Payment status stays separate from the order status: an unpaid order's pending
-- payment is cancelled, a paid one stays paid and staff decide on any refund. No
-- stock goes back (the food was made), and nothing is reprinted.

alter table public.division_locations
  add column collection_deadline_minutes integer not null default 60
    check (collection_deadline_minutes between 15 and 1440);

comment on column public.division_locations.collection_deadline_minutes is
  'How long a ready pickup order waits before it is cancelled as not collected (ADR-052).';

-- Customers see the deadline ("Please collect by 9:45 PM").
grant select (collection_deadline_minutes) on public.division_locations to anon, authenticated;

-- When a ready pickup group must be collected by, or null when it is not waiting.
create function private.collect_by(p_group public.fulfillment_groups)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(p_group.ready_at, coalesce(p_group.scheduled_for, p_group.ready_at))
         + make_interval(mins => dl.collection_deadline_minutes)
  from public.division_locations dl
  where dl.id = p_group.division_location_id
    and p_group.status = 'ready' and p_group.method = 'pickup' and p_group.ready_at is not null;
$$;

-- Every minute: queue reminders that are due, then cancel groups past their deadline.
create function private.expire_uncollected()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.fulfillment_groups;
  v_order public.orders;
  v_due timestamptz;
  v_count integer := 0;
begin
  -- One reminder per group, halfway to the deadline, while it is still waiting.
  insert into public.notification_outbox (kind, recipient, payload, dedupe_key, order_id, fulfillment_group_id)
  select 'pickup_reminder', o.contact_email,
         jsonb_build_object('order_id', o.id, 'group_id', g.id, 'collect_by', private.collect_by(g)),
         'pickup_reminder:' || g.id, o.id, g.id
  from public.fulfillment_groups g
  join public.orders o on o.id = g.order_id
  join public.division_locations dl on dl.id = g.division_location_id
  where g.status = 'ready' and g.method = 'pickup' and g.ready_at is not null and o.contact_email is not null
    and now() >= greatest(g.ready_at, coalesce(g.scheduled_for, g.ready_at))
                 + make_interval(mins => dl.collection_deadline_minutes) / 2
  on conflict (dedupe_key) do nothing;

  for v_group in
    select g.* from public.fulfillment_groups g
    where g.status = 'ready' and g.method = 'pickup' and now() > private.collect_by(g)
    order by g.id
    for update skip locked
  loop
    v_due := private.collect_by(v_group);
    select * into v_order from public.orders where id = v_group.order_id for update;

    update public.fulfillment_groups set
      status = 'cancelled', version = version + 1, cancelled_at = now(), cancel_reason = 'Not collected'
    where id = v_group.id;

    insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                     note)
    values (v_group.order_id, v_group.id, 'status_changed', 'ready', 'cancelled', 'system', 'Not collected');

    perform private.audit('order.not_collected', 'fulfillment_group', v_group.id,
                          jsonb_build_object('status', 'ready'),
                          jsonb_build_object('status', 'cancelled', 'collect_by', v_due),
                          v_group.division_id, v_order.location_id);

    -- Nothing more to tell the customer about this group.
    update public.notification_outbox set status = 'withdrawn'
    where fulfillment_group_id = v_group.id and status = 'queued'
      and kind in ('order_ready', 'pickup_reminder');

    -- Unpaid: the pending payment is void once nothing is left to collect. Paid stays paid.
    if not exists (select 1 from public.fulfillment_groups
                   where order_id = v_group.order_id and status not in ('cancelled', 'completed')) then
      update public.payments set status = 'cancelled', updated_at = now()
      where order_id = v_group.order_id and status = 'pending';
    end if;
    perform private.refresh_payment_status(v_group.order_id);
    perform private.refresh_order_status(v_group.order_id);
    perform private.signal_group(v_group.id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function private.collect_by(public.fulfillment_groups), private.expire_uncollected() from public;

select cron.schedule('expire_uncollected', '* * * * *', 'select private.expire_uncollected()');
