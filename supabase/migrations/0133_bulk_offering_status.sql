-- 0133: the Products bulk bar changes every selected product's status in one call (ADR-127).
--
-- The bar called api.save_offering once per product, one after the other, so ten products were
-- ten round trips. api.set_offerings_status runs the same api.save_offering for each, in one
-- transaction: every check (permission, archive rights, a price for every size before Active) and
-- every audit entry stay exactly as they are, and either all the products change or none does.
-- A refusal names the product it was about in the error's detail.

create function api.set_offerings_status(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text := private.jtext(p, 'status', 20);
  v_ids uuid[];
  v_id uuid;
  v_name text;
begin
  perform private.assert_keys(p, array['ids', 'status'], 'a status change');
  if v_status is null then
    raise exception 'MAKOLA_INVALID_INPUT: status: choose a status' using errcode = 'P0001';
  end if;
  begin
    select coalesce(array_agg(distinct x::uuid), '{}') into v_ids
    from jsonb_array_elements_text(private.jarray(p, 'ids', 200)) x;
  exception when invalid_text_representation then
    raise exception 'MAKOLA_INVALID_INPUT: ids: products are named by their ids' using errcode = 'P0001';
  end;
  if cardinality(v_ids) = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: ids: choose the products' using errcode = 'P0001';
  end if;
  foreach v_id in array v_ids loop
    begin
      perform api.save_offering(jsonb_build_object('id', v_id, 'status', v_status));
    exception when sqlstate 'P0001' then
      select pr.name into v_name
      from public.division_offerings o join public.products pr on pr.id = o.product_id
      where o.id = v_id;
      raise exception '%', sqlerrm using errcode = 'P0001', detail = coalesce(v_name, '');
    end;
  end loop;
  return jsonb_build_object('count', cardinality(v_ids));
end;
$$;
revoke all on function api.set_offerings_status(jsonb) from public, anon;
grant execute on function api.set_offerings_status(jsonb) to authenticated;
