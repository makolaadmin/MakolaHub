-- MAK-041 (0159, ADR-143): api.health says the jobs are late when card-payment work has waited
-- more than five minutes, as it does when the sweep has no Vault secrets and returns quietly.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

-- No payment work, inside this transaction only. (The every-minute jobs and the email queue also
-- feed api.health; they are not ours to stop here, so the test reads the payment condition
-- itself and checks that api.health uses it.)
delete from private.refund_attempts;
-- Old queued emails would make api.health late on their own (no email function runs locally).
delete from public.notification_outbox where status = 'queued';
delete from private.card_payment_checks;
-- No sweep secrets, as on a project restored without them.
delete from vault.secrets where name in ('payments_sweep_url', 'payments_sweep_secret');

select ok(not private.payment_work_late(), 'nothing due: no payment work is late');

-- An order paid by card, and a refund Stripe should have been sent.
set local session_replication_role = replica;
insert into public.orders (id, order_ref, location_id, business_date, daily_number, display_number, public_token_hash,
                           channel, origin_app, status, payment_status, subtotal_cents, total_cents, placed_at)
values (pg_temp.id('8201'), 'TR-820000-1', pg_temp.id('1'), current_date, 8201, '8201',
        extensions.gen_random_bytes(32), 'online', 'kitchen', 'placed', 'paid', 1000, 1000, now());
insert into public.payments (id, order_id, method, status, amount_cents, provider, provider_reference, expires_at,
                             succeeded_at)
values (pg_temp.id('8202'), pg_temp.id('8201'), 'card_online', 'succeeded', 1000, 'stripe', 'pi_t82', now(), now());
insert into public.refunds (id, payment_id, order_id, kind, status, amount_cents, reason)
values (pg_temp.id('8203'), pg_temp.id('8202'), pg_temp.id('8201'), 'late_payment', 'requested', 1000, 'test');
set local session_replication_role = origin;

insert into private.refund_attempts (refund_id, next_attempt_at) values (pg_temp.id('8203'), now() - interval '2 minutes');
select ok(not private.payment_work_late(), 'a refund due for two minutes is not late yet');

update private.refund_attempts set next_attempt_at = now() - interval '10 minutes' where refund_id = pg_temp.id('8203');
select ok(private.payment_work_late(), 'a refund due for ten minutes is late');
select is(api.health() ->> 'jobs', 'late', 'the health check says the jobs are late');
select ok(pg_get_functiondef('api.health()'::regprocedure) like '%private.payment_work_late()%',
          'api.health includes late payment work');
select is((select array_agg(k order by k) from jsonb_object_keys(api.health()) k), array['database', 'jobs'],
          'the health check still says only database and jobs');

select * from finish();
rollback;
