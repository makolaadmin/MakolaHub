-- 0119 made the item-removal link unique only among live refunds (a refused refund hands its
-- item to the one replacing it); its foreign key keeps a plain index of its own.
create index refunds_order_item_removal_idx on public.refunds (order_item_removal_id);
