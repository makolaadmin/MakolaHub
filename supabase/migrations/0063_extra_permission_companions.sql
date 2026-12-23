-- Extra permissions come and go with what they need (ADR-082; follows 0062).
--
-- 0062 gives an extra permission together with the app and pages it needs. Here those
-- companions are tied to it: taking the permission away takes them away too, so nobody
-- keeps Admin after the one thing they needed it for is gone. "Already has it" is now
-- judged outlet by outlet, so a cashier at the only location is not given Admin just
-- because the extra permission covers all locations.

alter table public.staff_permission_grants
  add column added_with uuid references public.staff_permission_grants (id);
create index staff_permission_grants_added_with_idx on public.staff_permission_grants (added_with);
comment on column public.staff_permission_grants.added_with is
  'The extra permission this one was added for (ADR-082); null for one the admin chose.';

-- Adding customers happens at the till, which managers do not have through this role:
-- the permission did nothing there. Cashiers and supervisors keep it.
delete from public.role_permissions rp using public.roles r
where r.id = rp.role_id and r.key = 'division_manager' and rp.permission_key = 'customers.create';

drop function private.staff_holds_at(uuid, uuid, uuid);
-- What an employee holds at every outlet of a division and location, until p_until (null: for good).
create function private.staff_holds_at(p_staff_member_id uuid, p_division_id uuid, p_location_id uuid,
                                       p_until timestamptz default null)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  with outlets as (
    select dl.id, dl.division_id, dl.location_id from public.division_locations dl
    where (p_division_id is null or dl.division_id = p_division_id)
      and (p_location_id is null or dl.location_id = p_location_id)
  ),
  src as (
    select rp.permission_key, a.division_id, a.location_id
    from public.staff_role_assignments a
    join public.role_permissions rp on rp.role_id = a.role_id
    where a.staff_member_id = p_staff_member_id and a.revoked_at is null
    union all
    select g.permission_key, g.division_id, g.location_id
    from public.staff_permission_grants g
    where g.staff_member_id = p_staff_member_id and g.revoked_at is null
      and (g.expires_at is null or (g.expires_at > now() and g.expires_at >= p_until))
  )
  select coalesce(array_agg(k.permission_key), '{}')
  from (
    select s.permission_key
    from src s
    join public.permissions p on p.key = s.permission_key
    join outlets o on (s.division_id is null or s.division_id = o.division_id)
                  and (s.location_id is null or s.location_id = o.location_id)
    where not p.cross_division or s.division_id is null
    group by s.permission_key
    having count(distinct o.id) = (select count(*) from outlets)
  ) k;
$$;

-- Adds what an extra permission needs and the employee lacks there: same scope, reason and
-- end. p_only limits it to some permissions.
create function private.add_companion_grants(p_grant_id uuid, p_only text[] default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.staff_permission_grants;
  v_key text;
  v_id uuid;
begin
  select * into g from public.staff_permission_grants where id = p_grant_id;
  foreach v_key in array private.with_needed_permissions(
    array[g.permission_key], private.staff_holds_at(g.staff_member_id, g.division_id, g.location_id, g.expires_at)) loop
    continue when v_key = g.permission_key or (p_only is not null and v_key <> all (p_only));
    insert into public.staff_permission_grants (staff_member_id, permission_key, division_id, location_id,
                                                granted_by, reason, expires_at, added_with)
    values (g.staff_member_id, v_key, g.division_id, g.location_id, private.my_staff_id(), g.reason, g.expires_at, g.id)
    returning id into v_id;
    perform private.audit('staff.permission_granted', 'staff_member', g.staff_member_id, null,
                          jsonb_build_object('grant_id', v_id, 'permission', v_key, 'division_id', g.division_id,
                                             'location_id', g.location_id, 'reason', g.reason,
                                             'expires_at', g.expires_at, 'added_with', g.permission_key),
                          g.division_id, g.location_id);
  end loop;
end;
$$;

create or replace function api.grant_staff_permission(p_staff_member_id uuid, p_permission_key text, p_division_id uuid, p_location_id uuid, p_reason text, p_expires_at timestamptz default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.staff_members;
  p public.permissions;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_id uuid;
begin
  perform private.require_staff_admin();
  v := private.staff_target(p_staff_member_id);
  if v.status = 'deactivated' then
    raise exception 'MAKOLA_INVALID_INPUT: this account is deactivated' using errcode = 'P0001';
  end if;
  select * into p from public.permissions where key = p_permission_key;
  if p.key is null then
    raise exception 'MAKOLA_INVALID_INPUT: unknown permission' using errcode = 'P0001';
  end if;
  if p.admin_only then
    raise exception 'MAKOLA_INVALID_INPUT: only the admin role has that permission' using errcode = 'P0001';
  end if;
  if char_length(v_reason) not between 1 and 300 then
    raise exception 'MAKOLA_INVALID_INPUT: give a reason of up to 300 characters' using errcode = 'P0001';
  end if;
  if p_expires_at is not null and (p_expires_at <= now() or p_expires_at > now() + interval '366 days') then
    raise exception 'MAKOLA_INVALID_INPUT: the end date is in the next year' using errcode = 'P0001';
  end if;
  if p.cross_division and p_division_id is not null then
    raise exception 'MAKOLA_INVALID_INPUT: this permission covers every division; choose no division'
      using errcode = 'P0001';
  end if;
  if p_division_id is not null and not exists (select 1 from public.divisions where id = p_division_id) then
    raise exception 'MAKOLA_INVALID_INPUT: unknown division' using errcode = 'P0001';
  end if;
  if p_location_id is not null and not exists (select 1 from public.locations where id = p_location_id and is_active) then
    raise exception 'MAKOLA_INVALID_INPUT: unknown location' using errcode = 'P0001';
  end if;
  insert into public.staff_permission_grants (staff_member_id, permission_key, division_id, location_id,
                                              granted_by, reason, expires_at)
  values (v.id, p.key, p_division_id, p_location_id, private.my_staff_id(), v_reason, p_expires_at)
  returning id into v_id;
  perform private.audit('staff.permission_granted', 'staff_member', v.id, null,
                        jsonb_build_object('grant_id', v_id, 'permission', p.key, 'division_id', p_division_id,
                                           'location_id', p_location_id, 'reason', v_reason,
                                           'expires_at', p_expires_at),
                        p_division_id, p_location_id);
  perform private.add_companion_grants(v_id);
  return v_id;
end;
$$;

-- What api.grant_staff_permission would add beside the permission, in plain words.
create function api.extra_permission_needs(p_staff_member_id uuid, p_permission_key text, p_division_id uuid, p_location_id uuid, p_expires_at timestamptz default null)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_staff_admin();
  return (
    select coalesce(array_agg(p.label order by cardinality(p.apps), p.label), '{}')
    from public.permissions p
    where p.key <> p_permission_key
      and p.key = any (private.with_needed_permissions(
        array[p_permission_key],
        private.staff_holds_at(p_staff_member_id, p_division_id, p_location_id, p_expires_at)))
  );
end;
$$;

create or replace function api.revoke_staff_permission(p_grant_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.staff_permission_grants;
  x public.staff_permission_grants;
  v_gone text[] := '{}';
begin
  perform private.require_staff_admin();
  select * into g from public.staff_permission_grants where id = p_grant_id and revoked_at is null;
  if g.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no such permission' using errcode = 'P0001';
  end if;
  perform private.staff_target(g.staff_member_id);
  for x in
    update public.staff_permission_grants set revoked_at = now(), revoked_by = private.my_staff_id()
    where (id = g.id or added_with = g.id) and revoked_at is null
    returning *
  loop
    v_gone := v_gone || x.permission_key;
    perform private.audit('staff.permission_revoked', 'staff_member', x.staff_member_id,
                          jsonb_build_object('grant_id', x.id, 'permission', x.permission_key), null,
                          x.division_id, x.location_id);
  end loop;
  -- Another extra permission may have been relying on one of them: it gets its own.
  for x in
    select * from public.staff_permission_grants
    where staff_member_id = g.staff_member_id and revoked_at is null and added_with is null
      and (expires_at is null or expires_at > now())
    order by created_at, id
  loop
    perform private.add_companion_grants(x.id, v_gone);
  end loop;
end;
$$;

create or replace function api.staff_member(p_staff_member_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
$$;

revoke all on function private.staff_holds_at(uuid, uuid, uuid, timestamptz) from public, anon, authenticated;
revoke all on function private.add_companion_grants(uuid, text[]) from public, anon, authenticated;
revoke all on function api.extra_permission_needs(uuid, text, uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function api.extra_permission_needs(uuid, text, uuid, uuid, timestamptz) to authenticated;
