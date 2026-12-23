-- Clear access and custom roles (owner request 2026-12-22; ADR-082, FR-A-03).
--
-- 1. Every permission says, in plain words, what it is (label), which permissions it is
--    useless without (needs) and which app it is used in (apps: any one is enough). A
--    permission is never given without a screen to use it on: api.grant_staff_permission
--    and api.save_role add what is missing.
-- 2. The admin makes roles by ticking permissions (api.save_role, api.archive_role).
-- 3. api.staff_member returns every permission with where it comes from ("What they can do").
-- 4. The Kitchen and Store pages of Admin open for any permission that has a page there.

-- ── 1. What each permission is and needs ────────────────────────────────────
alter table public.permissions
  add column label text,
  add column needs text[] not null default '{}',
  add column apps text[] not null default '{}',
  -- Held only through the admin role: never in a custom role or an extra permission.
  add column admin_only boolean not null default false,
  -- False while no screen uses it yet (printing, until M3b).
  add column is_live boolean not null default true;

update public.permissions p
set label = v.label, needs = v.needs, apps = v.apps, admin_only = v.admin_only, is_live = v.is_live
from (values
  ('admin.access',               'Open Admin',                            '{}'::text[], '{}'::text[], false, true),
  ('pos.access',                 'Open the till',                         '{}', '{}', false, true),
  ('orders.view',                'See orders',                            '{}', '{admin.access,pos.access}', false, true),
  ('orders.fulfill',             'Accept and complete orders',            '{orders.view}', '{admin.access}', false, true),
  ('orders.cancel',              'Cancel orders not yet accepted',        '{orders.view}', '{admin.access,pos.access}', false, true),
  ('orders.cancel.after_accept', 'Cancel accepted orders',                '{orders.view}', '{admin.access,pos.access}', false, true),
  ('orders.pause_online',        'Pause online ordering',                 '{orders.view}', '{admin.access}', false, true),
  ('orders.view.all',            'See whole orders across divisions',     '{}', '{admin.access,pos.access}', false, true),
  ('pos.order.create',           'Take orders',                           '{}', '{pos.access}', false, true),
  ('pos.payment.record',         'Take payment',                          '{pos.order.create}', '{pos.access}', false, true),
  ('pos.order.override_cutoff',  'Take orders after the last-order time', '{pos.order.create}', '{pos.access}', false, true),
  ('pos.order.void_unpaid',      'Void unpaid orders',                    '{pos.order.create}', '{pos.access}', false, true),
  ('payments.view',              'See payment details',                   '{orders.view}', '{admin.access}', false, true),
  ('payments.refund',            'Refund payments',                       '{payments.view}', '{admin.access}', false, true),
  ('catalogue.view',             'See products',                          '{}', '{admin.access}', false, true),
  ('catalogue.availability',     'Mark items sold out',                   '{catalogue.view}', '{admin.access}', false, true),
  ('catalogue.edit',             'Add and edit products',                 '{catalogue.view}', '{admin.access}', false, true),
  ('catalogue.price',            'Change prices',                         '{catalogue.edit}', '{admin.access}', false, true),
  ('catalogue.archive',          'Archive products and categories',       '{catalogue.edit}', '{admin.access}', false, true),
  ('catalogue.shared.edit',      'Edit products both divisions sell',     '{catalogue.edit}', '{admin.access}', false, true),
  ('inventory.view',             'See stock',                             '{}', '{admin.access}', false, true),
  ('inventory.receive',          'Receive stock',                         '{inventory.view}', '{admin.access}', false, true),
  ('inventory.adjust',           'Adjust and count stock',                '{inventory.view}', '{admin.access}', false, true),
  ('customers.view',             'See customers',                         '{}', '{admin.access,pos.access}', false, true),
  ('customers.create',           'Add customers at the till',             '{pos.order.create}', '{pos.access}', false, true),
  ('customers.manage',           'Edit and block customers',              '{customers.view}', '{admin.access}', false, true),
  ('promotions.view',            'See promotions and rewards',            '{}', '{admin.access}', false, true),
  ('promotions.manage',          'Change promotions and rewards',         '{promotions.view}', '{admin.access}', false, true),
  ('reports.view',               'See sales reports',                     '{}', '{admin.access}', false, true),
  ('settings.view',              'See settings and hours',                '{}', '{admin.access}', false, true),
  ('settings.edit',              'Change settings and hours',             '{settings.view}', '{admin.access}', false, true),
  ('devices.view',               'See devices and displays',              '{}', '{admin.access}', false, true),
  ('devices.manage',             'Manage devices',                        '{devices.view}', '{admin.access}', false, true),
  ('displays.manage',            'Manage Kitchen displays',               '{devices.view}', '{admin.access}', false, true),
  ('print.view',                 'See the print queue',                   '{}', '{admin.access}', false, false),
  ('print.configure',            'Set up printers',                       '{print.view}', '{admin.access}', false, false),
  ('print.reprint',              'Reprint tickets',                       '{}', '{admin.access,pos.access}', false, false),
  ('staff.view',                 'See staff',                             '{}', '{admin.access}', false, true),
  ('staff.manage',               'Manage staff and roles',                '{staff.view}', '{admin.access}', true, true),
  ('platform.manage',            'Change platform settings',              '{}', '{admin.access}', true, true),
  ('audit.view',                 'See the audit log',                     '{platform.manage}', '{admin.access}', true, true)
) as v (key, label, needs, apps, admin_only, is_live)
where p.key = v.key;

alter table public.permissions
  alter column label set not null,
  add constraint permissions_label_check check (char_length(label) between 1 and 60);

-- p_keys and everything they need that p_held does not already give.
create function private.with_needed_permissions(p_keys text[], p_held text[] default '{}')
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v text[] := (select coalesce(array_agg(distinct k), '{}') from unnest(p_keys) k);
  v_more text[];
  v_apps text[];
begin
  loop
    select array_agg(distinct n) into v_more
    from public.permissions p, unnest(p.needs) n
    where p.key = any (v) and n <> all (v) and n <> all (p_held);
    exit when v_more is null;
    v := v || v_more;
  end loop;
  -- The single-app permissions first: they settle the app for those used in either.
  for v_apps in
    select p.apps from public.permissions p
    where p.key = any (v) and cardinality(p.apps) > 0
    order by cardinality(p.apps), p.key
  loop
    if not v_apps && (v || p_held) then
      v := v || v_apps[1];
    end if;
  end loop;
  return v;
end;
$$;

-- What an employee already holds over all of a division and location scope.
create function private.staff_holds_at(p_staff_member_id uuid, p_division_id uuid, p_location_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct s.permission_key), '{}')
  from (
    select rp.permission_key, a.division_id, a.location_id
    from public.staff_role_assignments a
    join public.role_permissions rp on rp.role_id = a.role_id
    where a.staff_member_id = p_staff_member_id and a.revoked_at is null
    union all
    select g.permission_key, g.division_id, g.location_id
    from public.staff_permission_grants g
    where g.staff_member_id = p_staff_member_id and g.revoked_at is null
      and (g.expires_at is null or g.expires_at > now())
  ) s
  where (s.division_id is null or s.division_id = p_division_id)
    and (s.location_id is null or s.location_id = p_location_id);
$$;

-- ── 2. Custom roles ─────────────────────────────────────────────────────────
alter table public.roles
  add column archived_at timestamptz,
  add constraint roles_system_not_archived check (not is_system or archived_at is null);
create unique index roles_live_name_idx on public.roles (lower(name)) where archived_at is null;

create function private.custom_role(p_role_id uuid)
returns public.roles
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.roles;
begin
  select * into r from public.roles where id = p_role_id and archived_at is null for update;
  if r.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no such role' using errcode = 'P0001';
  end if;
  if r.is_system then
    raise exception 'MAKOLA_INVALID_INPUT: ready-made roles cannot be changed; copy it instead' using errcode = 'P0001';
  end if;
  -- As private.staff_target: nobody changes their own access.
  if exists (select 1 from public.staff_role_assignments a
             where a.role_id = r.id and a.revoked_at is null and a.staff_member_id = private.my_staff_id()) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot change your own access; ask another admin' using errcode = 'P0001';
  end if;
  return r;
end;
$$;

-- Creates (p_role_id null) or changes a custom role. A change counts at once for everyone
-- who has the role. What the ticked permissions need is added.
create function api.save_role(p_role_id uuid, p_name text, p_description text, p_permission_keys text[])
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
                  then 'platform' else 'any' end;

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

-- Deleting a role hides it; past assignments and the audit log keep naming it.
create function api.archive_role(p_role_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.roles;
begin
  perform private.require_staff_admin();
  r := private.custom_role(p_role_id);
  if exists (select 1 from public.staff_role_assignments a where a.role_id = r.id and a.revoked_at is null) then
    raise exception 'MAKOLA_INVALID_INPUT: people still have this role; remove it from them first' using errcode = 'P0001';
  end if;
  update public.roles set archived_at = now() where id = r.id;
  perform private.audit('role.archived', 'role', r.id, jsonb_build_object('name', r.name), null);
end;
$$;

-- Every live role, what it gives and who has it (Admin → Roles and permissions).
create function api.staff_roles()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_staff_admin();
  return (
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'key', r.key, 'name', r.name, 'description', r.description, 'scope', r.scope,
      'is_system', r.is_system,
      'permissions', (select coalesce(jsonb_agg(rp.permission_key order by rp.permission_key), '[]')
                      from public.role_permissions rp where rp.role_id = r.id),
      'people', (select coalesce(jsonb_agg(jsonb_build_object(
                          'id', s.id, 'name', s.display_name, 'status', s.status,
                          'is_me', s.id = private.my_staff_id(), 'division', d.name, 'location', l.name)
                        order by lower(s.display_name), d.name nulls first), '[]')
                 from public.staff_role_assignments a
                 join public.staff_members s on s.id = a.staff_member_id
                 left join public.divisions d on d.id = a.division_id
                 left join public.locations l on l.id = a.location_id
                 where a.role_id = r.id and a.revoked_at is null)
    ) order by r.is_system, lower(r.name))
    from public.roles r where r.archived_at is null
  );
end;
$$;

-- ── Giving roles: custom ones too, archived ones never ──────────────────────
create or replace function private.add_staff_role(p_staff_member_id uuid, p_role_key text, p_division_id uuid, p_location_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.roles;
  v_id uuid;
begin
  -- Locked against a change of the role's scope, or its removal, at the same moment.
  select * into v_role from public.roles where key = p_role_key and archived_at is null for share;
  if v_role.id is null then
    raise exception 'MAKOLA_INVALID_INPUT: unknown role' using errcode = 'P0001';
  end if;
  perform private.check_role_scope(v_role, p_division_id, p_location_id);
  if exists (
    select 1 from public.staff_role_assignments a
    where a.staff_member_id = p_staff_member_id and a.role_id = v_role.id and a.revoked_at is null
      and a.division_id is not distinct from p_division_id and a.location_id is not distinct from p_location_id
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: they already have that role there' using errcode = 'P0001';
  end if;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id, granted_by)
  values (p_staff_member_id, v_role.id, p_division_id, p_location_id, private.my_staff_id())
  returning id into v_id;
  perform private.audit('staff.role_assigned', 'staff_member', p_staff_member_id, null,
                        jsonb_build_object('assignment_id', v_id, 'role', v_role.key,
                                           'division_id', p_division_id, 'location_id', p_location_id),
                        p_division_id, p_location_id);
  return v_id;
end;
$$;

create or replace function private.check_new_staff_fields(p_username text, p_display_name text, p_roles jsonb)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role jsonb;
  v_row public.roles;
begin
  if coalesce(p_username, '') !~ '^[a-z0-9][a-z0-9._-]{2,31}$' then
    raise exception 'MAKOLA_INVALID_INPUT: a username has 3 to 32 lower-case letters, digits, dots, dashes or underscores'
      using errcode = 'P0001';
  end if;
  if exists (select 1 from public.staff_members where username = p_username) then
    raise exception 'MAKOLA_INVALID_INPUT: that username is taken' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_display_name, ''))) not between 1 and 80 then
    raise exception 'MAKOLA_INVALID_INPUT: a name has 1 to 80 characters' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_roles) is distinct from 'array' or jsonb_array_length(p_roles) not between 1 and 10 then
    raise exception 'MAKOLA_INVALID_INPUT: give at least one role' using errcode = 'P0001';
  end if;
  for v_role in select * from jsonb_array_elements(p_roles) loop
    if jsonb_typeof(v_role) <> 'object' or exists (select 1 from jsonb_object_keys(v_role) k
                                                   where k not in ('role_key', 'division_id', 'location_id')) then
      raise exception 'MAKOLA_INVALID_INPUT: a role has role_key, division_id and location_id' using errcode = 'P0001';
    end if;
    select * into v_row from public.roles r where r.key = v_role ->> 'role_key' and r.archived_at is null;
    if v_row.id is null then
      raise exception 'MAKOLA_INVALID_INPUT: unknown role' using errcode = 'P0001';
    end if;
    perform private.check_role_scope(v_row, nullif(v_role ->> 'division_id', '')::uuid,
                                     nullif(v_role ->> 'location_id', '')::uuid);
  end loop;
end;
$$;

-- ── Giving one permission: with whatever it needs ───────────────────────────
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
  v_key text;
  v_id uuid;
  v_main uuid;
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
  -- The permission, then what it needs that they do not have there: same scope, reason and end.
  foreach v_key in array private.with_needed_permissions(
    array[p.key], private.staff_holds_at(v.id, p_division_id, p_location_id)) loop
    insert into public.staff_permission_grants (staff_member_id, permission_key, division_id, location_id,
                                                granted_by, reason, expires_at)
    values (v.id, v_key, p_division_id, p_location_id, private.my_staff_id(), v_reason, p_expires_at)
    returning id into v_id;
    if v_key = p.key then
      v_main := v_id;
    end if;
    perform private.audit('staff.permission_granted', 'staff_member', v.id, null,
                          jsonb_build_object('grant_id', v_id, 'permission', v_key, 'division_id', p_division_id,
                                             'location_id', p_location_id, 'reason', v_reason,
                                             'expires_at', p_expires_at),
                          p_division_id, p_location_id);
  end loop;
  return v_main;
end;
$$;

create or replace function api.staff_options()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_staff_admin();
  return jsonb_build_object(
    'roles', (select jsonb_agg(jsonb_build_object('key', r.key, 'name', r.name, 'scope', r.scope,
                                                   'description', r.description) order by r.name)
              from public.roles r where r.archived_at is null),
    'permissions', (select jsonb_agg(jsonb_build_object('key', p.key, 'module', p.module, 'label', p.label,
                                                         'description', p.description, 'scope', p.scope,
                                                         'requires_mfa', p.requires_mfa,
                                                         'cross_division', p.cross_division, 'needs', to_jsonb(p.needs),
                                                         'apps', to_jsonb(p.apps), 'admin_only', p.admin_only,
                                                         'is_live', p.is_live) order by p.module, p.key)
                    from public.permissions p),
    'divisions', (select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name)
                  from public.divisions d),
    'locations', (select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name) order by l.name)
                  from public.locations l where l.is_active)
  );
end;
$$;

-- ── 3. "What they can do" ───────────────────────────────────────────────────
-- Every permission: where it comes from (no source: they do not have it) and, for one they
-- have, what is still missing to use it somewhere they have it.
create function private.staff_access_json(p_staff_member_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with src as (
    select rp.permission_key, 'role' as kind, r.name, a.division_id, a.location_id, null::timestamptz as expires_at
    from public.staff_role_assignments a
    join public.roles r on r.id = a.role_id
    join public.role_permissions rp on rp.role_id = r.id
    where a.staff_member_id = p_staff_member_id and a.revoked_at is null
    union all
    select g.permission_key, 'extra', null, g.division_id, g.location_id, g.expires_at
    from public.staff_permission_grants g
    where g.staff_member_id = p_staff_member_id and g.revoked_at is null
      and (g.expires_at is null or g.expires_at > now())
  ),
  held as materialized (
    select distinct g.permission_key, g.division_location_id from private.staff_member_grants(p_staff_member_id) g
  )
  select jsonb_agg(jsonb_build_object(
    'key', p.key, 'module', p.module, 'label', p.label, 'requires_mfa', p.requires_mfa, 'is_live', p.is_live,
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object('kind', s.kind, 'name', s.name,
                                          'division_id', s.division_id, 'division', d.name,
                                          'location_id', s.location_id, 'location', l.name,
                                          'expires_at', s.expires_at)
                       order by s.kind desc, s.name, d.name nulls first, l.name nulls first)
      from src s
      left join public.divisions d on d.id = s.division_id
      left join public.locations l on l.id = s.location_id
      where s.permission_key = p.key and (not p.cross_division or s.division_id is null)), '[]'),
    'missing', coalesce((
      select jsonb_agg(m.label order by m.label)
      from public.permissions m
      where (m.key = any (p.needs) and exists (
               select 1 from held h where h.permission_key = p.key and not exists (
                 select 1 from held x where x.division_location_id = h.division_location_id and x.permission_key = m.key)))
         or (m.key = p.apps[1] and exists (
               select 1 from held h where h.permission_key = p.key and not exists (
                 select 1 from held x where x.division_location_id = h.division_location_id
                                        and x.permission_key = any (p.apps))))), '[]')
  ) order by p.module, p.key)
  from public.permissions p;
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
    'grants', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', g.id, 'permission_key', g.permission_key, 'description', p.description, 'label', p.label,
               'division_id', g.division_id, 'division', d.name, 'location_id', g.location_id, 'location', l.name,
               'reason', g.reason, 'expires_at', g.expires_at, 'granted_at', g.created_at,
               'granted_by', (select s.display_name from public.staff_members s where s.id = g.granted_by))
             order by g.created_at desc, p.label)
      from public.staff_permission_grants g
      join public.permissions p on p.key = g.permission_key
      left join public.divisions d on d.id = g.division_id
      left join public.locations l on l.id = g.location_id
      where g.staff_member_id = v.id and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())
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

-- ── 4. Any permission with a page under Kitchen or Store opens it ───────────
update public.workspaces
set required_any = '{catalogue.view,customers.view,inventory.view,orders.view,promotions.view,reports.view,settings.view,staff.view}'
where key in ('admin.kitchen', 'admin.store');

revoke all on function private.with_needed_permissions(text[], text[]) from public, anon, authenticated;
revoke all on function private.staff_holds_at(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function private.custom_role(uuid) from public, anon, authenticated;
revoke all on function private.staff_access_json(uuid) from public, anon, authenticated;
revoke all on function api.save_role(uuid, text, text, text[]) from public, anon, authenticated;
revoke all on function api.archive_role(uuid) from public, anon, authenticated;
revoke all on function api.staff_roles() from public, anon, authenticated;
grant execute on function api.save_role(uuid, text, text, text[]) to authenticated;
grant execute on function api.archive_role(uuid) to authenticated;
grant execute on function api.staff_roles() to authenticated;
