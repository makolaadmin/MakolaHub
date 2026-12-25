-- 0135: deleting what was made by mistake and never used (ADR-129), as suppliers since 0131.
--
-- An asset, a place, an asset category, a maintenance plan, a catalogue category or an option
-- group added by mistake could only be retired, switched off or archived, so it stayed for good.
-- Each now has a delete that works only while nothing names it; anything with history is
-- refused with a sentence saying what to do instead. Every deletion is audited.
--
-- The no-delete triggers stay. They now let one row through when the function that checked it
-- has named it in the transaction-local setting makola.delete_checked ('<kind>:<id>'); every
-- other delete is refused as before.

create function private.reject_unchecked_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- tg_argv: the kind the setting names, and the column holding that kind's id.
  if current_setting('makola.delete_checked', true) = tg_argv[0] || ':' || (to_jsonb(old) ->> tg_argv[1]) then
    return old;
  end if;
  raise exception 'MAKOLA_IMMUTABLE: % rows are never deleted (retire, stop or take back instead)', tg_table_name
    using errcode = 'P0001';
end;
$$;
revoke all on function private.reject_unchecked_delete() from public, anon, authenticated;

drop trigger assets_no_delete on public.assets;
create trigger assets_no_delete before delete on public.assets
  for each row execute function private.reject_unchecked_delete('asset', 'id');
-- An asset's first move (its arrival) goes with it; every other move is history.
drop trigger asset_moves_append_only on public.asset_moves;
create trigger asset_moves_append_only before update on public.asset_moves
  for each row execute function private.reject_change();
create trigger asset_moves_no_delete before delete on public.asset_moves
  for each row execute function private.reject_unchecked_delete('asset', 'asset_id');
drop trigger places_no_delete on public.places;
create trigger places_no_delete before delete on public.places
  for each row execute function private.reject_unchecked_delete('place', 'id');
drop trigger asset_categories_no_delete on public.asset_categories;
create trigger asset_categories_no_delete before delete on public.asset_categories
  for each row execute function private.reject_unchecked_delete('asset_category', 'id');
drop trigger maintenance_plans_no_delete on public.maintenance_plans;
create trigger maintenance_plans_no_delete before delete on public.maintenance_plans
  for each row execute function private.reject_unchecked_delete('plan', 'id');

-- Lets the one checked row through, deletes it, and closes the way again.
create function private.delete_checked(p_kind text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('makola.delete_checked', p_kind || ':' || p_id, true);
  case p_kind
    when 'asset' then
      delete from public.asset_moves where asset_id = p_id;
      delete from public.assets where id = p_id;
    when 'place' then delete from public.places where id = p_id;
    when 'asset_category' then delete from public.asset_categories where id = p_id;
    when 'plan' then delete from public.maintenance_plans where id = p_id;
  end case;
  perform set_config('makola.delete_checked', '', true);
end;
$$;
revoke all on function private.delete_checked(text, uuid) from public, anon, authenticated;

-- ── An asset ─────────────────────────────────────────────────────────────────────────────
-- Never moved after it arrived, never split, no papers or photos, no repair or service logged,
-- never on a room check, not retired. Its plans with nothing logged go with it.
create function api.delete_asset(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.assets;
  v_plan uuid;
begin
  perform private.assert_keys(p, array['id', 'version'], 'deleting an asset');
  v := private.asset_for(private.juuid(p, 'id'), 'assets.retire', true);
  perform private.asset_version(v, p);
  if v.status = 'retired' then
    raise exception 'MAKOLA_IN_USE: a retired asset keeps its history' using errcode = 'P0001';
  end if;
  if v.split_from is not null or exists (select 1 from public.assets where split_from = v.id) then
    raise exception 'MAKOLA_IN_USE: part of a group that was split keeps its history; retire it instead'
      using errcode = 'P0001';
  end if;
  if exists (select 1 from public.asset_moves where asset_id = v.id and from_location_id is not null) then
    raise exception 'MAKOLA_IN_USE: it has been moved, so its history stays; retire it instead' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.maintenance_records where asset_id = v.id) then
    raise exception 'MAKOLA_IN_USE: repairs or services are logged on it; retire it instead' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.asset_files where asset_id = v.id) then
    raise exception 'MAKOLA_IN_USE: it has papers or photos; remove them first, or retire it' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.asset_check_lines where asset_id = v.id) then
    raise exception 'MAKOLA_IN_USE: a room check has listed it; retire it instead' using errcode = 'P0001';
  end if;
  for v_plan in select id from public.maintenance_plans where asset_id = v.id loop
    perform private.delete_checked('plan', v_plan);
  end loop;
  perform private.delete_checked('asset', v.id);
  perform private.audit('asset.deleted', 'asset', v.id, to_jsonb(v) - 'updated_at', null, null, v.location_id);
  return jsonb_build_object('id', v.id, 'tag', v.tag, 'name', v.name);
end;
$$;

-- ── A maintenance plan ───────────────────────────────────────────────────────────────────
create function api.delete_maintenance_plan(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan public.maintenance_plans;
  v public.assets;
begin
  perform private.assert_keys(p, array['id'], 'deleting a plan');
  select * into v_plan from public.maintenance_plans where id = private.juuid(p, 'id');
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: there is no such plan' using errcode = 'P0001';
  end if;
  v := private.asset_for(v_plan.asset_id, 'assets.edit', true);
  select * into v_plan from public.maintenance_plans where id = v_plan.id for update;
  if exists (select 1 from public.maintenance_records where plan_id = v_plan.id) then
    raise exception 'MAKOLA_IN_USE: services are logged under this plan; switch it off instead' using errcode = 'P0001';
  end if;
  perform private.delete_checked('plan', v_plan.id);
  perform private.audit('asset.plan_deleted', 'asset', v.id, to_jsonb(v_plan) - 'updated_at', null, null, v.location_id);
  return jsonb_build_object('id', v_plan.id, 'name', v_plan.name);
end;
$$;

-- ── A place ──────────────────────────────────────────────────────────────────────────────
create function api.delete_place(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.places;
begin
  perform private.assert_keys(p, array['id'], 'deleting a place');
  select * into v from public.places where id = private.juuid(p, 'id') for update;
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: there is no such place' using errcode = 'P0001';
  end if;
  if not private.asset_can(v.location_id, 'assets.edit') then
    raise exception 'MAKOLA_FORBIDDEN: places need assets.edit at this location' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.assets where place_id = v.id)
     or exists (select 1 from public.asset_moves where from_place_id = v.id or to_place_id = v.id) then
    raise exception 'MAKOLA_IN_USE: assets are or were kept here; switch it off instead' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.asset_checks where place_id = v.id)
     or exists (select 1 from public.asset_check_lines where listed_place_id = v.id) then
    raise exception 'MAKOLA_IN_USE: a room check was done here; switch it off instead' using errcode = 'P0001';
  end if;
  perform private.delete_checked('place', v.id);
  perform private.audit('place.deleted', 'place', v.id, to_jsonb(v) - 'updated_at', null, null, v.location_id);
  return jsonb_build_object('id', v.id, 'name', v.name);
end;
$$;

-- ── An asset category ────────────────────────────────────────────────────────────────────
create function api.delete_asset_category(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.asset_categories;
begin
  perform private.assert_keys(p, array['id'], 'deleting a category');
  perform private.assets_editor_somewhere();
  select * into v from public.asset_categories where id = private.juuid(p, 'id') for update;
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: there is no such category' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.assets where category_id = v.id) then
    raise exception 'MAKOLA_IN_USE: assets are in this category, retired ones too; switch it off instead'
      using errcode = 'P0001';
  end if;
  perform private.delete_checked('asset_category', v.id);
  perform private.audit('asset_category.deleted', 'asset_category', v.id, to_jsonb(v) - 'updated_at', null, null, null);
  return jsonb_build_object('id', v.id, 'name', v.name);
end;
$$;

-- ── A catalogue category ─────────────────────────────────────────────────────────────────
-- No product in it (archived ones too), no category under it, no offer or banner naming it.
create function api.delete_category(p_category_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.categories;
begin
  select * into v from public.categories where id = p_category_id for update;
  if not found or not private.has_division_permission('catalogue.archive', v.division_id) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.archive is required at every outlet of the division'
      using errcode = 'P0001';
  end if;
  if exists (select 1 from public.category_assignments where category_id = v.id) then
    raise exception 'MAKOLA_IN_USE: products are in this category, archived ones too; archive it instead'
      using errcode = 'P0001';
  end if;
  if exists (select 1 from public.categories where parent_id = v.id) then
    raise exception 'MAKOLA_IN_USE: other categories sit under it; archive it instead' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.offer_targets where category_id = v.id)
     or exists (select 1 from public.promo_banners where link_category_id = v.id) then
    raise exception 'MAKOLA_IN_USE: a promotion names it; archive it instead' using errcode = 'P0001';
  end if;
  delete from public.categories where id = v.id;
  perform private.audit('catalogue.category_deleted', 'category', v.id, to_jsonb(v) - 'updated_at', null,
                        v.division_id, null);
  return jsonb_build_object('id', v.id, 'name', v.name);
end;
$$;

-- ── An option group ──────────────────────────────────────────────────────────────────────
-- On no product, and never chosen on an order. Its options go with it.
create function api.delete_modifier_group(p_group_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.modifier_groups;
begin
  select * into v from public.modifier_groups where id = p_group_id for update;
  if not found or not private.has_division_permission('catalogue.archive', v.division_id) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.archive is required at every outlet of the division'
      using errcode = 'P0001';
  end if;
  if exists (select 1 from public.offering_modifier_groups where group_id = v.id) then
    raise exception 'MAKOLA_IN_USE: products offer these options; take them off the products first, or archive it'
      using errcode = 'P0001';
  end if;
  if exists (select 1 from public.order_item_modifiers m
             where m.modifier_group_id = v.id
                or m.modifier_option_id in (select id from public.modifier_options where group_id = v.id)) then
    raise exception 'MAKOLA_IN_USE: orders have chosen these options; archive it instead' using errcode = 'P0001';
  end if;
  delete from public.modifier_options where group_id = v.id;
  delete from public.modifier_groups where id = v.id;
  perform private.audit('catalogue.option_group_deleted', 'modifier_group', v.id, to_jsonb(v) - 'updated_at', null,
                        v.division_id, null);
  return jsonb_build_object('id', v.id, 'name', v.name);
end;
$$;

revoke all on function api.delete_asset(jsonb) from public, anon;
revoke all on function api.delete_maintenance_plan(jsonb) from public, anon;
revoke all on function api.delete_place(jsonb) from public, anon;
revoke all on function api.delete_asset_category(jsonb) from public, anon;
revoke all on function api.delete_category(uuid) from public, anon;
revoke all on function api.delete_modifier_group(uuid) from public, anon;
grant execute on function api.delete_asset(jsonb) to authenticated;
grant execute on function api.delete_maintenance_plan(jsonb) to authenticated;
grant execute on function api.delete_place(jsonb) to authenticated;
grant execute on function api.delete_asset_category(jsonb) to authenticated;
grant execute on function api.delete_category(uuid) to authenticated;
grant execute on function api.delete_modifier_group(uuid) to authenticated;
