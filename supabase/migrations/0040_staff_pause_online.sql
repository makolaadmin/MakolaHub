-- Kitchen staff pause online orders (ADR-069, owner decision 2026-12-21).
--
-- Pausing in a rush is a kitchen job, not only the manager's. A new outlet permission,
-- orders.pause_online (no two-step verification: it stops nothing but the website, and
-- the till keeps selling, ADR-033), lets division staff pause and reopen online orders
-- at their outlet. settings.edit still does too. The other settings stay with the
-- manager. api.outlet_settings gains can_pause; the two pause functions are restated
-- from 0035 with the new check only.

insert into public.permissions (key, module, description, scope, is_sensitive, requires_mfa, cross_division)
values ('orders.pause_online', 'orders', 'Pause and reopen online ordering at the outlet; the till keeps selling',
        'outlet', false, false, false);

insert into public.role_permissions (role_id, permission_key)
select r.id, 'orders.pause_online'
from public.roles r
where r.key in ('platform_admin', 'division_manager', 'division_staff');

-- orders.pause_online or settings.edit at the outlet.
create function private.require_online_pauser(p_division_location_id uuid)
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
     or not (v.id = any ((select private.my_outlets('orders.pause_online'))::uuid[])
             or v.id = any ((select private.my_outlets('settings.edit'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: pausing online orders needs orders.pause_online at this outlet' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

revoke all on function private.require_online_pauser(uuid) from public, anon, authenticated;

create or replace function api.outlet_settings(p_division_location_id uuid)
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

create or replace function api.pause_online_ordering(p_division_location_id uuid, p_minutes integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations := private.require_online_pauser(p_division_location_id);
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

create or replace function api.resume_online_ordering(p_division_location_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations := private.require_online_pauser(p_division_location_id);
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
