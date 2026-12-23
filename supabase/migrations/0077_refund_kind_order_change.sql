-- One order, two parts (M5.4, ADR-083; ADR number in the next file's header).
--
-- A refund that follows a change to the order: a part cancelled, or a missing item taken
-- out. Added on its own because a new enum value cannot be used in the transaction that
-- adds it; the next migration uses it.

alter type public.refund_kind add value if not exists 'order_change';
