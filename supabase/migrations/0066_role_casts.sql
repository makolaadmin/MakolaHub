-- Two explicit casts that `pnpm db:lint` asks for, in the functions of 0062 and 0063
-- (ADR-082). Nothing else changes.

create or replace function api.save_role(p_role_id uuid, p_name text, p_description text, p_permission_keys text[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.roles;
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
  v_keys text[];
  v_before text[];
  v_scope public.role_scope;
  v_base text;
  v_key text;
  v_n integer := 1;
begin
  perform private.require_staff_admin();
  if p_role_id is not null then
    r := private.custom_role(p_role_id);
  end if;
  if char_length(v_name) not between 1 and 80 then
    raise exception 'MAKOLA_INVALID_INPUT: a role name has 1 to 80 characters' using errcode = 'P0001';
  end if;
  if char_length(v_description) > 300 then
    raise exception 'MAKOLA_INVALID_INPUT: a description has up to 300 characters' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.roles x where lower(x.name) = lower(v_name) and x.archived_at is null
                                            and x.id is distinct from p_role_id) then
    raise exception 'MAKOLA_INVALID_INPUT: another role has that name' using errcode = 'P0001';
  end if;
  if coalesce(cardinality(p_permission_keys), 0) = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: choose at least one permission' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(p_permission_keys) k
             where not exists (select 1 from public.permissions p where p.key = k)) then
    raise exception 'MAKOLA_INVALID_INPUT: unknown permission' using errcode = 'P0001';
  end if;
  v_keys := private.with_needed_permissions(p_permission_keys);
  if exists (select 1 from public.permissions p where p.key = any (v_keys) and p.admin_only) then
    raise exception 'MAKOLA_INVALID_INPUT: only the admin role has that permission' using errcode = 'P0001';
  end if;
  -- A permission that covers every division counts only without one, so the role takes none.
  v_scope := case when exists (select 1 from public.permissions p where p.key = any (v_keys) and p.cross_division)
                  then 'platform'::public.role_scope else 'any'::public.role_scope end;

  if p_role_id is null then
    v_base := left(btrim(regexp_replace(lower(v_name), '[^a-z0-9]+', '_', 'g'), '_'), 32);
    if v_base !~ '^[a-z]' or v_base = 'none' then
      v_base := left('role_' || v_base, 32);
    end if;
    v_key := v_base;
    while exists (select 1 from public.roles where key = v_key) loop
      v_n := v_n + 1;
      v_key := v_base || '_' || v_n;
    end loop;
    insert into public.roles (key, name, description, scope, is_system)
    values (v_key, v_name, v_description, v_scope, false)
    returning * into r;
    insert into public.role_permissions (role_id, permission_key) select r.id, k from unnest(v_keys) k;
    perform private.audit('role.created', 'role', r.id, null, jsonb_build_object(
      'name', v_name, 'description', v_description, 'permissions', (select jsonb_agg(k order by k) from unnest(v_keys) k)));
    return r.id;
  end if;

  if v_scope = 'platform' and exists (select 1 from public.staff_role_assignments a
                                      where a.role_id = r.id and a.revoked_at is null and a.division_id is not null) then
    raise exception 'MAKOLA_INVALID_INPUT: someone has this role in one division, and "See whole orders across divisions" covers them all'
      using errcode = 'P0001';
  end if;
  select coalesce(array_agg(permission_key order by permission_key), '{}') into v_before
  from public.role_permissions where role_id = r.id;
  if r.name = v_name and r.description is not distinct from v_description
     and v_before <@ v_keys and v_keys <@ v_before then
    return r.id;
  end if;
  update public.roles set name = v_name, description = v_description, scope = v_scope where id = r.id;
  delete from public.role_permissions where role_id = r.id and permission_key <> all (v_keys);
  insert into public.role_permissions (role_id, permission_key)
  select r.id, k from unnest(v_keys) k where k <> all (v_before);
  perform private.audit('role.updated', 'role', r.id,
    jsonb_build_object('name', r.name, 'description', r.description, 'permissions', to_jsonb(v_before)),
    jsonb_build_object('name', v_name, 'description', v_description,
                       'permissions', (select jsonb_agg(k order by k) from unnest(v_keys) k)));
  return r.id;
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
  v_gone text[] := '{}'::text[];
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
