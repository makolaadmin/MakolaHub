-- 0150: the schema rules count only a whole index as supporting a foreign key, so 0149's partial
-- index on the staff member who handed a check over (ADR-134) becomes a whole one.
drop index public.stock_delivery_payments_picked_up_by;
create index stock_delivery_payments_picked_up_by on public.stock_delivery_payments (picked_up_by);
