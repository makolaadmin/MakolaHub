-- 0059: a staff lockout that outsiders cannot trigger, and the daily purge.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);


create function pg_temp.ip(p text) returns text language sql immutable as $$ select repeat(p, 64) $$;
-- One finished attempt, at a chosen age.
create function pg_temp.attempt(p_username text, p_ip text, p_ok boolean, p_age interval default '0')
returns void language sql as $$
  insert into private.login_attempts (username, ip_hash, kind, succeeded, created_at)
  values (p_username, p_ip, 'sign_in', p_ok, now() - p_age);
$$;
delete from private.login_attempts;

-- ---------------------------------------------------------------------------
-- 1. An address the person has used is judged on its own tries
-- ---------------------------------------------------------------------------
-- kcashier signed in at the shop (address a) two days ago.
select pg_temp.attempt('kcashier', pg_temp.ip('a'), true, '2 days');
-- A stranger (address b) guesses until locked out, and keeps trying.
select api.staff_sign_in_begin('kcashier', pg_temp.ip('b')) from generate_series(1, 8);

select is(api.staff_sign_in_begin('kcashier', pg_temp.ip('b')) -> 'allowed', 'false'::jsonb,
          'the stranger is throttled');
select is(api.staff_sign_in_begin('kcashier', pg_temp.ip('d')) -> 'allowed', 'false'::jsonb,
          'so is any other address the cashier has never used: guessing from many addresses shares one limit');
select is(api.staff_sign_in_begin('kcashier', null) -> 'allowed', 'false'::jsonb,
          'and a request with no address');
select is(api.staff_sign_in_begin('kcashier', pg_temp.ip('a')) -> 'allowed', 'true'::jsonb,
          'the shop, where the cashier has signed in before, is not locked out');
select isnt(api.staff_sign_in_begin('kcashier', pg_temp.ip('a')) ->> 'login_email', null,
          'and gets the login address');

-- The shop still has its own limit: five wrong tries (two were just made above).
select api.staff_sign_in_begin('kcashier', pg_temp.ip('a')) from generate_series(1, 3);
select is(api.staff_sign_in_begin('kcashier', pg_temp.ip('a')) -> 'allowed', 'false'::jsonb,
          'five wrong tries from the shop throttle the shop');

-- A success at the shop clears the shop's count, and only the shop's.
delete from private.login_attempts where username = 'kcashier' and ip_hash = pg_temp.ip('a') and succeeded is distinct from true;
select pg_temp.attempt('kcashier', pg_temp.ip('a'), false) from generate_series(1, 4);
select pg_temp.attempt('kcashier', pg_temp.ip('a'), true);
select is(api.staff_sign_in_begin('kcashier', pg_temp.ip('a')) -> 'allowed', 'true'::jsonb,
          'a success at the shop starts its count again');
select is(api.staff_sign_in_begin('kcashier', pg_temp.ip('b')) -> 'allowed', 'false'::jsonb,
          'a success at the shop gives the stranger no new tries');

-- Tries from the shop do not lock out other places.
delete from private.login_attempts;
select pg_temp.attempt('kcashier', pg_temp.ip('a'), true, '1 day');
select pg_temp.attempt('kcashier', pg_temp.ip('a'), false) from generate_series(1, 5);
select is(api.staff_sign_in_begin('kcashier', pg_temp.ip('a')) -> 'allowed', 'false'::jsonb,
          'the shop is throttled by its own wrong tries');
select is(api.staff_sign_in_begin('kcashier', pg_temp.ip('e')) -> 'allowed', 'true'::jsonb,
          'which do not count against a new address');

-- An address stops being known 30 days after its last success.
delete from private.login_attempts;
select pg_temp.attempt('kcashier', pg_temp.ip('a'), true, '31 days');
select pg_temp.attempt('kcashier', pg_temp.ip('b'), false) from generate_series(1, 5);
select is(api.staff_sign_in_begin('kcashier', pg_temp.ip('a')) -> 'allowed', 'false'::jsonb,
          'an address last used 31 days ago is treated like any other');

-- ---------------------------------------------------------------------------
-- 2. The daily purge
-- ---------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'private.purge_old_records()', 'EXECUTE')
          and not has_function_privilege('authenticated', 'private.purge_old_records()', 'EXECUTE'),
          'the purge is not callable through the API');
select is((select count(*)::int from cron.job where jobname = 'purge_old_records'), 1, 'the purge is scheduled');

delete from private.device_pairing_failures;
insert into private.device_pairing_failures (failed_at) values (now() - interval '2 days'), (now() - interval '1 hour');
insert into public.notification_outbox (kind, recipient, dedupe_key, status, created_at) values
  ('order_confirmation', 'old-sent@example.test', 'purge-test-1', 'sent', now() - interval '91 days'),
  ('order_confirmation', 'old-queued@example.test', 'purge-test-2', 'queued', now() - interval '91 days'),
  ('order_confirmation', 'new-sent@example.test', 'purge-test-3', 'sent', now() - interval '89 days'),
  ('order_confirmation', 'old-failed@example.test', 'purge-test-4', 'failed', now() - interval '91 days');
select private.purge_old_records();
select is((select array_agg(recipient order by recipient) from public.notification_outbox where dedupe_key like 'purge-test-%'),
          array['new-sent@example.test', 'old-queued@example.test'],
          'finished emails older than 90 days are deleted; waiting and recent ones stay');
select is((select count(*)::int from private.device_pairing_failures), 1, 'pairing failures older than a day are deleted');

select * from finish();
rollback;
