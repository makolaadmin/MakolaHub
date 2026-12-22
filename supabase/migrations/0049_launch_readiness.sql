-- 0049: security and launch readiness (milestone M3.8, ADR-077).
--   1. A throttle for customer sign-in, sign-up and password reset, keyed on a hash of
--      the email and of the visitor's address (R-38): Supabase Auth sees only the app
--      server's address, so its own per-IP limits cannot tell visitors apart.
--   2. api.health(): the database answers, and the every-minute jobs are running, for
--      the external uptime monitor (Q-38).
--   3. Staff correct a customer's contact details (M3.2 leftover).
--   4. Auto-accept moves to Admin → Ordering (M3.1 leftover); Kitchen display settings
--      no longer have to send it.
--   5. "Only registered tills can sell" gets a switch in Admin (R-46).
--   6. A pairing code of the wrong kind is refused before anything changes (R-50).

-- ---------------------------------------------------------------------------
-- 1. Customer auth throttle (R-38, SECURITY §7)
-- ---------------------------------------------------------------------------

-- Hashes only: the email and the address are never stored. Local to each deployment.
create table private.customer_auth_attempts (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('sign_in', 'sign_up', 'reset')),
  email_hash text not null check (email_hash ~ '^[0-9a-f]{64}$'),
  ip_hash text check (ip_hash ~ '^[0-9a-f]{64}$'),
  succeeded boolean,
  created_at timestamptz not null default now()
);
create index customer_auth_attempts_email_idx on private.customer_auth_attempts (email_hash, kind, created_at);
create index customer_auth_attempts_ip_idx on private.customer_auth_attempts (ip_hash, kind, created_at);
revoke all on private.customer_auth_attempts from public, anon, authenticated;

-- Limits (ADR-077):
--   sign_in: 5 failures for one email in 15 minutes (counted since its last success),
--            or 20 failures from one address in 15 minutes;
--   sign_up: 3 for one email or 10 from one address in an hour;
--   reset:   3 for one email or 10 from one address in an hour.
create function private.customer_auth_throttled(p_kind text, p_email_hash text, p_ip_hash text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case p_kind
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
$$;

-- Called by the app server with the secret key (packages/database/src/admin.ts) before it
-- asks Supabase Auth. Every call is recorded, allowed or not.
create function api.customer_auth_begin(p_kind text, p_email_hash text, p_ip_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ip text := case when p_ip_hash ~ '^[0-9a-f]{64}$' then p_ip_hash end;
  v_allowed boolean;
  v_attempt bigint;
begin
  if p_kind is null or p_kind not in ('sign_in', 'sign_up', 'reset') then
    raise exception 'MAKOLA_INVALID_INPUT: kind is sign_in, sign_up or reset' using errcode = 'P0001';
  end if;
  if p_email_hash is null or p_email_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'MAKOLA_INVALID_INPUT: email_hash is a SHA-256 hex digest' using errcode = 'P0001';
  end if;
  v_allowed := not private.customer_auth_throttled(p_kind, p_email_hash, v_ip);
  insert into private.customer_auth_attempts (kind, email_hash, ip_hash)
  values (p_kind, p_email_hash, v_ip)
  returning id into v_attempt;
  return jsonb_build_object('attempt_id', v_attempt, 'allowed', v_allowed);
end;
$$;

-- Records a sign-in's outcome (a success clears that email's failures).
create function api.customer_auth_finish(p_attempt_id bigint, p_succeeded boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.customer_auth_attempts set succeeded = p_succeeded
  where id = p_attempt_id and succeeded is null and kind = 'sign_in';
$$;

revoke all on function private.customer_auth_throttled(text, text, text) from public, anon, authenticated;
revoke all on function api.customer_auth_begin(text, text, text) from public, anon, authenticated;
revoke all on function api.customer_auth_finish(bigint, boolean) from public, anon, authenticated;
grant execute on function api.customer_auth_begin(text, text, text) to service_role;
grant execute on function api.customer_auth_finish(bigint, boolean) to service_role;

select cron.schedule('purge_customer_auth_attempts', '31 3 * * *',
  $$delete from private.customer_auth_attempts where created_at < now() - interval '1 day'$$);

-- ---------------------------------------------------------------------------
-- 2. Health for the uptime monitor (Q-38, ADR-077)
-- ---------------------------------------------------------------------------

-- Anyone may call it (the monitor has no account). It says only "ok" or "late": no job
-- names, counts or times. Late: an every-minute job has not succeeded for 5 minutes, or
-- an email has waited more than 15 minutes past its send time.
create function api.health()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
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
      then 'late' else 'ok' end);
$$;

revoke all on function api.health() from public;
grant execute on function api.health() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Staff correct a customer's contact details (M3.2 leftover, ADR-077)
-- ---------------------------------------------------------------------------

-- customers.manage (MFA), like blocking. Name and phone for any customer; the email only
-- for guests and till customers: an account's email is its sign-in address, which only
-- its owner changes. The audit names the fields that changed, never their values.
create function api.update_customer_contact(p_customer_id uuid, p_full_name text, p_phone text, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.customers;
  v_name text := nullif(btrim(coalesce(p_full_name, '')), '');
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_changed text[] := array[]::text[];
begin
  perform private.require_customer_manager();
  if v_name is null or char_length(v_name) > 120 then
    raise exception 'MAKOLA_INVALID_INPUT: give a name of up to 120 characters' using errcode = 'P0001';
  end if;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{6,14}$' then
    raise exception 'MAKOLA_INVALID_INPUT: the phone number is not valid' using errcode = 'P0001';
  end if;
  if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'MAKOLA_INVALID_INPUT: the email address is not valid' using errcode = 'P0001';
  end if;
  v := private.customer_for_update(p_customer_id);
  if v.auth_user_id is not null and v_email is distinct from v.email_normalized then
    raise exception 'MAKOLA_INVALID_INPUT: an account''s email is its sign-in address; the customer changes it'
      using errcode = 'P0001';
  end if;
  if v_name is distinct from v.full_name then v_changed := array_append(v_changed, 'name'); end if;
  if v_phone is distinct from v.phone_e164 then v_changed := array_append(v_changed, 'phone'); end if;
  if v_email is distinct from v.email_normalized then v_changed := array_append(v_changed, 'email'); end if;
  if cardinality(v_changed) = 0 then
    return;
  end if;
  update public.customers
  set full_name = v_name, phone_e164 = v_phone,
      email = case when v.auth_user_id is null then v_email::extensions.citext else email end
  where id = v.id;
  perform private.audit('customer.contact_updated', 'customer', v.id, null,
                        jsonb_build_object('fields', to_jsonb(v_changed)));
end;
$$;

revoke all on function api.update_customer_contact(uuid, text, text, text) from public, anon;
grant execute on function api.update_customer_contact(uuid, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Auto-accept on Admin → Ordering (M3.1 leftover)
-- ---------------------------------------------------------------------------

create function api.save_auto_accept(p_division_location_id uuid, p_online boolean, p_pos boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations;
begin
  select * into v from public.division_locations where id = p_division_location_id for update;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any ((select private.my_outlets('settings.edit'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: changing auto-accept needs settings.edit at this outlet' using errcode = 'P0001';
  end if;
  if p_online is null or p_pos is null then
    raise exception 'MAKOLA_INVALID_INPUT: choose whether new orders are accepted automatically' using errcode = 'P0001';
  end if;
  if v.auto_accept_online = p_online and v.auto_accept_pos = p_pos then
    return;
  end if;
  update public.division_locations set auto_accept_online = p_online, auto_accept_pos = p_pos where id = v.id;
  perform private.audit('outlet.auto_accept_saved', 'division_location', v.id,
    jsonb_build_object('auto_accept_online', v.auto_accept_online, 'auto_accept_pos', v.auto_accept_pos),
    jsonb_build_object('auto_accept_online', p_online, 'auto_accept_pos', p_pos),
    v.division_id, v.location_id);
end;
$$;

revoke all on function api.save_auto_accept(uuid, boolean, boolean) from public, anon;
grant execute on function api.save_auto_accept(uuid, boolean, boolean) to authenticated;

-- Kitchen display settings (0032) restated: auto-accept may now be null, which keeps the
-- saved values (Admin → Kitchen displays no longer shows it). Otherwise unchanged.
create or replace function api.save_kitchen_settings(
  p_division_location_id uuid,
  p_auto_accept_online boolean,
  p_auto_accept_pos boolean,
  p_warning_minutes integer,
  p_late_minutes integer,
  p_scheduled_lead_minutes integer,
  p_alert_minutes integer,
  p_alert_recipients uuid[],
  p_sound_on_new boolean,
  p_show_upcoming boolean,
  p_ready_visible_minutes integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations;
  v_recipients uuid[] := array(select distinct unnest(coalesce(p_alert_recipients, '{}')));
  v_before jsonb;
  v_online boolean;
  v_pos boolean;
begin
  select * into v from public.division_locations where id = p_division_location_id for update;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any ((select private.my_outlets('settings.edit'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: editing Kitchen settings needs settings.edit at this outlet' using errcode = 'P0001';
  end if;
  v_online := coalesce(p_auto_accept_online, v.auto_accept_online);
  v_pos := coalesce(p_auto_accept_pos, v.auto_accept_pos);
  if p_warning_minutes is null or p_warning_minutes not between 1 and 240 then
    raise exception 'MAKOLA_INVALID_INPUT: the warning comes after 1 to 240 minutes' using errcode = 'P0001';
  end if;
  if p_late_minutes is null or p_late_minutes not between 1 and 480 or p_late_minutes <= p_warning_minutes then
    raise exception 'MAKOLA_INVALID_INPUT: late must come after the warning, within 480 minutes' using errcode = 'P0001';
  end if;
  if p_scheduled_lead_minutes is null or p_scheduled_lead_minutes not between 15 and 1440 then
    raise exception 'MAKOLA_INVALID_INPUT: show scheduled orders 15 to 1440 minutes before they start' using errcode = 'P0001';
  end if;
  if p_alert_minutes is not null and p_alert_minutes not between 1 and 120 then
    raise exception 'MAKOLA_INVALID_INPUT: the alert comes after 1 to 120 minutes' using errcode = 'P0001';
  end if;
  if p_alert_minutes is not null and cardinality(v_recipients) = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: choose who gets the alert' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(v_recipients) r(id)
             where not exists (select 1 from private.kitchen_alert_candidates(v.id) c
                               where c.staff_member_id = r.id and c.contact_email is not null)) then
    raise exception 'MAKOLA_INVALID_INPUT: alerts go only to active staff of this Kitchen with an email address'
      using errcode = 'P0001';
  end if;
  if p_sound_on_new is null or p_show_upcoming is null then
    raise exception 'MAKOLA_INVALID_INPUT: choose the chime and whether scheduled orders show' using errcode = 'P0001';
  end if;
  if p_ready_visible_minutes is null or p_ready_visible_minutes not between 1 and 120 then
    raise exception 'MAKOLA_INVALID_INPUT: keep ready orders on screen for 1 to 120 minutes' using errcode = 'P0001';
  end if;

  v_before := jsonb_build_object(
    'auto_accept_online', v.auto_accept_online, 'auto_accept_pos', v.auto_accept_pos,
    'warning_minutes', v.kds_warning_minutes, 'late_minutes', v.kds_late_minutes,
    'scheduled_lead_minutes', v.kds_scheduled_lead_minutes, 'alert_minutes', v.kds_alert_minutes,
    'alert_recipients', (select coalesce(jsonb_agg(r.staff_member_id order by r.staff_member_id), '[]'::jsonb)
                         from public.kitchen_alert_recipients r where r.division_location_id = v.id),
    'sound_on_new', v.kds_sound_on_new, 'show_upcoming', v.kds_show_upcoming,
    'ready_visible_minutes', v.kds_ready_visible_minutes);

  update public.division_locations
  set auto_accept_online = v_online, auto_accept_pos = v_pos,
      kds_warning_minutes = p_warning_minutes, kds_late_minutes = p_late_minutes,
      kds_scheduled_lead_minutes = p_scheduled_lead_minutes, kds_alert_minutes = p_alert_minutes,
      kds_sound_on_new = p_sound_on_new, kds_show_upcoming = p_show_upcoming,
      kds_ready_visible_minutes = p_ready_visible_minutes
  where id = v.id;
  delete from public.kitchen_alert_recipients
  where division_location_id = v.id and staff_member_id <> all (v_recipients);
  insert into public.kitchen_alert_recipients (division_location_id, staff_member_id)
  select v.id, r.id from unnest(v_recipients) r(id)
  on conflict do nothing;

  perform private.signal_outlet_screens(v.id);
  perform private.audit('outlet.kitchen_settings_saved', 'division_location', v.id, v_before,
    jsonb_build_object('auto_accept_online', v_online, 'auto_accept_pos', v_pos,
                       'warning_minutes', p_warning_minutes, 'late_minutes', p_late_minutes,
                       'scheduled_lead_minutes', p_scheduled_lead_minutes, 'alert_minutes', p_alert_minutes,
                       'alert_recipients', to_jsonb(v_recipients),
                       'sound_on_new', p_sound_on_new, 'show_upcoming', p_show_upcoming,
                       'ready_visible_minutes', p_ready_visible_minutes),
    v.division_id, v.location_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. "Only registered tills can sell" in Admin (R-46)
-- ---------------------------------------------------------------------------

-- A location setting: settings.edit at every active outlet of the location (as for its
-- business details, ADR-075), so the admin or a manager of every division there.
create function api.save_till_registration(p_location_id uuid, p_required boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.locations;
begin
  if not private.can_edit_location(p_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: this setting needs settings.edit at every outlet of the location'
      using errcode = 'P0001';
  end if;
  if p_required is null then
    raise exception 'MAKOLA_INVALID_INPUT: choose whether tills must be registered' using errcode = 'P0001';
  end if;
  select * into v from public.locations where id = p_location_id for update;
  if v.require_registered_pos_terminal = p_required then
    return;
  end if;
  update public.locations set require_registered_pos_terminal = p_required where id = v.id;
  perform private.audit('location.till_registration_saved', 'location', v.id,
    jsonb_build_object('require_registered_pos_terminal', v.require_registered_pos_terminal),
    jsonb_build_object('require_registered_pos_terminal', p_required), null, v.id);
end;
$$;

revoke all on function api.save_till_registration(uuid, boolean) from public, anon;
grant execute on function api.save_till_registration(uuid, boolean) to authenticated;

-- api.outlet_settings (0044) restated with auto-accept and the location's till switch.
create or replace function api.outlet_settings(p_division_location_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.division_locations;
  v_location public.locations;
  v_tz text;
  v_today date;
begin
  select * into v from public.division_locations where id = p_division_location_id;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any ((select private.my_outlets('settings.view'))::uuid[])
             or v.id = any ((select private.my_outlets('orders.view'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: viewing outlet settings needs settings.view or orders.view at this outlet'
      using errcode = 'P0001';
  end if;
  select * into v_location from public.locations l where l.id = v.location_id;
  v_tz := v_location.timezone;
  v_today := (now() at time zone v_tz)::date;

  return jsonb_build_object(
    'division_location_id', v.id,
    'timezone', v_tz,
    'today', v_today,
    'can_edit', v.id = any ((select private.my_outlets('settings.edit'))::uuid[]),
    'can_pause', v.id = any ((select private.my_outlets('settings.edit'))::uuid[])
                 or v.id = any ((select private.my_outlets('orders.pause_online'))::uuid[]),
    'online_ordering_enabled', v.online_ordering_enabled,
    'pos_enabled', v.pos_enabled,
    'allow_guest_checkout', v.allow_guest_checkout,
    'prep_minutes_min', v.prep_minutes_min,
    'prep_minutes_max', v.prep_minutes_max,
    'last_order_cutoff_minutes', v.last_order_cutoff_minutes,
    'customer_cancel_window_minutes', v.customer_cancel_window_minutes,
    'collection_deadline_minutes', v.collection_deadline_minutes,
    'require_payment_before_handover', v.require_payment_before_handover,
    'allowed_pos_methods', to_jsonb(v.allowed_pos_methods),
    'auto_accept_online', v.auto_accept_online,  -- 0049
    'auto_accept_pos', v.auto_accept_pos,
    'location_id', v_location.id,
    'require_registered_pos_terminal', v_location.require_registered_pos_terminal,
    'can_edit_location', private.can_edit_location(v_location.id),
    'delivery_enabled', v.delivery_enabled,
    'card_payments_enabled', v.card_payments_enabled,  -- ADR-074
    'card_payment_minutes', v.card_payment_minutes,
    'delivery', jsonb_build_object(
      'origin_latitude', v.delivery_origin_latitude,
      'origin_longitude', v.delivery_origin_longitude,
      'minimum_cents', v.delivery_minimum_cents,
      'free_from_cents', v.free_delivery_threshold_cents,
      'tiers', (select coalesce(jsonb_agg(jsonb_build_object('up_to_miles', t.up_to_miles, 'fee_cents', t.fee_cents)
                                          order by t.up_to_miles), '[]'::jsonb)
                from public.delivery_fee_tiers t where t.division_location_id = v.id)),
    'paused', coalesce(v.ordering_paused_until > now(), false),
    'paused_until', case when v.ordering_paused_until > now() and v.ordering_paused_until <> 'infinity'
                         then v.ordering_paused_until end,
    'open_now', private.outlet_is_open(v.id, now()),
    'taking_orders_now', private.outlet_is_open(v.id, now())
                         and private.outlet_is_open(v.id, now() + make_interval(mins => v.last_order_cutoff_minutes)),
    'hours', (select coalesce(jsonb_agg(jsonb_build_object(
                'weekday', h.weekday, 'opens_at', private.hhmm(h.opens_at), 'closes_at', private.hhmm(h.closes_at))
                order by h.weekday, h.opens_at), '[]'::jsonb)
              from public.division_location_hours h where h.division_location_id = v.id),
    'special_days', (select coalesce(jsonb_agg(jsonb_build_object(
                       'date', d.date, 'is_closed', d.is_closed, 'note', d.note,
                       'hours', d.hours) order by d.date), '[]'::jsonb)
                     from (select s.date, bool_or(s.is_closed) as is_closed, max(s.note) as note,
                                  coalesce(jsonb_agg(jsonb_build_object(
                                    'opens_at', private.hhmm(s.opens_at), 'closes_at', private.hhmm(s.closes_at))
                                    order by s.opens_at) filter (where not s.is_closed), '[]'::jsonb) as hours
                           from public.division_location_special_hours s
                           where s.division_location_id = v.id and s.date >= v_today
                           group by s.date) d)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Pairing refuses a code of the wrong kind before anything changes (R-50)
-- ---------------------------------------------------------------------------

-- 0016's version, with p_expected_kind: the KDS page pairs only Kitchen displays and the
-- till page only POS terminals. A correct code of the other kind is refused untouched
-- (it stays usable on the right page, and its device stays pending); before, it was
-- consumed and its device left active with a token nobody held.
drop function api.device_pair(text, jsonb);

create function api.device_pair(p_code text, p_platform_info jsonb default '{}', p_expected_kind public.device_kind default null)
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

revoke all on function api.device_pair(text, jsonb, public.device_kind) from public;
grant execute on function api.device_pair(text, jsonb, public.device_kind) to anon, authenticated, service_role;
