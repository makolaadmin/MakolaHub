-- ADR-100: a barcode or SKU belongs to what is in use, sizes can swap theirs, and a size added
-- to a product both divisions sell gets a price in each.

-- 1. Codes in use. A removed size, and every size of a product archived in all its divisions,
--    lets its barcode and SKU go; they stay on the row and count again if it comes back.
alter table public.product_variants add column codes_held boolean not null default true;
comment on column public.product_variants.codes_held is
  'False while every division has archived the product: its barcode and SKU are free (0090).';

alter table public.product_variants drop constraint product_variants_sku_key;
drop index public.product_variants_barcode_idx;
create unique index product_variants_barcode_idx on public.product_variants (barcode)
  where barcode is not null and archived_at is null and codes_held;
create unique index product_variants_sku_idx on public.product_variants (sku)
  where sku is not null and archived_at is null and codes_held;

create function private.hold_product_codes() returns trigger
language plpgsql security definer set search_path to '' as $$
declare
  v_held boolean := exists (
    select 1 from public.division_offerings o where o.product_id = new.product_id and o.status <> 'archived');
begin
  update public.product_variants v set codes_held = v_held
  where v.product_id = new.product_id and v.codes_held is distinct from v_held;
  return null;
exception
  when unique_violation then
    raise exception 'MAKOLA_CODE_TAKEN: another product now uses its barcode or SKU' using errcode = 'P0001';
end $$;
revoke all on function private.hold_product_codes() from public;

create trigger division_offerings_hold_codes
  after insert or update of status on public.division_offerings
  for each row execute function private.hold_product_codes();

-- 2. Saving sizes: as before, but it lets go of old names and codes before it sets the new ones.
CREATE OR REPLACE FUNCTION private.save_variants(p_product_id uuid, p_variants jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v jsonb;
  v_id uuid;
  v_defaults integer := 0;
begin
  for v in select * from jsonb_array_elements(p_variants) loop
    if jsonb_typeof(v) <> 'object' then
      raise exception 'MAKOLA_INVALID_INPUT: each variant must be an object' using errcode = 'P0001';
    end if;
    if coalesce(private.jbool(v, 'is_default'), false) then
      v_defaults := v_defaults + 1;
    end if;
  end loop;
  if v_defaults > 1 then
    raise exception 'MAKOLA_INVALID_INPUT: only one variant can be the default' using errcode = 'P0001';
  end if;
  if v_defaults = 1 then
    update public.product_variants set is_default = false where product_id = p_product_id and is_default;
  end if;

  -- First let go of what this save changes (0090): a removed size keeps nothing from the others,
  -- and two sizes can swap a name, a barcode or a SKU. The loop below then sets the new values.
  for v in select * from jsonb_array_elements(p_variants) loop
    v_id := private.juuid(v, 'id');
    continue when v_id is null;
    if coalesce(private.jbool(v, 'archived'), false) then
      update public.product_variants set archived_at = now()
      where id = v_id and product_id = p_product_id and archived_at is null;
    else
      update public.product_variants pv set
        name = case when lower(private.jtext(v, 'name', 80)) <> lower(pv.name) then pv.id::text else pv.name end,
        sku = case when v ? 'sku' and private.jtext(v, 'sku', 64) is distinct from pv.sku then null else pv.sku end,
        barcode = case when v ? 'barcode' and private.jtext(v, 'barcode', 14) is distinct from pv.barcode
                       then null else pv.barcode end
      where pv.id = v_id and pv.product_id = p_product_id
        and (lower(private.jtext(v, 'name', 80)) <> lower(pv.name)
             or (v ? 'sku' and private.jtext(v, 'sku', 64) is distinct from pv.sku)
             or (v ? 'barcode' and private.jtext(v, 'barcode', 14) is distinct from pv.barcode));
    end if;
  end loop;

  for v in select * from jsonb_array_elements(p_variants) loop
    v_id := private.juuid(v, 'id');
    if v_id is null then
      insert into public.product_variants
        (product_id, name, sku, barcode, sold_by, unit_of_measure, quantity_step, is_default, sort_order)
      values (
        p_product_id,
        coalesce(private.jtext(v, 'name', 80), 'Regular'),
        private.jtext(v, 'sku', 64),
        private.jtext(v, 'barcode', 14),
        coalesce(private.jtext(v, 'sold_by', 10)::public.sold_by, 'unit'),
        coalesce(private.jtext(v, 'unit_of_measure', 4)::public.uom, 'each'),
        coalesce(private.jnum(v, 'quantity_step'), 1),
        coalesce(private.jbool(v, 'is_default'), false),
        coalesce(private.jint(v, 'sort_order'), 0)::integer
      );
    else
      update public.product_variants pv set
        name = case when v ? 'name' then coalesce(private.jtext(v, 'name', 80), pv.name) else pv.name end,
        sku = case when v ? 'sku' then private.jtext(v, 'sku', 64) else pv.sku end,
        barcode = case when v ? 'barcode' then private.jtext(v, 'barcode', 14) else pv.barcode end,
        sold_by = case when v ? 'sold_by' then private.jtext(v, 'sold_by', 10)::public.sold_by else pv.sold_by end,
        unit_of_measure = case when v ? 'unit_of_measure'
                               then private.jtext(v, 'unit_of_measure', 4)::public.uom else pv.unit_of_measure end,
        quantity_step = case when v ? 'quantity_step' then private.jnum(v, 'quantity_step') else pv.quantity_step end,
        is_default = case when v ? 'is_default' then private.jbool(v, 'is_default') else pv.is_default end,
        sort_order = case when v ? 'sort_order' then private.jint(v, 'sort_order')::integer else pv.sort_order end,
        archived_at = case when v ? 'archived'
                           then case when private.jbool(v, 'archived') then coalesce(pv.archived_at, now()) end
                           else pv.archived_at end
      where pv.id = v_id and pv.product_id = p_product_id;
      if not found then
        raise exception 'MAKOLA_INVALID_INPUT: variant % does not belong to this product', v_id using errcode = 'P0001';
      end if;
    end if;
  end loop;
exception
  when invalid_text_representation then
    raise exception 'MAKOLA_INVALID_INPUT: unknown sold_by or unit_of_measure' using errcode = 'P0001';
end;
$function$;

-- 3. The import reads the same rule (0088, otherwise unchanged).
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

-- 4. The other division's prices for new sizes, in the same transaction (0089 took one offering).
drop function api.save_product_and_offering(jsonb, jsonb);
create function api.save_product_and_offering(p_product jsonb, p_offering jsonb, p_other_prices jsonb default '[]')
returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  x jsonb;
begin
  if jsonb_typeof(p_other_prices) is distinct from 'array' or jsonb_array_length(p_other_prices) > 10 then
    raise exception 'MAKOLA_INVALID_INPUT: other prices must be a list' using errcode = 'P0001';
  end if;
  for x in select p_offering union all select * from jsonb_array_elements(p_other_prices) loop
    if private.juuid(x, 'id') is null or not exists (
      select 1 from public.division_offerings o
      where o.id = private.juuid(x, 'id') and o.product_id = private.juuid(p_product, 'id')
    ) then
      raise exception 'MAKOLA_INVALID_INPUT: that is not this product''s offering' using errcode = 'P0001';
    end if;
  end loop;
  -- Each checks its own permission, exactly as when it is called alone.
  perform api.save_product(p_product);
  for x in select * from jsonb_array_elements(p_other_prices) loop
    -- Prices only: everything else about the other division's offering is changed on its own page.
    perform api.save_offering(jsonb_build_object('id', x -> 'id', 'prices', coalesce(x -> 'prices', '[]'::jsonb)));
  end loop;
  return api.save_offering(p_offering);
end $$;
comment on function api.save_product_and_offering(jsonb, jsonb, jsonb) is
  'Saves a product''s identity and sizes with one division''s offering, and the other division''s prices, together (ADR-099, ADR-100).';
revoke all on function api.save_product_and_offering(jsonb, jsonb, jsonb) from public, anon;
grant execute on function api.save_product_and_offering(jsonb, jsonb, jsonb) to authenticated;

-- 5. Products archived already let their codes go too. Last: it leaves deferred checks waiting.
update public.product_variants v set codes_held = false
where not exists (select 1 from public.division_offerings o where o.product_id = v.product_id and o.status <> 'archived')
  and exists (select 1 from public.division_offerings o where o.product_id = v.product_id);
