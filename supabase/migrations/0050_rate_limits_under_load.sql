-- 0050: rate limits hold under parallel requests (M3.8, ADR-077).
--
-- The load test (scripts/load-rate-limits.mjs) showed every limit let a burst through:
-- each check counted the earlier attempts, then the caller recorded its own, so N
-- requests arriving together all counted the same rows and all passed (40 of 40
-- where 5 were allowed). Each check now takes a transaction-scoped advisory lock on
-- what it counts before counting, so requests for the same key queue and each one
-- sees the attempts committed before it. The lock is released when the caller's
-- transaction ends, after its attempt is recorded.
--
-- Locks are always taken in the same order (the account key, then the address key),
-- and each transaction takes one account key, so two checks cannot wait on each other.
-- The functions change from SQL to PL/pgSQL because the count must be a statement
-- of its own, run after the lock is granted, to see rows committed while it waited.

-- ---------------------------------------------------------------------------
-- 1. Customer sign-in, sign-up and reset (0049)
-- ---------------------------------------------------------------------------

create or replace function private.customer_auth_throttled(p_kind text, p_email_hash text, p_ip_hash text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('makola.customer_auth:' || p_kind || ':' || p_email_hash, 0));
  if p_ip_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended('makola.customer_auth_ip:' || p_kind || ':' || p_ip_hash, 0));
  end if;
  return case p_kind
    when 'sign_in' then
      (select count(*) from private.customer_auth_attempts a
       where a.kind = 'sign_in' and a.email_hash = p_email_hash and a.succeeded is distinct from true
         and a.created_at > greatest(now() - interval '15 minutes',
               coalesce((select max(b.created_at) from private.customer_auth_attempts b
                         where b.kind = 'sign_in' and b.email_hash = p_email_hash and b.succeeded), '-infinity'))) >= 5
      or (p_ip_hash is not null and
          (select count(*) from private.customer_auth_attempts a
           where a.kind = 'sign_in' and a.ip_hash = p_ip_hash and a.succeeded is distinct from true
             and a.created_at > now() - interval '15 minutes') >= 20)
    else
      (select count(*) from private.customer_auth_attempts a
       where a.kind = p_kind and a.email_hash = p_email_hash and a.created_at > now() - interval '1 hour') >= 3
      or (p_ip_hash is not null and
          (select count(*) from private.customer_auth_attempts a
           where a.kind = p_kind and a.ip_hash = p_ip_hash and a.created_at > now() - interval '1 hour') >= 10)
  end;
end;
$$;

revoke all on function private.customer_auth_throttled(text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Staff sign-in and manager approvals (0010): both call login_throttled
-- ---------------------------------------------------------------------------

create or replace function private.login_throttled(p_username extensions.citext, p_ip_hash text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('makola.staff_login:' || lower(p_username::text), 0));
  if p_ip_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended('makola.staff_login_ip:' || p_ip_hash, 0));
  end if;
  return
    (select count(*) from private.login_attempts a
     where a.username = p_username
       and a.succeeded is distinct from true
       and a.created_at > greatest(
         now() - interval '15 minutes',
         coalesce((select max(b.created_at) from private.login_attempts b
                   where b.username = p_username and b.succeeded), '-infinity'))) >= 5
    or (p_ip_hash is not null and
        (select count(*) from private.login_attempts a
         where a.ip_hash = p_ip_hash
           and a.succeeded is distinct from true
           and a.created_at > now() - interval '15 minutes') >= 20);
end;
$$;

revoke all on function private.login_throttled(extensions.citext, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Device pairing (0049's version, with the lock): 30 wrong codes per 10 minutes
-- ---------------------------------------------------------------------------

create or replace function api.device_pair(p_code text, p_platform_info jsonb default '{}', p_expected_kind public.device_kind default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
  v_row private.device_pairing_codes;
  v public.devices;
  v_token text;
  v_info jsonb;
begin
  -- 0050: one pairing attempt at a time, so a burst cannot all pass the count below.
  perform pg_advisory_xact_lock(hashtextextended('makola.device_pair', 0));
  delete from private.device_pairing_failures where failed_at < now() - interval '1 hour';
  if (select count(*) from private.device_pairing_failures where failed_at > now() - interval '10 minutes') >= 30 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  if v_code !~ '^[2-9A-HJKMNP-Z]{8}$' then
    insert into private.device_pairing_failures default values;
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  select * into v_row from private.device_pairing_codes
  where code_prefix = left(v_code, 4) and expires_at > now()
  for update;
  if v_row.device_id is null then
    insert into private.device_pairing_failures default values;
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if v_row.attempts >= 5 then
    return jsonb_build_object('ok', false, 'error', 'locked');
  end if;
  if v_row.code_hash <> extensions.digest(v_code, 'sha256') then
    update private.device_pairing_codes set attempts = attempts + 1 where device_id = v_row.device_id;
    insert into private.device_pairing_failures default values;
    return jsonb_build_object('ok', false, 'error', case when v_row.attempts + 1 >= 5 then 'locked' else 'invalid' end);
  end if;

  select * into v from public.devices where id = v_row.device_id for update;
  if v.status <> 'pending_pairing' then
    delete from private.device_pairing_codes where device_id = v.id;
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if p_expected_kind is not null and v.kind <> p_expected_kind then
    return jsonb_build_object('ok', false, 'error', 'wrong_kind', 'kind', v.kind);
  end if;

  v_token := private.new_device_token();
  v_info := jsonb_strip_nulls(jsonb_build_object(
    'user_agent', left(p_platform_info ->> 'user_agent', 300),
    'screen', left(p_platform_info ->> 'screen', 40)));
  update public.devices
  set status = 'active', token_hash = extensions.digest(v_token, 'sha256'), token_rotated_at = now(),
      token_hash_previous = null, previous_valid_until = null, rotate_requested_at = null,
      signal_topic = private.random_topic(), paired_at = now(), last_seen_at = now(),
      platform_info = coalesce(v_info, '{}')
  where id = v.id
  returning * into v;
  delete from private.device_pairing_codes where device_id = v.id;

  perform set_config('makola.device_id', v.id::text, true);
  perform private.audit('device.paired', 'device', v.id, null, jsonb_build_object('status', 'active'),
                        null, v.location_id);
  return jsonb_build_object('ok', true, 'token', v_token, 'device_id', v.id, 'kind', v.kind, 'name', v.name);
end;
$$;

