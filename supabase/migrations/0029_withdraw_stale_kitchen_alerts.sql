-- 0029: a missed-order alert is withdrawn, not sent, once the order has left `pending`
-- (ADR-061). The alert is queued by the minute and sent by the next run of notify-outbox;
-- if someone accepts the order in between, the email would be wrong.
-- Same body as 0015 otherwise; grants carry over with `create or replace`.

create or replace function api.claim_notifications(p_limit integer default 20)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  if p_limit is null or p_limit not between 1 and 100 then
    raise exception 'MAKOLA_INVALID_INPUT: limit must be 1–100' using errcode = 'P0001';
  end if;
  -- A row whose order or group is gone from the waiting state is withdrawn, not sent.
  update public.notification_outbox n set status = 'withdrawn'
  where n.status = 'queued' and n.kind in ('order_ready', 'pickup_reminder')
    and exists (select 1 from public.fulfillment_groups g
                where g.id = n.fulfillment_group_id and g.status <> 'ready');
  update public.notification_outbox n set status = 'withdrawn'
  where n.status = 'queued' and n.kind = 'kitchen_missed_order'
    and exists (select 1 from public.fulfillment_groups g
                where g.id = n.fulfillment_group_id and g.status <> 'pending');

  select array_agg(id) into v_ids from (
    select id from public.notification_outbox
    where send_after <= now()
      and ((status = 'queued' and (next_attempt_at is null or next_attempt_at <= now()))
           or (status = 'sending' and next_attempt_at <= now()))
    order by send_after
    limit p_limit
    for update skip locked
  ) due;

  if v_ids is null then
    return '[]'::jsonb;
  end if;
  update public.notification_outbox
  set status = 'sending', attempts = attempts + 1, next_attempt_at = now() + interval '10 minutes'
  where id = any (v_ids);

  return (select coalesce(jsonb_agg(private.notification_view(n) order by n.send_after), '[]'::jsonb)
          from public.notification_outbox n where n.id = any (v_ids));
end;
$$;
