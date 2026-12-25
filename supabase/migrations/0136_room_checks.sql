-- Room checks (ADR-108 A3, ADR-128). The tables have been here since 0097; these are the
-- functions that walk them. A check is one place at a time: starting one lists what the
-- register says is there (retired assets left out), and anyone who may check rooms there
-- works on that same list until it is finished or given up. A scan is sent with a key the
-- browser makes, so one sent again after a lost connection counts once and gets the first
-- answer back. Something found that belongs elsewhere is "extra" and can be moved in with an
-- ordinary move that names the check. Nothing is deleted.

-- ── Reading ────────────────────────────────────────────────────────────────────────────────
-- A check for someone who may do `p_permission` at its location.
create function private.asset_check_for(p_id uuid, p_permission text, p_lock boolean default false)
returns public.asset_checks
language plpgsql security definer set search_path = '' as $$
declare
  v public.asset_checks;
begin
  if p_lock then
    select * into v from public.asset_checks where id = p_id for update;
  else
    select * into v from public.asset_checks where id = p_id;
  end if;
  if not found or not private.asset_can(v.location_id, 'assets.view') then
    raise exception 'MAKOLA_NOT_FOUND: there is no such room check' using errcode = 'P0001';
  end if;
  if p_permission <> 'assets.view' and not private.asset_can(v.location_id, p_permission) then
    raise exception 'MAKOLA_FORBIDDEN: this needs %', p_permission using errcode = 'P0001';
  end if;
  return v;
end;
$$;
revoke all on function private.asset_check_for(uuid, text, boolean) from public, anon, authenticated;

-- What a check has come to: pieces listed and found, assets missing and extra, unknown labels.
create function private.asset_check_counts(p_check_id uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'listed', coalesce(sum(l.expected), 0),
    'found', coalesce(sum(least(l.found, l.expected)), 0),
    'missing', count(*) filter (where l.found < l.expected),
    'missing_pieces', coalesce(sum(greatest(l.expected - l.found, 0)), 0),
    'extra', count(*) filter (where l.expected = 0 and l.found > 0),
    'unknown', (select count(*) from public.asset_check_codes c where c.check_id = p_check_id))
  from public.asset_check_lines l where l.check_id = p_check_id;
$$;
revoke all on function private.asset_check_counts(uuid) from public, anon, authenticated;

create function private.asset_check_head(p public.asset_checks)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'state', p.state, 'location_id', p.location_id,
    'place', jsonb_build_object('id', pl.id, 'name', pl.name),
    'started_at', p.started_at, 'started_by', private.staff_name(p.started_by),
    'finished_at', p.finished_at, 'finished_by', private.staff_name(p.finished_by),
    'counts', private.asset_check_counts(p.id))
  from public.places pl where pl.id = p.place_id;
$$;
revoke all on function private.asset_check_head(public.asset_checks) from public, anon, authenticated;

-- One check with every line and unknown label. No money: a check never shows costs.
create function api.asset_check(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.asset_checks := private.asset_check_for(p_id, 'assets.view');
begin
  return private.asset_check_head(v) || jsonb_build_object(
    'can_check', v.state = 'open' and private.asset_can(v.location_id, 'assets.check'),
    'can_move', v.state = 'open' and private.asset_can(v.location_id, 'assets.move'),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
          'asset_id', a.id, 'tag', a.tag, 'name', a.name,
          'category', (select c.name from public.asset_categories c where c.id = a.category_id),
          'quantity', a.quantity, 'status', a.status, 'version', a.version,
          'expected', l.expected, 'found', l.found, 'by_hand', l.by_hand,
          'found_by', private.staff_name(l.found_by), 'found_at', l.found_at,
          'listed_place', (select pl.name from public.places pl where pl.id = l.listed_place_id),
          'listed_here', l.listed_place_id = v.place_id,
          'elsewhere', a.location_id <> v.location_id,
          'moved_here', l.moved_here)
        order by l.expected = 0, a.tag)
      from public.asset_check_lines l join public.assets a on a.id = l.asset_id
      where l.check_id = v.id), '[]'::jsonb),
    'codes', coalesce((
      select jsonb_agg(jsonb_build_object('code', c.code, 'seen_at', c.seen_at) order by c.seen_at)
      from public.asset_check_codes c where c.check_id = v.id), '[]'::jsonb));
end;
$$;
revoke all on function api.asset_check(uuid) from public, anon;
grant execute on function api.asset_check(uuid) to authenticated;

-- The checks of a location: those going on, then the latest 50 that ended.
create function api.asset_checks(p_location_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.asset_can(p_location_id, 'assets.view') then
    raise exception 'MAKOLA_FORBIDDEN: this needs assets.view' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'open', coalesce((select jsonb_agg(private.asset_check_head(c) order by c.started_at desc)
                      from public.asset_checks c where c.location_id = p_location_id and c.state = 'open'),
                     '[]'::jsonb),
    'ended', coalesce((select jsonb_agg(private.asset_check_head(c) order by c.finished_at desc)
                       from public.asset_checks c
                       where c.id in (select e.id from public.asset_checks e
                                      where e.location_id = p_location_id and e.state <> 'open'
                                      order by e.finished_at desc limit 50)), '[]'::jsonb));
end;
$$;
revoke all on function api.asset_checks(uuid) from public, anon;
grant execute on function api.asset_checks(uuid) to authenticated;

-- ── Starting or joining ────────────────────────────────────────────────────────────────────
create function api.start_asset_check(p_place_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_place public.places;
  v_id uuid;
begin
  select * into v_place from public.places where id = p_place_id;
  if not found or not private.asset_can(v_place.location_id, 'assets.check') then
    raise exception 'MAKOLA_FORBIDDEN: checking a room needs assets.check there' using errcode = 'P0001';
  end if;
  select id into v_id from public.asset_checks where place_id = p_place_id and state = 'open';
  if v_id is not null then
    return jsonb_build_object('id', v_id, 'joined', true);
  end if;
  if not v_place.is_active then
    raise exception 'MAKOLA_INVALID_INPUT: % is switched off', v_place.name using errcode = 'P0001';
  end if;
  insert into public.asset_checks (location_id, place_id, started_by)
  values (v_place.location_id, v_place.id, private.my_staff_id())
  on conflict (place_id) where state = 'open' do nothing
  returning id into v_id;
  if v_id is null then
    -- Someone else started it a moment ago: join theirs.
    select id into v_id from public.asset_checks where place_id = p_place_id and state = 'open';
    return jsonb_build_object('id', v_id, 'joined', true);
  end if;
  -- The list as the register has it now. Retired assets are left out.
  insert into public.asset_check_lines (check_id, asset_id, expected)
  select v_id, a.id, a.quantity from public.assets a
  where a.place_id = v_place.id and a.location_id = v_place.location_id and a.status <> 'retired';
  perform private.audit('asset.check_started', 'asset_check', v_id, null,
                        jsonb_build_object('place', v_place.name, 'counts', private.asset_check_counts(v_id)),
                        null, v_place.location_id);
  return jsonb_build_object('id', v_id, 'joined', false);
end;
$$;
revoke all on function api.start_asset_check(uuid) from public, anon;
grant execute on function api.start_asset_check(uuid) to authenticated;

-- ── Scanning ───────────────────────────────────────────────────────────────────────────────
-- A label scanned or typed (`code`), or a listed asset ticked without its label (`asset_id`
-- with `by_hand`). Each adds one piece. `scan_key` is made by the browser: the same key sent
-- again returns the first answer and changes nothing.
create function api.scan_asset_check(p jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_check public.asset_checks;
  v_key uuid := private.juuid(p, 'scan_key');
  v_code text := btrim(coalesce(private.jtext(p, 'code', 200), ''));
  v_by_hand boolean := coalesce(private.jbool(p, 'by_hand'), false);
  v_asset public.assets;
  v_line public.asset_check_lines;
  v_result jsonb;
begin
  perform private.assert_keys(p, array['check_id', 'scan_key', 'code', 'asset_id', 'by_hand'], 'a scan');
  if v_key is null then
    raise exception 'MAKOLA_INVALID_INPUT: scan_key is required' using errcode = 'P0001';
  end if;
  -- Scans of one check wait for each other, so two people never count the same piece at once.
  v_check := private.asset_check_for(private.juuid(p, 'check_id'), 'assets.check', true);
  select s.result into v_result from public.asset_check_scans s
  where s.check_id = v_check.id and s.scan_key = v_key;
  if found then
    return v_result;
  end if;
  if v_check.state <> 'open' then
    raise exception 'MAKOLA_INVALID_INPUT: this room check has ended' using errcode = 'P0001';
  end if;

  if v_by_hand then
    -- Only what the check lists can be ticked by hand: anything else must show its label.
    select a.* into v_asset from public.assets a
    join public.asset_check_lines l on l.asset_id = a.id and l.check_id = v_check.id
    where a.id = private.juuid(p, 'asset_id');
    if not found then
      raise exception 'MAKOLA_INVALID_INPUT: only what this check lists can be ticked by hand' using errcode = 'P0001';
    end if;
  else
    if char_length(v_code) = 0 then
      raise exception 'MAKOLA_INVALID_INPUT: scan or type a label' using errcode = 'P0001';
    end if;
    select a.* into v_asset from public.assets a where a.tag = private.asset_tag_in(v_code);
    -- An asset of another location stays unknown to someone who may not see it.
    if found and v_asset.location_id <> v_check.location_id
       and not private.asset_can(v_asset.location_id, 'assets.view') then
      v_asset := null;
    end if;
  end if;

  if v_asset.id is null then
    insert into public.asset_check_codes (check_id, code) values (v_check.id, v_code) on conflict do nothing;
    v_result := jsonb_build_object('outcome', 'unknown', 'code', v_code);
  elsif v_asset.status = 'retired' and not exists (
    select 1 from public.asset_check_lines l where l.check_id = v_check.id and l.asset_id = v_asset.id) then
    -- A retired asset is not counted; its label is kept with the unknown ones.
    insert into public.asset_check_codes (check_id, code) values (v_check.id, v_asset.tag) on conflict do nothing;
    v_result := jsonb_build_object('outcome', 'retired', 'code', v_asset.tag,
                                   'asset', jsonb_build_object('id', v_asset.id, 'tag', v_asset.tag, 'name', v_asset.name));
  else
    insert into public.asset_check_lines (check_id, asset_id, expected, listed_place_id)
    values (v_check.id, v_asset.id, 0, v_asset.place_id)
    on conflict (check_id, asset_id) do nothing;
    update public.asset_check_lines l
    set found = least(l.found + 1, 99999),
        -- Ticked without its label until a scan of the label says otherwise.
        by_hand = case when v_by_hand then l.found = 0 or l.by_hand else false end,
        found_by = coalesce(l.found_by, private.my_staff_id()),
        found_at = coalesce(l.found_at, now())
    where l.check_id = v_check.id and l.asset_id = v_asset.id
    returning * into v_line;
    v_result := jsonb_build_object(
      'outcome', case when v_line.expected = 0 then 'extra'
                      when v_line.found > v_line.expected then 'more'
                      else 'found' end,
      'asset', jsonb_build_object('id', v_asset.id, 'tag', v_asset.tag, 'name', v_asset.name),
      'found', v_line.found, 'expected', v_line.expected,
      'listed_place', (select pl.name from public.places pl where pl.id = v_line.listed_place_id));
  end if;

  insert into public.asset_check_scans (check_id, scan_key, result) values (v_check.id, v_key, v_result);
  return v_result;
end;
$$;
revoke all on function api.scan_asset_check(jsonb) from public, anon;
grant execute on function api.scan_asset_check(jsonb) to authenticated;

-- How many pieces of a line are here, counted by hand (a group of chairs, or a scan too many).
create function api.count_asset_check(p jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_check public.asset_checks;
  v_found bigint := private.jint(p, 'found');
  v_line public.asset_check_lines;
begin
  perform private.assert_keys(p, array['check_id', 'asset_id', 'found'], 'a count');
  v_check := private.asset_check_for(private.juuid(p, 'check_id'), 'assets.check', true);
  if v_check.state <> 'open' then
    raise exception 'MAKOLA_INVALID_INPUT: this room check has ended' using errcode = 'P0001';
  end if;
  if v_found is null or v_found < 0 or v_found > 99999 then
    raise exception 'MAKOLA_INVALID_INPUT: found: give a number from 0 to 99999' using errcode = 'P0001';
  end if;
  update public.asset_check_lines l
  set found = v_found,
      by_hand = case when v_found = 0 then false when l.found = 0 then true else l.by_hand end,
      found_by = case when v_found > 0 then coalesce(l.found_by, private.my_staff_id()) end,
      found_at = case when v_found > 0 then coalesce(l.found_at, now()) end
  where l.check_id = v_check.id and l.asset_id = private.juuid(p, 'asset_id')
  returning * into v_line;
  if not found then
    raise exception 'MAKOLA_INVALID_INPUT: this check has no such line' using errcode = 'P0001';
  end if;
  return jsonb_build_object('found', v_line.found, 'expected', v_line.expected, 'by_hand', v_line.by_hand);
end;
$$;
revoke all on function api.count_asset_check(jsonb) from public, anon;
grant execute on function api.count_asset_check(jsonb) to authenticated;

-- ── Moving in what was found ───────────────────────────────────────────────────────────────
-- An extra asset moved to the check's place: an ordinary move (assets.move at both
-- locations, the version, a split when only some of a group are here) that names the check.
create function api.move_into_asset_check(p jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_check public.asset_checks;
  v_line public.asset_check_lines;
  v_asset public.assets;
  v_place text;
  v_moved jsonb;
begin
  perform private.assert_keys(p, array['check_id', 'asset_id', 'version'], 'a move into a room check');
  v_check := private.asset_check_for(private.juuid(p, 'check_id'), 'assets.check', true);
  if v_check.state <> 'open' then
    raise exception 'MAKOLA_INVALID_INPUT: this room check has ended' using errcode = 'P0001';
  end if;
  select * into v_line from public.asset_check_lines l
  where l.check_id = v_check.id and l.asset_id = private.juuid(p, 'asset_id') for update;
  if not found or v_line.expected > 0 or v_line.found = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: only something found here that belongs elsewhere can be moved in'
      using errcode = 'P0001';
  end if;
  if v_line.moved_here then
    raise exception 'MAKOLA_INVALID_INPUT: it has been moved here already' using errcode = 'P0001';
  end if;
  select * into v_asset from public.assets where id = v_line.asset_id;
  select name into v_place from public.places where id = v_check.place_id;
  v_moved := api.move_asset(jsonb_build_object(
    'id', v_asset.id, 'version', private.jint(p, 'version'),
    'quantity', least(v_line.found, v_asset.quantity),
    'location_id', v_check.location_id, 'place_id', v_check.place_id,
    -- A division or a person belongs to one location: they stay only when it does.
    'division_id', case when v_asset.location_id = v_check.location_id then v_asset.division_id end,
    'assigned_staff_id', case when v_asset.location_id = v_check.location_id then v_asset.assigned_staff_id end,
    'check_id', v_check.id,
    'note', left('Found in the room check of ' || v_place, 300)));
  update public.asset_check_lines set moved_here = true
  where check_id = v_check.id and asset_id = v_asset.id;
  return v_moved;
end;
$$;
revoke all on function api.move_into_asset_check(jsonb) from public, anon;
grant execute on function api.move_into_asset_check(jsonb) to authenticated;

-- ── Ending ─────────────────────────────────────────────────────────────────────────────────
-- `how`: finished (what was found is the result, kept in each asset's history) or given_up
-- (it stops, and says nothing about the assets).
create function api.end_asset_check(p jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_check public.asset_checks;
  v_how text := private.jtext(p, 'how', 20);
begin
  perform private.assert_keys(p, array['id', 'how'], 'ending a room check');
  if v_how is null or v_how not in ('finished', 'given_up') then
    raise exception 'MAKOLA_INVALID_INPUT: how: finished or given_up' using errcode = 'P0001';
  end if;
  v_check := private.asset_check_for(private.juuid(p, 'id'), 'assets.check', true);
  if v_check.state <> 'open' then
    raise exception 'MAKOLA_INVALID_INPUT: this room check has ended' using errcode = 'P0001';
  end if;
  update public.asset_checks
  set state = v_how::public.asset_check_state, finished_by = private.my_staff_id(), finished_at = now()
  where id = v_check.id
  returning * into v_check;
  perform private.audit(case when v_how = 'finished' then 'asset.check_finished' else 'asset.check_given_up' end,
                        'asset_check', v_check.id, null,
                        jsonb_build_object('place', (select pl.name from public.places pl where pl.id = v_check.place_id),
                                           'counts', private.asset_check_counts(v_check.id)),
                        null, v_check.location_id);
  return private.asset_check_head(v_check);
end;
$$;
revoke all on function api.end_asset_check(jsonb) from public, anon;
grant execute on function api.end_asset_check(jsonb) to authenticated;
