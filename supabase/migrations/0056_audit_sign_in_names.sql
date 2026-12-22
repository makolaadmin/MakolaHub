-- The audit log names the person on a sign-in (M3.7, ADR-080). A staff sign-in is written
-- before the session exists, so its actor is "system": the log shows, and filters by, the
-- staff member the entry is about. Nothing else changes from 0055.
create or replace function api.audit_log(p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_area text := private.jtext(p, 'area', 30);
  v_staff uuid := private.juuid(p, 'staff_id');
  v_from_day text := private.jtext(p, 'from', 10);
  v_to_day text := private.jtext(p, 'to', 10);
  v_before_at timestamptz := private.jtimestamp(p, 'before_at');
  v_before_id uuid := private.juuid(p, 'before_id');
  v_tz text := coalesce((select l.timezone from public.locations l order by l.id limit 1), 'UTC');
  v_from timestamptz;
  v_to timestamptz;
  v_actor uuid;
  v_rows jsonb;
begin
  perform private.assert_keys(p, array['area', 'staff_id', 'from', 'to', 'before_at', 'before_id'], 'the audit log');
  if private.my_staff_id() is null or not private.has_platform_permission('audit.view') then
    raise exception 'MAKOLA_FORBIDDEN: the audit log is for the admin, with the authenticator code'
      using errcode = 'P0001';
  end if;
  if v_area is not null and v_area !~ '^[a-z_]+$' then
    raise exception 'MAKOLA_INVALID_INPUT: unknown area' using errcode = 'P0001';
  end if;
  if (v_from_day is not null and v_from_day !~ '^\d{4}-\d{2}-\d{2}$')
     or (v_to_day is not null and v_to_day !~ '^\d{4}-\d{2}-\d{2}$') then
    raise exception 'MAKOLA_INVALID_INPUT: dates are YYYY-MM-DD' using errcode = 'P0001';
  end if;
  if (v_before_at is null) <> (v_before_id is null) then
    raise exception 'MAKOLA_INVALID_INPUT: before_at and before_id go together' using errcode = 'P0001';
  end if;
  begin
    v_from := v_from_day::date::timestamp at time zone v_tz;
    v_to := (v_to_day::date + 1)::timestamp at time zone v_tz;
  exception when others then
    raise exception 'MAKOLA_INVALID_INPUT: that is not a date' using errcode = 'P0001';
  end;
  if v_staff is not null then
    select s.auth_user_id into v_actor from public.staff_members s where s.id = v_staff;
  end if;

  select coalesce(jsonb_agg(x.r order by x.at desc, x.id desc), '[]'::jsonb) into v_rows
  from (
    select a.occurred_at as at, a.id, jsonb_build_object(
      'id', a.id, 'at', a.occurred_at, 'action', a.action, 'entity_type', a.entity_type, 'entity_id', a.entity_id,
      'actor_kind', a.actor_kind,
      'who', case a.actor_kind
               when 'staff' then coalesce((select s.display_name from public.staff_members s
                                           where s.auth_user_id = a.actor_id), 'Staff')
               when 'device' then coalesce((select d.name from public.devices d where d.id = a.actor_id), 'Device')
               when 'customer' then 'Customer'
               -- A sign-in or sign-out is written before (or after) the session: name the person.
               else coalesce((select s.display_name from public.staff_members s
                              where a.entity_type = 'staff_member' and s.id = a.entity_id
                                and a.action in ('staff.signed_in', 'staff.signed_out')), 'System') end,
      'device', (select d.name from public.devices d where d.id = a.device_id and a.actor_kind <> 'device'),
      'division', (select dv.name from public.divisions dv where dv.id = a.division_id),
      'before', a.before, 'after', a.after) as r
    from public.audit_logs a
    where (v_area is null or a.action like v_area || '.%')
      and (v_staff is null or (a.actor_kind = 'staff' and a.actor_id = v_actor)
           or (a.actor_kind = 'system' and a.entity_type = 'staff_member' and a.entity_id = v_staff
               and a.action in ('staff.signed_in', 'staff.signed_out')))
      and (v_from is null or a.occurred_at >= v_from)
      and (v_to is null or a.occurred_at < v_to)
      and (v_before_at is null or (a.occurred_at, a.id) < (v_before_at, v_before_id))
    order by a.occurred_at desc, a.id desc
    limit 50) x;

  return jsonb_build_object(
    'entries', v_rows,
    'more', jsonb_array_length(v_rows) = 50,
    'timezone', v_tz,
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.display_name) order by s.display_name, s.id)
      from public.staff_members s), '[]'::jsonb));
end;
$$;
revoke all on function api.audit_log(jsonb) from public, anon;
grant execute on function api.audit_log(jsonb) to authenticated;
