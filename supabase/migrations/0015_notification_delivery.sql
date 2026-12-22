-- Notification delivery (ADR-053; ARCHITECTURE §Notifications). The outbox rows
-- written inside the order transactions (order_confirmation, order_ready, and
-- pickup_reminder from 0014) are sent by the `notify-outbox` Edge Function, which
-- pg_cron calls every minute. The function claims a batch, renders and sends each
-- email over SMTP, and reports back; failures retry with backoff and are never
-- dropped silently (status `failed` after 6 attempts, with the last error).
--
-- Only `service_role` (the Edge Function) may claim or complete rows.

create extension if not exists pg_net with schema extensions;

-- Everything an email needs, from the database's own records (never from the payload alone).
create function private.notification_view(p_row public.notification_outbox)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_row.id,
    'kind', p_row.kind,
    'recipient', p_row.recipient,
    'order', jsonb_build_object(
      'order_ref', o.order_ref, 'display_number', o.display_number, 'contact_name', o.contact_name,
      'placed_at', o.placed_at, 'total_cents', o.total_cents, 'payment_status', o.payment_status),
    'location', jsonb_build_object(
      'name', l.name, 'address', l.address_line1 || ', ' || l.city || ', ' || l.region || ' ' || l.postal_code,
      'phone', l.phone_e164, 'timezone', l.timezone),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object(
                 'label', g.label, 'division', d.name, 'division_code', d.code, 'method', g.method,
                 'status', g.status, 'scheduled_for', g.scheduled_for, 'ready_at', g.ready_at,
                 'collect_by', private.collect_by(g),
                 'prep_minutes_max', dl.prep_minutes_max,
                 'collection_deadline_minutes', dl.collection_deadline_minutes,
                 'items', (select coalesce(jsonb_agg(jsonb_build_object(
                             'name', i.product_name, 'variant_name', i.variant_name, 'quantity', i.quantity,
                             'line_subtotal_cents', i.line_subtotal_cents) order by i.line_number), '[]'::jsonb)
                           from public.order_items i where i.fulfillment_group_id = g.id))
                 order by g.label), '[]'::jsonb)
               from public.fulfillment_groups g
               join public.divisions d on d.id = g.division_id
               join public.division_locations dl on dl.id = g.division_location_id
               where g.order_id = o.id
                 and (p_row.fulfillment_group_id is null or g.id = p_row.fulfillment_group_id)))
  from public.orders o
  join public.locations l on l.id = o.location_id
  where o.id = p_row.order_id;
$$;

-- Claims up to `p_limit` due rows (queued, or stuck in `sending` for 10 minutes)
-- and returns them rendered. Each claim counts as an attempt.
create function api.claim_notifications(p_limit integer default 20)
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

-- The sender's report: sent, or failed with the reason (retried with backoff: 1, 2, 4, 8, 16 minutes).
create function api.complete_notification(p_id uuid, p_error text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.notification_outbox;
begin
  select * into v_row from public.notification_outbox where id = p_id and status = 'sending' for update;
  if v_row.id is null then
    return;
  end if;
  if p_error is null then
    update public.notification_outbox set status = 'sent', sent_at = now(), last_error = null, next_attempt_at = null
    where id = p_id;
  elsif v_row.attempts >= 6 then
    update public.notification_outbox set status = 'failed', last_error = left(p_error, 500), next_attempt_at = null
    where id = p_id;
  else
    update public.notification_outbox
    set status = 'queued', last_error = left(p_error, 500),
        next_attempt_at = now() + make_interval(mins => power(2, v_row.attempts - 1)::integer)
    where id = p_id;
  end if;
end;
$$;

revoke all on function private.notification_view(public.notification_outbox) from public;
revoke all on function api.claim_notifications(integer), api.complete_notification(uuid, text) from public, anon, authenticated;
grant execute on function api.claim_notifications(integer), api.complete_notification(uuid, text) to service_role;

-- pg_cron → the Edge Function. Its URL and shared secret live in Vault
-- (`notify_outbox_url`, `notify_outbox_secret`); until both are set nothing is called.
create function private.kick_notifications()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'notify_outbox_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'notify_outbox_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  if not exists (select 1 from public.notification_outbox
                 where status in ('queued', 'sending') and send_after <= now()
                   and coalesce(next_attempt_at, now()) <= now()) then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('content-type', 'application/json', 'x-makola-cron', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
end;
$$;

revoke all on function private.kick_notifications() from public;

select cron.schedule('notify_outbox', '* * * * *', 'select private.kick_notifications()');
