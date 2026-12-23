-- Checkout on the till (ADR-096): a sale and its payment are saved together, and the till's
-- catalogue says each size's barcode, so a scan finds it.

-- One call, one transaction: the order through api.place_order, then its payment. When either is
-- refused nothing is kept, so groceries never leave on an unpaid order because a second request
-- was lost. The same idempotency key returns the same sale and never records a second payment.
create function api.sell_at_counter(p_order jsonb, p_method public.payment_method, p_received_cents bigint default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_due bigint;
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  if private.jtext(p_order, 'channel', 10) is distinct from 'pos'
     or private.jtext(p_order, 'origin_app', 20) is distinct from 'pos' then
    raise exception 'MAKOLA_INVALID_INPUT: only a walk-in sale is paid as it is made' using errcode = 'P0001';
  end if;
  if private.jint(p_order, 'expected_total_cents') is null then
    raise exception 'MAKOLA_INVALID_INPUT: expected_total_cents is required' using errcode = 'P0001';
  end if;
  if p_method is null or p_method not in ('cash', 'card_present') then
    raise exception 'MAKOLA_INVALID_INPUT: counter payments are cash or card_present' using errcode = 'P0001';
  end if;

  v_order_id := (api.place_order(p_order) ->> 'order_id')::uuid;

  -- A retry finds the payment of the first try, whatever has happened to it since.
  if not exists (select 1 from public.payments
                 where order_id = v_order_id and method in ('cash', 'card_present')) then
    v_due := private.order_due_cents(v_order_id);
    -- Nothing is owed when a code or points covered the whole sale.
    if v_due > 0 then
      perform api.record_counter_payment(v_order_id, p_method, v_due, p_received_cents);
    end if;
  end if;

  return private.pos_order_json(v_order_id);
end;
$$;

revoke all on function api.sell_at_counter(jsonb, public.payment_method, bigint) from public, anon;
grant execute on function api.sell_at_counter(jsonb, public.payment_method, bigint) to authenticated;

-- As in 0053, with each size's barcode.
CREATE OR REPLACE FUNCTION api.pos_catalogue(p_location_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
            'is_default', s.is_default_variant,
            'sold_by', s.sold_by,
            'unit', s.unit_of_measure,
            'price_cents', s.price_cents,
            'compare_at_cents', s.compare_at_cents,
            'offer_label', s.offer_label,
            'offer_unit_discount_cents', s.offer_unit_discount_cents,
            'is_available', s.is_available,
            'barcode', v.barcode,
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
$function$;
