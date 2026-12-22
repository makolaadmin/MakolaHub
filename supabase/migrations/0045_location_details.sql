-- Business details in Admin (owner request 2026-12-21; ADR-075): the location's phone,
-- email, address and time zone, shown beside the Kitchen's opening hours. One location
-- serves every division there (Kitchen and Store), so changing its details needs
-- settings.edit at every active outlet of the location (a location manager or the
-- admin), with two-step verification like every settings.edit change. The currency
-- stays US dollars per outlet (shown, not edited).

alter table public.locations
  add column contact_email text
    constraint locations_contact_email_check
    check (contact_email is null or (length(contact_email) <= 254 and contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'));

-- US time zones offered in Admin (America only for now: US dollars, US addresses).
create function private.us_time_zones()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix',
               'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu'];
$$;

-- Whether the caller may change the location's details: settings.edit at all of its active outlets.
create function private.can_edit_location(p_location_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.my_staff_id() is not null
     and exists (select 1 from public.division_locations dl where dl.location_id = p_location_id and dl.is_active)
     and not exists (select 1 from public.division_locations dl
                     where dl.location_id = p_location_id and dl.is_active
                       and not (dl.id = any ((select private.my_outlets('settings.edit'))::uuid[])));
$$;

-- The details of the outlet's location, for anyone who may view the outlet's settings.
create function api.location_details(p_division_location_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.division_locations;
  l public.locations;
begin
  select * into v from public.division_locations where id = p_division_location_id;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any ((select private.my_outlets('settings.view'))::uuid[])
             or v.id = any ((select private.my_outlets('orders.view'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: viewing the business details needs settings.view or orders.view at this outlet'
      using errcode = 'P0001';
  end if;
  select * into l from public.locations where id = v.location_id;
  return jsonb_build_object(
    'location_id', l.id,
    'name', l.name,
    'phone_e164', l.phone_e164,
    'contact_email', l.contact_email,
    'address_line1', l.address_line1,
    'address_line2', l.address_line2,
    'city', l.city,
    'region', l.region,
    'postal_code', l.postal_code,
    'country', l.country,
    'timezone', l.timezone,
    'currency', v.currency,
    'time_zones', to_jsonb(private.us_time_zones()),
    'can_edit', private.can_edit_location(l.id));
end;
$$;

-- Saves the location's details: {phone_e164, contact_email, address_line1, address_line2,
-- city, region, postal_code, timezone}. Every key is required (null clears the optional ones).
create function api.save_location_details(p_division_location_id uuid, p_details jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations;
  l public.locations;
  v_phone text := nullif(btrim(p_details ->> 'phone_e164'), '');
  v_email text := nullif(lower(btrim(p_details ->> 'contact_email')), '');
  v_line1 text := nullif(btrim(p_details ->> 'address_line1'), '');
  v_line2 text := nullif(btrim(p_details ->> 'address_line2'), '');
  v_city text := nullif(btrim(p_details ->> 'city'), '');
  v_region text := upper(nullif(btrim(p_details ->> 'region'), ''));
  v_postal text := nullif(btrim(p_details ->> 'postal_code'), '');
  v_tz text := nullif(btrim(p_details ->> 'timezone'), '');
  v_before jsonb;
  v_after jsonb;
begin
  select * into v from public.division_locations where id = p_division_location_id;
  if v.id is null or not private.can_edit_location(v.location_id) then
    raise exception 'MAKOLA_FORBIDDEN: changing the business details needs settings.edit at every outlet of the location'
      using errcode = 'P0001';
  end if;
  if p_details is null or jsonb_typeof(p_details) <> 'object' then
    raise exception 'MAKOLA_INVALID_INPUT: give the business details' using errcode = 'P0001';
  end if;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'MAKOLA_INVALID_INPUT: enter a valid phone number' using errcode = 'P0001';
  end if;
  if v_email is not null and (length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'MAKOLA_INVALID_INPUT: enter a valid email address' using errcode = 'P0001';
  end if;
  if v_line1 is null or length(v_line1) > 120 or length(coalesce(v_line2, '')) > 120 then
    raise exception 'MAKOLA_INVALID_INPUT: enter the street address (up to 120 characters)' using errcode = 'P0001';
  end if;
  if v_city is null or length(v_city) > 80 then
    raise exception 'MAKOLA_INVALID_INPUT: enter the city' using errcode = 'P0001';
  end if;
  if v_region is null or v_region !~ '^[A-Z]{2}$' then
    raise exception 'MAKOLA_INVALID_INPUT: enter the state as two letters, for example TX' using errcode = 'P0001';
  end if;
  if v_postal is null or v_postal !~ '^[0-9]{5}(-[0-9]{4})?$' then
    raise exception 'MAKOLA_INVALID_INPUT: enter a 5-digit ZIP code' using errcode = 'P0001';
  end if;
  if v_tz is null or not (v_tz = any (private.us_time_zones())) then
    raise exception 'MAKOLA_INVALID_INPUT: choose a US time zone' using errcode = 'P0001';
  end if;

  select * into l from public.locations where id = v.location_id for update;
  v_before := jsonb_build_object('phone_e164', l.phone_e164, 'contact_email', l.contact_email,
    'address_line1', l.address_line1, 'address_line2', l.address_line2, 'city', l.city, 'region', l.region,
    'postal_code', l.postal_code, 'timezone', l.timezone);
  v_after := jsonb_build_object('phone_e164', v_phone, 'contact_email', v_email,
    'address_line1', v_line1, 'address_line2', v_line2, 'city', v_city, 'region', v_region,
    'postal_code', v_postal, 'timezone', v_tz);
  if v_before = v_after then
    return;
  end if;

  update public.locations set phone_e164 = v_phone, contact_email = v_email, address_line1 = v_line1,
    address_line2 = v_line2, city = v_city, region = v_region, postal_code = v_postal, timezone = v_tz,
    updated_at = now()
  where id = l.id;
  perform private.audit('location.details_saved', 'location', l.id, v_before, v_after, null, l.id);
end;
$$;

revoke all on function
  private.us_time_zones(), private.can_edit_location(uuid),
  api.location_details(uuid), api.save_location_details(uuid, jsonb)
from public, anon, authenticated;
grant execute on function api.location_details(uuid), api.save_location_details(uuid, jsonb) to authenticated;
