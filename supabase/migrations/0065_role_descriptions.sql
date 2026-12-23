-- The ready-made roles in plain words, now that the admin reads them on Roles and
-- permissions (ADR-082). The location manager's also claimed the audit log, which only
-- the admin sees (ADR-080). What the roles may do is unchanged.
update public.roles r set description = v.description
from (values
  ('cashier', 'Takes orders and payment at the till, for one division'),
  ('division_manager', 'Runs one division: products, prices, orders, refunds, stock, customers and settings'),
  ('division_staff', 'Prepares orders and marks items sold out, for one division'),
  ('location_manager', 'Looks after devices and displays, and sees reports and whole orders'),
  ('platform_admin', 'Everything, everywhere. Needs two-step sign-in'),
  ('pos_supervisor', 'A cashier who can also cancel, void and sell after the last-order time'),
  ('viewer', 'Looks at products, orders, promotions and reports. Changes nothing')
) as v (key, description)
where r.key = v.key and r.is_system;
