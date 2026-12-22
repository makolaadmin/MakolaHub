-- 0011 product images (FR-M-07, SECURITY §7 file uploads)
-- The back office uploads a photo to the product-images bucket (the storage policy
-- of 0007 checks catalogue.edit and the generated path), then records it here.
-- The server re-encodes every upload before storing it; this function only links
-- a stored object to its product, so a row can never point at a missing file or
-- at another product's folder.

create function api.add_product_image(
  p_product_id uuid,
  p_storage_path text,
  p_width integer,
  p_height integer,
  p_alt_text text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_division uuid;
begin
  if p_product_id is null or p_storage_path is null
     or split_part(p_storage_path, '/', 2) is distinct from p_product_id::text then
    raise exception 'MAKOLA_INVALID_INPUT: the image path must be inside the product''s folder' using errcode = 'P0001';
  end if;
  if not private.can_write_product_image(p_storage_path) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required for this product' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from storage.objects o where o.bucket_id = 'product-images' and o.name = p_storage_path
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: upload the file before recording it' using errcode = 'P0001';
  end if;
  if p_width is null or p_height is null or p_width not between 1 and 10000 or p_height not between 1 and 10000 then
    raise exception 'MAKOLA_INVALID_INPUT: width and height must be between 1 and 10000' using errcode = 'P0001';
  end if;

  insert into public.product_images (product_id, storage_path, alt_text, width, height, sort_order)
  values (
    p_product_id, p_storage_path, nullif(btrim(left(p_alt_text, 200)), ''), p_width, p_height,
    coalesce((select max(sort_order) + 1 from public.product_images where product_id = p_product_id), 0)
  )
  returning id into v_id;

  select created_by_division_id into v_division from public.products where id = p_product_id;
  perform private.audit('catalogue.image_added', 'product_image', v_id, null,
    jsonb_build_object('product_id', p_product_id, 'storage_path', p_storage_path), v_division, null);
  return v_id;
end;
$$;

revoke all on function api.add_product_image(uuid, text, integer, integer, text) from public;
grant execute on function api.add_product_image(uuid, text, integer, integer, text) to authenticated;
