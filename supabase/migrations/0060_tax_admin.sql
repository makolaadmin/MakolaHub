-- Sales tax in Admin (owner request 2026-12-22). Until now public.tax_rates could only be
-- changed with SQL. The admin now sees every tax category with the rate in effect, changes
-- a rate and marks it as confirmed by the accountant.
--
-- Guard: platform-wide platform.manage ("Divisions, locations, outlets, tax categories and
-- rates, platform settings"; the admin only, with two-step verification). No new permission.
--
-- A rate is never rewritten: orders already store the rate they were charged
-- (order_items.tax_rate_bps), and the pricing function reads the row whose range holds now().
-- A new rate closes the current row at now() and adds a row from now(), so the history stays.
-- Only the "confirmed" mark and the note change in place.
--
-- tax_rates is owned by the cloud (0046, private.assert_cloud_owner): these functions write
-- in the cloud deployment; on a site server the trigger refuses with MAKOLA_NOT_OWNER.

-- The location whose rates Admin shows: one location for now (as api.audit_log does).
create function private.tax_location_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select l.id from public.locations l where l.is_active order by l.id limit 1;
$$;

create function private.require_tax_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.my_staff_id() is null or not private.has_platform_permission('platform.manage') then
    raise exception 'MAKOLA_FORBIDDEN: only the admin sees and changes sales tax, signed in with two-step verification'
      using errcode = 'P0001';
  end if;
end;
$$;

-- Every tax category with the rate in effect now at the location. A category without a
-- rate is listed with a null rate: orders for its items are refused until it has one.
create function api.tax_rates_admin()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l public.locations;
begin
  perform private.require_tax_admin();
  select * into l from public.locations where id = private.tax_location_id();
  if l.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no location' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'location_id', l.id,
    'location', l.name,
    'timezone', l.timezone,
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'tax_category_id', tc.id,
        'code', tc.code,
        'name', tc.name,
        'description', tc.description,
        'rate_bps', tr.rate_bps,
        'since', lower(tr.effective),
        'is_confirmed', coalesce(tr.is_confirmed, false),
        'note', tr.note) order by tc.name, tc.id)
      from public.tax_categories tc
      left join public.tax_rates tr
        on tr.tax_category_id = tc.id and tr.location_id = l.id and tr.effective @> now()), '[]'::jsonb));
end;
$$;

-- Sets the rate of one tax category at the location, in basis points (825 = 8.25%).
--   * the rate changes: the current row ends now and a new row starts now;
--   * only "confirmed" or the note changes: the current row is updated in place;
--   * nothing changes: nothing is written.
create function api.set_tax_rate(p_tax_category_id uuid, p_rate_bps integer, p_confirmed boolean, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_location uuid;
  c public.tax_categories;
  cur public.tax_rates;
  v_note text := nullif(btrim(p_note), '');
  v_now timestamptz := now();
  v_until timestamptz;
  v_id uuid;
  v_before jsonb;
  v_after jsonb;
begin
  perform private.require_tax_admin();
  if p_rate_bps is null or p_rate_bps < 0 or p_rate_bps > 10000 then
    raise exception 'MAKOLA_INVALID_INPUT: enter a rate from 0%% to 100%%' using errcode = 'P0001';
  end if;
  if p_confirmed is null then
    raise exception 'MAKOLA_INVALID_INPUT: say whether the rate is confirmed' using errcode = 'P0001';
  end if;
  if char_length(v_note) > 300 then
    raise exception 'MAKOLA_INVALID_INPUT: keep the note to 300 characters' using errcode = 'P0001';
  end if;
  v_location := private.tax_location_id();
  -- The category row is the lock: two changes to one category wait for each other.
  select * into c from public.tax_categories where id = p_tax_category_id for update;
  if c.id is null or v_location is null then
    raise exception 'MAKOLA_NOT_FOUND: no such tax category' using errcode = 'P0001';
  end if;

  select * into cur from public.tax_rates tr
  where tr.location_id = v_location and tr.tax_category_id = c.id and tr.effective @> v_now;
  v_after := jsonb_build_object('tax_category', c.code, 'rate_bps', p_rate_bps, 'is_confirmed', p_confirmed,
                                'note', v_note);
  if cur.id is not null then
    v_before := jsonb_build_object('rate_bps', cur.rate_bps, 'is_confirmed', cur.is_confirmed, 'note', cur.note);
  end if;

  if cur.id is not null and cur.rate_bps = p_rate_bps then
    if cur.is_confirmed = p_confirmed and cur.note is not distinct from v_note then
      return;
    end if;
    update public.tax_rates set is_confirmed = p_confirmed, note = v_note where id = cur.id;
    perform private.audit('tax.rate_confirmed', 'tax_rate', cur.id, v_before, v_after, null, v_location);
    return;
  end if;

  if cur.id is not null and lower(cur.effective) >= v_now then
    -- A rate that started at this very moment has no past to keep.
    update public.tax_rates set rate_bps = p_rate_bps, is_confirmed = p_confirmed, note = v_note where id = cur.id;
    v_id := cur.id;
  else
    if cur.id is not null then
      -- The new row keeps the end of the row it replaces (a rate scheduled to follow stays).
      v_until := upper(cur.effective);
      update public.tax_rates set effective = tstzrange(lower(cur.effective), v_now, '[)') where id = cur.id;
    else
      select min(lower(tr.effective)) into v_until from public.tax_rates tr
      where tr.location_id = v_location and tr.tax_category_id = c.id and lower(tr.effective) > v_now;
    end if;
    insert into public.tax_rates (location_id, tax_category_id, rate_bps, effective, is_confirmed, note)
    values (v_location, c.id, p_rate_bps, tstzrange(v_now, v_until, '[)'), p_confirmed, v_note)
    returning id into v_id;
  end if;
  perform private.audit('tax.rate_changed', 'tax_rate', v_id, v_before, v_after, null, v_location);
end;
$$;

revoke all on function
  private.tax_location_id(), private.require_tax_admin(),
  api.tax_rates_admin(), api.set_tax_rate(uuid, integer, boolean, text)
from public, anon, authenticated;
grant execute on function api.tax_rates_admin(), api.set_tax_rate(uuid, integer, boolean, text) to authenticated;
