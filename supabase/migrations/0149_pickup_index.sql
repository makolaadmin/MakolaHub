-- 0149: the index the schema rules ask for on the staff member who handed a check over (0147, ADR-134).
create index stock_delivery_payments_picked_up_by on public.stock_delivery_payments (picked_up_by)
  where picked_up_by is not null;
