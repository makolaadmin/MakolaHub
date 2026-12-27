-- 0163: a picture that was replaced or removed leaves the storage (ADR-148).
--
-- Two gaps. A delete only finds rows its caller may read, and nobody could read the category,
-- banner and advert folders, so every delete there had silently found nothing (0162 opened the
-- product folder). And a product's replaced photo kept its row, so its file was never removed.
--
-- One rule now covers every folder of product-images: whoever may change the picture may remove
-- its file, and only while nothing uses it. A mistaken or forged request for a picture in use
-- finds nothing.
create function private.can_remove_picture(p_name text)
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
           else false
         end
     and not exists (select 1 from public.product_images i where i.storage_path = p_name)
     and not exists (select 1 from public.categories c where c.image_path = p_name)
     and not exists (select 1 from public.promo_banners b where b.image_path = p_name)
     and not exists (select 1 from public.adverts a where p_name in (a.wide_path, a.phone_path));
$$;
revoke all on function private.can_remove_picture(text) from public, anon;
grant execute on function private.can_remove_picture(text) to authenticated;

drop policy product_images_read on storage.objects;
drop policy product_images_delete on storage.objects;
drop policy category_images_delete on storage.objects;
drop policy banner_images_delete on storage.objects;
drop policy advert_images_delete on storage.objects;
create policy unused_pictures_read on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and private.can_remove_picture(name));
create policy unused_pictures_delete on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and private.can_remove_picture(name));

-- Takes a product's replaced photos off it and returns their files, for the app to remove.
-- What is shown stays, by the rules of sellable_items: a listing's chosen photo; the product's
-- first photo while a listing has none chosen; the extra photos; and each size's newest.
create function api.remove_replaced_photos(p_product_id uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_division uuid;
  v_image public.product_images;
  v_paths text[] := '{}'::text[];
begin
  select created_by_division_id into v_division from public.products where id = p_product_id for update;
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: no such product' using errcode = 'P0001';
  end if;
  for v_image in
    select i.* from public.product_images i
    where i.product_id = p_product_id and not i.in_gallery
      and private.can_write_product_image(i.storage_path)
      and not exists (select 1 from public.division_offerings o where o.image_id = i.id)
      and case when i.variant_id is null then
            exists (select 1 from public.division_offerings o where o.product_id = p_product_id)
            and (not exists (select 1 from public.division_offerings o
                             where o.product_id = p_product_id and o.image_id is null)
                 or i.id <> (select f.id from public.product_images f
                             where f.product_id = p_product_id and f.variant_id is null
                             order by f.sort_order, f.created_at limit 1))
          else
            i.id <> (select n.id from public.product_images n where n.variant_id = i.variant_id
                     order by n.created_at desc, n.sort_order desc limit 1)
          end
  loop
    delete from public.product_images where id = v_image.id;
    perform private.audit('catalogue.image_removed', 'product_image', v_image.id,
      jsonb_build_object('product_id', p_product_id, 'storage_path', v_image.storage_path), null, v_division, null);
    v_paths := v_paths || v_image.storage_path;
  end loop;
  return v_paths;
end;
$$;
revoke all on function api.remove_replaced_photos(uuid) from public, anon;
grant execute on function api.remove_replaced_photos(uuid) to authenticated;
