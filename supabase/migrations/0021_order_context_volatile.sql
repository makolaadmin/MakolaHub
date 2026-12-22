-- 0020: order_context now records the request's POS terminal (set_config), so it
-- and quote_cart, which calls it, are volatile.
alter function private.order_context(jsonb) volatile;
alter function api.quote_cart(jsonb) volatile;
