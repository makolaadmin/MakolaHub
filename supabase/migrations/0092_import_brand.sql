-- 0092: the Store's import takes a Brand column (ADR-101). api.import_products as
-- 0090 left it (with its v.codes_held check), and one change: each new product is
-- created with its brand, which the Store's shelves filter by. Nothing else changes.

CREATE OR REPLACE FUNCTION api.import_products(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_division public.divisions;
  v_dry boolean := private.jbool(p, 'dry_run');
  v_status text := private.jtext(p, 'status', 10);
  v_products jsonb := private.jarray(p, 'products', 200);
  v_outlet uuid;
  v_default_tax uuid;
  v_results jsonb := '[]'::jsonb;
  v_new_categories text[] := '{}'::text[];
  v_problems integer := 0;
  v_new integer := 0;
  v_skipped integer := 0;
  x jsonb;
  k jsonb;
  v_name text;
  v_packs jsonb;
  v_category text;
  v_category_id uuid;
  v_tax text;
  v_tax_id uuid;
  v_codes text[];
  v_tracked boolean;
  v_counted integer;
  v_saved jsonb;
  v_variant uuid;
  v_message text;
begin
  perform private.assert_keys(coalesce(p, '{}'), array['division_id', 'status', 'dry_run', 'products'], 'an import');
  select * into v_division from public.divisions where id = private.juuid(p, 'division_id');
  if v_division.id is null or not private.has_division_permission('catalogue.edit', v_division.id) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
      using errcode = 'P0001';
  end if;
  if v_division.code <> 'store' then
    raise exception 'MAKOLA_INVALID_INPUT: only Store products are imported from a spreadsheet' using errcode = 'P0001';
  end if;
  if v_dry is null then
    raise exception 'MAKOLA_INVALID_INPUT: say whether this is a dry run' using errcode = 'P0001';
  end if;
  if v_status is null or v_status not in ('draft', 'active') then
    raise exception 'MAKOLA_INVALID_INPUT: import products as drafts or on sale' using errcode = 'P0001';
  end if;
  if jsonb_array_length(v_products) = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: the file has no products' using errcode = 'P0001';
  end if;
  -- Stock is counted at the Store's outlet; a division with several outlets imports without stock.
  select case when count(*) = 1 then min(dl.id::text)::uuid end into v_outlet
  from public.division_locations dl where dl.division_id = v_division.id;
  -- An empty Tax cell means the grocery default, while that category is in use.
  select id into v_default_tax from public.tax_categories where code = 'grocery_exempt' and archived_at is null;

  begin
    for x in select * from jsonb_array_elements(v_products) loop
      v_message := null;
      v_name := btrim(coalesce(x ->> 'name', ''));
      v_packs := case when jsonb_typeof(x -> 'packs') = 'array' then x -> 'packs' else '[]'::jsonb end;
      v_category := nullif(btrim(coalesce(x ->> 'category', '')), '');
      v_tax := nullif(btrim(coalesce(x ->> 'tax', '')), '');

      -- Skipped: a product the Store already sells under this name, or one of its barcodes.
      select string_agg(v.barcode, ', ') into v_message
      from public.product_variants v
      join public.division_offerings o on o.product_id = v.product_id
      where o.division_id = v_division.id and o.status <> 'archived' and v.archived_at is null
        and v.barcode in (select k2 ->> 'barcode' from jsonb_array_elements(v_packs) k2);
      if v_message is not null
         or exists (select 1 from public.division_offerings o join public.products pr on pr.id = o.product_id
                    where o.division_id = v_division.id and o.status <> 'archived'
                      and lower(coalesce(o.display_name, pr.name)) = lower(v_name)) then
        v_results := v_results || jsonb_build_object('row', x -> 'row', 'name', v_name, 'outcome', 'skipped',
          'message', case when v_message is null then 'Already in the Store'
                          else 'Already in the Store (barcode ' || v_message || ')' end);
        v_skipped := v_skipped + 1;
        continue;
      end if;

      begin
        if v_name = '' then
          raise exception 'MAKOLA_INVALID_INPUT: add a name' using errcode = 'P0001';
        end if;
        if jsonb_array_length(v_packs) not between 1 and 20 then
          raise exception 'MAKOLA_INVALID_INPUT: a product has 1 to 20 packs' using errcode = 'P0001';
        end if;
        -- A barcode another product still uses (a Kitchen one, say): added in Admin.
        select string_agg(v.barcode, ', ') into v_message from public.product_variants v
        where v.archived_at is null and v.codes_held
          and v.barcode in (select k2 ->> 'barcode' from jsonb_array_elements(v_packs) k2);
        if v_message is not null then
          raise exception 'MAKOLA_INVALID_INPUT: barcode % is already on another product, add this one in Admin',
            v_message using errcode = 'P0001';
        end if;
        select array_agg(k2 ->> 'barcode') into v_codes from jsonb_array_elements(v_packs) k2
        where nullif(k2 ->> 'barcode', '') is not null;
        if exists (select 1 from jsonb_array_elements(v_products) y, jsonb_array_elements(y -> 'packs') k3
                   where y is distinct from x and k3 ->> 'barcode' = any (coalesce(v_codes, '{}'))) then
          raise exception 'MAKOLA_INVALID_INPUT: another product in the file has the same barcode' using errcode = 'P0001';
        end if;

        v_category_id := null;
        if v_category is not null then
          select c.id into v_category_id from public.categories c
          where c.division_id = v_division.id and c.archived_at is null and lower(c.name) = lower(v_category);
          if v_category_id is null then
            v_category_id := api.save_category(jsonb_build_object('division_id', v_division.id, 'name', v_category));
            v_new_categories := v_new_categories || v_category;
          end if;
        end if;

        if v_tax is null then
          v_tax_id := v_default_tax;
          if v_tax_id is null then
            raise exception 'MAKOLA_INVALID_INPUT: give a tax category' using errcode = 'P0001';
          end if;
        else
          select tc.id into v_tax_id from public.tax_categories tc
          where tc.archived_at is null and (lower(tc.name) = lower(v_tax) or tc.code = lower(v_tax));
          if v_tax_id is null then
            raise exception 'MAKOLA_INVALID_INPUT: there is no tax category named %', v_tax using errcode = 'P0001';
          end if;
        end if;

        -- Store products track stock, as in Admin's form: a pack without a count has none on hand.
        v_tracked := exists (select 1 from jsonb_array_elements(v_packs) k2
                             where coalesce((k2 ->> 'stock')::numeric, 0) > 0);
        if v_tracked and v_outlet is null then
          raise exception 'MAKOLA_INVALID_INPUT: stock is counted in Admin when the Store has several outlets'
            using errcode = 'P0001';
        end if;

        v_saved := api.save_offering(jsonb_build_object(
          'division_id', v_division.id,
          'product', jsonb_build_object(
            'name', v_name,
            'description', nullif(btrim(coalesce(x ->> 'description', '')), ''),
            -- The maker's name on the pack (0092, ADR-101); 80 characters, like Admin's field.
            'brand', nullif(btrim(left(coalesce(x ->> 'brand', ''), 80)), ''),
            'kind', 'packaged_good',
            'variants', (select jsonb_agg(jsonb_build_object(
                                  'name', k2 ->> 'name', 'is_default', ord = 1, 'sort_order', ord - 1,
                                  'sku', nullif(k2 ->> 'sku', ''), 'barcode', nullif(k2 ->> 'barcode', ''))
                                order by ord)
                         from jsonb_array_elements(v_packs) with ordinality as t(k2, ord))),
          'status', v_status,
          'available_online', true,
          'available_pos', true,
          'category_ids', case when v_category_id is null then '[]'::jsonb else jsonb_build_array(v_category_id) end,
          'tax_category_id', v_tax_id,
          'inventory_mode', 'tracked',
          'prices', (select jsonb_agg(jsonb_build_object('variant_name', k2 ->> 'name',
                                                         'price_cents', (k2 ->> 'price_cents')::bigint))
                     from jsonb_array_elements(v_packs) k2)));

        if v_tracked then
          for k in select * from jsonb_array_elements(v_packs) loop
            v_counted := coalesce((k ->> 'stock')::integer, 0);
            continue when v_counted = 0;
            select v.id into v_variant from public.product_variants v
            where v.product_id = (v_saved ->> 'product_id')::uuid and v.archived_at is null
              and lower(v.name) = lower(k ->> 'name');
            perform api.count_stock(jsonb_build_object('outlet_id', v_outlet, 'variant_id', v_variant,
                                                       'counted', v_counted));
          end loop;
        end if;

        v_results := v_results || jsonb_build_object('row', x -> 'row', 'name', v_name, 'outcome', 'new');
        v_new := v_new + 1;
      exception when others then
        -- Who may import is not a row's problem: it stops the whole import.
        if sqlerrm like 'MAKOLA_FORBIDDEN%' or sqlerrm like 'MAKOLA_MFA_REQUIRED%' then
          raise;
        end if;
        v_message := case
          when sqlerrm like 'MAKOLA_%: %' then substr(sqlerrm, position(': ' in sqlerrm) + 2)
          when sqlerrm like 'MAKOLA_PRICE_MISSING%' then 'every pack needs a price'
          when sqlstate = '23505' then 'a barcode or SKU is already used'
          when sqlstate in ('22P02', '22003') then 'a price or stock count has the wrong format'
          else 'this row could not be saved' end;
        v_results := v_results || jsonb_build_object('row', x -> 'row', 'name', v_name, 'outcome', 'problem',
                                                      'message', v_message);
        v_problems := v_problems + 1;
      end;
    end loop;

    -- A dry run, or any problem: everything above is undone; the results stay.
    if v_dry or v_problems > 0 then
      raise exception 'MAKOLA_IMPORT_UNDONE' using errcode = 'P0001';
    end if;
  exception when others then
    if sqlerrm <> 'MAKOLA_IMPORT_UNDONE' then
      raise;
    end if;
  end;

  if not v_dry and v_problems = 0 and v_new > 0 then
    perform private.audit('catalogue.imported', 'division', v_division.id, null,
                          jsonb_build_object('products', v_new, 'skipped', v_skipped, 'status', v_status,
                                             'new_categories', (select coalesce(jsonb_agg(distinct c), '[]'::jsonb)
                                                                 from unnest(v_new_categories) c)),
                          v_division.id, null);
  end if;
  return jsonb_build_object('dry_run', v_dry, 'imported', not v_dry and v_problems = 0,
                            'products', v_results,
                            'new_categories', (select coalesce(jsonb_agg(distinct c), '[]'::jsonb)
                                               from unnest(v_new_categories) c),
                            'counts', jsonb_build_object('new', v_new, 'skipped', v_skipped, 'problems', v_problems));
end;
$function$;
