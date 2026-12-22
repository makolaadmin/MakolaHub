-- Follow-up to 0016: every foreign key in public has a full supporting index
-- (00_schema_rules). The partial indexes 0016 created do not count.
drop index if exists public.devices_outlet_idx;
create index devices_outlet_idx on public.devices (division_location_id);

drop index if exists public.orders_pos_device_idx;
create index orders_pos_device_idx on public.orders (pos_device_id);

drop index if exists public.payments_device_idx;
create index payments_device_idx on public.payments (collected_on_device_id);
