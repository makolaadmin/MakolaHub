-- The delivery tables of 0111 and 0112 follow the single-writer rules (ADR-045, ADR-076): each
-- site-owned table says which site owns a row and is guarded, and each foreign key has its index.

create index stock_deliveries_outlet_idx on public.stock_deliveries (division_location_id, received_at desc);

alter table public.stock_delivery_lines
  add column owner_site_id uuid default private.deployment_site_id() references public.sites (id),
  add column origin public.record_origin not null default private.deployment_origin();
create index stock_delivery_lines_owner_site_idx on public.stock_delivery_lines (owner_site_id);
create trigger stock_delivery_lines_owner before insert or update or delete on public.stock_delivery_lines
  for each row execute function private.assert_owner();

alter table public.stock_delivery_files
  add column owner_site_id uuid default private.deployment_site_id() references public.sites (id),
  add column origin public.record_origin not null default private.deployment_origin();
create index stock_delivery_files_owner_site_idx on public.stock_delivery_files (owner_site_id);
create trigger stock_delivery_files_owner before insert or update or delete on public.stock_delivery_files
  for each row execute function private.assert_owner();

alter table public.stock_delivery_payments
  add column owner_site_id uuid default private.deployment_site_id() references public.sites (id),
  add column origin public.record_origin not null default private.deployment_origin();
create index stock_delivery_payments_owner_site_idx on public.stock_delivery_payments (owner_site_id);
create trigger stock_delivery_payments_owner before insert or update or delete on public.stock_delivery_payments
  for each row execute function private.assert_owner();

alter table public.stock_delivery_extras
  add column owner_site_id uuid default private.deployment_site_id() references public.sites (id),
  add column origin public.record_origin not null default private.deployment_origin();
create index stock_delivery_extras_owner_site_idx on public.stock_delivery_extras (owner_site_id);
create trigger stock_delivery_extras_owner before insert or update or delete on public.stock_delivery_extras
  for each row execute function private.assert_owner();
