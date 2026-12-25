-- The Store's opening (M5.7, ADR-098; owner answers 2026-12-23).
--
-- 1. Tax categories the admin manages. Until now the four categories came with the schema
--    (0004) and only their rates changed in Admin (0060). The admin now adds a category with
--    its rate, renames one, and deletes one. A deleted category is archived, never erased:
--    order lines keep the code they were charged under (order_items.tax_category_code) and its
--    rate history stays in public.tax_rates. Products that used it move to the category the
--    admin chooses, in the same transaction. Guard: the admin only, as for rates
--    (private.require_tax_admin: platform.manage with two-step verification).
--
-- 2. A spreadsheet import of Store products (api.import_products). Each product goes through
--    api.save_offering and each stock count through api.count_stock, so every permission
--    (catalogue.edit, catalogue.price with two-step verification, inventory.adjust) and every
--    value is checked exactly as when the product is typed in. A dry run does the same work
--    and rolls it back, which is how the preview knows what the database will say. A real run
--    writes nothing unless every product in the call can be written. Products already in the
--    Store (same name, or a barcode the Store already sells) are skipped, so the same file can
--    be uploaded again.

-- ── 1. Tax categories ────────────────────────────────────────────────────────────────────
alter table public.tax_categories add column archived_at timestamptz;

comment on column public.tax_categories.archived_at is
  'Deleted in Admin (0087). Kept for the rates and the order lines that name it; no offering may use it.';

-- Two categories in use never share a name (case ignored).
create unique index tax_categories_live_name on public.tax_categories (lower(name)) where archived_at is null;

-- No offering is put in a deleted category, whatever writes it.
create function private.refuse_archived_tax_category()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' or new.tax_category_id is distinct from old.tax_category_id)
     and exists (select 1 from public.tax_categories tc
                 where tc.id = new.tax_category_id and tc.archived_at is not null) then
    raise exception 'MAKOLA_INVALID_INPUT: that tax category was deleted, choose another' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger division_offerings_live_tax_category
  before insert or update of tax_category_id on public.division_offerings
  for each row execute function private.refuse_archived_tax_category();

-- As in 0060, plus how many products use each category, and without deleted ones.
create or replace function api.tax_rates_admin()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l public.locations;
begin
  perform private.require_tax_admin();
  select * into l from public.locations where id = private.tax_location_id();
  if l.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no location' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'location_id', l.id,
    'location', l.name,
    'timezone', l.timezone,
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'tax_category_id', tc.id,
        'code', tc.code,
        'name', tc.name,
        'description', tc.description,
        'rate_bps', tr.rate_bps,
        'since', lower(tr.effective),
        'is_confirmed', coalesce(tr.is_confirmed, false),
        'note', tr.note,
        'products', (select count(*) from public.division_offerings o
                     where o.tax_category_id = tc.id and o.status <> 'archived')) order by tc.name, tc.id)
      from public.tax_categories tc
      left join public.tax_rates tr
        on tr.tax_category_id = tc.id and tr.location_id = l.id and tr.effective @> now()
      where tc.archived_at is null), '[]'::jsonb));
end;
$$;

-- A name and description as typed, checked; the description may be empty.
create function private.tax_category_text(p_name text, p_description text, p_except uuid,
                                          out clean_name text, out clean_description text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  clean_name := btrim(coalesce(p_name, ''));
  clean_description := nullif(btrim(coalesce(p_description, '')), '');
  if char_length(clean_name) not between 1 and 80 then
    raise exception 'MAKOLA_INVALID_INPUT: give the category a name of up to 80 characters' using errcode = 'P0001';
  end if;
  if char_length(clean_description) > 300 then
    raise exception 'MAKOLA_INVALID_INPUT: keep the description to 300 characters' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.tax_categories tc
             where tc.archived_at is null and lower(tc.name) = lower(clean_name) and tc.id is distinct from p_except) then
    raise exception 'MAKOLA_INVALID_INPUT: another tax category has that name' using errcode = 'P0001';
  end if;
end;
$$;

-- A new category with its first rate (in basis points), at the location. Returns its id.
create function api.create_tax_category(p_name text, p_description text, p_rate_bps integer, p_confirmed boolean,
                                        p_note text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
  v_base text;
  v_code text;
  v_n integer := 1;
  v_id uuid;
begin
  perform private.require_tax_admin();
  select * into t from private.tax_category_text(p_name, p_description, null);
  if p_rate_bps is null or p_rate_bps < 0 or p_rate_bps > 10000 then
    raise exception 'MAKOLA_INVALID_INPUT: enter a rate from 0%% to 100%%' using errcode = 'P0001';
  end if;
  -- A code for reports and order lines, from the name; never shown to customers.
  v_base := left(btrim(regexp_replace(lower(t.clean_name), '[^a-z0-9]+', '_', 'g'), '_'), 34);
  if v_base !~ '^[a-z]' then
    v_base := left('tax_' || v_base, 34);
  end if;
  v_base := rtrim(v_base, '_');
  v_code := v_base;
  while exists (select 1 from public.tax_categories where code = v_code) loop
    v_n := v_n + 1;
    v_code := v_base || '_' || v_n;
  end loop;
  begin
    insert into public.tax_categories (code, name, description) values (v_code, t.clean_name, t.clean_description)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'MAKOLA_INVALID_INPUT: another tax category has that name' using errcode = 'P0001';
  end;
  perform private.audit('tax.category_created', 'tax_category', v_id, null,
                        jsonb_build_object('code', v_code, 'name', t.clean_name, 'description', t.clean_description),
                        null, private.tax_location_id());
  perform api.set_tax_rate(v_id, p_rate_bps, p_confirmed, p_note);
  return v_id;
end;
$$;

-- A new name or description. The code stays, so reports keep one line per category.
create function api.rename_tax_category(p_tax_category_id uuid, p_name text, p_description text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.tax_categories;
  t record;
begin
  perform private.require_tax_admin();
  select * into c from public.tax_categories where id = p_tax_category_id and archived_at is null for update;
  if c.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no such tax category' using errcode = 'P0001';
  end if;
  select * into t from private.tax_category_text(p_name, p_description, c.id);
  if t.clean_name = c.name and t.clean_description is not distinct from c.description then
    return;
  end if;
  begin
    update public.tax_categories set name = t.clean_name, description = t.clean_description where id = c.id;
  exception when unique_violation then
    raise exception 'MAKOLA_INVALID_INPUT: another tax category has that name' using errcode = 'P0001';
  end;
  perform private.audit('tax.category_renamed', 'tax_category', c.id,
                        jsonb_build_object('name', c.name, 'description', c.description),
                        jsonb_build_object('name', t.clean_name, 'description', t.clean_description),
                        null, private.tax_location_id());
end;
$$;

-- Deletes (archives) a category. The products that use it, archived ones included, move to
-- p_move_to first, which must be another category in use with a rate. Returns how many moved.
create function api.delete_tax_category(p_tax_category_id uuid, p_move_to uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.tax_categories;
  m public.tax_categories;
  v_used integer;
  v_live integer;
begin
  perform private.require_tax_admin();
  select * into c from public.tax_categories where id = p_tax_category_id and archived_at is null for update;
  if c.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no such tax category' using errcode = 'P0001';
  end if;
  select count(*) into v_live from public.tax_categories where archived_at is null;
  if v_live <= 1 then
    raise exception 'MAKOLA_INVALID_INPUT: keep at least one tax category' using errcode = 'P0001';
  end if;

  select count(*) into v_used from public.division_offerings where tax_category_id = c.id;
  if v_used > 0 then
    if p_move_to is null then
      raise exception 'MAKOLA_INVALID_INPUT: choose the tax category its % products move to', v_used
        using errcode = 'P0001';
    end if;
    select * into m from public.tax_categories where id = p_move_to and archived_at is null and id <> c.id for share;
    if m.id is null then
      raise exception 'MAKOLA_INVALID_INPUT: choose another tax category for its products' using errcode = 'P0001';
    end if;
    -- Orders for a product in a category without a rate are refused: move only to one with a rate.
    if not exists (select 1 from public.tax_rates tr
                   where tr.tax_category_id = m.id and tr.location_id = private.tax_location_id()
                     and tr.effective @> now()) then
      raise exception 'MAKOLA_INVALID_INPUT: give % a rate before moving products to it', m.name
        using errcode = 'P0001';
    end if;
    update public.division_offerings set tax_category_id = m.id where tax_category_id = c.id;
  end if;

  update public.tax_categories set archived_at = now() where id = c.id;
  perform private.audit('tax.category_deleted', 'tax_category', c.id,
                        jsonb_build_object('code', c.code, 'name', c.name),
                        jsonb_build_object('products_moved', v_used, 'moved_to', m.code),
                        null, private.tax_location_id());
  return v_used;
end;
$$;

revoke all on function
  private.refuse_archived_tax_category(), private.tax_category_text(text, text, uuid),
  api.create_tax_category(text, text, integer, boolean, text), api.rename_tax_category(uuid, text, text),
  api.delete_tax_category(uuid, uuid)
from public, anon, authenticated;
grant execute on function
  api.create_tax_category(text, text, integer, boolean, text), api.rename_tax_category(uuid, text, text),
  api.delete_tax_category(uuid, uuid)
to authenticated;

-- ── 2. The Store's spreadsheet import ────────────────────────────────────────────────────
-- p: { division_id, status: 'draft' | 'active', dry_run: boolean, products: [
--        { row, name, description?, category?, tax?, packs: [{ row, name, price_cents, barcode?, sku?, stock? }] } ] }
-- The page reads the file and groups rows by product name; everything is checked again here.
-- Returns { dry_run, imported, products: [{ row, name, outcome: new | skipped | problem, message? }],
--           new_categories: [names] }. A real run writes only when no product has a problem.
create function api.import_products(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_division public.divisions;
  v_dry boolean := private.jbool(p, 'dry_run');
  v_status text := private.jtext(p, 'status', 10);
  v_products jsonb := private.jarray(p, 'products', 200);
  v_outlet uuid;
  v_default_tax uuid;
  v_results jsonb := '[]'::jsonb;
  v_new_categories text[] := '{}';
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
        -- A barcode another product has (a Kitchen one, or one the Store archived): added in Admin.
        select string_agg(v.barcode, ', ') into v_message from public.product_variants v
        where v.archived_at is null and v.barcode in (select k2 ->> 'barcode' from jsonb_array_elements(v_packs) k2);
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

        -- Stock for every pack or for none: a tracked pack without a count would show sold out.
        v_tracked := exists (select 1 from jsonb_array_elements(v_packs) k2 where k2 ? 'stock');
        if v_tracked and exists (select 1 from jsonb_array_elements(v_packs) k2 where not (k2 ? 'stock')) then
          raise exception 'MAKOLA_INVALID_INPUT: give every pack a stock count, or none' using errcode = 'P0001';
        end if;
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
          'inventory_mode', case when v_tracked then 'tracked' else 'untracked' end,
          'prices', (select jsonb_agg(jsonb_build_object('variant_name', k2 ->> 'name',
                                                         'price_cents', (k2 ->> 'price_cents')::bigint))
                     from jsonb_array_elements(v_packs) k2)));

        if v_tracked then
          for k in select * from jsonb_array_elements(v_packs) loop
            v_counted := (k ->> 'stock')::integer;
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
$$;

revoke all on function api.import_products(jsonb) from public, anon, authenticated;
grant execute on function api.import_products(jsonb) to authenticated;
