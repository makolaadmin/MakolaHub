-- Barcodes given by scanning, and product codes the till can find (ADR-153).

-- Gives one size its barcode, or with null takes it away, and touches nothing else of the product.
-- `was` is the barcode the person saw, so a change made meanwhile is never written over.
create function api.set_barcode(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.juuid(p, 'variant_id');
  v_new text := private.jtext(p, 'barcode', 14);
  v public.product_variants;
  v_divisions uuid[];
begin
  perform private.assert_keys(coalesce(p, '{}'), array['variant_id', 'barcode', 'was'], 'barcode');
  select * into v from public.product_variants where id = v_id and archived_at is null for update;
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: no such product' using errcode = 'P0001';
  end if;
  -- As api.save_product: a product both divisions sell needs the right to edit it in each.
  select coalesce(array_agg(distinct o.division_id), '{}') into v_divisions
  from public.division_offerings o where o.product_id = v.product_id and o.archived_at is null;
  if cardinality(v_divisions) = 0 or exists (
       select 1 from unnest(v_divisions) d
       where not private.has_division_permission(
         case when cardinality(v_divisions) = 1 then 'catalogue.edit' else 'catalogue.shared.edit' end, d)) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required in every division that sells it'
      using errcode = 'P0001';
  end if;
  if v_new !~ '^[0-9]{8,14}$' then
    raise exception 'MAKOLA_INVALID_INPUT: a barcode is 8 to 14 digits' using errcode = 'P0001';
  end if;
  -- Sent twice: done already.
  if v.barcode is not distinct from v_new then
    return;
  end if;
  if v.barcode is distinct from private.jtext(p, 'was', 14) then
    raise exception 'MAKOLA_CONFLICT: its barcode was changed meanwhile' using errcode = 'P0001';
  end if;
  begin
    update public.product_variants set barcode = v_new where id = v.id;
  exception when unique_violation then
    raise exception 'MAKOLA_CODE_TAKEN: another product has this barcode' using errcode = 'P0001';
  end;
  perform private.audit('catalogue.barcode_set', 'product', v.product_id,
    jsonb_build_object('variant_id', v.id, 'barcode', v.barcode),
    jsonb_build_object('variant_id', v.id, 'barcode', v_new),
    case when cardinality(v_divisions) = 1 then v_divisions[1] end, null);
end;
$$;
revoke all on function api.set_barcode(jsonb) from public, anon;
grant execute on function api.set_barcode(jsonb) to authenticated;

-- As 0147, with each size's product code (its SKU or PLU), which a cashier can type.
create or replace function api.pos_catalogue(p_location_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_outlets uuid[];
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  perform private.require_pos_unlocked();
  select coalesce(array_agg(dl.id), '{}') into v_outlets
  from public.division_locations dl
  where dl.id = any (private.my_outlets('pos.order.create')) and dl.location_id = p_location_id
    and dl.is_active and dl.pos_enabled;

  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(item order by (item ->> 'division_code'), (item ->> 'is_featured')::boolean desc,
                                     (item ->> 'sort_order')::integer, item ->> 'name')
      from (
        select jsonb_build_object(
          'offering_id', s.offering_id,
          'division_location_id', s.division_location_id,
          'division_id', s.division_id,
          'division_code', s.division_code,
          'product_id', s.product_id,
          'name', min(s.name),
          'image_path', min(s.image_path),
          'category_ids', to_jsonb(min(s.category_ids)),
          'is_featured', bool_or(s.is_featured),
          'sort_order', min(s.sort_order),
          'variants', jsonb_agg(jsonb_build_object(
            'variant_id', s.variant_id,
            'name', s.variant_name,
            'pieces', s.pieces,
            'is_default', s.is_default_variant,
            'sold_by', s.sold_by,
            'unit', s.unit_of_measure,
            'price_cents', s.price_cents,
            'compare_at_cents', s.compare_at_cents,
            'offer_label', s.offer_label,
            'offer_unit_discount_cents', s.offer_unit_discount_cents,
            'is_available', s.is_available,
            'barcode', v.barcode,
            'code', v.sku,
            'stock', (select lv.on_hand - lv.reserved
                      from public.offering_locations ol
                      join public.division_offerings o on o.id = ol.offering_id and o.inventory_mode = 'tracked'
                      join public.inventory_levels lv on lv.inventory_location_id = ol.inventory_location_id
                                                     and lv.variant_id = s.variant_id
                      where ol.offering_id = s.offering_id and ol.division_location_id = s.division_location_id))
            order by s.variant_sort_order),
          'modifier_groups', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', mg.id, 'name', mg.name,
              'min_select', coalesce(omg.min_override, mg.min_select),
              'max_select', coalesce(omg.max_override, mg.max_select),
              'options', coalesce((
                select jsonb_agg(jsonb_build_object('id', mo.id, 'name', mo.name,
                                                    'price_delta_cents', mo.price_delta_cents,
                                                    'is_default', mo.is_default)
                                 order by mo.sort_order)
                from public.modifier_options mo
                where mo.group_id = mg.id and mo.archived_at is null and mo.is_available), '[]'::jsonb))
              order by omg.sort_order)
            from public.offering_modifier_groups omg
            join public.modifier_groups mg on mg.id = omg.group_id and mg.archived_at is null
            where omg.offering_id = s.offering_id), '[]'::jsonb)) as item
        from public.sellable_items s
        join public.product_variants v on v.id = s.variant_id
        where s.division_location_id = any (v_outlets) and s.available_pos
        group by s.offering_id, s.division_location_id, s.division_id, s.division_code, s.product_id
      ) x), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'division_code', d.code, 'name', c.name, 'icon', c.icon)
                       order by d.code, c.sort_order, c.name)
      from public.categories c
      join public.divisions d on d.id = c.division_id
      join public.division_locations dl on dl.division_id = d.id and dl.id = any (v_outlets)
      where c.is_visible and c.archived_at is null and c.parent_id is null), '[]'::jsonb));
end;
$$;
