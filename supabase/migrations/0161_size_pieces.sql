-- Pieces (ADR-146): how many pieces are in one of a size ("Plate" is 2 pieces of fish), so an
-- order can say "2 Plates = 4 pcs" on the till, the kitchen screen, the order and the receipt.
--
-- Optional, and only words: it never changes a price, an amount or stock. An order line keeps
-- the number it was placed with, like its name and price; older lines have none.
--
-- Every function is restated from its live definition with only the pieces added. Signatures
-- and grants are unchanged, so the previous release keeps working (ADR-144).

alter table public.product_variants
  add column pieces integer constraint product_variants_pieces_check check (pieces between 1 and 999);
comment on column public.product_variants.pieces is
  'Pieces in one of this size, for clear orders ("2 Plates = 4 pcs"). Null: not counted. Never a price or stock.';

alter table public.order_items
  add column variant_pieces integer constraint order_items_variant_pieces_check check (variant_pieces between 1 and 999);
comment on column public.order_items.variant_pieces is
  'product_variants.pieces when the order was placed (snapshot, set by order_items_pieces).';

-- The database takes the number itself: nothing the client sends reaches it. A line that arrives
-- by sync keeps the number it was placed with.
create function private.set_item_pieces()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select v.pieces into new.variant_pieces from public.product_variants v where v.id = new.variant_id;
  return new;
end;
$$;
revoke all on function private.set_item_pieces() from public, anon, authenticated;

create trigger order_items_pieces before insert on public.order_items
  for each row when (not private.sync_applying()) execute function private.set_item_pieces();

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
        (product_id, name, sku, barcode, sold_by, unit_of_measure, quantity_step, is_default, sort_order, pieces)
      values (
        p_product_id,
        coalesce(private.jtext(v, 'name', 80), 'Regular'),
        private.jtext(v, 'sku', 64),
        private.jtext(v, 'barcode', 14),
        coalesce(private.jtext(v, 'sold_by', 10)::public.sold_by, 'unit'),
        coalesce(private.jtext(v, 'unit_of_measure', 4)::public.uom, 'each'),
        coalesce(private.jnum(v, 'quantity_step'), 1),
        coalesce(private.jbool(v, 'is_default'), false),
        coalesce(private.jint(v, 'sort_order'), 0)::integer,
        private.jint(v, 'pieces')::integer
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
        pieces = case when v ? 'pieces' then private.jint(v, 'pieces')::integer else pv.pieces end,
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

CREATE OR REPLACE FUNCTION private.group_json(p_group_id uuid, p_staff boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'id', g.id, 'label', g.label, 'division_id', g.division_id, 'division_code', d.code,
    'division_location_id', g.division_location_id, 'method', g.method,
    'status', case when not p_staff and g.status = 'ready' and g.announce_at > now() then 'preparing' else g.status::text end,
    'hold_reason', g.hold_reason, 'scheduled_for', g.scheduled_for, 'release_at', g.release_at,
    'version', g.version, 'unknown_at', g.unknown_at, 'announce_at', g.announce_at, 'subtotal_cents', g.subtotal_cents, 'discount_cents', g.discount_cents,
    'tax_cents', g.tax_cents, 'fee_cents', g.fee_cents, 'tip_cents', g.tip_cents, 'total_cents', g.total_cents,
    'owed_cents', private.group_owed_cents(g), 'charge_kept', g.charge_kept,
    'prep_estimate_minutes', g.prep_estimate_minutes, 'accepted_at', g.accepted_at, 'ready_at', g.ready_at,
    'completed_at', g.completed_at, 'cancelled_at', g.cancelled_at,
    'delivery_address', g.delivery_address,
    'items', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', i.id, 'line_number', i.line_number, 'name', i.product_name, 'variant_name', i.variant_name, 'pieces', i.variant_pieces,
        'kitchen_name', case when p_staff then i.kitchen_name end, 'quantity', i.quantity,
        'unit_of_measure', i.unit_of_measure, 'unit_price_cents', i.unit_price_cents,
        'modifiers_unit_cents', i.modifiers_unit_cents, 'line_subtotal_cents', i.line_subtotal_cents,
        'discount_cents', i.line_discount_cents + i.order_discount_alloc_cents, 'tax_cents', i.tax_cents,
        'line_total_cents', i.line_total_cents, 'notes', i.notes,
        'removed', private.item_removed(i.id),
        'requires_preparation', case when p_staff then i.requires_preparation end,
        'prep_station_id', case when p_staff then i.prep_station_id end,
        'modifiers', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                         'group', m.group_name, 'option', m.option_name,
                         'kitchen_name', case when p_staff then m.kitchen_name end,
                         'price_delta_cents', m.price_delta_cents)) order by m.group_name, m.option_name), '[]')
                      from public.order_item_modifiers m where m.order_item_id = i.id)
      )) order by i.line_number)
      from public.order_items i where i.fulfillment_group_id = g.id), '[]')
  )
  from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
  where g.id = p_group_id;
$function$;

CREATE OR REPLACE FUNCTION private.kds_ticket(p_group fulfillment_groups, p_station_ids uuid[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'id', p_group.id, 'version', p_group.version, 'label', p_group.label, 'number', o.display_number,
    'status', p_group.status, 'hold_reason', p_group.hold_reason, 'method', p_group.method,
    'channel', o.channel, 'origin_app', o.origin_app, 'external_source', o.external_source,
    'customer', private.short_name(o.contact_name), 'order_note', o.customer_note,
    'addon_to', (select r.display_number from public.orders r where r.id = o.related_order_id),
    'placed_at', o.placed_at, 'released_at', p_group.released_at, 'release_at', p_group.release_at,
    'scheduled_for', p_group.scheduled_for, 'accepted_at', p_group.accepted_at, 'started_at', p_group.started_at,
    'ready_at', p_group.ready_at, 'completed_at', p_group.completed_at, 'cancelled_at', p_group.cancelled_at,
    'cancel_reason', p_group.cancel_reason,
    'prep_minutes', coalesce(p_group.prep_estimate_minutes, dl.prep_minutes_max),
    'payment', jsonb_build_object(
      'status', o.payment_status,
      'methods', coalesce((select jsonb_agg(distinct p.method) from public.payments p
                           where p.order_id = o.id and p.status = 'succeeded'), '[]'::jsonb),
      'due_method', (select p.method from public.payments p
                     where p.order_id = o.id and p.status = 'pending' order by p.created_at limit 1)),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'quantity', i.quantity - (private.item_removed(i.id) ->> 'quantity')::numeric,
        'name', coalesce(i.kitchen_name, i.product_name),
        'variant', i.variant_name, 'pieces', i.variant_pieces, 'notes', i.notes, 'requires_preparation', i.requires_preparation,
        -- Packing (ADR-095): ticked on a packing display, and the shop's first category, for the pick order.
        'picked', exists (select 1 from public.kds_item_picks p where p.order_item_id = i.id),
        'category', (select c.name from public.category_assignments ca join public.categories c on c.id = ca.category_id
                     where ca.offering_id = i.offering_id and c.archived_at is null
                     order by c.sort_order, c.name limit 1),
        'category_sort', (select c.sort_order from public.category_assignments ca
                          join public.categories c on c.id = ca.category_id
                          where ca.offering_id = i.offering_id and c.archived_at is null
                          order by c.sort_order, c.name limit 1),
        'modifiers', coalesce((select jsonb_agg(coalesce(m.kitchen_name, m.option_name) order by m.created_at, m.id)
                               from public.order_item_modifiers m where m.order_item_id = i.id), '[]'::jsonb))
        order by i.line_number)
      from public.order_items i
      where i.fulfillment_group_id = p_group.id
        and (cardinality(p_station_ids) = 0 or i.prep_station_id = any (p_station_ids))
        and i.quantity > (private.item_removed(i.id) ->> 'quantity')::numeric), '[]'::jsonb),
    -- Taken out while packing or cooking (ADR-090): shown so nobody makes or packs it.
    'removed', coalesce((
      select jsonb_agg(jsonb_build_object('name', coalesce(i.kitchen_name, i.product_name), 'variant', i.variant_name, 'pieces', i.variant_pieces,
                                          'quantity', r.quantity) order by r.created_at, r.id)
      from public.order_item_removals r join public.order_items i on i.id = r.order_item_id
      where r.fulfillment_group_id = p_group.id
        and (cardinality(p_station_ids) = 0 or i.prep_station_id = any (p_station_ids))), '[]'::jsonb),
    'other_station_items', (select count(*) from public.order_items i
                            where i.fulfillment_group_id = p_group.id and cardinality(p_station_ids) > 0
                              and (i.prep_station_id is null or not (i.prep_station_id = any (p_station_ids)))),
    'requires_preparation', exists (select 1 from public.order_items i
                                    where i.fulfillment_group_id = p_group.id and i.requires_preparation),
    'other_groups', coalesce((
      -- How far the other part is, never what is in it (ADR-095).
      select jsonb_agg(jsonb_build_object('division', dv.name, 'division_code', dv.code,
                                          'items', (select count(*) from public.order_items x
                                                    where x.fulfillment_group_id = og.id),
                                          'status', og.status, 'release_at', og.release_at, 'ready_at', og.ready_at,
                                          'ready_by', case when og.status in ('accepted', 'preparing') then
                                            coalesce(og.started_at, og.accepted_at, og.released_at)
                                            + make_interval(mins => coalesce(og.prep_estimate_minutes,
                                                                             odl.prep_minutes_max, 0)) end)
                       order by og.label)
      from public.fulfillment_groups og join public.divisions dv on dv.id = og.division_id
      join public.division_locations odl on odl.id = og.division_location_id
      where og.order_id = p_group.order_id and og.id <> p_group.id and og.status <> 'cancelled'), '[]'::jsonb)
  )
  from public.orders o
  join public.division_locations dl on dl.id = p_group.division_location_id
  where o.id = p_group.order_id;
$function$;

CREATE OR REPLACE FUNCTION private.pos_order_json(p_order_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'id', o.id,
    'number', o.display_number,
    'order_ref', o.order_ref,
    'channel', o.channel,
    'status', o.status,
    'payment_status', o.payment_status,
    'placed_at', o.placed_at,
    'customer', o.contact_name,
    'phone', o.contact_phone_e164,
    'note', o.customer_note,
    'addon_to', (select r.display_number from public.orders r where r.id = o.related_order_id),
    'addons', (select coalesce(jsonb_agg(a.display_number order by a.placed_at), '[]'::jsonb)
               from public.orders a where a.related_order_id = o.id and a.status <> 'cancelled'),
    'placed_by', (select s.display_name from public.staff_members s where s.id = o.assisted_by_staff_id),
    'placed_by_me', o.assisted_by_staff_id = private.my_staff_id(),
    'terminal', (select d.name from public.devices d where d.id = o.pos_device_id),
    'subtotal_cents', o.subtotal_cents,
    'discount_cents', o.discount_cents,
    'tax_cents', o.tax_cents,
    'total_cents', o.total_cents,
    'owed_cents', private.order_owed_cents(o.id),
    'due_cents', private.order_due_cents(o.id),
    'paid_cents', (select coalesce(sum(p.amount_cents), 0) from public.payments p
                   where p.order_id = o.id and p.status = 'succeeded'),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('method', p.method, 'amount_cents', p.amount_cents,
                                                              'change_cents', p.change_cents,
                                                              'reference', p.reference, 'sent_with', p.sent_with,
                                                              'receipt_number', p.receipt_number,
                                                              'payer_phone', p.payer_phone_e164, 'at', p.succeeded_at)
                                           order by p.succeeded_at, p.id), '[]'::jsonb)
                 from public.payments p where p.order_id = o.id and p.status = 'succeeded'),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object(
                 'id', g.id, 'label', g.label, 'division', d.name, 'division_code', d.code, 'method', g.method,
                 'status', g.status, 'hold_reason', g.hold_reason, 'scheduled_for', g.scheduled_for,
                 'ready_at', g.ready_at, 'cancel_reason', g.cancel_reason, 'division_location_id', g.division_location_id,
                 'items', (select coalesce(jsonb_agg(jsonb_build_object(
                             'name', i.product_name, 'variant', i.variant_name, 'pieces', i.variant_pieces, 'quantity', i.quantity,
                             'unit', i.unit_of_measure,
                             'removed_quantity', (private.item_removed(i.id) ->> 'quantity')::numeric,
                             'line_total_cents', i.line_total_cents, 'note', i.notes,
                             'modifiers', (select coalesce(jsonb_agg(m.option_name order by m.id), '[]'::jsonb)
                                           from public.order_item_modifiers m where m.order_item_id = i.id))
                             order by i.line_number), '[]'::jsonb)
                           from public.order_items i where i.fulfillment_group_id = g.id))
               order by g.label), '[]'::jsonb)
               from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
               where g.order_id = o.id))
  from public.orders o where o.id = p_order_id;
$function$;

CREATE OR REPLACE FUNCTION private.customer_order_view(p_order_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'order_ref', o.order_ref,
    'display_number', o.display_number,
    'status', private.customer_order_status(o.id),
    'payment_status', o.payment_status,
    'placed_at', o.placed_at,
    'contact_name', o.contact_name,
    'customer_note', o.customer_note,
    'subtotal_cents', o.subtotal_cents,
    'discount_cents', o.discount_cents,
    'tax_cents', o.tax_cents,
    'fee_cents', o.fee_cents,
    'tip_cents', o.tip_cents,
    'total_cents', o.total_cents,
    'owed_cents', private.order_owed_cents(o.id),
    'due_cents', private.order_due_cents(o.id),
    'can_cancel', private.customer_can_cancel(o.id),
    -- ADR-074: Pay now, its card payment, and refunds.
    'pay_online', o.pay_online,
    'payment', (select jsonb_build_object(
                  'id', p.id, 'status', p.status, 'amount_cents', p.amount_cents, 'expires_at', p.expires_at,
                  'provider_state', p.provider_state, 'failure_message', p.failure_message,
                  'card_brand', p.card_brand, 'card_last4', p.card_last4, 'wallet', p.wallet)
                from public.payments p where p.order_id = o.id and p.method = 'card_online'
                order by p.created_at desc limit 1),
    'refunded_cents', (select coalesce(sum(r.amount_cents), 0) from public.refunds r
                       where r.order_id = o.id and r.status = 'succeeded'),
    'cancel_until', (select min(o.placed_at + make_interval(mins => dl.customer_cancel_window_minutes))
                     from public.fulfillment_groups g
                     join public.division_locations dl on dl.id = g.division_location_id
                     where g.order_id = o.id and g.status in ('pending', 'held')),
    'location', (select jsonb_build_object('name', l.name, 'address_line1', l.address_line1, 'city', l.city,
                                           'region', l.region, 'postal_code', l.postal_code, 'timezone', l.timezone)
                 from public.locations l where l.id = o.location_id),
    'groups', (select jsonb_agg(jsonb_build_object(
                 'label', g.label, 'division', d.name, 'division_code', d.code, 'method', g.method,
                 'status', case when g.status = 'ready' and g.announce_at > now() then 'preparing' else g.status::text end, 'scheduled_for', g.scheduled_for,
                 'ready_estimate', case
                   when g.status = 'ready' and g.announce_at > now() then g.announce_at
                   when g.status in ('ready', 'completed', 'cancelled') then null
                   when g.scheduled_for is not null then g.scheduled_for
                   else coalesce(g.accepted_at, g.released_at, o.placed_at)
                        + make_interval(mins => coalesce(g.prep_estimate_minutes, 0)) end,
                 'ready_at', case when g.announce_at > now() then null else g.ready_at end, 'completed_at', g.completed_at, 'cancelled_at', g.cancelled_at,
                 'total_cents', g.total_cents, 'owed_cents', private.group_owed_cents(g),
                 'cancel_reason', case when g.status = 'cancelled' then g.cancel_reason end,
                 'items', (select jsonb_agg(jsonb_build_object(
                             'name', i.product_name, 'variant_name', i.variant_name, 'pieces', i.variant_pieces, 'quantity', i.quantity,
                             'line_subtotal_cents', i.line_subtotal_cents, 'line_total_cents', i.line_total_cents,
                             'removed', private.item_removed(i.id),
                             'modifiers', (select coalesce(jsonb_agg(m.option_name order by m.option_name), '[]')
                                           from public.order_item_modifiers m where m.order_item_id = i.id))
                           order by i.line_number)
                           from public.order_items i where i.fulfillment_group_id = g.id))
               order by g.label)
               from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
               where g.order_id = o.id)
  )
  from public.orders o where o.id = p_order_id;
$function$;

-- The new column goes last, so the columns the running app reads do not move.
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
    ((NOT (EXISTS ( SELECT 1
           FROM outlet_availability a
          WHERE ((a.division_location_id = dl.id) AND (a.offering_id = o.id) AND ((a.variant_id IS NULL) OR (a.variant_id = v.id)) AND (NOT a.is_available) AND ((a.unavailable_until IS NULL) OR (a.unavailable_until > now())))))) AND private.in_stock(o.inventory_mode, ol.inventory_location_id, v.id)) AS is_available,
    o.available_online,
    o.available_pos,
    o.tax_category_id,
    COALESCE(oi.storage_path, pi.storage_path) AS image_path,
    COALESCE(( SELECT array_agg(ca.category_id ORDER BY ca.sort_order) AS array_agg
           FROM category_assignments ca
          WHERE (ca.offering_id = o.id)), '{}'::uuid[]) AS category_ids,
    o.is_featured,
    o.sort_order,
    v.sort_order AS variant_sort_order,
    vi.storage_path AS variant_image_path,
    bo.offer_id,
    bo.label AS offer_label,
    bo.unit_discount_cents AS offer_unit_discount_cents,
    private.low_stock_left(o.inventory_mode, ol.inventory_location_id, v.id) AS low_stock_left,
    v.pieces
   FROM ((((((((((division_offerings o
     JOIN divisions d ON (((d.id = o.division_id) AND d.is_active)))
     JOIN products p ON (((p.id = o.product_id) AND (p.archived_at IS NULL))))
     JOIN product_variants v ON (((v.product_id = p.id) AND (v.archived_at IS NULL))))
     JOIN offering_locations ol ON (((ol.offering_id = o.id) AND ol.is_listed)))
     JOIN division_locations dl ON (((dl.id = ol.division_location_id) AND dl.is_active)))
     CROSS JOIN LATERAL ( SELECT x.id,
            x.price_cents,
            x.compare_at_cents,
            x.currency
           FROM offering_prices x
          WHERE ((x.offering_id = o.id) AND (x.variant_id = v.id) AND ((x.location_id = dl.location_id) OR (x.location_id IS NULL)) AND (x.effective @> now()))
          ORDER BY x.location_id
         LIMIT 1) pr)
     LEFT JOIN product_images oi ON ((oi.id = o.image_id)))
     LEFT JOIN LATERAL ( SELECT i.storage_path
           FROM product_images i
          WHERE ((i.product_id = p.id) AND (i.variant_id IS NULL))
          ORDER BY i.sort_order, i.created_at
         LIMIT 1) pi ON (true))
     LEFT JOIN LATERAL ( SELECT i.storage_path
           FROM product_images i
          WHERE (i.variant_id = v.id)
          ORDER BY i.created_at DESC, i.sort_order DESC
         LIMIT 1) vi ON (true))
     LEFT JOIN LATERAL private.best_offer(o.division_id, o.id, pr.price_cents, pr.compare_at_cents) bo(offer_id, label, kind, value, unit_discount_cents) ON (true))
  WHERE (o.status = 'active'::offering_status);

CREATE OR REPLACE FUNCTION private.notification_view(p_row notification_outbox)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'id', p_row.id,
    'kind', p_row.kind,
    'recipient', p_row.recipient,
    'order', jsonb_build_object(
      'order_ref', o.order_ref, 'display_number', o.display_number, 'contact_name', o.contact_name,
      'placed_at', o.placed_at, 'total_cents', o.total_cents, 'payment_status', o.payment_status,
      'owed_cents', private.order_owed_cents(o.id), 'due_cents', private.order_due_cents(o.id),
      'paid_by_card', exists (select 1 from public.payments p where p.order_id = o.id
                              and p.method = 'card_online' and p.status = 'succeeded'),
      'channel', o.channel),
    'location', jsonb_build_object(
      'name', l.name, 'address', l.address_line1 || ', ' || l.city || ', ' || l.region || ' ' || l.postal_code,
      'phone', l.phone_e164, 'timezone', l.timezone),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object(
                 'label', g.label, 'division', d.name, 'division_code', d.code, 'method', g.method,
                 'status', g.status, 'scheduled_for', g.scheduled_for, 'ready_at', g.ready_at,
                 'released_at', coalesce(g.released_at, g.created_at),
                 'collect_by', private.collect_by(g),
                 'prep_minutes_max', dl.prep_minutes_max,
                 'collection_deadline_minutes', dl.collection_deadline_minutes,
                 'alert_minutes', dl.kds_alert_minutes,
                 'items', (select coalesce(jsonb_agg(jsonb_build_object(
                             'name', i.product_name, 'variant_name', i.variant_name, 'pieces', i.variant_pieces, 'quantity', i.quantity,
                             'line_subtotal_cents', i.line_subtotal_cents,
                             'removed_quantity', (private.item_removed(i.id) ->> 'quantity')::numeric)
                             order by i.line_number), '[]'::jsonb)
                           from public.order_items i where i.fulfillment_group_id = g.id))
                 order by g.label), '[]'::jsonb)
               from public.fulfillment_groups g
               join public.divisions d on d.id = g.division_id
               join public.division_locations dl on dl.id = g.division_location_id
               where g.order_id = o.id
                 and (p_row.fulfillment_group_id is null or g.id = p_row.fulfillment_group_id)),
    -- "Your order has changed" (ADR-090): what changed since the email was queued.
    'changes', case when p_row.kind = 'order_adjusted' then jsonb_build_object(
      'removed', (select coalesce(jsonb_agg(jsonb_build_object(
                    'name', i.product_name, 'variant_name', i.variant_name, 'pieces', i.variant_pieces, 'quantity', r.quantity,
                    'unit', i.unit_of_measure, 'total_cents', r.total_cents, 'reason', r.reason)
                    order by r.created_at, r.id), '[]'::jsonb)
                  from public.order_item_removals r join public.order_items i on i.id = r.order_item_id
                  where r.order_id = o.id and r.created_at >= (p_row.payload ->> 'since')::timestamptz),
      'cancelled', (select coalesce(jsonb_agg(jsonb_build_object(
                      'division', d.name, 'reason', g.cancel_reason, 'total_cents', g.total_cents)
                      order by g.label), '[]'::jsonb)
                    from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
                    where g.order_id = o.id and g.status = 'cancelled' and not g.charge_kept
                      and g.cancelled_at >= (p_row.payload ->> 'since')::timestamptz),
      'all_cancelled', not exists (select 1 from public.fulfillment_groups g
                                   where g.order_id = o.id and g.status <> 'cancelled'),
      'refund_cents', (select coalesce(sum(f.amount_cents), 0) from public.refunds f
                       where f.order_id = o.id and f.kind::text = 'order_change'
                         and f.status in ('requested', 'sent', 'succeeded')
                         and f.created_at >= (p_row.payload ->> 'since')::timestamptz)) end)
  from public.orders o
  join public.locations l on l.id = o.location_id
  where o.id = p_row.order_id;
$function$;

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
