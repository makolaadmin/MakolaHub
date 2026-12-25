-- 0091: the Store's own shop (ADR-101): a photo for each category, and more
-- photos of a product for its page.
--
-- Category photos live in the product-images bucket under
-- categories/<division>/<uuid>.webp, written by staff with catalogue.edit in that
-- division (like banners/<division>/, 0053). api.set_category_image records one.
--
-- A product's extra photos are product_images rows marked in_gallery. Only those
-- and the main photo show on the product's page: a main photo that was replaced
-- stays in the table (the old row is not deleted), and must not reappear.

-- Category photos ------------------------------------------------------------

alter table public.categories
  add column image_path text,
  add constraint categories_image_path_check
    check (image_path ~ ('^categories/' || division_id::text || '/[0-9a-f-]{36}\.webp$'));

grant select (image_path) on public.categories to anon, authenticated;

create function private.can_write_category_image(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_name ~ '^categories/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'
              then split_part(p_name, '/', 2)::uuid = any (private.my_divisions('catalogue.edit'))
              else false end;
$$;

revoke all on function private.can_write_category_image(text) from public, anon;
grant execute on function private.can_write_category_image(text) to authenticated;

create policy category_images_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-images' and private.can_write_category_image(name));

create policy category_images_update on storage.objects
  for update to authenticated
  using (bucket_id = 'product-images' and private.can_write_category_image(name))
  with check (bucket_id = 'product-images' and private.can_write_category_image(name));

create policy category_images_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-images' and private.can_write_category_image(name));

/**
 * Sets (or, with null, takes away) a category's photo. The file must already be in
 * the category's division folder. Returns the photo it replaced, so the app can
 * delete that file.
 */
create function api.set_category_image(p_category_id uuid, p_storage_path text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_category public.categories;
begin
  select * into v_category from public.categories
  where id = p_category_id and archived_at is null
  for update;
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: no such category' using errcode = 'P0001';
  end if;
  if not private.has_division_permission('catalogue.edit', v_category.division_id) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
      using errcode = 'P0001';
  end if;
  if p_storage_path is not null then
    if p_storage_path !~ ('^categories/' || v_category.division_id::text || '/[0-9a-f-]{36}\.webp$') then
      raise exception 'MAKOLA_INVALID_INPUT: upload the category photo again' using errcode = 'P0001';
    end if;
    if not exists (
      select 1 from storage.objects o where o.bucket_id = 'product-images' and o.name = p_storage_path
    ) then
      raise exception 'MAKOLA_INVALID_INPUT: upload the file before recording it' using errcode = 'P0001';
    end if;
  end if;

  update public.categories set image_path = p_storage_path where id = p_category_id;

  perform private.audit('catalogue.category_photo_set', 'category', p_category_id,
    jsonb_build_object('image_path', v_category.image_path),
    jsonb_build_object('image_path', p_storage_path), v_category.division_id, null);
  return v_category.image_path;
end;
$$;

revoke all on function api.set_category_image(uuid, text) from public, anon;
grant execute on function api.set_category_image(uuid, text) to authenticated;

-- More photos of a product -----------------------------------------------------

alter table public.product_images
  add column in_gallery boolean not null default false,
  add constraint product_images_gallery_check check (not (in_gallery and variant_id is not null));

grant select (in_gallery) on public.product_images to anon, authenticated;

/** At most this many extra photos a product (the main photo is not counted). */
create function private.gallery_limit()
returns integer
language sql
immutable
set search_path = ''
as $$ select 8 $$;

revoke all on function private.gallery_limit() from public, anon;

/**
 * Adds an extra photo to a product's page. The file must already be in the
 * product's folder (api.add_product_image checks the folder, the permission and
 * the file).
 */
create function api.add_product_photo(
  p_product_id uuid, p_storage_path text, p_width integer, p_height integer, p_alt_text text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- One at a time per product, so two uploads cannot both pass the limit.
  perform 1 from public.products where id = p_product_id for update;
  if (select count(*) from public.product_images i where i.product_id = p_product_id and i.in_gallery)
     >= private.gallery_limit() then
    raise exception 'MAKOLA_INVALID_INPUT: a product has at most % extra photos', private.gallery_limit()
      using errcode = 'P0001';
  end if;
  v_id := api.add_product_image(p_product_id, p_storage_path, p_width, p_height, p_alt_text, null);
  update public.product_images set in_gallery = true where id = v_id;
  return v_id;
end;
$$;

revoke all on function api.add_product_photo(uuid, text, integer, integer, text) from public, anon;
grant execute on function api.add_product_photo(uuid, text, integer, integer, text) to authenticated;

/**
 * Removes an extra photo. A main photo is changed on the product instead, so it is
 * refused here. Returns the file's path, so the app can delete the file.
 */
create function api.remove_product_photo(p_image_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_image public.product_images;
  v_division uuid;
begin
  select * into v_image from public.product_images where id = p_image_id for update;
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: no such photo' using errcode = 'P0001';
  end if;
  if not private.can_write_product_image(v_image.storage_path) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required for this product' using errcode = 'P0001';
  end if;
  if not v_image.in_gallery or exists (select 1 from public.division_offerings o where o.image_id = p_image_id) then
    raise exception 'MAKOLA_INVALID_INPUT: that is the main photo; change it on the product' using errcode = 'P0001';
  end if;

  delete from public.product_images where id = p_image_id;

  select created_by_division_id into v_division from public.products where id = v_image.product_id;
  perform private.audit('catalogue.image_removed', 'product_image', p_image_id,
    jsonb_build_object('product_id', v_image.product_id, 'storage_path', v_image.storage_path), null,
    v_division, null);
  return v_image.storage_path;
end;
$$;

revoke all on function api.remove_product_photo(uuid) from public, anon;
grant execute on function api.remove_product_photo(uuid) to authenticated;
