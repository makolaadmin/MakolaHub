-- 0162: archived products that nothing ever used can be deleted (ADR-147), as suppliers,
-- assets, categories and option groups are (ADR-126, ADR-129).
--
-- api.delete_products takes the listings picked in Admin and deletes each product that is
-- archived everywhere and has no record: no order, no stock movement, no purchase order, no
-- promotion or advert. The rest are kept, each with the reason. Its prices, listings, sizes,
-- photos and sold-out switches go with it; every deletion is audited.

-- Prices stay undeletable, except those of the listing the function has checked and named.
drop trigger offering_prices_no_delete on public.offering_prices;
create trigger offering_prices_no_delete before delete on public.offering_prices
  for each row when (not private.sync_applying())
  execute function private.reject_unchecked_delete('offering', 'offering_id');

-- Why a product cannot be deleted, or null when it can. The caller has locked it.
create function private.product_kept_because(p_product_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.division_offerings o
                 where o.product_id = p_product_id and o.status <> 'archived') then 'not_archived'
    when exists (select 1 from public.division_offerings o
                 where o.product_id = p_product_id
                   and not private.has_division_permission('catalogue.archive', o.division_id)) then 'other_division'
    when exists (select 1 from public.order_items i where i.product_id = p_product_id) then 'ordered'
    when exists (select 1 from public.inventory_movements m join public.product_variants v on v.id = m.variant_id
                 where v.product_id = p_product_id)
      or exists (select 1 from public.inventory_levels l join public.product_variants v on v.id = l.variant_id
                 where v.product_id = p_product_id and (l.on_hand <> 0 or l.reserved <> 0))
      or exists (select 1 from public.stock_allocations a join public.product_variants v on v.id = a.variant_id
                 where v.product_id = p_product_id) then 'stock'
    when exists (select 1 from public.purchase_order_lines l join public.product_variants v on v.id = l.variant_id
                 where v.product_id = p_product_id) then 'purchase_order'
    when exists (select 1 from public.division_offerings o
                 where o.product_id = p_product_id
                   and (exists (select 1 from public.offer_targets t where t.offering_id = o.id)
                        or exists (select 1 from public.promo_banners b where b.link_offering_id = o.id)
                        or exists (select 1 from public.adverts a where a.link_offering_id = o.id))) then 'promotion'
  end;
$$;
revoke all on function private.product_kept_because(uuid) from public, anon, authenticated;

create function api.delete_products(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_products uuid[];
  v_product public.products;
  v_offering public.division_offerings;
  v_why text;
  v_sizes text;
  v_paths jsonb;
  v_divisions uuid[];
  v_division uuid;
  v_deleted jsonb := '[]'::jsonb;
  v_kept jsonb := '[]'::jsonb;
begin
  perform private.assert_keys(p, array['ids'], 'deleting products');
  begin
    select coalesce(array_agg(distinct x::uuid), '{}') into v_ids
    from jsonb_array_elements_text(private.jarray(p, 'ids', 200)) x;
  exception when invalid_text_representation then
    raise exception 'MAKOLA_INVALID_INPUT: ids: products are named by their ids' using errcode = 'P0001';
  end;
  if cardinality(v_ids) = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: ids: choose the products' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.division_offerings o
             where o.id = any (v_ids) and not private.has_division_permission('catalogue.archive', o.division_id)) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.archive is required at every outlet of the division'
      using errcode = 'P0001';
  end if;
  -- A shop server may hold sales or counts the cloud has not seen; they would arrive for a
  -- product that is gone, and its upload would stop there.
  if exists (select 1 from public.sites where status = 'active' or last_pull_at is not null) then
    raise exception 'MAKOLA_IN_USE: products are only archived once a shop server is in use' using errcode = 'P0001';
  end if;

  -- Always in the same order, so two people deleting at once wait instead of deadlocking.
  -- An id nobody has any more was deleted already: nothing to do.
  select coalesce(array_agg(distinct product_id order by product_id), '{}') into v_products
  from public.division_offerings where id = any (v_ids);

  for i in 1 .. cardinality(v_products) loop
    perform 1 from public.division_offerings where product_id = v_products[i] order by id for update;
    select * into v_product from public.products where id = v_products[i] for update;
    continue when not found;
    v_why := private.product_kept_because(v_product.id);

    if v_why is null then
      select string_agg(name, ', ' order by sort_order, name) into v_sizes
      from public.product_variants where product_id = v_product.id;
      -- Only files in the product's own folder: the app deletes them after this.
      select coalesce(jsonb_agg(storage_path), '[]') into v_paths
      from public.product_images
      where product_id = v_product.id and starts_with(storage_path, 'products/' || v_product.id || '/');
      select array_agg(division_id order by division_id) into v_divisions
      from public.division_offerings where product_id = v_product.id;
      begin
        for v_offering in select * from public.division_offerings where product_id = v_product.id loop
          perform set_config('makola.delete_checked', 'offering:' || v_offering.id, true);
          delete from public.offering_prices where offering_id = v_offering.id;
          delete from public.offering_locations where offering_id = v_offering.id;
          delete from public.division_offerings where id = v_offering.id;
        end loop;
        perform set_config('makola.delete_checked', '', true);
        delete from public.inventory_levels
        where variant_id in (select id from public.product_variants where product_id = v_product.id);
        delete from public.products where id = v_product.id;
      exception when foreign_key_violation then
        -- Something began to use it since the check, or a later table names it: it stays whole.
        v_why := 'in_use';
      end;
    end if;

    if v_why is not null then
      v_kept := v_kept || jsonb_build_object('id', v_product.id, 'name', v_product.name, 'why', v_why);
      continue;
    end if;
    -- Once for each division that listed it, so each finds it in its log.
    foreach v_division in array v_divisions loop
      perform private.audit('catalogue.product_deleted', 'product', v_product.id,
                            to_jsonb(v_product) - 'updated_at' || jsonb_build_object('sizes', v_sizes), null,
                            v_division, null);
    end loop;
    v_deleted := v_deleted || jsonb_build_object('id', v_product.id, 'name', v_product.name, 'photos', v_paths);
  end loop;
  return jsonb_build_object('deleted', v_deleted, 'kept', v_kept);
end;
$$;
revoke all on function api.delete_products(jsonb) from public, anon;
grant execute on function api.delete_products(jsonb) to authenticated;

-- The files of a deleted product: whoever may archive products may remove them, and nobody
-- can tell any more whose product it was. A product that exists keeps its own rule.
create function private.can_delete_product_image(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_name !~ '^products/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|png)$' then
    return false;
  end if;
  if exists (select 1 from public.products where id = split_part(p_name, '/', 2)::uuid) then
    return private.can_write_product_image(p_name);
  end if;
  return coalesce(cardinality(private.my_divisions('catalogue.archive')), 0) > 0;
end;
$$;
revoke all on function private.can_delete_product_image(text) from public, anon;
grant execute on function private.can_delete_product_image(text) to authenticated;

alter policy product_images_delete on storage.objects
  using (bucket_id = 'product-images' and private.can_delete_product_image(name));
-- A delete only finds rows its caller may read, and nobody could read this folder's rows, so
-- removed photos were never taken out of the storage. Whoever may delete one can now see it.
create policy product_images_read on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and private.can_delete_product_image(name));
