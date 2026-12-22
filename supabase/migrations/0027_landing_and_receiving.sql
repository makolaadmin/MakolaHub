-- 0027 — Landing by role, and receiving as its own permission (ADR-059).
--
-- 1. Receiving a delivery is no longer part of inventory.adjust (sensitive, MFA):
--    inventory.receive is an ordinary permission, so a cashier given it by an
--    individual grant does not need an authenticator. Adjusting stock keeps MFA.
-- 2. api.my_workspaces() says, per instance, whether the caller's roles alone
--    open it (`via_role`). Sign-in lands staff on an application their roles
--    open; access that comes only from an individual grant appears in the app
--    switcher but never decides where they land.

-- ---------------------------------------------------------------------------
-- 1. inventory.receive
-- ---------------------------------------------------------------------------
insert into public.permissions (key, module, description, scope, is_sensitive, requires_mfa, cross_division) values
  ('inventory.receive', 'inventory', 'Record deliveries received against purchase orders', 'outlet', false, false, false);

update public.permissions
set description = 'Adjust stock: corrections, write-offs and count results'
where key = 'inventory.adjust';

-- The roles that already hold the inventory module (0003): platform admin and division manager.
insert into public.role_permissions (role_id, permission_key)
select r.id, 'inventory.receive'
from public.roles r
where r.key in ('platform_admin', 'division_manager')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 2. Workspace instances from roles alone
-- ---------------------------------------------------------------------------
-- The same rules as private.staff_workspace_instances (0010), with the option of
-- counting role permissions only (no individual grants).
create function private.workspace_instances_from(p_staff_member_id uuid, p_mfa_ok boolean, p_roles_only boolean)
returns table (workspace_key text, division_id uuid, location_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  with scopes as (
    select rp.permission_key, a.division_id, a.location_id
    from public.staff_role_assignments a
    join public.role_permissions rp on rp.role_id = a.role_id
    where a.staff_member_id = p_staff_member_id and a.revoked_at is null
    union
    select gr.permission_key, gr.division_id, gr.location_id
    from public.staff_permission_grants gr
    where not p_roles_only
      and gr.staff_member_id = p_staff_member_id
      and gr.revoked_at is null
      and (gr.expires_at is null or gr.expires_at > now())
  ),
  g as (
    select distinct
      p.key as permission_key, dl.id as division_location_id, dl.location_id,
      s.division_id is null as all_divisions, s.location_id is null as all_locations
    from scopes s
    join public.permissions p on p.key = s.permission_key
    join public.division_locations dl
      on (s.division_id is null or dl.division_id = s.division_id)
     and (s.location_id is null or dl.location_id = s.location_id)
    where (not p.cross_division or s.division_id is null)
      and (p_mfa_ok or not p.requires_mfa)
  ),
  candidates as (
    select w.key, w.instance_scope, w.required_all, w.required_any,
           dl.id as division_location_id, dl.division_id, dl.location_id
    from public.workspaces w
    join public.division_locations dl on dl.is_active
    join public.divisions d on d.id = dl.division_id and d.is_active
    join public.locations l on l.id = dl.location_id and l.is_active
    where w.instance_scope = 'outlet' and (w.division_code is null or d.code = w.division_code)
    union all
    select w.key, w.instance_scope, w.required_all, w.required_any, null, null, l.id
    from public.workspaces w
    join public.locations l on l.is_active
    where w.instance_scope = 'location'
    union all
    select w.key, w.instance_scope, w.required_all, w.required_any, null, null, null
    from public.workspaces w
    where w.instance_scope = 'none'
  )
  select c.key, c.division_id, c.location_id
  from candidates c
  where not exists (
      select 1 from unnest(c.required_all) k(key)
      where not exists (
        select 1 from g
        where g.permission_key = k.key
          and case c.instance_scope
                when 'outlet' then g.division_location_id = c.division_location_id
                when 'location' then g.location_id = c.location_id
                else g.all_divisions and g.all_locations
              end))
    and (cardinality(c.required_any) = 0 or exists (
      select 1 from g
      where g.permission_key = any (c.required_any)
        and case c.instance_scope
              when 'outlet' then g.division_location_id = c.division_location_id
              when 'location' then g.location_id = c.location_id
              else g.all_divisions and g.all_locations
            end));
$$;

revoke all on function private.workspace_instances_from(uuid, boolean, boolean) from public, anon, authenticated;

create or replace function api.my_workspaces()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select sm.id, sm.default_workspace_key, sm.default_division_id, sm.default_location_id
    from public.staff_members sm
    where sm.id = private.my_live_staff_member() and sm.status = 'active'
  ),
  by_role as (
    select r.workspace_key, r.division_id, r.location_id
    from me cross join lateral private.workspace_instances_from(me.id, private.staff_mfa_ok(), true) r
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'key', w.key,
      'app', w.app,
      'path', w.path,
      'label', w.label,
      'description', w.description,
      'division_id', i.division_id,
      'division_code', d.code,
      'division_name', d.name,
      'location_id', i.location_id,
      'location_name', l.name,
      'status', case w.availability when 'live' then 'available' else 'planned' end,
      'is_default', me.default_workspace_key = w.key
                    and me.default_division_id is not distinct from i.division_id
                    and me.default_location_id is not distinct from i.location_id,
      'via_role', exists (
        select 1 from by_role b
        where b.workspace_key = i.workspace_key
          and b.division_id is not distinct from i.division_id
          and b.location_id is not distinct from i.location_id)
    ) order by w.sort_order, d.code nulls first, l.name nulls first), '[]'::jsonb)
  from me
  cross join lateral private.staff_workspace_instances(me.id, private.staff_mfa_ok()) i
  join public.workspaces w on w.key = i.workspace_key
  left join public.divisions d on d.id = i.division_id
  left join public.locations l on l.id = i.location_id;
$$;
