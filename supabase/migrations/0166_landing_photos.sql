-- 0166: several photos at the top of the landing page and in its banner, and how they change
-- (ADR-149). In place of the single `photo` of 0164, which no database has saved a part with yet.

-- Up to five photos, how one gives way to the next, and how long each stays.
create function private.landing_photos(p jsonb, p_min integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_photo jsonb;
  v_name text;
  v_all jsonb := '[]'::jsonb;
begin
  for v_photo in select e from jsonb_array_elements(private.landing_list(p, 'photos', p_min, 5, 'photos')) e loop
    v_name := private.landing_picture(jsonb_build_object('photo', v_photo), 'photo');
    if v_name is null then
      raise exception 'MAKOLA_INVALID_INPUT: upload the picture again' using errcode = 'P0001';
    end if;
    if v_all @> jsonb_build_array(v_name) then
      raise exception 'MAKOLA_INVALID_INPUT: a photo can be in the list once' using errcode = 'P0001';
    end if;
    v_all := v_all || jsonb_build_array(v_name);
  end loop;
  if coalesce(p ->> 'transition', '') not in ('fade', 'slide', 'zoom') then
    raise exception 'MAKOLA_INVALID_INPUT: choose how the photos change' using errcode = 'P0001';
  end if;
  if coalesce(p ->> 'seconds', '') not in ('4', '6', '8', '10') then
    raise exception 'MAKOLA_INVALID_INPUT: choose how long each photo stays' using errcode = 'P0001';
  end if;
  return jsonb_build_object('photos', v_all, 'transition', p ->> 'transition', 'seconds', (p ->> 'seconds')::integer);
end;
$$;
revoke all on function private.landing_photos(jsonb, integer) from public, anon, authenticated;

-- One part as it is kept, or the first problem in it: as in 0164, with the photos above.
create or replace function private.landing_content(p_key text, p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_lines jsonb := '[]'::jsonb;
  v_line jsonb;
  c_middle constant jsonb := '["banner", "categories", "favorites"]'::jsonb;
begin
  case p_key
    when 'header' then
      perform private.assert_keys(p, array['tagline', 'links'], 'the header');
      return jsonb_build_object('tagline', private.jtext(p, 'tagline', 40), 'links', private.landing_links(p, 'links', 6, 24));
    when 'hero' then
      perform private.assert_keys(p, array['background', 'photos', 'transition', 'seconds', 'label', 'title', 'accent',
                                           'line', 'buttons'], 'the top');
      if coalesce(p ->> 'background', '') not in ('video', 'photos') then
        raise exception 'MAKOLA_INVALID_INPUT: choose the video or photos' using errcode = 'P0001';
      end if;
      return private.landing_photos(p, case when p ->> 'background' = 'photos' then 1 else 0 end) || jsonb_build_object(
        'background', p ->> 'background', 'label', private.jtext(p, 'label', 50),
        'title', private.landing_required(p, 'title', 60, 'enter the heading'), 'accent', private.jtext(p, 'accent', 40),
        'line', private.jtext(p, 'line', 140), 'buttons', private.landing_links(p, 'buttons', 2, 24));
    when 'categories' then
      perform private.assert_keys(p, array['title', 'items'], 'the categories');
      return jsonb_build_object('title', private.landing_required(p, 'title', 50, 'enter the heading'),
                                'items', private.landing_cards(p, 12));
    when 'favorites' then
      perform private.assert_keys(p, array['title', 'line', 'items'], 'the favorites');
      return jsonb_build_object('title', private.landing_required(p, 'title', 50, 'enter the heading'),
                                'line', private.jtext(p, 'line', 90), 'items', private.landing_cards(p, 8));
    when 'banner' then
      perform private.assert_keys(p, array['title', 'points', 'buttons', 'photos', 'transition', 'seconds', 'alt'], 'the banner');
      for v_line in select e from jsonb_array_elements(private.landing_list(p, 'points', 0, 8, 'points')) e loop
        v_lines := v_lines || jsonb_build_array(
          private.landing_required(jsonb_build_object('point', v_line), 'point', 30, 'fill in each point'));
      end loop;
      return private.landing_photos(p, 1) || jsonb_build_object(
        'title', private.landing_required(p, 'title', 50, 'enter the heading'), 'points', v_lines,
        'buttons', private.landing_links(p, 'buttons', 1, 24),
        'alt', private.landing_required(p, 'alt', 140, 'say what the picture shows'));
    when 'footer' then
      perform private.assert_keys(p, array['line', 'links', 'closing'], 'the footer');
      return jsonb_build_object('line', private.jtext(p, 'line', 100), 'links', private.landing_links(p, 'links', 8, 30),
                                'closing', private.jtext(p, 'closing', 60));
    when 'search' then
      perform private.assert_keys(p, array['title', 'description'], 'the search result');
      return jsonb_build_object('title', private.landing_required(p, 'title', 70, 'enter the title'),
                                'description', private.landing_required(p, 'description', 170, 'enter the description'));
    when 'layout' then
      -- The three parts that move and can be switched off; the top and the footer always show.
      perform private.assert_keys(p, array['order', 'off'], 'the layout');
      if coalesce((select jsonb_agg(e order by e #>> '{}') from jsonb_array_elements(p -> 'order') e), 'null') <> c_middle
         or not c_middle @> coalesce(p -> 'off', '[]'::jsonb) or jsonb_typeof(coalesce(p -> 'off', '[]'::jsonb)) <> 'array' then
        raise exception 'MAKOLA_INVALID_INPUT: the order names each part once' using errcode = 'P0001';
      end if;
      return jsonb_build_object('order', p -> 'order', 'off', coalesce(
        (select jsonb_agg(distinct e) from jsonb_array_elements(p -> 'off') e), '[]'::jsonb));
    else
      raise exception 'MAKOLA_INVALID_INPUT: the page has no such part' using errcode = 'P0001';
  end case;
end;
$$;
