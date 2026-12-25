-- Phase L (ADR-133), found by the first sign-in on a site: a shop server holds every
-- location (they are reference data), and a cashier whose role covers the whole
-- business opened the till for another location. A site works only for its own:
--
-- 1. At a site, a person's grants are narrowed to the site's location, so every
--    permission check, workspace and till follows (the cloud is unchanged).
-- 2. At a site, an order can only be placed at the site's location.

create or replace function private.my_grants()
returns table (permission_key text, division_location_id uuid, division_id uuid, location_id uuid,
               all_divisions boolean, all_locations boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select sm.id, private.staff_mfa_ok() as mfa_ok
    from public.staff_members sm
    where sm.auth_user_id = (select auth.uid())
      and private.is_staff_jwt()
      and sm.status = 'active'
      and not sm.must_change_password
      and private.staff_session_is_fresh()
  ), here as (
    select s.location_id from public.sites s where s.id = private.deployment_site_id()
  )
  select distinct g.permission_key, g.division_location_id, g.division_id, g.location_id,
         g.all_divisions, g.all_locations
  from me
  cross join lateral private.staff_member_grants(me.id) g
  where (not g.requires_mfa or me.mfa_ok)
    and (not exists (select 1 from here) or g.location_id = (select location_id from here));
$$;

create or replace function sync.check_order_location()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_site public.sites;
begin
  if private.deployment_site_id() is not null then
    if new.location_id is distinct from (select location_id from public.sites where id = private.deployment_site_id()) then
      raise exception 'MAKOLA_FORBIDDEN: this shop server takes orders only for its own location'
        using errcode = 'P0001';
    end if;
    return new;
  end if;
  v_site := sync.active_site(new.location_id);
  if v_site.id is null then
    return new;
  end if;
  if new.channel <> 'online' then
    raise exception 'MAKOLA_FORBIDDEN: this location runs on its own server now; use the till there'
      using errcode = 'P0001';
  end if;
  if v_site.last_contact_at is null or v_site.last_contact_at < now() - interval '2 minutes' then
    raise exception 'MAKOLA_OUTLET_CLOSED: online ordering at this shop is paused for a few minutes'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

select sync.guard_triggers();
