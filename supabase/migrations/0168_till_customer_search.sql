-- 0168: the till finds a saved customer by name, phone or email (ADR-151).
--
-- Same function, same callers and same permission (customers.view at the till's location) as 0020:
-- nobody sees a customer they could not already find. New:
--   * an email finds its customer, from its first letters. Only the start counts, or "gmail" would
--     list everyone;
--   * 4 to 6 digits are the end of a number ("the last four"); from 7 they may be any part of it, as
--     before. Until now 4 digits matched anywhere, so an area code listed strangers;
--   * `found_by` says what matched (name, phone or email), so the till can show why a row is there;
--   * names that start with the search come first, and people found by email last;
--   * a search of only like wildcards finds nothing. Before, "%%" listed the first customers.
create or replace function api.pos_find_customers(p_location_id uuid, p_query text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_query text := btrim(coalesce(p_query, ''));
  v_name text := replace(replace(replace(v_query, chr(92), ''), '%', ''), '_', '');
  v_digits text := regexp_replace(v_query, '[^0-9]', '', 'g');
  v_phone text;
begin
  if private.my_staff_id() is null
     or not coalesce(p_location_id = any (private.my_locations('customers.view')), false) then
    raise exception 'MAKOLA_FORBIDDEN: looking up customers needs customers.view here' using errcode = 'P0001';
  end if;
  perform private.require_pos_unlocked();
  if char_length(v_name) < 2 or char_length(v_query) > 80 then
    return '[]'::jsonb;
  end if;
  -- Only digits and what people write between them: a phone number, or its end.
  if char_length(v_digits) >= 4 and v_digits = regexp_replace(v_query, '[\s()+.-]', '', 'g') then
    v_phone := case when char_length(v_digits) >= 7 then '%' || v_digits || '%' else '%' || v_digits end;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.full_name, 'phone', c.phone_e164, 'email', c.email,
                                        'blocked', c.blocked_at is not null, 'found_by', c.found_by)
                     order by c.place)
    from (
      select m.*, row_number() over (order by m.found_by = 'email', m.full_name ilike v_name || '%' desc nulls last,
                                              m.full_name, m.id) as place
      from (
        select c.id, c.full_name, c.phone_e164, c.email, c.blocked_at,
               case when c.phone_e164 like v_phone then 'phone'
                    when c.full_name ilike '%' || v_name || '%' then 'name'
                    when starts_with(lower(c.email::text), lower(v_query)) then 'email' end as found_by
        from public.customers c
        where c.merged_into_id is null
      ) m
      where m.found_by is not null
      order by place
      limit 8
    ) c), '[]'::jsonb);
end;
$$;
