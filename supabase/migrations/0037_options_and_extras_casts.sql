-- 0036's api.save_modifier_group assigned private.jint (bigint) to integer variables,
-- which the schema linter rejects. Same function, with explicit casts (ADR-066).

create or replace function api.save_modifier_group(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_group public.modifier_groups;
  v_division uuid;
  v_name text := btrim(coalesce(private.jtext(p, 'name', 80), ''));
  v_min integer := coalesce(private.jint(p, 'min_select'), 0)::integer;
  v_max integer := coalesce(private.jint(p, 'max_select'), 1)::integer;
  v_options jsonb := coalesce(p -> 'options', '[]'::jsonb);
  v_option jsonb;
  v_option_id uuid;
  v_existing public.modifier_options;
  v_kept uuid[] := '{}';
  v_price bigint;
  v_order integer := 0;
  v_defaults integer := 0;
  v_price_changed boolean := false;
begin
  perform private.assert_keys(coalesce(p, '{}'),
    array['id', 'division_id', 'name', 'min_select', 'max_select', 'options'], 'option group');
  if v_id is not null then
    select * into v_group from public.modifier_groups where id = v_id for update;
    if not found then
      raise exception 'MAKOLA_NOT_FOUND: no such option group' using errcode = 'P0001';
    end if;
    v_division := v_group.division_id;
  else
    v_division := private.juuid(p, 'division_id');
  end if;
  if v_division is null or not private.has_division_permission('catalogue.edit', v_division) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
      using errcode = 'P0001';
  end if;
  if v_name = '' then
    raise exception 'MAKOLA_INVALID_INPUT: give the group a name' using errcode = 'P0001';
  end if;
  if v_min < 0 or v_max < 1 or v_min > v_max or v_max > 50 then
    raise exception 'MAKOLA_INVALID_INPUT: choose between 0 and 50, with the minimum no more than the maximum'
      using errcode = 'P0001';
  end if;
  if jsonb_typeof(v_options) <> 'array' or jsonb_array_length(v_options) = 0 or jsonb_array_length(v_options) > 50 then
    raise exception 'MAKOLA_INVALID_INPUT: add 1 to 50 options' using errcode = 'P0001';
  end if;
  if v_min > jsonb_array_length(v_options) then
    raise exception 'MAKOLA_INVALID_INPUT: the group asks for more choices than it has options' using errcode = 'P0001';
  end if;
  if (select count(distinct lower(btrim(o ->> 'name'))) from jsonb_array_elements(v_options) o)
     <> jsonb_array_length(v_options) then
    raise exception 'MAKOLA_INVALID_INPUT: option names must differ' using errcode = 'P0001';
  end if;

  if v_id is null then
    insert into public.modifier_groups (division_id, name, selection, min_select, max_select)
    values (v_division, v_name, case when v_max > 1 then 'multiple' else 'single' end::public.modifier_selection,
            v_min, v_max)
    returning * into v_group;
  else
    update public.modifier_groups
    set name = v_name, min_select = v_min, max_select = v_max, archived_at = null,
        selection = case when v_max > 1 then 'multiple' else 'single' end::public.modifier_selection
    where id = v_id
    returning * into v_group;
  end if;

  for v_option in select value from jsonb_array_elements(v_options)
  loop
    perform private.assert_keys(v_option,
      array['id', 'name', 'kitchen_name', 'price_delta_cents', 'is_default', 'is_available'], 'option');
    v_option_id := private.juuid(v_option, 'id');
    v_price := coalesce(private.jint(v_option, 'price_delta_cents'), 0);
    if v_price < 0 or v_price > 1000000 then
      raise exception 'MAKOLA_INVALID_INPUT: an extra price is between 0 and 10000.00' using errcode = 'P0001';
    end if;
    if btrim(coalesce(v_option ->> 'name', '')) = '' then
      raise exception 'MAKOLA_INVALID_INPUT: give each option a name' using errcode = 'P0001';
    end if;
    if coalesce(private.jbool(v_option, 'is_default'), false) then
      v_defaults := v_defaults + 1;
    end if;
    if v_option_id is not null then
      select * into v_existing from public.modifier_options where id = v_option_id and group_id = v_group.id;
      if not found then
        raise exception 'MAKOLA_INVALID_INPUT: an option belongs to another group' using errcode = 'P0001';
      end if;
      v_price_changed := v_price_changed or v_existing.price_delta_cents <> v_price;
      update public.modifier_options
      set name = btrim(left(v_option ->> 'name', 80)),
          kitchen_name = nullif(btrim(left(coalesce(v_option ->> 'kitchen_name', ''), 24)), ''),
          price_delta_cents = v_price,
          is_default = coalesce(private.jbool(v_option, 'is_default'), false),
          is_available = coalesce(private.jbool(v_option, 'is_available'), true),
          sort_order = v_order, archived_at = null
      where id = v_option_id;
    else
      v_price_changed := v_price_changed or v_price <> 0;
      insert into public.modifier_options
        (group_id, name, kitchen_name, price_delta_cents, is_default, is_available, sort_order)
      values (v_group.id, btrim(left(v_option ->> 'name', 80)),
              nullif(btrim(left(coalesce(v_option ->> 'kitchen_name', ''), 24)), ''), v_price,
              coalesce(private.jbool(v_option, 'is_default'), false),
              coalesce(private.jbool(v_option, 'is_available'), true), v_order)
      returning id into v_option_id;
    end if;
    v_kept := v_kept || v_option_id;
    v_order := v_order + 1;
  end loop;

  if v_defaults > v_max then
    raise exception 'MAKOLA_INVALID_INPUT: more options are preselected than may be chosen' using errcode = 'P0001';
  end if;
  -- An extra price set or changed needs catalogue.price too (as a product price does).
  if v_price_changed then
    perform private.require_price_permission(v_division, null);
  end if;

  update public.modifier_options set archived_at = now()
  where group_id = v_group.id and archived_at is null and id <> all (v_kept);

  perform private.audit(case when v_id is null then 'catalogue.option_group_created'
                             else 'catalogue.option_group_saved' end,
    'modifier_group', v_group.id, null,
    jsonb_build_object('name', v_name, 'min_select', v_min, 'max_select', v_max, 'options', v_options),
    v_division, null);
  return v_group.id;
end;
$$;
