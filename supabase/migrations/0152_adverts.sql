-- 0152: adverts: a pop-up or a flyer on the main site and the Kitchen menu (ADR-136).
--
-- Menu banners (ADR-079) are cropped strips with a headline. An advert is the owner's own
-- picture, shown whole: a flyer in the page, or a pop-up that greets a visitor once. It has
-- a picture for wide screens and, if wanted, one for phones; words for screen readers; and
-- what a tap opens (a Kitchen dish, a category, one of our pages, a web address, or nothing).
-- No colour, size or position settings: the page decides how it looks.
--
-- Rules: one pop-up at a time on each page (checked over its dates), at most three flyers on
-- each page. The main site's adverts are the whole business's: they need promotions.manage
-- in every division; the Kitchen menu's need it for the Kitchen.

create table public.adverts (
  id uuid primary key default public.uuid_v7(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  style text not null check (style in ('popup', 'flyer')),
  placement text not null check (placement in ('landing', 'kitchen', 'both')),
  alt_text text not null check (char_length(btrim(alt_text)) between 1 and 250),
  wide_path text not null check (wide_path ~ '^adverts/[0-9a-f-]{36}\.webp$'),
  wide_width integer not null check (wide_width between 1 and 4000),
  wide_height integer not null check (wide_height between 1 and 4000),
  phone_path text check (phone_path ~ '^adverts/[0-9a-f-]{36}\.webp$'),
  phone_width integer check (phone_width between 1 and 4000),
  phone_height integer check (phone_height between 1 and 4000),
  link_kind text not null default 'none' check (link_kind in ('none', 'dish', 'category', 'page', 'url')),
  link_offering_id uuid references public.division_offerings (id),
  link_category_id uuid references public.categories (id),
  link_page text check (link_page in ('kitchen', 'store', 'faq', 'sign_up')),
  link_url text check (link_url ~ '^https://[^[:space:]]+$' and char_length(link_url) <= 500),
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  archived_at timestamptz,
  created_by uuid references public.staff_members (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((phone_path is null) = (phone_width is null) and (phone_path is null) = (phone_height is null)),
  check (ends_at is null or starts_at is null or ends_at > starts_at),
  check (num_nonnulls(link_offering_id, link_category_id, link_page, link_url)
         = case when link_kind = 'none' then 0 else 1 end),
  check (link_kind <> 'dish' or link_offering_id is not null),
  check (link_kind <> 'category' or link_category_id is not null),
  check (link_kind <> 'page' or link_page is not null),
  check (link_kind <> 'url' or link_url is not null)
);
comment on table public.adverts is
  'Pop-ups and flyers on the main site and the Kitchen menu (ADR-136); reached only through api functions';
create index adverts_offering_idx on public.adverts (link_offering_id);
create index adverts_category_idx on public.adverts (link_category_id);
create index adverts_created_by_idx on public.adverts (created_by);
alter table public.adverts enable row level security;
revoke all on public.adverts from anon, authenticated;

-- Shown only by the websites, which run in the cloud: a shop server never needs them.
insert into sync.ownership_rules (table_name, rule, note) values
  ('adverts', 'cloud_only', 'Shown only on the websites (ADR-136)');
create trigger adverts_cloud_owner before insert or update or delete on public.adverts
  for each statement execute function private.assert_cloud_owner();

-- The pages an advert is on.
create function private.advert_places(p_placement text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_placement when 'both' then array['landing', 'kitchen'] else array[p_placement] end;
$$;
revoke all on function private.advert_places(text) from public, anon, authenticated;

-- Who may change an advert on these pages: the Kitchen menu's need promotions.manage for the
-- Kitchen; the main site is the whole business's (as rewards are: private.manages_rewards).
create function private.can_manage_advert(p_placement text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_placement = 'kitchen'
              then private.promotions_allowed((select d.id from public.divisions d where d.code = 'kitchen'),
                                              'promotions.manage')
              else private.manages_rewards() end;
$$;
revoke all on function private.can_manage_advert(text) from public, anon, authenticated;

create function private.require_advert(p_placement text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can_manage_advert(p_placement) then
    raise exception 'MAKOLA_FORBIDDEN: %', case when p_placement = 'kitchen'
      then 'changing the Kitchen menu''s adverts needs a Kitchen manager with the authenticator code'
      else 'the main site''s adverts are the whole business''s: they need promotions.manage in every division, with the authenticator code' end
      using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function private.require_advert(text) from public, anon, authenticated;

-- One pop-up at a time on each page; at most three flyers on each.
create function private.assert_advert_room(p_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  a public.adverts;
  v_place text;
begin
  select * into a from public.adverts where id = p_id;
  if not a.is_active or a.archived_at is not null or (a.ends_at is not null and a.ends_at <= now()) then
    return;
  end if;
  foreach v_place in array private.advert_places(a.placement) loop
    if a.style = 'popup' and exists (
      select 1 from public.adverts o
      where o.id <> a.id and o.style = 'popup' and o.is_active and o.archived_at is null
        and v_place = any (private.advert_places(o.placement))
        and (o.ends_at is null or o.ends_at > now())
        and tstzrange(coalesce(o.starts_at, '-infinity'), coalesce(o.ends_at, 'infinity'))
            && tstzrange(coalesce(a.starts_at, '-infinity'), coalesce(a.ends_at, 'infinity'))) then
      raise exception 'MAKOLA_INVALID_INPUT: another pop-up is on for the % at the same time; switch it off or change the dates',
        case v_place when 'landing' then 'main site' else 'Kitchen menu' end using errcode = 'P0001';
    end if;
    if a.style = 'flyer' and (
      select count(*) from public.adverts o
      where o.style = 'flyer' and o.is_active and o.archived_at is null
        and v_place = any (private.advert_places(o.placement))
        and (o.ends_at is null or o.ends_at > now())) > 3 then
      raise exception 'MAKOLA_INVALID_INPUT: the % already has three flyers on; switch one off first',
        case v_place when 'landing' then 'main site' else 'Kitchen menu' end using errcode = 'P0001';
    end if;
  end loop;
end;
$$;
revoke all on function private.assert_advert_room(uuid) from public, anon, authenticated;

-- Adverts for Admin → Marketing → Promotions → Adverts (promotions.view anywhere).
create function api.adverts()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.divisions d
                 where d.is_active and private.promotions_allowed(d.id, 'promotions.view')) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot see promotions here' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'can_manage_kitchen', private.can_manage_advert('kitchen'),
    'can_manage_all', private.can_manage_advert('both'),
    'adverts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'name', a.name, 'style', a.style, 'placement', a.placement, 'alt_text', a.alt_text,
        'wide_path', a.wide_path, 'wide_width', a.wide_width, 'wide_height', a.wide_height,
        'phone_path', a.phone_path, 'phone_width', a.phone_width, 'phone_height', a.phone_height,
        'link_kind', a.link_kind, 'link_offering_id', a.link_offering_id, 'link_category_id', a.link_category_id,
        'link_page', a.link_page, 'link_url', a.link_url,
        'starts_at', a.starts_at, 'ends_at', a.ends_at, 'is_active', a.is_active,
        'state', private.promotion_state(a.is_active, a.starts_at, a.ends_at),
        'can_manage', private.can_manage_advert(a.placement), 'updated_at', a.updated_at)
        order by a.created_at desc)
      from public.adverts a where a.archived_at is null), '[]'::jsonb),
    -- What a tap can open: a Kitchen dish, or a Kitchen or Store category.
    'dishes', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'name', coalesce(o.display_name, p.name))
                       order by coalesce(o.display_name, p.name))
      from public.division_offerings o
      join public.products p on p.id = o.product_id
      join public.divisions d on d.id = o.division_id and d.code = 'kitchen'
      where o.archived_at is null and o.status <> 'archived'), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'division', d.code)
                       order by d.code, c.sort_order, c.name)
      from public.categories c join public.divisions d on d.id = c.division_id and d.is_active
      where c.archived_at is null), '[]'::jsonb));
end;
$$;
revoke all on function api.adverts() from public, anon;
grant execute on function api.adverts() to authenticated;

create function api.save_advert(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_before public.adverts;
  v_name text := private.jtext(p, 'name', 60);
  v_style text := private.jtext(p, 'style', 10);
  v_placement text := private.jtext(p, 'placement', 10);
  v_alt text := private.jtext(p, 'alt_text', 250);
  v_wide text := private.jtext(p, 'wide_path', 200);
  v_wide_w bigint := private.jint(p, 'wide_width');
  v_wide_h bigint := private.jint(p, 'wide_height');
  v_phone text := private.jtext(p, 'phone_path', 200);
  v_phone_w bigint := private.jint(p, 'phone_width');
  v_phone_h bigint := private.jint(p, 'phone_height');
  v_link text := coalesce(private.jtext(p, 'link_kind', 10), 'none');
  v_offering uuid := private.juuid(p, 'link_offering_id');
  v_category uuid := private.juuid(p, 'link_category_id');
  v_page text := private.jtext(p, 'link_page', 10);
  v_url text := private.jtext(p, 'link_url', 500);
  v_dates record;
  v_kitchen uuid := (select d.id from public.divisions d where d.code = 'kitchen');
begin
  perform private.assert_keys(p, array['id', 'name', 'style', 'placement', 'alt_text', 'wide_path', 'wide_width',
                                       'wide_height', 'phone_path', 'phone_width', 'phone_height', 'link_kind',
                                       'link_offering_id', 'link_category_id', 'link_page', 'link_url', 'starts_at',
                                       'ends_at', 'is_active'], 'an advert');
  if v_id is not null then
    select * into v_before from public.adverts where id = v_id and archived_at is null;
    if v_before.id is null then
      raise exception 'MAKOLA_NOT_FOUND: advert not found' using errcode = 'P0001';
    end if;
    perform private.require_advert(v_before.placement);
  end if;
  if v_placement is null or v_placement not in ('landing', 'kitchen', 'both') then
    raise exception 'MAKOLA_INVALID_INPUT: placement: choose where it shows' using errcode = 'P0001';
  end if;
  perform private.require_advert(v_placement);
  if v_style is null or v_style not in ('popup', 'flyer') then
    raise exception 'MAKOLA_INVALID_INPUT: style: choose a pop-up or a flyer' using errcode = 'P0001';
  end if;
  if v_name is null then
    raise exception 'MAKOLA_INVALID_INPUT: name: give it a name' using errcode = 'P0001';
  end if;
  if v_alt is null then
    raise exception 'MAKOLA_INVALID_INPUT: alt_text: say what the picture shows, for screen readers' using errcode = 'P0001';
  end if;
  if v_wide is null or v_wide !~ '^adverts/[0-9a-f-]{36}\.webp$' or v_wide_w not between 1 and 4000
     or v_wide_h not between 1 and 4000 then
    raise exception 'MAKOLA_INVALID_INPUT: wide: add the picture for wide screens' using errcode = 'P0001';
  end if;
  if v_phone is null then
    v_phone_w := null;
    v_phone_h := null;
  elsif v_phone !~ '^adverts/[0-9a-f-]{36}\.webp$' or v_phone_w not between 1 and 4000
        or v_phone_h not between 1 and 4000 then
    raise exception 'MAKOLA_INVALID_INPUT: phone: upload the phone picture again' using errcode = 'P0001';
  end if;
  if v_link not in ('none', 'dish', 'category', 'page', 'url') then
    raise exception 'MAKOLA_INVALID_INPUT: link: a tap opens a dish, a category, a page, a web address or nothing'
      using errcode = 'P0001';
  end if;
  -- Only what the kind needs is kept.
  if v_link <> 'dish' then v_offering := null; end if;
  if v_link <> 'category' then v_category := null; end if;
  if v_link <> 'page' then v_page := null; end if;
  if v_link <> 'url' then v_url := null; end if;
  if v_link = 'dish' and not exists (select 1 from public.division_offerings o
                                     where o.id = v_offering and o.division_id = v_kitchen and o.archived_at is null) then
    raise exception 'MAKOLA_INVALID_INPUT: link: choose one of the Kitchen''s dishes' using errcode = 'P0001';
  end if;
  if v_link = 'category' and not exists (select 1 from public.categories c
                                         where c.id = v_category and c.archived_at is null) then
    raise exception 'MAKOLA_INVALID_INPUT: link: choose a category' using errcode = 'P0001';
  end if;
  if v_link = 'page' and (v_page is null or v_page not in ('kitchen', 'store', 'faq', 'sign_up')) then
    raise exception 'MAKOLA_INVALID_INPUT: link: choose a page' using errcode = 'P0001';
  end if;
  if v_link = 'url' and (v_url is null or v_url !~ '^https://[^[:space:]]+\.[^[:space:]]+$') then
    raise exception 'MAKOLA_INVALID_INPUT: link: a web address starts with https://' using errcode = 'P0001';
  end if;
  select * into v_dates from private.promotion_dates(p);

  if v_id is null then
    insert into public.adverts (name, style, placement, alt_text, wide_path, wide_width, wide_height, phone_path,
                                phone_width, phone_height, link_kind, link_offering_id, link_category_id, link_page,
                                link_url, starts_at, ends_at, is_active, created_by)
    values (v_name, v_style, v_placement, v_alt, v_wide, v_wide_w, v_wide_h, v_phone, v_phone_w, v_phone_h, v_link,
            v_offering, v_category, v_page, v_url, v_dates.starts_at, v_dates.ends_at,
            coalesce(private.jbool(p, 'is_active'), true), private.my_staff_id())
    returning id into v_id;
  else
    update public.adverts
    set name = v_name, style = v_style, placement = v_placement, alt_text = v_alt, wide_path = v_wide,
        wide_width = v_wide_w, wide_height = v_wide_h, phone_path = v_phone, phone_width = v_phone_w,
        phone_height = v_phone_h, link_kind = v_link, link_offering_id = v_offering, link_category_id = v_category,
        link_page = v_page, link_url = v_url, starts_at = v_dates.starts_at, ends_at = v_dates.ends_at,
        is_active = coalesce(private.jbool(p, 'is_active'), is_active), updated_at = now()
    where id = v_id;
  end if;
  perform private.assert_advert_room(v_id);
  perform private.audit(case when v_before.id is null then 'promotion.advert.create' else 'promotion.advert.update' end,
                        'advert', v_id, to_jsonb(v_before),
                        (select to_jsonb(a) from public.adverts a where a.id = v_id),
                        case when v_placement = 'kitchen' then v_kitchen end);
  return v_id;
end;
$$;
revoke all on function api.save_advert(jsonb) from public, anon;
grant execute on function api.save_advert(jsonb) to authenticated;

create function api.set_advert_active(p_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before public.adverts;
begin
  select * into v_before from public.adverts where id = p_id and archived_at is null;
  if v_before.id is null then
    raise exception 'MAKOLA_NOT_FOUND: advert not found' using errcode = 'P0001';
  end if;
  perform private.require_advert(v_before.placement);
  update public.adverts set is_active = coalesce(p_active, false), updated_at = now() where id = p_id;
  perform private.assert_advert_room(p_id);
  perform private.audit('promotion.advert.update', 'advert', p_id, jsonb_build_object('is_active', v_before.is_active),
                        jsonb_build_object('is_active', coalesce(p_active, false)),
                        case when v_before.placement = 'kitchen'
                             then (select d.id from public.divisions d where d.code = 'kitchen') end);
end;
$$;
revoke all on function api.set_advert_active(uuid, boolean) from public, anon;
grant execute on function api.set_advert_active(uuid, boolean) to authenticated;

create function api.archive_advert(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before public.adverts;
begin
  select * into v_before from public.adverts where id = p_id and archived_at is null;
  if v_before.id is null then
    raise exception 'MAKOLA_NOT_FOUND: advert not found' using errcode = 'P0001';
  end if;
  perform private.require_advert(v_before.placement);
  update public.adverts set is_active = false, archived_at = now(), updated_at = now() where id = p_id;
  perform private.audit('promotion.advert.archive', 'advert', p_id, to_jsonb(v_before), null,
                        case when v_before.placement = 'kitchen'
                             then (select d.id from public.divisions d where d.code = 'kitchen') end);
end;
$$;
revoke all on function api.archive_advert(uuid) from public, anon;
grant execute on function api.archive_advert(uuid) to authenticated;

-- An advert as a page shows it: its pictures, its words and what a tap opens. A dish no
-- longer for sale or a hidden category leaves the picture without a link.
create function private.advert_json(a public.adverts)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', a.id, 'style', a.style, 'alt_text', a.alt_text,
    'wide_path', a.wide_path, 'wide_width', a.wide_width, 'wide_height', a.wide_height,
    'phone_path', a.phone_path, 'phone_width', a.phone_width, 'phone_height', a.phone_height,
    'link', case a.link_kind
      when 'dish' then (
        select jsonb_build_object('kind', 'dish', 'division', d.code, 'slug', p.slug)
        from public.division_offerings o
        join public.products p on p.id = o.product_id
        join public.divisions d on d.id = o.division_id and d.is_active
        where o.id = a.link_offering_id and o.status = 'active' and o.available_online)
      when 'category' then (
        select jsonb_build_object('kind', 'category', 'division', d.code, 'slug', c.slug)
        from public.categories c join public.divisions d on d.id = c.division_id and d.is_active
        where c.id = a.link_category_id and c.is_visible and c.archived_at is null)
      when 'page' then jsonb_build_object('kind', 'page', 'page', a.link_page)
      when 'url' then jsonb_build_object('kind', 'url', 'url', a.link_url)
    end));
$$;
revoke all on function private.advert_json(public.adverts) from public, anon, authenticated;

-- What a page shows now (any visitor): its pop-up, if one is on, and up to three flyers, newest first.
create function api.live_adverts(p_place text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with live as (
    select a.* from public.adverts a
    where p_place in ('landing', 'kitchen') and p_place = any (private.advert_places(a.placement))
      and a.is_active and a.archived_at is null
      and (a.starts_at is null or a.starts_at <= now()) and (a.ends_at is null or a.ends_at > now())
  )
  select jsonb_build_object(
    'popup', (select private.advert_json(l) from live l where l.style = 'popup' order by l.created_at desc limit 1),
    'flyers', coalesce((select jsonb_agg(private.advert_json(f) order by f.created_at desc)
                        from (select * from live l where l.style = 'flyer' order by l.created_at desc limit 3) f),
                       '[]'::jsonb));
$$;
revoke all on function api.live_adverts(text) from public;
grant execute on function api.live_adverts(text) to anon, authenticated;

-- Advert pictures: product-images/adverts/<uuid>.webp, written by anyone who manages promotions
-- somewhere; saving the advert checks that they manage its page.
create function private.can_write_advert_image(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_name ~ '^adverts/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'
         and cardinality(private.my_divisions('promotions.manage')) > 0;
$$;
revoke all on function private.can_write_advert_image(text) from public;
grant execute on function private.can_write_advert_image(text) to authenticated;

create policy advert_images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and private.can_write_advert_image(name));
create policy advert_images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and private.can_write_advert_image(name));
