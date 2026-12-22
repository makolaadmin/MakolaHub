-- Outlet settings in Admin (roadmap M3.1; FR-M-13, FR-S-06; ADR-033; ADR-066).
--
-- The columns exist since 0002 (and 0014); this adds the staff API that reads and
-- changes them, so the Kitchen manager sets them in Admin instead of SQL:
--   api.outlet_settings            read: settings.view or orders.view at the outlet
--   api.save_outlet_ordering       channels, guest checkout, prep estimate, cutoff,
--                                  cancel window, collection deadline, payment before
--                                  handover, the till's fulfillment methods
--   api.save_outlet_hours          the weekly hours, replaced as a whole
--   api.save_special_day           one date: closed, or its own hours
--   api.delete_special_day
--   api.pause_online_ordering      for N minutes, or until reopened ('infinity')
--   api.resume_online_ordering
-- Every change needs settings.edit at the outlet (MFA) and is audited. Delivery
-- stays off and is not offered here until Q-03 is answered (pickup only at K1).
-- Auto-accept stays in Kitchen settings (api.save_kitchen_settings, ADR-063).

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create function private.require_outlet_settings_editor(p_division_location_id uuid)
returns public.division_locations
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
    raise exception 'MAKOLA_FORBIDDEN: changing outlet settings needs settings.edit at this outlet' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- "HH:MM" to a time; a close of 00:00 means midnight (24:00).
create function private.clock_time(p text, p_closing boolean)
returns time
language plpgsql
stable
set search_path = ''
as $$
declare
  v time;
begin
  if p is null or p !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'MAKOLA_INVALID_INPUT: give times as HH:MM' using errcode = 'P0001';
  end if;
  v := p::time;
  if p_closing and v = '00:00' then
    return '24:00'::time;
  end if;
  return v;
end;
$$;

-- Time ranges from [{"opens_at":"HH:MM","closes_at":"HH:MM"}, ...]: in order, no overlaps,
-- at most three a day. Hours past midnight go on the next day.
create function private.hour_ranges(p jsonb)
returns table (opens_at time, closes_at time)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_item jsonb;
  v_prev time;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 3 then
    raise exception 'MAKOLA_INVALID_INPUT: give up to three opening times a day' using errcode = 'P0001';
  end if;
  for v_item in
    select e from jsonb_array_elements(p) e order by e ->> 'opens_at'
  loop
    perform private.assert_keys(v_item, array['opens_at', 'closes_at'], 'opening time');
    opens_at := private.clock_time(v_item ->> 'opens_at', false);
    closes_at := private.clock_time(v_item ->> 'closes_at', true);
    if opens_at >= closes_at then
      raise exception 'MAKOLA_INVALID_INPUT: closing must come after opening; put hours past midnight on the next day'
        using errcode = 'P0001';
    end if;
    if v_prev is not null and opens_at < v_prev then
      raise exception 'MAKOLA_INVALID_INPUT: opening times on one day cannot overlap' using errcode = 'P0001';
    end if;
    v_prev := closes_at;
    return next;
  end loop;
end;
$$;

create function private.hhmm(p time)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p = '24:00'::time then '24:00' else to_char(p, 'HH24:MI') end;
$$;

-- ---------------------------------------------------------------------------
-- Read
-- ---------------------------------------------------------------------------
create function api.outlet_settings(p_division_location_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.division_locations;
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
  select l.timezone into v_tz from public.locations l where l.id = v.location_id;
  v_today := (now() at time zone v_tz)::date;

  return jsonb_build_object(
    'division_location_id', v.id,
    'timezone', v_tz,
    'today', v_today,
    'can_edit', v.id = any ((select private.my_outlets('settings.edit'))::uuid[]),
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
    'delivery_enabled', v.delivery_enabled,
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
-- Ordering
-- ---------------------------------------------------------------------------
create function api.save_outlet_ordering(p_division_location_id uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations := private.require_outlet_settings_editor(p_division_location_id);
  v_keys text[] := array['online_ordering_enabled', 'pos_enabled', 'allow_guest_checkout', 'prep_minutes_min',
                         'prep_minutes_max', 'last_order_cutoff_minutes', 'customer_cancel_window_minutes',
                         'collection_deadline_minutes', 'require_payment_before_handover', 'allowed_pos_methods'];
  v_key text;
  v_methods public.fulfillment_method[];
  v_before jsonb;
  v_after jsonb;
begin
  perform private.assert_keys(p, v_keys, 'outlet settings');
  foreach v_key in array v_keys loop
    if not p ? v_key or p -> v_key = 'null'::jsonb then
      raise exception 'MAKOLA_INVALID_INPUT: % is missing', replace(v_key, '_', ' ') using errcode = 'P0001';
    end if;
  end loop;
  foreach v_key in array array['online_ordering_enabled', 'pos_enabled', 'allow_guest_checkout',
                               'require_payment_before_handover'] loop
    if jsonb_typeof(p -> v_key) <> 'boolean' then
      raise exception 'MAKOLA_INVALID_INPUT: % must be on or off', replace(v_key, '_', ' ') using errcode = 'P0001';
    end if;
  end loop;
  foreach v_key in array array['prep_minutes_min', 'prep_minutes_max', 'last_order_cutoff_minutes',
                               'customer_cancel_window_minutes', 'collection_deadline_minutes'] loop
    if jsonb_typeof(p -> v_key) <> 'number' or (p ->> v_key) !~ '^[0-9]+$' then
      raise exception 'MAKOLA_INVALID_INPUT: % must be a whole number of minutes', replace(v_key, '_', ' ')
        using errcode = 'P0001';
    end if;
  end loop;

  if (p ->> 'prep_minutes_min')::numeric not between 0 and 1440
     or (p ->> 'prep_minutes_max')::numeric not between 1 and 1440
     or (p ->> 'prep_minutes_min')::numeric > (p ->> 'prep_minutes_max')::numeric then
    raise exception 'MAKOLA_INVALID_INPUT: the prep estimate runs from 0 to 1440 minutes, shortest first'
      using errcode = 'P0001';
  end if;
  if (p ->> 'last_order_cutoff_minutes')::numeric not between 0 and 240 then
    raise exception 'MAKOLA_INVALID_INPUT: last orders are 0 to 240 minutes before closing' using errcode = 'P0001';
  end if;
  if (p ->> 'customer_cancel_window_minutes')::numeric not between 0 and 120 then
    raise exception 'MAKOLA_INVALID_INPUT: customers can cancel for 0 to 120 minutes' using errcode = 'P0001';
  end if;
  if (p ->> 'collection_deadline_minutes')::numeric not between 15 and 1440 then
    raise exception 'MAKOLA_INVALID_INPUT: a ready order waits 15 to 1440 minutes' using errcode = 'P0001';
  end if;

  if jsonb_typeof(p -> 'allowed_pos_methods') <> 'array'
     or exists (select 1 from jsonb_array_elements(p -> 'allowed_pos_methods') m
                where jsonb_typeof(m) <> 'string' or m #>> '{}' not in ('pickup', 'counter_handover')) then
    raise exception 'MAKOLA_INVALID_INPUT: the till offers pickup and counter handover only' using errcode = 'P0001';
  end if;
  v_methods := array(select distinct (m #>> '{}')::public.fulfillment_method
                     from jsonb_array_elements(p -> 'allowed_pos_methods') m order by 1);
  if cardinality(v_methods) = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: choose how the till hands orders over' using errcode = 'P0001';
  end if;
  -- Delivery is not offered here (Q-03); an outlet selling online needs pickup.
  if (p ->> 'online_ordering_enabled')::boolean and not v.pickup_enabled and not v.delivery_enabled then
    raise exception 'MAKOLA_INVALID_INPUT: online ordering needs pickup' using errcode = 'P0001';
  end if;

  v_before := jsonb_build_object(
    'online_ordering_enabled', v.online_ordering_enabled, 'pos_enabled', v.pos_enabled,
    'allow_guest_checkout', v.allow_guest_checkout, 'prep_minutes_min', v.prep_minutes_min,
    'prep_minutes_max', v.prep_minutes_max, 'last_order_cutoff_minutes', v.last_order_cutoff_minutes,
    'customer_cancel_window_minutes', v.customer_cancel_window_minutes,
    'collection_deadline_minutes', v.collection_deadline_minutes,
    'require_payment_before_handover', v.require_payment_before_handover,
    'allowed_pos_methods', to_jsonb(v.allowed_pos_methods));
  v_after := jsonb_build_object(
    'online_ordering_enabled', (p ->> 'online_ordering_enabled')::boolean,
    'pos_enabled', (p ->> 'pos_enabled')::boolean,
    'allow_guest_checkout', (p ->> 'allow_guest_checkout')::boolean,
    'prep_minutes_min', (p ->> 'prep_minutes_min')::integer,
    'prep_minutes_max', (p ->> 'prep_minutes_max')::integer,
    'last_order_cutoff_minutes', (p ->> 'last_order_cutoff_minutes')::integer,
    'customer_cancel_window_minutes', (p ->> 'customer_cancel_window_minutes')::integer,
    'collection_deadline_minutes', (p ->> 'collection_deadline_minutes')::integer,
    'require_payment_before_handover', (p ->> 'require_payment_before_handover')::boolean,
    'allowed_pos_methods', to_jsonb(v_methods));
  if v_before = v_after then
    return;
  end if;

  update public.division_locations
  set online_ordering_enabled = (v_after ->> 'online_ordering_enabled')::boolean,
      pos_enabled = (v_after ->> 'pos_enabled')::boolean,
      allow_guest_checkout = (v_after ->> 'allow_guest_checkout')::boolean,
      prep_minutes_min = (v_after ->> 'prep_minutes_min')::integer,
      prep_minutes_max = (v_after ->> 'prep_minutes_max')::integer,
      last_order_cutoff_minutes = (v_after ->> 'last_order_cutoff_minutes')::integer,
      customer_cancel_window_minutes = (v_after ->> 'customer_cancel_window_minutes')::integer,
      collection_deadline_minutes = (v_after ->> 'collection_deadline_minutes')::integer,
      require_payment_before_handover = (v_after ->> 'require_payment_before_handover')::boolean,
      allowed_pos_methods = v_methods
  where id = v.id;

  perform private.audit('outlet.ordering_saved', 'division_location', v.id, v_before, v_after,
                        v.division_id, v.location_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Hours
-- ---------------------------------------------------------------------------
-- p_hours: [{"weekday":0-6 (Sunday = 0),"opens_at":"HH:MM","closes_at":"HH:MM"}, ...]; a day
-- without a row is closed.
create function api.save_outlet_hours(p_division_location_id uuid, p_hours jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations := private.require_outlet_settings_editor(p_division_location_id);
  v_before jsonb;
  v_after jsonb;
begin
  if p_hours is null or jsonb_typeof(p_hours) <> 'array' or jsonb_array_length(p_hours) > 21 then
    raise exception 'MAKOLA_INVALID_INPUT: give the opening times of the week' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(p_hours) e
             where jsonb_typeof(e) <> 'object' or (e ->> 'weekday') is null
                or (e ->> 'weekday') !~ '^[0-6]$') then
    raise exception 'MAKOLA_INVALID_INPUT: every opening time needs a weekday from 0 (Sunday) to 6' using errcode = 'P0001';
  end if;

  -- Each day's ranges are checked on their own (in order, no overlaps, at most three).
  select coalesce(jsonb_agg(jsonb_build_object('weekday', d.day, 'opens_at', private.hhmm(r.opens_at),
                                               'closes_at', private.hhmm(r.closes_at)) order by d.day, r.opens_at),
                  '[]'::jsonb)
  into v_after
  from generate_series(0, 6) d(day)
  cross join lateral private.hour_ranges(coalesce((select jsonb_agg(e - 'weekday') from jsonb_array_elements(p_hours) e
                                                   where (e ->> 'weekday')::integer = d.day), '[]'::jsonb)) r;

  select coalesce(jsonb_agg(jsonb_build_object('weekday', h.weekday, 'opens_at', private.hhmm(h.opens_at),
                                               'closes_at', private.hhmm(h.closes_at)) order by h.weekday, h.opens_at),
                  '[]'::jsonb)
  into v_before from public.division_location_hours h where h.division_location_id = v.id;
  if v_before = v_after then
    return;
  end if;

  delete from public.division_location_hours where division_location_id = v.id;
  insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
  select v.id, (e ->> 'weekday')::smallint, (e ->> 'opens_at')::time, (e ->> 'closes_at')::time
  from jsonb_array_elements(v_after) e;

  perform private.audit('outlet.hours_saved', 'division_location', v.id, jsonb_build_object('hours', v_before),
                        jsonb_build_object('hours', v_after), v.division_id, v.location_id);
end;
$$;

-- One date: closed (p_closed), or open at p_hours instead of the weekly hours.
create function api.save_special_day(
  p_division_location_id uuid,
  p_date date,
  p_closed boolean,
  p_hours jsonb,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations := private.require_outlet_settings_editor(p_division_location_id);
  v_today date;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_before jsonb;
begin
  select (now() at time zone l.timezone)::date into v_today from public.locations l where l.id = v.location_id;
  if p_date is null or p_date < v_today or p_date > v_today + 366 then
    raise exception 'MAKOLA_INVALID_INPUT: choose a date from today to a year ahead' using errcode = 'P0001';
  end if;
  if p_closed is null then
    raise exception 'MAKOLA_INVALID_INPUT: choose closed or open' using errcode = 'P0001';
  end if;
  if char_length(v_note) > 120 then
    raise exception 'MAKOLA_INVALID_INPUT: keep the note to 120 characters' using errcode = 'P0001';
  end if;
  if not p_closed and (p_hours is null or jsonb_typeof(p_hours) <> 'array' or jsonb_array_length(p_hours) = 0) then
    raise exception 'MAKOLA_INVALID_INPUT: give the opening times of that day' using errcode = 'P0001';
  end if;

  select jsonb_agg(jsonb_build_object('is_closed', s.is_closed, 'opens_at', private.hhmm(s.opens_at),
                                      'closes_at', private.hhmm(s.closes_at), 'note', s.note) order by s.opens_at)
  into v_before
  from public.division_location_special_hours s where s.division_location_id = v.id and s.date = p_date;

  delete from public.division_location_special_hours where division_location_id = v.id and date = p_date;
  if p_closed then
    insert into public.division_location_special_hours (division_location_id, date, is_closed, note)
    values (v.id, p_date, true, v_note);
  else
    insert into public.division_location_special_hours (division_location_id, date, is_closed, opens_at, closes_at, note)
    select v.id, p_date, false, r.opens_at, r.closes_at, v_note from private.hour_ranges(p_hours) r;
  end if;

  perform private.audit('outlet.special_day_saved', 'division_location', v.id,
    case when v_before is null then null else jsonb_build_object('date', p_date, 'rows', v_before) end,
    jsonb_build_object('date', p_date, 'closed', p_closed, 'hours', case when p_closed then null else p_hours end,
                       'note', v_note),
    v.division_id, v.location_id);
end;
$$;

create function api.delete_special_day(p_division_location_id uuid, p_date date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations := private.require_outlet_settings_editor(p_division_location_id);
  v_count integer;
begin
  delete from public.division_location_special_hours where division_location_id = v.id and date = p_date;
  get diagnostics v_count = row_count;
  if v_count > 0 then
    perform private.audit('outlet.special_day_removed', 'division_location', v.id,
                          jsonb_build_object('date', p_date), null, v.division_id, v.location_id);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Pause (FR-S-06): online orders only; the till keeps selling (ADR-033).
-- ---------------------------------------------------------------------------
create function api.pause_online_ordering(p_division_location_id uuid, p_minutes integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations := private.require_outlet_settings_editor(p_division_location_id);
  v_until timestamptz;
begin
  if not v.online_ordering_enabled then
    raise exception 'MAKOLA_INVALID_INPUT: online ordering is off' using errcode = 'P0001';
  end if;
  if p_minutes is not null and p_minutes not between 5 and 720 then
    raise exception 'MAKOLA_INVALID_INPUT: pause for 5 minutes to 12 hours, or until you reopen' using errcode = 'P0001';
  end if;
  v_until := case when p_minutes is null then 'infinity'::timestamptz
                  else now() + make_interval(mins => p_minutes) end;
  update public.division_locations set ordering_paused_until = v_until where id = v.id;
  perform private.audit('outlet.ordering_paused', 'division_location', v.id,
                        jsonb_build_object('paused_until', v.ordering_paused_until),
                        jsonb_build_object('paused_until', v_until, 'minutes', p_minutes),
                        v.division_id, v.location_id);
  return jsonb_build_object('paused_until', case when p_minutes is null then null else v_until end);
end;
$$;

create function api.resume_online_ordering(p_division_location_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations := private.require_outlet_settings_editor(p_division_location_id);
begin
  if v.ordering_paused_until is null or v.ordering_paused_until <= now() then
    update public.division_locations set ordering_paused_until = null where id = v.id and ordering_paused_until is not null;
    return;
  end if;
  update public.division_locations set ordering_paused_until = null where id = v.id;
  perform private.audit('outlet.ordering_resumed', 'division_location', v.id,
                        jsonb_build_object('paused_until', v.ordering_paused_until), null,
                        v.division_id, v.location_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function
  private.require_outlet_settings_editor(uuid), private.clock_time(text, boolean), private.hour_ranges(jsonb),
  private.hhmm(time),
  api.outlet_settings(uuid), api.save_outlet_ordering(uuid, jsonb), api.save_outlet_hours(uuid, jsonb),
  api.save_special_day(uuid, date, boolean, jsonb, text), api.delete_special_day(uuid, date),
  api.pause_online_ordering(uuid, integer), api.resume_online_ordering(uuid)
from public, anon, authenticated;
grant execute on function
  api.outlet_settings(uuid), api.save_outlet_ordering(uuid, jsonb), api.save_outlet_hours(uuid, jsonb),
  api.save_special_day(uuid, date, boolean, jsonb, text), api.delete_special_day(uuid, date),
  api.pause_online_ordering(uuid, integer), api.resume_online_ordering(uuid)
to authenticated;
