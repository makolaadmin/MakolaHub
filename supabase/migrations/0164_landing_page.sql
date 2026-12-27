-- 0164: the landing page is set in Admin → Administration → Landing page (ADR-149).
--
-- One row for each part of the page. A part nobody has saved has no row, and the app shows the
-- words and pictures it was launched with (apps/web/src/lib/landing). A save sends one whole
-- part; every field is checked here, and only known fields are kept. No colour, size or font
-- settings: the page decides how it looks.
--
-- A category is named by its division and slug ('kitchen/beef'), which never change once it is
-- made. One that is hidden or archived later is simply left out by the page.

create table public.landing_sections (
  key text primary key
    check (key in ('header', 'hero', 'categories', 'favorites', 'banner', 'footer', 'search', 'layout')),
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  version integer not null default 1 check (version > 0),
  updated_by uuid references public.staff_members (id),
  updated_at timestamptz not null default now()
);
comment on table public.landing_sections is
  'The landing page''s words, pictures and links, set in Admin (ADR-149); reached only through api functions';
create index landing_sections_updated_by_idx on public.landing_sections (updated_by);
alter table public.landing_sections enable row level security;
revoke all on public.landing_sections from anon, authenticated;

insert into sync.ownership_rules (table_name, rule, note) values
  ('landing_sections', 'cloud_only', 'Shown only on the websites (ADR-149)');
create trigger landing_sections_cloud_owner before insert or update or delete on public.landing_sections
  for each statement execute function private.assert_cloud_owner();

-- ── Checks ────────────────────────────────────────────────────────────────────────────────
-- A line of text the page cannot do without.
create function private.landing_required(p jsonb, k text, p_max integer, p_what text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := private.jtext(p, k, p_max);
begin
  if v is null then
    raise exception 'MAKOLA_INVALID_INPUT: %', p_what using errcode = 'P0001';
  end if;
  return v;
end;
$$;
revoke all on function private.landing_required(jsonb, text, integer, text) from public, anon, authenticated;

-- A list of objects, of a length the page has room for.
create function private.landing_list(p jsonb, k text, p_min integer, p_max integer, p_what text)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v jsonb := coalesce(p -> k, '[]'::jsonb);
begin
  if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) not between p_min and p_max then
    raise exception 'MAKOLA_INVALID_INPUT: choose % to % %', p_min, p_max, p_what using errcode = 'P0001';
  end if;
  return v;
end;
$$;
revoke all on function private.landing_list(jsonb, text, integer, integer, text) from public, anon, authenticated;

-- Words and where they lead: one of our pages, a part of this page, a category, or a web address.
create function private.landing_links(p jsonb, k text, p_max integer, p_label_max integer)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_link jsonb;
  v_to text;
  v_all jsonb := '[]'::jsonb;
begin
  for v_link in select e from jsonb_array_elements(private.landing_list(p, k, 0, p_max, 'links')) e loop
    perform private.assert_keys(v_link, array['label', 'to'], 'a link');
    v_to := private.landing_required(v_link, 'to', 500, 'choose what each link opens');
    if v_to !~ '^(page:(kitchen|store|faq|sign-up)|section:(categories|favorites|banner|visit)|category:(kitchen|store)/[a-z0-9]+(-[a-z0-9]+)*)$'
       and v_to !~ '^https://[^[:space:]]+\.[^[:space:]]+$' then
      raise exception 'MAKOLA_INVALID_INPUT: a web address starts with https://' using errcode = 'P0001';
    end if;
    v_all := v_all || jsonb_build_object(
      'label', private.landing_required(v_link, 'label', p_label_max, 'give each link its words'), 'to', v_to);
  end loop;
  return v_all;
end;
$$;
revoke all on function private.landing_links(jsonb, text, integer, integer) from public, anon, authenticated;

-- A picture the site came with ('media:cat.jpg'), or one uploaded for this page and still stored.
create function private.landing_picture(p jsonb, k text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v text := private.jtext(p, k, 200);
begin
  if v is null or v ~ '^media:[a-z0-9-]+\.(jpg|jpeg|webp)$' then
    return v;
  end if;
  if v !~ '^landing/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'
     or not exists (select 1 from storage.objects o where o.bucket_id = 'product-images' and o.name = v) then
    raise exception 'MAKOLA_INVALID_INPUT: upload the picture again' using errcode = 'P0001';
  end if;
  return v;
end;
$$;
revoke all on function private.landing_picture(jsonb, text) from public, anon, authenticated;

-- Category cards: which category, a picture of its own if wanted, and whether it is shown closer.
create function private.landing_cards(p jsonb, p_max integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_card jsonb;
  v_category text;
  v_all jsonb := '[]'::jsonb;
begin
  for v_card in select e from jsonb_array_elements(private.landing_list(p, 'items', 1, p_max, 'categories')) e loop
    perform private.assert_keys(v_card, array['category', 'photo', 'zoom'], 'a category');
    v_category := private.landing_required(v_card, 'category', 80, 'choose a category in each row');
    if not exists (select 1 from public.categories c join public.divisions d on d.id = c.division_id
                   where d.code || '/' || c.slug = v_category) then
      raise exception 'MAKOLA_INVALID_INPUT: choose a category in each row' using errcode = 'P0001';
    end if;
    if v_all @> jsonb_build_array(jsonb_build_object('category', v_category)) then
      raise exception 'MAKOLA_INVALID_INPUT: a category can be in the list once' using errcode = 'P0001';
    end if;
    v_all := v_all || jsonb_build_object('category', v_category, 'photo', private.landing_picture(v_card, 'photo'),
                                         'zoom', coalesce(private.jbool(v_card, 'zoom'), false));
  end loop;
  return v_all;
end;
$$;
revoke all on function private.landing_cards(jsonb, integer) from public, anon, authenticated;

-- One part as it is kept, or the first problem in it.
create function private.landing_content(p_key text, p jsonb)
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
      perform private.assert_keys(p, array['photo', 'label', 'title', 'accent', 'line', 'buttons'], 'the top');
      return jsonb_build_object(
        'photo', private.landing_picture(p, 'photo'), 'label', private.jtext(p, 'label', 50),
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
      perform private.assert_keys(p, array['title', 'points', 'buttons', 'photo', 'alt'], 'the banner');
      if private.landing_picture(p, 'photo') is null then
        raise exception 'MAKOLA_INVALID_INPUT: add a picture' using errcode = 'P0001';
      end if;
      for v_line in select e from jsonb_array_elements(private.landing_list(p, 'points', 0, 8, 'points')) e loop
        v_lines := v_lines || jsonb_build_array(
          private.landing_required(jsonb_build_object('point', v_line), 'point', 30, 'fill in each point'));
      end loop;
      return jsonb_build_object(
        'title', private.landing_required(p, 'title', 50, 'enter the heading'), 'points', v_lines,
        'buttons', private.landing_links(p, 'buttons', 1, 24), 'photo', private.landing_picture(p, 'photo'),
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
revoke all on function private.landing_content(text, jsonb) from public, anon, authenticated;

-- The pictures uploaded for the page that a part shows.
create function private.landing_uses(p_content jsonb, p_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_path_exists(p_content, '$.** ? (@ == $name)', jsonb_build_object('name', p_name));
$$;
revoke all on function private.landing_uses(jsonb, text) from public, anon, authenticated;

-- ── Reading and saving ────────────────────────────────────────────────────────────────────
-- What any visitor's page is made of: the parts saved in Admin, with their versions, and the
-- categories on show, so a link to one that is gone is left out.
create function api.landing_page()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'sections', coalesce((select jsonb_object_agg(s.key, jsonb_build_object('content', s.content, 'version', s.version))
                          from public.landing_sections s), '{}'::jsonb),
    'categories', coalesce((select jsonb_agg(d.code || '/' || c.slug order by d.code, c.sort_order, c.slug)
                            from public.categories c join public.divisions d on d.id = c.division_id and d.is_active
                            where c.is_visible and c.archived_at is null), '[]'::jsonb));
$$;
revoke all on function api.landing_page() from public;
grant execute on function api.landing_page() to anon, authenticated;

-- Saves one part. `p_version` is the version the person saw (0 when it was never saved): a part
-- someone else has saved since is refused, so nobody's work or picture is lost. Returns the new
-- version and the pictures the part no longer shows, for the app to remove (ADR-148).
create function api.save_landing_section(p_key text, p_content jsonb, p_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before public.landing_sections;
  v_content jsonb;
  v_version integer;
begin
  if cardinality(private.my_locations('platform.manage')) = 0 then
    raise exception 'MAKOLA_FORBIDDEN: only the admin changes the landing page' using errcode = 'P0001';
  end if;
  v_content := private.landing_content(p_key, p_content);
  -- One save at a time, the first one of a part too (there is no row to lock yet).
  perform pg_advisory_xact_lock(hashtext('landing_sections'), hashtext(p_key));
  select * into v_before from public.landing_sections where key = p_key;
  if coalesce(v_before.version, 0) is distinct from p_version then
    raise exception 'MAKOLA_STALE: this part was changed by someone else' using errcode = 'P0001';
  end if;
  if v_before.content = v_content then
    return jsonb_build_object('version', v_before.version, 'removed', '[]'::jsonb);
  end if;
  insert into public.landing_sections as s (key, content, updated_by)
  values (p_key, v_content, private.my_staff_id())
  on conflict (key) do update
  set content = excluded.content, version = s.version + 1, updated_by = excluded.updated_by, updated_at = now()
  returning s.version into v_version;
  perform private.audit('landing.' || p_key || '_saved', 'landing_section', null, v_before.content, v_content, null, null);
  return jsonb_build_object('version', v_version, 'removed', coalesce((
    select jsonb_agg(distinct old #>> '{}')
    from jsonb_path_query(v_before.content, '$.** ? (@.type() == "string" && @ starts with "landing/")') old
    where not private.landing_uses(v_content, old #>> '{}')), '[]'::jsonb));
end;
$$;
revoke all on function api.save_landing_section(text, jsonb, integer) from public, anon;
grant execute on function api.save_landing_section(text, jsonb, integer) to authenticated;

-- ── Pictures ──────────────────────────────────────────────────────────────────────────────
-- product-images/landing/<uuid>.webp, written by the admin only.
create function private.can_write_landing_image(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_name ~ '^landing/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'
         and cardinality(private.my_locations('platform.manage')) > 0;
$$;
revoke all on function private.can_write_landing_image(text) from public, anon;
grant execute on function private.can_write_landing_image(text) to authenticated;

create policy landing_images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and private.can_write_landing_image(name));

-- As in 0163, with the landing page's folder and what it shows.
create or replace function private.can_remove_picture(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case split_part(p_name, '/', 1)
           when 'products' then private.can_delete_product_image(p_name)
           when 'categories' then private.can_write_category_image(p_name)
           when 'banners' then private.can_write_banner_image(p_name)
           when 'adverts' then private.can_write_advert_image(p_name)
           when 'landing' then private.can_write_landing_image(p_name)
           else false
         end
     and not exists (select 1 from public.product_images i where i.storage_path = p_name)
     and not exists (select 1 from public.categories c where c.image_path = p_name)
     and not exists (select 1 from public.promo_banners b where b.image_path = p_name)
     and not exists (select 1 from public.adverts a where p_name in (a.wide_path, a.phone_path))
     and not exists (select 1 from public.landing_sections s where private.landing_uses(s.content, p_name));
$$;
