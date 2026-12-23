-- Managers sell on the till (ADR-087, owner request of 2026-12-22).
--
-- A division manager gets what a POS supervisor has at the outlets of their division:
-- open the till, take orders and payment, sell after the last-order time, void an
-- unpaid order, and add a customer. Holding the two approvable permissions also lets
-- them approve a cashier's request at the till (ADR-062), which they could not before.
insert into public.role_permissions (role_id, permission_key)
select r.id, k.key
from public.roles r
cross join unnest(array[
  'pos.access', 'pos.order.create', 'pos.payment.record',
  'pos.order.override_cutoff', 'pos.order.void_unpaid', 'customers.create'
]) k(key)
where r.key = 'division_manager'
on conflict do nothing;

update public.roles
set description = 'Runs one division: products, prices, orders, refunds, stock, customers and settings. Can use the till'
where key = 'division_manager';
