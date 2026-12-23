-- 0070: online orders from the main site (ADR-085; roadmap M5.3).
--
-- 0069 added the `landing` origin; the orders table still allowed only the division sites.
-- A new value of an enum cannot be used in the migration that adds it, so this is its own file.

alter table public.orders
  drop constraint orders_check3,
  add constraint orders_online_origin_check
    check (channel <> 'online' or origin_app in ('landing', 'kitchen', 'store'));
