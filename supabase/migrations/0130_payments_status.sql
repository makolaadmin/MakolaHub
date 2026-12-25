-- Admin → Settings → Payments (ADR-074): how online card payment stands, for the admin only.
-- It has no key and changes nothing.
--
-- And a false alarm is gone. The payments job calls the server only when work is due
-- (private.kick_payments_sweep), so on a quiet day it has "not run" for hours and is well.
-- It has stopped when work that was due has waited more than five minutes.

create function private.payment_work_late() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
      select 1 from private.card_payment_checks c join public.payments p on p.id = c.payment_id
      where c.next_check_at <= now() - interval '5 minutes'
        and ((p.status = 'pending' and p.expires_at <= now() - interval '5 minutes')
             or (p.status = 'cancelled' and p.provider_reference is not null
                 and coalesce(p.provider_state, '') not in ('canceled', 'succeeded'))))
    or exists (
      select 1 from private.refund_attempts a join public.refunds r on r.id = a.refund_id
      where a.next_attempt_at <= now() - interval '5 minutes' and r.status in ('requested', 'sent'));
$$;
revoke all on function private.payment_work_late() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION api.payments_attention(p_division_location_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.division_locations;
  v_last timestamptz;
begin
  select * into v from public.division_locations where id = p_division_location_id;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any (private.my_outlets('orders.view')) or v.id = any (private.my_outlets('payments.view'))) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot see this outlet''s payments' using errcode = 'P0001';
  end if;
  select last_run_at into v_last from private.payments_sweep_state;
  return jsonb_build_object(
    'card_payments_enabled', v.card_payments_enabled,
    'job_stalled', private.payment_work_late(),
    'job_last_run_at', v_last,
    'items', (select coalesce(jsonb_agg(x.j order by x.at desc), '[]') from (
      select r.created_at as at, jsonb_build_object(
               'kind', 'refund', 'order_id', o.id, 'order_ref', o.order_ref, 'display_number', o.display_number,
               'group_id', (select g.id from public.fulfillment_groups g
                            where g.order_id = o.id and g.division_location_id = v.id limit 1),
               'amount_cents', r.amount_cents, 'status', r.status,
               'detail', coalesce(r.failure_message, a.last_error)) as j
      from public.refunds r
      join public.orders o on o.id = r.order_id
      left join private.refund_attempts a on a.refund_id = r.id
      where (r.status = 'failed' or (r.status in ('requested', 'sent') and coalesce(a.attempts, 0) >= 3))
        and exists (select 1 from public.fulfillment_groups g where g.order_id = o.id and g.division_location_id = v.id)
      union all
      select d.opened_at, jsonb_build_object(
               'kind', 'dispute', 'order_id', o.id, 'order_ref', o.order_ref, 'display_number', o.display_number,
               'group_id', (select g.id from public.fulfillment_groups g
                            where g.order_id = o.id and g.division_location_id = v.id limit 1),
               'amount_cents', d.amount_cents, 'status', d.status, 'detail', d.reason)
      from public.payment_disputes d
      join public.orders o on o.id = d.order_id
      where d.status not in ('won', 'lost', 'warning_closed', 'prevented')
        and exists (select 1 from public.fulfillment_groups g where g.order_id = o.id and g.division_location_id = v.id)
    ) x)
  );
end;
$function$;

create function api.payments_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_locations uuid[] := private.my_locations('platform.manage');
begin
  if cardinality(v_locations) = 0 then
    raise exception 'MAKOLA_FORBIDDEN: only the admin sees how payments are set up' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    -- Stripe's own messages; what the server asked Stripe itself has an id of the form sync:….
    'last_message_at', (select max(e.received_at) from public.payment_events e
                        where e.provider_event_id not like 'sync:%'),
    'job', case
             when (select count(distinct s.name) from vault.secrets s
                   where s.name in ('payments_sweep_url', 'payments_sweep_secret')) < 2 then 'missing'
             when private.payment_work_late() then 'stopped'
             else 'ready' end,
    'divisions', (select coalesce(jsonb_agg(jsonb_build_object('code', d.code, 'on', dl.card_payments_enabled)
                                            order by d.code), '[]'::jsonb)
                  from public.division_locations dl join public.divisions d on d.id = dl.division_id
                  where dl.location_id = any (v_locations) and dl.is_active));
end;
$$;
revoke all on function api.payments_status() from public, anon;
grant execute on function api.payments_status() to authenticated;
