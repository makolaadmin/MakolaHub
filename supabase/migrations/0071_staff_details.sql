-- Staff details (ADR-086; owner request, 2026-12-22): first and last name, email and phone,
-- work details, and personal details that only the admin sees. Staff still sign in with
-- their username: none of this identifies an account.

alter table public.staff_members
  add column first_name text check (char_length(first_name) between 1 and 39),
  add column last_name text check (char_length(last_name) between 1 and 39);
comment on column public.staff_members.first_name is
  'With last_name, writes display_name, which every screen shows. Null for names given in one box.';

-- In private, so no session can read it directly: api.staff_member decides who sees what.
create table private.staff_details (
  staff_member_id uuid primary key references public.staff_members (id) on delete cascade,
  phone text check (char_length(phone) <= 30),
  job_title text check (char_length(job_title) <= 80),
  start_date date,
  employment_type text check (employment_type in ('full_time', 'part_time', 'temporary')),
  staff_number text check (char_length(staff_number) <= 30),
  emergency_name text check (char_length(emergency_name) <= 80),
  emergency_phone text check (char_length(emergency_phone) <= 30),
  emergency_relationship text check (char_length(emergency_relationship) <= 40),
  date_of_birth date,
  address text check (char_length(address) <= 300),
  notes text check (char_length(notes) <= 1000),
  updated_at timestamptz not null default now()
);
comment on table private.staff_details is
  'Contact, work and personal details of staff (ADR-086). Read and written only through api.staff_member and api.save_staff_details.';
alter table private.staff_details enable row level security;
revoke all on private.staff_details from public, anon, authenticated;
create unique index staff_details_staff_number_key on private.staff_details (lower(staff_number));
create trigger staff_details_touch before update on private.staff_details
  for each row execute function private.touch_updated_at();

-- The details as stored: trimmed, blank as null, each one checked. Only the keys given.
create function private.clean_staff_details(p_details jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_limits constant jsonb := '{"first_name": 39, "last_name": 39, "email": 254, "phone": 30, "job_title": 80,
    "start_date": 10, "employment_type": 20, "staff_number": 30, "emergency_name": 80, "emergency_phone": 30,
    "emergency_relationship": 40, "date_of_birth": 10, "address": 300, "notes": 1000}';
  v_key text;
  v_value text;
  v_date date;
  v_out jsonb := '{}';
begin
  if jsonb_typeof(coalesce(p_details, '{}')) <> 'object' then
    raise exception 'MAKOLA_INVALID_INPUT: check the details' using errcode = 'P0001';
  end if;
  for v_key in select jsonb_object_keys(coalesce(p_details, '{}')) loop
    if not v_limits ? v_key or jsonb_typeof(p_details -> v_key) not in ('string', 'null') then
      raise exception 'MAKOLA_INVALID_INPUT: check the details' using errcode = 'P0001';
    end if;
    v_value := nullif(btrim(p_details ->> v_key), '');
    if char_length(v_value) > (v_limits ->> v_key)::integer then
      raise exception 'MAKOLA_INVALID_INPUT: the % is too long', replace(v_key, '_', ' ') using errcode = 'P0001';
    end if;
    if v_key = 'first_name' and v_value is null then
      raise exception 'MAKOLA_INVALID_INPUT: give a first name' using errcode = 'P0001';
    end if;
    if v_key = 'email' and v_value !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      raise exception 'MAKOLA_INVALID_INPUT: check the email' using errcode = 'P0001';
    end if;
    if v_key in ('phone', 'emergency_phone')
       and (v_value !~ '^\+?[0-9 ().-]+$' or char_length(regexp_replace(v_value, '\D', '', 'g')) not between 7 and 15) then
      raise exception 'MAKOLA_INVALID_INPUT: check the %', replace(v_key, '_', ' ') using errcode = 'P0001';
    end if;
    if v_key = 'employment_type' and v_value not in ('full_time', 'part_time', 'temporary') then
      raise exception 'MAKOLA_INVALID_INPUT: check the employment type' using errcode = 'P0001';
    end if;
    if v_key in ('start_date', 'date_of_birth') and v_value is not null then
      begin
        v_date := case when v_value ~ '^\d{4}-\d{2}-\d{2}$' then v_value::date end;
      exception when others then
        v_date := null;
      end;
      if v_date is null or v_date < date '1900-01-01'
         or v_date > (case when v_key = 'start_date' then current_date + 730 else current_date end) then
        raise exception 'MAKOLA_INVALID_INPUT: check the %', replace(v_key, '_', ' ') using errcode = 'P0001';
      end if;
    end if;
    v_out := v_out || jsonb_build_object(v_key, v_value);
  end loop;
  return v_out;
end;
$$;

-- Saves clean details and returns the names of those that changed. Callers check access.
create function private.put_staff_details(p_staff_member_id uuid, p_clean jsonb)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_changed text[];
  d private.staff_details;
  v_name text;
begin
  insert into private.staff_details (staff_member_id) values (p_staff_member_id) on conflict do nothing;
  select to_jsonb(x) || jsonb_build_object('first_name', s.first_name, 'last_name', s.last_name, 'email', s.contact_email)
    into v_old
  from public.staff_members s join private.staff_details x on x.staff_member_id = s.id
  where s.id = p_staff_member_id for update;
  v_new := v_old || p_clean;
  select coalesce(array_agg(k order by k), '{}'::text[]) into v_changed
  from jsonb_object_keys(p_clean) k where v_old ->> k is distinct from v_new ->> k;
  if cardinality(v_changed) = 0 then
    return v_changed;
  end if;
  if v_changed && array['first_name', 'last_name'] and v_new ->> 'first_name' is null then
    raise exception 'MAKOLA_INVALID_INPUT: give a first name' using errcode = 'P0001';
  end if;
  if 'staff_number' = any (v_changed) and exists (
    select 1 from private.staff_details x
    where lower(x.staff_number) = lower(v_new ->> 'staff_number') and x.staff_member_id <> p_staff_member_id
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: that staff number is taken' using errcode = 'P0001';
  end if;

  d := jsonb_populate_record(null::private.staff_details, v_new);
  update private.staff_details x set
    phone = d.phone, job_title = d.job_title, start_date = d.start_date, employment_type = d.employment_type,
    staff_number = d.staff_number, emergency_name = d.emergency_name, emergency_phone = d.emergency_phone,
    emergency_relationship = d.emergency_relationship, date_of_birth = d.date_of_birth, address = d.address,
    notes = d.notes
  where x.staff_member_id = p_staff_member_id;
  v_name := nullif(concat_ws(' ', v_new ->> 'first_name', v_new ->> 'last_name'), '');
  update public.staff_members s set
    first_name = v_new ->> 'first_name', last_name = v_new ->> 'last_name',
    contact_email = (v_new ->> 'email')::extensions.citext,
    display_name = case when p_clean ?| array['first_name', 'last_name'] and v_name is not null
                        then v_name else s.display_name end
  where s.id = p_staff_member_id;
  return v_changed;
end;
$$;

-- The admin changes anyone's details, their own too: details open nothing. The audit log
-- names what changed, never the values: it is kept longer and read for other reasons.
create function api.save_staff_details(p_staff_member_id uuid, p_details jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.staff_members;
  v_name text;
  v_changed text[];
begin
  perform private.require_staff_admin();
  select * into v from public.staff_members where id = p_staff_member_id for update;
  if v.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no such staff member' using errcode = 'P0001';
  end if;
  v_changed := private.put_staff_details(v.id, private.clean_staff_details(p_details));
  select display_name into v_name from public.staff_members where id = v.id;
  if v_name <> v.display_name then
    perform private.audit('staff.renamed', 'staff_member', v.id, jsonb_build_object('display_name', v.display_name),
                          jsonb_build_object('display_name', v_name));
  end if;
  v_changed := array_remove(array_remove(v_changed, 'first_name'), 'last_name');
  if cardinality(v_changed) > 0 then
    perform private.audit('staff.details_changed', 'staff_member', v.id, null,
                          jsonb_build_object('changed', replace(array_to_string(v_changed, ', '), '_', ' ')));
  end if;
end;
$$;

-- One box for the name is gone: save_staff_details writes it.
drop function api.update_staff_name(uuid, text);

-- Inviting takes the details too. The name shown comes from them when they hold one.
drop function api.check_new_staff(text, text, jsonb);
create function api.check_new_staff(p_username text, p_display_name text, p_roles jsonb, p_details jsonb default '{}')
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff_admin();
  perform private.check_new_staff_fields(lower(btrim(coalesce(p_username, ''))), p_display_name, p_roles);
  perform private.clean_staff_details(p_details);
end;
$$;

drop function api.create_staff_member(uuid, uuid, text, text, jsonb);
create function api.create_staff_member(p_staff_member_id uuid, p_auth_user_id uuid, p_username text, p_display_name text, p_roles jsonb, p_details jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_username text := lower(btrim(coalesce(p_username, '')));
  v_role jsonb;
begin
  perform private.require_staff_admin();
  perform private.check_new_staff_fields(v_username, p_display_name, p_roles);
  if not exists (
    select 1 from auth.users u
    where u.id = p_auth_user_id
      and u.raw_app_meta_data ->> 'account_type' = 'staff'
      and split_part(u.email, '@', 1) = p_staff_member_id::text
      and split_part(u.email, '@', 2) like 'staff-login.%'
  ) or exists (select 1 from public.staff_members where id = p_staff_member_id or auth_user_id = p_auth_user_id) then
    raise exception 'MAKOLA_INVALID_INPUT: that sign-in account is not a new staff account' using errcode = 'P0001';
  end if;

  insert into public.staff_members (id, auth_user_id, username, display_name, status, must_change_password)
  values (p_staff_member_id, p_auth_user_id, v_username, btrim(p_display_name), 'invited', true);
  perform private.put_staff_details(p_staff_member_id, private.clean_staff_details(p_details));
  for v_role in select * from jsonb_array_elements(p_roles) loop
    perform private.add_staff_role(p_staff_member_id, v_role ->> 'role_key',
                                   nullif(v_role ->> 'division_id', '')::uuid,
                                   nullif(v_role ->> 'location_id', '')::uuid);
  end loop;
  perform private.audit('staff.invited', 'staff_member', p_staff_member_id, null,
                        jsonb_build_object('username', v_username, 'display_name',
                          (select display_name from public.staff_members where id = p_staff_member_id)));
  return p_staff_member_id;
end;
$function$;

-- The employee page: what whoever sees them may read, and what only the admin may.
CREATE OR REPLACE FUNCTION api.staff_member(p_staff_member_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.staff_members;
  v_manage boolean := private.has_platform_permission('staff.manage');
begin
  select * into v from public.staff_members where id = p_staff_member_id;
  if v.id is null or not private.can_see_staff(v.id) then
    raise exception 'MAKOLA_NOT_FOUND: no such staff member' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'id', v.id,
    'username', v.username,
    'display_name', v.display_name,
    'status', v.status,
    'must_change_password', v.must_change_password,
    'created_at', v.created_at,
    'last_sign_in_at', (select u.last_sign_in_at from auth.users u where u.id = v.auth_user_id),
    'mfa_enrolled', exists (select 1 from auth.mfa_factors f where f.user_id = v.auth_user_id and f.status = 'verified'),
    'mfa_required', exists (select 1 from private.staff_member_grants(v.id) g where g.requires_mfa),
    'is_me', v.id = private.my_staff_id(),
    'can_manage', v_manage,
    'is_last_admin', private.is_last_platform_admin(v.id),
    'roles', private.staff_roles_json(v.id),
    'access', private.staff_access_json(v.id),
    -- Contact and work details: whoever may see this employee. A name typed in one box is split.
    'details', (select jsonb_build_object(
      'first_name', coalesce(v.first_name, regexp_replace(v.display_name, '\s+\S+$', '')),
      'last_name', case when v.first_name is null then substring(v.display_name from '\s(\S+)$') else v.last_name end,
      'email', v.contact_email, 'phone', d.phone, 'job_title', d.job_title, 'start_date', d.start_date,
      'employment_type', d.employment_type, 'staff_number', d.staff_number)
      from (select v.id) me left join private.staff_details d on d.staff_member_id = me.id),
    -- Personal details: the admin only.
    'personal', case when v_manage then (select jsonb_build_object(
      'emergency_name', d.emergency_name, 'emergency_phone', d.emergency_phone,
      'emergency_relationship', d.emergency_relationship, 'date_of_birth', d.date_of_birth,
      'address', d.address, 'notes', d.notes)
      from (select v.id) me left join private.staff_details d on d.staff_member_id = me.id) end,
    -- The permissions the admin chose, each with what came along with it.
    'grants', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', g.id, 'permission_key', g.permission_key, 'description', p.description, 'label', p.label,
               'includes', (select coalesce(jsonb_agg(cp.label order by cardinality(cp.apps), cp.label), '[]')
                            from public.staff_permission_grants c
                            join public.permissions cp on cp.key = c.permission_key
                            where c.added_with = g.id and c.revoked_at is null),
               'division_id', g.division_id, 'division', d.name, 'location_id', g.location_id, 'location', l.name,
               'reason', g.reason, 'expires_at', g.expires_at, 'granted_at', g.created_at,
               'granted_by', (select s.display_name from public.staff_members s where s.id = g.granted_by))
             order by g.created_at desc, p.label)
      from public.staff_permission_grants g
      join public.permissions p on p.key = g.permission_key
      left join public.divisions d on d.id = g.division_id
      left join public.locations l on l.id = g.location_id
      where g.staff_member_id = v.id and g.added_with is null
        and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())
    ), '[]'),
    'default_workspace', case when v.default_workspace_key is not null then jsonb_build_object(
      'key', v.default_workspace_key, 'division_id', v.default_division_id, 'location_id', v.default_location_id) end,
    'workspaces', case when v_manage then coalesce((
      select jsonb_agg(jsonb_build_object('key', i.workspace_key, 'label', w.label,
                                          'division_id', i.division_id, 'division', d.name,
                                          'location_id', i.location_id, 'location', l.name)
                       order by w.sort_order, d.name, l.name)
      from private.staff_workspace_instances(v.id, true) i
      join public.workspaces w on w.key = i.workspace_key
      left join public.divisions d on d.id = i.division_id
      left join public.locations l on l.id = i.location_id
    ), '[]') end
  );
end;
$function$;

revoke all on function
  private.clean_staff_details(jsonb), private.put_staff_details(uuid, jsonb),
  api.save_staff_details(uuid, jsonb), api.check_new_staff(text, text, jsonb, jsonb),
  api.create_staff_member(uuid, uuid, text, text, jsonb, jsonb)
from public, anon, authenticated;
grant execute on function
  api.save_staff_details(uuid, jsonb), api.check_new_staff(text, text, jsonb, jsonb),
  api.create_staff_member(uuid, uuid, text, text, jsonb, jsonb)
to authenticated;
