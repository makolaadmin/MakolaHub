-- Low stock on the customer sites (M5.2, ADR-084): "Only 3 left".
-- sellable_items gains low_stock_left: how many are left, only when a tracked item is at or
-- under its low-stock line (5 when staff set none). Otherwise null, so the public catalogue
-- never shows how much the shop holds. The order still checks and takes the real stock.

create function private.low_stock_left(p_mode public.inventory_mode, p_inventory_location_id uuid, p_variant_id uuid)
returns integer
language sql
stable security definer
set search_path = ''
as $$
  select floor(l.on_hand)::integer
  from public.inventory_levels l
  where p_mode = 'tracked'
    and l.inventory_location_id = p_inventory_location_id
    and l.variant_id = p_variant_id
    and l.on_hand >= 1
    and l.on_hand <= coalesce(l.low_stock_at, 5);
$$;

comment on function private.low_stock_left(public.inventory_mode, uuid, uuid) is
  'Units left of a tracked variant at or under its low-stock line (5 when none is set); null otherwise.';

revoke all on function private.low_stock_left(public.inventory_mode, uuid, uuid) from public;
grant execute on function private.low_stock_left(public.inventory_mode, uuid, uuid) to anon, authenticated;

create or replace view public.sellable_items with (security_invoker = true) as
 SELECT dl.id AS division_location_id,
    dl.location_id,
    o.division_id,
    d.code AS division_code,
    o.id AS offering_id,
    p.id AS product_id,
    v.id AS variant_id,
    COALESCE(o.display_name, p.name) AS name,
    v.name AS variant_name,
    v.is_default AS is_default_variant,
    v.sold_by,
    v.unit_of_measure,
    v.quantity_step,
    pr.id AS offering_price_id,
    pr.price_cents,
    pr.compare_at_cents,
    pr.currency,
    NOT (EXISTS ( SELECT 1
           FROM public.outlet_availability a
          WHERE a.division_location_id = dl.id AND a.offering_id = o.id AND (a.variant_id IS NULL OR a.variant_id = v.id) AND NOT a.is_available AND (a.unavailable_until IS NULL OR a.unavailable_until > now()))) AND private.in_stock(o.inventory_mode, ol.inventory_location_id, v.id) AS is_available,
    o.available_online,
    o.available_pos,
    o.tax_category_id,
    COALESCE(oi.storage_path, pi.storage_path) AS image_path,
    COALESCE(( SELECT array_agg(ca.category_id ORDER BY ca.sort_order) AS array_agg
           FROM public.category_assignments ca
          WHERE ca.offering_id = o.id), '{}'::uuid[]) AS category_ids,
    o.is_featured,
    o.sort_order,
    v.sort_order AS variant_sort_order,
    vi.storage_path AS variant_image_path,
    bo.offer_id,
    bo.label AS offer_label,
    bo.unit_discount_cents AS offer_unit_discount_cents,
    private.low_stock_left(o.inventory_mode, ol.inventory_location_id, v.id) AS low_stock_left
   FROM public.division_offerings o
     JOIN public.divisions d ON d.id = o.division_id AND d.is_active
     JOIN public.products p ON p.id = o.product_id AND p.archived_at IS NULL
     JOIN public.product_variants v ON v.product_id = p.id AND v.archived_at IS NULL
     JOIN public.offering_locations ol ON ol.offering_id = o.id AND ol.is_listed
     JOIN public.division_locations dl ON dl.id = ol.division_location_id AND dl.is_active
     CROSS JOIN LATERAL ( SELECT x.id,
            x.price_cents,
            x.compare_at_cents,
            x.currency
           FROM public.offering_prices x
          WHERE x.offering_id = o.id AND x.variant_id = v.id AND (x.location_id = dl.location_id OR x.location_id IS NULL) AND x.effective @> now()
          ORDER BY x.location_id
         LIMIT 1) pr
     LEFT JOIN public.product_images oi ON oi.id = o.image_id
     LEFT JOIN LATERAL ( SELECT i.storage_path
           FROM public.product_images i
          WHERE i.product_id = p.id AND i.variant_id IS NULL
          ORDER BY i.sort_order, i.created_at
         LIMIT 1) pi ON true
     LEFT JOIN LATERAL ( SELECT i.storage_path
           FROM public.product_images i
          WHERE i.variant_id = v.id
          ORDER BY i.created_at DESC, i.sort_order DESC
         LIMIT 1) vi ON true
     LEFT JOIN LATERAL private.best_offer(o.division_id, o.id, pr.price_cents, pr.compare_at_cents) bo(offer_id, label, kind, value, unit_discount_cents) ON true
  WHERE o.status = 'active'::public.offering_status;
