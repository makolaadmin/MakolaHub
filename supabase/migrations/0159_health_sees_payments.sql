-- MAK-041 (ADR-143): the health check sees a stalled payments job.
--
-- private.kick_payments_sweep returns without a word when its Vault secrets are missing, so the
-- cron job "succeeds" every minute and api.health reported the jobs as ok while unpaid card
-- orders never expired and refunds were never sent. api.health now also says 'late' when
-- payment work has been due for more than five minutes (private.payment_work_late, 0130: the
-- same test Admin's "Payments need attention" uses). No work due (card payment off): no change.
-- Restated from the live definition with that one condition added; the keys stay the same.

CREATE OR REPLACE FUNCTION api.health()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'database', 'ok',
    'jobs', case when exists (
        select 1 from cron.job j
        where j.schedule = '* * * * *' and j.active
          and not exists (select 1 from cron.job_run_details d
                          where d.jobid = j.jobid and d.status = 'succeeded'
                            and d.end_time > now() - interval '5 minutes'))
      or exists (select 1 from public.notification_outbox n
                 where n.status = 'queued' and n.send_after < now() - interval '15 minutes')
      -- MAK-041 (ADR-143): card payments to expire or refunds to send, waiting over five minutes.
      -- The sweep returns quietly without its Vault secrets, so its own runs look fine.
      or private.payment_work_late()
      then 'late' else 'ok' end);
$function$;
