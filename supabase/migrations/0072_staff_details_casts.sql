-- Two explicit casts that `pnpm db:lint` asks for, in the check of 0071 (ADR-086).
-- Nothing else changes.

create or replace function private.clean_staff_details(p_details jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_limits constant jsonb := '{"first_name": 39, "last_name": 39, "email": 254, "phone": 30, "job_title": 80,
    "start_date": 10, "employment_type": 20, "staff_number": 30, "emergency_name": 80, "emergency_phone": 30,
    "emergency_relationship": 40, "date_of_birth": 10, "address": 300, "notes": 1000}'::jsonb;
  v_key text;
  v_value text;
  v_date date;
  v_out jsonb := '{}'::jsonb;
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
