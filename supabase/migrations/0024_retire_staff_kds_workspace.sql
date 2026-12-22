-- 0024: Admin configures Kitchen displays, it never shows the board (ADR-059).
--
-- The staff-mode board in Admin (workspace admin.kitchen.kds, M2.6) is retired:
-- the board runs only on a paired screen (admin.…/kds, device token), and its
-- settings live under Admin → Kitchen displays, which uses the Devices
-- permissions of admin.location. api.kds_board_staff stays (unused) so nothing
-- that might still call it fails hard; it is removed with the next KDS change.

-- Nothing may point at the retired workspace.
update public.staff_members
set default_workspace_key = null, default_division_id = null, default_location_id = null
where default_workspace_key = 'admin.kitchen.kds';

delete from private.workspace_handoffs where workspace_key = 'admin.kitchen.kds';
delete from public.workspaces where key = 'admin.kitchen.kds';

create temp table workspace_registry (
  key text, app text, path text, label text, description text, instance_scope text, division_code text,
  required_all text[], required_any text[], availability text, sort_order integer
) on commit drop;

-- workspace-registry:begin (keep identical to packages/config/src/workspaces.ts)
insert into workspace_registry
  (key, app, path, label, description, instance_scope, division_code, required_all, required_any, availability, sort_order)
values
  ('pos.register', 'pos', '/', 'POS register', 'Take counter orders and record payments', 'outlet', null, '{pos.access,pos.order.create}', '{}', 'live', 10),
  ('admin.dashboard', 'admin', '/', 'Location dashboard', 'Whole transactions across divisions', 'location', null, '{admin.access,orders.view.all}', '{}', 'live', 20),
  ('admin.kitchen', 'admin', '/kitchen', 'Kitchen management', 'Menu, orders, customers and settings of the Kitchen', 'outlet', 'kitchen', '{admin.access}', '{catalogue.view,orders.view,reports.view,settings.view,staff.view}', 'live', 30),
  ('admin.store', 'admin', '/store', 'Store management', 'Products, orders, customers and settings of the Store', 'outlet', 'store', '{admin.access}', '{catalogue.view,orders.view,reports.view,settings.view,staff.view}', 'live', 50),
  ('admin.location', 'admin', '/location', 'Devices and printing', 'Devices, Kitchen displays, printers and the print queue of a location', 'location', null, '{admin.access}', '{devices.view,print.view}', 'live', 60),
  ('admin.platform', 'admin', '/platform', 'Platform settings', 'Divisions, locations, taxes and platform settings', 'none', null, '{admin.access,platform.manage}', '{}', 'live', 70);
-- workspace-registry:end

update public.workspaces w
set app = r.app, path = r.path, label = r.label, description = r.description, instance_scope = r.instance_scope,
    division_code = r.division_code, required_all = r.required_all, required_any = r.required_any,
    availability = r.availability, sort_order = r.sort_order
from workspace_registry r
where w.key = r.key;
