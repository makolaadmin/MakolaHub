-- A photo for a size (ADR-064, owner request 2026-12-21): a bowl and a pan of the same
-- dish look different, so a size may have its own photo. It is optional: a size without
-- one shows the product's photo. The product's photo never comes from a size photo.

alter table public.product_images
  add column variant_id uuid references public.product_variants (id) on delete cascade;
create index product_images_variant_idx on public.product_images (variant_id);
comment on column public.product_images.variant_id is
  'Null: a photo of the product. Set: the photo of that size; the newest one is shown.';

-- A size photo belongs to one of the product's own sizes.
create function private.product_image_variant_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.variant_id is not null and not exists (
    select 1 from public.product_variants v where v.id = new.variant_id and v.product_id = new.product_id
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: the size belongs to another product' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger product_images_variant_check before insert or update of variant_id, product_id
  on public.product_images for each row execute function private.product_image_variant_check();
revoke all on function private.product_image_variant_check() from public, anon, authenticated;

-- add_product_image: as in 0011, plus the optional size.
drop function api.add_product_image(uuid, text, integer, integer, text);

create function api.add_product_image(
  p_product_id uuid,
  p_storage_path text,
  p_width integer,
  p_height integer,
  p_alt_text text default null,
  p_variant_id uuid default null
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

  insert into public.product_images (product_id, variant_id, storage_path, alt_text, width, height, sort_order)
  values (
    p_product_id, p_variant_id, p_storage_path, nullif(btrim(left(p_alt_text, 200)), ''), p_width, p_height,
    coalesce((select max(sort_order) + 1 from public.product_images where product_id = p_product_id), 0)
  )
  returning id into v_id;

  select created_by_division_id into v_division from public.products where id = p_product_id;
  perform private.audit('catalogue.image_added', 'product_image', v_id, null,
    jsonb_build_object('product_id', p_product_id, 'variant_id', p_variant_id, 'storage_path', p_storage_path),
    v_division, null);
  return v_id;
end;
$$;

revoke all on function api.add_product_image(uuid, text, integer, integer, text, uuid) from public;
grant execute on function api.add_product_image(uuid, text, integer, integer, text, uuid) to authenticated;

-- sellable_items: as in 0004, except that the product's fallback photo skips size photos,
-- and a last column gives each size's own photo (null: show image_path).
create or replace view public.sellable_items with (security_invoker = true) as
select
  dl.id as division_location_id,
  dl.location_id,
  o.division_id,
  d.code as division_code,
  o.id as offering_id,
  p.id as product_id,
  v.id as variant_id,
  coalesce(o.display_name, p.name) as name,
  v.name as variant_name,
  v.is_default as is_default_variant,
  v.sold_by,
  v.unit_of_measure,
  v.quantity_step,
  pr.id as offering_price_id,
  pr.price_cents,
  pr.compare_at_cents,
  pr.currency,
  coalesce(ol.is_available or ol.unavailable_until <= now(), false) as is_available,
  o.available_online,
  o.available_pos,
  o.tax_category_id,
  coalesce(oi.storage_path, pi.storage_path) as image_path,
  coalesce(
    (select array_agg(ca.category_id order by ca.sort_order) from public.category_assignments ca
     where ca.offering_id = o.id),
    '{}') as category_ids,
  o.is_featured,
  o.sort_order,
  v.sort_order as variant_sort_order,
  vi.storage_path as variant_image_path
from public.division_offerings o
join public.divisions d on d.id = o.division_id and d.is_active
join public.products p on p.id = o.product_id and p.archived_at is null
join public.product_variants v on v.product_id = p.id and v.archived_at is null
join public.offering_locations ol on ol.offering_id = o.id and ol.is_listed
join public.division_locations dl on dl.id = ol.division_location_id and dl.is_active
cross join lateral (
  select x.id, x.price_cents, x.compare_at_cents, x.currency
  from public.offering_prices x
  where x.offering_id = o.id and x.variant_id = v.id
    and (x.location_id = dl.location_id or x.location_id is null)
    and x.effective @> now()
  order by x.location_id nulls last
  limit 1
) pr
left join public.product_images oi on oi.id = o.image_id
left join lateral (
  select i.storage_path from public.product_images i
  where i.product_id = p.id and i.variant_id is null
  order by i.sort_order, i.created_at limit 1
) pi on true
left join lateral (
  select i.storage_path from public.product_images i
  where i.variant_id = v.id
  order by i.created_at desc, i.sort_order desc limit 1
) vi on true
where o.status = 'active';

comment on view public.sellable_items is
  'One row per outlet × active offering × live variant with a current price (DATABASE_DESIGN §4). '
  'Callers filter on available_online / available_pos for their channel. variant_image_path is the '
  'size''s own photo (0033), null when the size shows image_path.';
