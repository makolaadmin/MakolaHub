-- 0167: brands, kept like categories (ADR-150).
--
-- A product's brand was only text, so one maker could be written two ways, had no picture and
-- could not be renamed in one place. Each division now has a list of brands, set in Admin →
-- Catalogue → Brands.
--
-- products.brand stays and always holds the brand's name (ADR-144): the import, the export, the
-- search index, the Store's filter and the release before this one read and write it. A trigger
-- finds the brand that text names, whatever its capitals, or makes it, and records its id. So a
-- brand typed in the product editor or an import file joins the list by itself.

create table public.brands (
  id uuid primary key default uuid_v7(),
  division_id uuid not null references public.divisions (id),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 90),
  name text not null check (char_length(name) between 1 and 80 and name = btrim(name)),
  image_path text,
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (division_id, slug),
  constraint brands_image_path_check
    check (image_path ~ ('^brands/' || division_id::text || '/[0-9a-f-]{36}\.webp$'))
);
comment on table public.brands is 'The makers of a division''s products, with a logo (ADR-150)';
create unique index brands_name_idx on public.brands (division_id, lower(name));

alter table public.products add column brand_id uuid references public.brands (id);
comment on column public.products.brand_id is 'Kept by products_keep_brand from products.brand (ADR-150)';
create index products_brand_id_idx on public.products (brand_id);

alter table public.brands enable row level security;
revoke all on public.brands from anon, authenticated;
grant select on public.brands to anon, authenticated;
create policy brands_read on public.brands for select to anon, authenticated
  using ((is_visible and division_id = any ((select private.online_divisions())::uuid[]))
         or division_id = any ((select private.my_divisions('catalogue.view'))::uuid[]));

insert into sync.ownership_rules (table_name, rule, note, down) values
  ('brands', 'cloud', 'The makers of products (ADR-150)', 'all');
create trigger brands_cloud_owner before insert or update or delete on public.brands
  for each statement execute function private.assert_cloud_owner();
create trigger brands_sync_down after insert or update or delete on public.brands
  for each row execute function sync.capture_down();
create trigger brands_protect before update on public.brands
  for each row execute function private.protect_columns('division_id');
create trigger brands_touch before update on public.brands
  for each row execute function private.touch_updated_at();

-- ── A name's brand ────────────────────────────────────────────────────────────────────────
-- An address for a brand's page: plain letters, and one per division.
create function private.brand_slug(p_division_id uuid, p_name text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_plain text := translate(lower(p_name), 'áàâäãåāçéèêëēíìîïīñóòôöõøōúùûüūýÿ''’', 'aaaaaaaceeeeeiiiiinooooooouuuuuyy');
  v_base text := btrim(left(btrim(regexp_replace(v_plain, '[^a-z0-9]+', '-', 'g'), '-'), 80), '-');
  v_slug text;
  v_n integer := 1;
begin
  v_base := coalesce(nullif(v_base, ''), 'brand');
  v_slug := v_base;
  while exists (select 1 from public.brands where division_id = p_division_id and slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n;
  end loop;
  return v_slug;
end;
$$;
revoke all on function private.brand_slug(uuid, text) from public, anon, authenticated;

create function private.keep_product_brand()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_brand public.brands;
begin
  new.brand := nullif(btrim(regexp_replace(new.brand, '\s+', ' ', 'g')), '');
  if new.brand is null or new.created_by_division_id is null then
    new.brand_id := null;
    return new;
  end if;
  -- Two saves may bring the same new brand at once: the second waits, then finds it.
  perform pg_advisory_xact_lock(hashtextextended('brands:' || new.created_by_division_id, 0));
  select * into v_brand from public.brands
  where division_id = new.created_by_division_id and lower(name) = lower(new.brand);
  if not found then
    insert into public.brands (division_id, slug, name)
    values (new.created_by_division_id, private.brand_slug(new.created_by_division_id, new.brand), new.brand)
    returning * into v_brand;
  end if;
  new.brand_id := v_brand.id;
  new.brand := v_brand.name;
  return new;
end;
$$;
revoke all on function private.keep_product_brand() from public, anon, authenticated;
create trigger products_keep_brand before insert or update of brand, brand_id, created_by_division_id on public.products
  for each row execute function private.keep_product_brand();

-- The brands products already have.
update public.products set brand = brand where brand is not null;

-- ── Admin ─────────────────────────────────────────────────────────────────────────────────
-- Makes or changes a brand. A new name goes to all its products.
create function api.save_brand(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_old public.brands;
  v_brand public.brands;
  v_division uuid;
  v_name text := btrim(regexp_replace(coalesce(private.jtext(p, 'name', 80), ''), '\s+', ' ', 'g'));
  v_visible boolean := coalesce(private.jbool(p, 'is_visible'), true);
begin
  perform private.assert_keys(coalesce(p, '{}'), array['id', 'division_id', 'name', 'is_visible'], 'brand');
  if v_id is not null then
    select * into v_old from public.brands where id = v_id;
    if not found then
      raise exception 'MAKOLA_NOT_FOUND: no such brand' using errcode = 'P0001';
    end if;
    v_division := v_old.division_id;
  else
    v_division := private.juuid(p, 'division_id');
  end if;
  if v_division is null or not private.has_division_permission('catalogue.edit', v_division) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
      using errcode = 'P0001';
  end if;
  if v_name = '' then
    raise exception 'MAKOLA_INVALID_INPUT: give the brand a name' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('brands:' || v_division, 0));
  if exists (select 1 from public.brands b
             where b.division_id = v_division and lower(b.name) = lower(v_name) and b.id is distinct from v_id) then
    raise exception 'MAKOLA_INVALID_INPUT: there is already a brand with that name' using errcode = 'P0001';
  end if;

  if v_id is null then
    insert into public.brands (division_id, slug, name, is_visible)
    values (v_division, private.brand_slug(v_division, v_name), v_name, v_visible)
    returning * into v_brand;
  else
    update public.brands set name = v_name, is_visible = v_visible where id = v_id returning * into v_brand;
    if v_brand.name <> v_old.name then
      update public.products set brand = v_name where brand_id = v_id;
    end if;
  end if;

  perform private.audit(case when v_id is null then 'catalogue.brand_created' else 'catalogue.brand_saved' end,
    'brand', v_brand.id,
    case when v_id is not null then jsonb_build_object('name', v_old.name, 'is_visible', v_old.is_visible) end,
    jsonb_build_object('name', v_name, 'is_visible', v_visible), v_division, null);
  return v_brand.id;
end;
$$;
revoke all on function api.save_brand(jsonb) from public, anon;
grant execute on function api.save_brand(jsonb) to authenticated;

-- Deletes a brand no product has, and returns its logo for the app to remove.
create function api.delete_brand(p_brand_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.brands;
begin
  select * into v from public.brands where id = p_brand_id for update;
  if not found or not private.has_division_permission('catalogue.archive', v.division_id) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.archive is required at every outlet of the division'
      using errcode = 'P0001';
  end if;
  if exists (select 1 from public.products where brand_id = v.id) then
    raise exception 'MAKOLA_IN_USE: products have this brand, archived ones too; hide it instead'
      using errcode = 'P0001';
  end if;
  delete from public.brands where id = v.id;
  perform private.audit('catalogue.brand_deleted', 'brand', v.id, to_jsonb(v) - 'updated_at', null, v.division_id, null);
  return v.image_path;
end;
$$;
revoke all on function api.delete_brand(uuid) from public, anon;
grant execute on function api.delete_brand(uuid) to authenticated;

-- ── The logo: brands/<division>/<uuid>.webp in product-images ─────────────────────────────
create function private.can_write_brand_image(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_name ~ '^brands/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'
              then split_part(p_name, '/', 2)::uuid = any (private.my_divisions('catalogue.edit'))
              else false end;
$$;
revoke all on function private.can_write_brand_image(text) from public, anon;
grant execute on function private.can_write_brand_image(text) to authenticated;

create policy brand_images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and private.can_write_brand_image(name));

-- As 0166, with brands' logos.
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
           when 'brands' then private.can_write_brand_image(p_name)
           when 'banners' then private.can_write_banner_image(p_name)
           when 'adverts' then private.can_write_advert_image(p_name)
           when 'landing' then private.can_write_landing_image(p_name)
           else false
         end
     and not exists (select 1 from public.product_images i where i.storage_path = p_name)
     and not exists (select 1 from public.categories c where c.image_path = p_name)
     and not exists (select 1 from public.brands b where b.image_path = p_name)
     and not exists (select 1 from public.promo_banners b where b.image_path = p_name)
     and not exists (select 1 from public.adverts a where p_name in (a.wide_path, a.phone_path))
     and not exists (select 1 from public.landing_sections s where private.landing_uses(s.content, p_name));
$$;

-- Sets or, with null, takes away a brand's logo. Returns the one it replaced, for the app to remove.
create function api.set_brand_image(p_brand_id uuid, p_storage_path text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.brands;
begin
  select * into v from public.brands where id = p_brand_id for update;
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: no such brand' using errcode = 'P0001';
  end if;
  if not private.has_division_permission('catalogue.edit', v.division_id) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
      using errcode = 'P0001';
  end if;
  if p_storage_path is not null and (
       p_storage_path !~ ('^brands/' || v.division_id::text || '/[0-9a-f-]{36}\.webp$')
       or not exists (select 1 from storage.objects o where o.bucket_id = 'product-images' and o.name = p_storage_path)) then
    raise exception 'MAKOLA_INVALID_INPUT: upload the logo again' using errcode = 'P0001';
  end if;
  update public.brands set image_path = p_storage_path where id = v.id;
  perform private.audit('catalogue.brand_logo_set', 'brand', v.id, jsonb_build_object('image_path', v.image_path),
    jsonb_build_object('image_path', p_storage_path), v.division_id, null);
  return v.image_path;
end;
$$;
revoke all on function api.set_brand_image(uuid, text) from public, anon;
grant execute on function api.set_brand_image(uuid, text) to authenticated;

select sync.guard_triggers();
