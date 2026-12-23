-- Staff lockout that outsiders cannot trigger, and retention for two tables that
-- grew without limit (ADR-081).
--
-- 1. Staff sign-in throttle. Until now five wrong passwords for a username in 15
--    minutes locked that username everywhere, and every refused try extended the
--    lock. Anyone who knew a username could keep that person out of Admin and keep
--    their till locked. Now an address that this person has signed in from in the
--    last 30 days is judged on its own tries, and tries from such an address do not
--    count against anyone else. Addresses the person has never used still share one
--    strict limit, so guessing a password from many addresses is no easier.
-- 2. Finished emails and old pairing failures are deleted daily.

-- ---------------------------------------------------------------------------
-- 1. private.login_throttled (0010, 0050): staff sign-in, till unlock, manager approval
-- ---------------------------------------------------------------------------

-- Finds "has this person signed in from this address lately" without reading every
-- attempt of the username.
create index login_attempts_known_address_idx
  on private.login_attempts (username, ip_hash, created_at)
  where succeeded;

create or replace function private.login_throttled(p_username extensions.citext, p_ip_hash text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_last_here timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('makola.staff_login:' || lower(p_username::text), 0));
  if p_ip_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended('makola.staff_login_ip:' || p_ip_hash, 0));
  end if;

  -- One address, any username: 20 failed tries in 15 minutes (unchanged).
  if p_ip_hash is not null and
     (select count(*) from private.login_attempts a
      where a.ip_hash = p_ip_hash
        and a.succeeded is distinct from true
        and a.created_at > now() - interval '15 minutes') >= 20 then
    return true;
  end if;

  if p_ip_hash is not null then
    select max(a.created_at) into v_last_here
    from private.login_attempts a
    where a.username = p_username and a.ip_hash = p_ip_hash and a.succeeded
      and a.created_at > now() - interval '30 days';
  end if;

  if v_last_here is not null then
    -- A known address: its own five tries since its own last success.
    return
      (select count(*) from private.login_attempts a
       where a.username = p_username
         and a.ip_hash = p_ip_hash
         and a.succeeded is distinct from true
         and a.created_at > greatest(now() - interval '15 minutes', v_last_here)) >= 5;
  end if;

  -- Any other address: five failed tries for this username in 15 minutes, counted
  -- across all addresses the person has not signed in from. A success elsewhere does
  -- not reset this count, so a busy till gives a guesser no extra tries.
  return
    (select count(*) from private.login_attempts a
     where a.username = p_username
       and a.succeeded is distinct from true
       and a.created_at > now() - interval '15 minutes'
       and not exists (
         select 1 from private.login_attempts k
         where k.username = a.username and k.ip_hash = a.ip_hash and k.succeeded
           and k.created_at > now() - interval '30 days')) >= 5;
end;
$$;

revoke all on function private.login_throttled(extensions.citext, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Retention
-- ---------------------------------------------------------------------------
-- Emails that are finished (sent, failed for good or withdrawn) are deleted 90 days
-- after they were created: they hold the customer's address and a copy of the
-- order summary, and the order itself keeps everything the business needs. Rows
-- still waiting to be sent are never deleted here.
--
-- Pairing failures were deleted only when someone paired a device. (Staff sign-in
-- attempts already have a 30-day purge, 0010, which matches the known-address rule.)

create function private.purge_old_records()
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  delete from public.notification_outbox
  where status in ('sent', 'failed', 'withdrawn') and created_at < now() - interval '90 days';
  delete from private.device_pairing_failures where failed_at < now() - interval '1 day';
$$;

revoke all on function private.purge_old_records() from public, anon, authenticated;

select cron.schedule('purge_old_records', '17 4 * * *', $$select private.purge_old_records()$$);
