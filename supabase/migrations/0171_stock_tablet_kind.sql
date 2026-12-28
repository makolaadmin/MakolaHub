-- The stock tablet (ADR-156): its device kind and what it may do. Alone in this file: a new
-- enum value cannot be used in the transaction that adds it.
alter type public.device_kind add value if not exists 'stock_tablet';
alter type public.device_capability add value if not exists 'stock.station';
