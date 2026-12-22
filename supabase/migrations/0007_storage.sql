-- 0007 storage (DATABASE_DESIGN §17; SECURITY §7 file uploads)
-- product-images: public read (served by URL), written only by staff with
-- catalogue.edit for a division that offers the product, at a generated path.
-- private-uploads: no API access; the server reaches it through admin.ts only.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-images', 'product-images', true, 4194304, array['image/webp', 'image/jpeg', 'image/png']),
  ('private-uploads', 'private-uploads', false, 10485760, null)
on conflict (id) do nothing;

-- True when the caller may write the file at this path: products/{product_id}/{uuid}.{webp|jpg|png},
-- for a product offered (or created) by a division where they hold catalogue.edit.
create function private.can_write_product_image(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_product uuid;
begin
  if p_name !~ '^products/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|png)$' then
    return false;
  end if;
  v_product := split_part(p_name, '/', 2)::uuid;
  return exists (
    select 1 from public.products p
    where p.id = v_product
      and (p.created_by_division_id = any (private.my_divisions('catalogue.edit'))
           or exists (select 1 from public.division_offerings o
                      where o.product_id = p.id
                        and o.division_id = any (private.my_divisions('catalogue.edit'))))
  );
end;
$$;

revoke all on function private.can_write_product_image(text) from public;
grant execute on function private.can_write_product_image(text) to authenticated;

create policy product_images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and private.can_write_product_image(name));
create policy product_images_update on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and private.can_write_product_image(name))
  with check (bucket_id = 'product-images' and private.can_write_product_image(name));
create policy product_images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and private.can_write_product_image(name));
