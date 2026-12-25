-- The index behind a receipt's supplier (0106, ADR-110) covers every row, as every foreign
-- key's does (pgTAP 00): made first, so the lookups are never without one.
create index inventory_movements_supplier_received_idx
  on public.inventory_movements (supplier_id, inventory_location_id, variant_id, created_at desc);
drop index public.inventory_movements_supplier_idx;
