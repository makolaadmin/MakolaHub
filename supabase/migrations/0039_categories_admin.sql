-- Categories in Admin (ADR-068, owner request 2026-12-21): staff create, rename,
-- reorder, hide and archive the Kitchen menu's categories. The table (0004) existed;
-- only a way to manage it was missing. A category's slug is set when it is created and
-- never changes, so links to it (the landing page's tiles, #anchors) keep working.
-- Permissions as for products: catalogue.edit at every outlet of the division;
-- catalogue.archive to archive.

-- Creates a category (no id) or updates one: { id?, division_id (new only), name, icon?, is_visible? }
create function api.save_category(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_category public.categories;
  v_division uuid;
  v_name text := btrim(coalesce(private.jtext(p, 'name', 60), ''));
  v_icon text := nullif(btrim(coalesce(private.jtext(p, 'icon', 40), '')), '');
  v_visible boolean := coalesce(private.jbool(p, 'is_visible'), true);
  v_base text;
  v_slug text;
  v_n integer := 1;
begin
  perform private.assert_keys(coalesce(p, '{}'), array['id', 'division_id', 'name', 'icon', 'is_visible'], 'category');
  if v_id is not null then
    select * into v_category from public.categories where id = v_id for update;
    if not found then
      raise exception 'MAKOLA_NOT_FOUND: no such category' using errcode = 'P0001';
    end if;
    v_division := v_category.division_id;
  else
    v_division := private.juuid(p, 'division_id');
  end if;
  if v_division is null or not private.has_division_permission('catalogue.edit', v_division) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
      using errcode = 'P0001';
  end if;
  if v_name = '' then
    raise exception 'MAKOLA_INVALID_INPUT: give the category a name' using errcode = 'P0001';
  end if;
  if v_icon is not null and v_icon !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'MAKOLA_INVALID_INPUT: unknown icon' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.categories c
             where c.division_id = v_division and c.archived_at is null
               and lower(c.name) = lower(v_name) and c.id is distinct from v_id) then
    raise exception 'MAKOLA_INVALID_INPUT: there is already a category with that name' using errcode = 'P0001';
  end if;

  if v_id is null then
    v_base := left(trim(both '-' from regexp_replace(lower(v_name), '[^a-z0-9]+', '-', 'g')), 50);
    if v_base = '' then
      v_base := 'category';
    end if;
    v_slug := v_base;
    while exists (select 1 from public.categories c where c.division_id = v_division and c.slug = v_slug) loop
      v_n := v_n + 1;
      v_slug := v_base || '-' || v_n;
    end loop;
    insert into public.categories (division_id, slug, name, icon, is_visible, sort_order)
    values (v_division, v_slug, v_name, v_icon, v_visible,
            coalesce((select max(sort_order) + 1 from public.categories where division_id = v_division), 0))
    returning * into v_category;
  else
    update public.categories set name = v_name, icon = v_icon, is_visible = v_visible
    where id = v_id returning * into v_category;
  end if;

  perform private.audit(case when v_id is null then 'catalogue.category_created' else 'catalogue.category_saved' end,
    'category', v_category.id, null,
    jsonb_build_object('name', v_name, 'icon', v_icon, 'is_visible', v_visible), v_division, null);
  return v_category.id;
end;
$$;

-- Sets the order of a division's categories: the ids in menu order (all of them or some;
-- those listed come first, in that order).
create function api.reorder_categories(p_division_id uuid, p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_division_id is null or not private.has_division_permission('catalogue.edit', p_division_id) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
      using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(coalesce(p_ids, '{}'::uuid[])) i(id)
             where not exists (select 1 from public.categories c where c.id = i.id and c.division_id = p_division_id)) then
    raise exception 'MAKOLA_INVALID_INPUT: a category belongs to another division' using errcode = 'P0001';
  end if;
  update public.categories c set sort_order = o.ord::integer - 1
  from unnest(p_ids) with ordinality as o(id, ord)
  where c.id = o.id;
  perform private.audit('catalogue.categories_reordered', 'division', p_division_id, null,
    jsonb_build_object('order', to_jsonb(p_ids)), p_division_id, null);
end;
$$;

-- Archives a category: it leaves the menu and its products; the products stay.
create function api.archive_category(p_category_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_category public.categories;
begin
  select * into v_category from public.categories where id = p_category_id for update;
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: no such category' using errcode = 'P0001';
  end if;
  if not private.has_division_permission('catalogue.archive', v_category.division_id) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.archive is required at every outlet of the division'
      using errcode = 'P0001';
  end if;
  update public.categories set archived_at = now() where id = v_category.id;
  delete from public.category_assignments where category_id = v_category.id;
  perform private.audit('catalogue.category_archived', 'category', v_category.id,
    jsonb_build_object('name', v_category.name), null, v_category.division_id, null);
end;
$$;

revoke all on function api.save_category(jsonb), api.reorder_categories(uuid, uuid[]), api.archive_category(uuid)
  from public, anon;
grant execute on function api.save_category(jsonb), api.reorder_categories(uuid, uuid[]), api.archive_category(uuid)
  to authenticated;
