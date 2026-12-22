-- The first admin of a new project (pre-deployment audit, 2026-12-22).
--
-- Staff are invited by an admin (api.create_staff_member), so a new project has
-- nobody who can invite the first one, and the development staff seed must never
-- reach a hosted project. scripts/create-first-admin.mjs creates that one account
-- with the secret key: the sign-in account through the Auth admin API, then this
-- function for the staff row and the platform_admin role.
--
-- It works only until a staff member has signed in and chosen a password: from then
-- on every account comes from Admin → Staff. Callable with the secret key only.

create function api.first_admin_needed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.staff_members where status <> 'invited');
$$;

create function api.create_first_admin(p_staff_member_id uuid, p_auth_user_id uuid, p_username text,
                                       p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text := lower(btrim(coalesce(p_username, '')));
begin
  -- Two runs at once must not both pass the check below.
  perform pg_advisory_xact_lock(hashtextextended('makola.first_admin', 0));
  if exists (select 1 from public.staff_members where status <> 'invited') then
    raise exception 'MAKOLA_FORBIDDEN: staff have signed in already; an admin invites new staff in Admin, Staff'
      using errcode = 'P0001';
  end if;
  perform private.check_new_staff_fields(v_username, p_display_name, '[{"role_key": "platform_admin"}]'::jsonb);
  if p_staff_member_id is null or not exists (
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
  perform private.add_staff_role(p_staff_member_id, 'platform_admin', null, null);
  perform private.audit('staff.first_admin_created', 'staff_member', p_staff_member_id, null,
                        jsonb_build_object('username', v_username, 'display_name', btrim(p_display_name)));
  return p_staff_member_id;
end;
$$;

revoke all on function api.first_admin_needed(), api.create_first_admin(uuid, uuid, text, text)
from public, anon, authenticated;
grant execute on function api.first_admin_needed(), api.create_first_admin(uuid, uuid, text, text) to service_role;
