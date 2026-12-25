-- 0100: More ways to pay at the counter (ADR-109): a check, a direct transfer (Zelle, Cash App and
-- similar) and EBT SNAP. In a file of its own: a new enum value cannot be used by the transaction
-- that adds it. 0101 has the rules.
alter type public.payment_method add value if not exists 'check';
alter type public.payment_method add value if not exists 'direct_pay';
alter type public.payment_method add value if not exists 'ebt_snap';
