-- The barcode is one of the product form's fields, saved with the product (ADR-153, revised).
-- compat: 0169 made it in the same release, and no released app calls it.
drop function api.set_barcode(jsonb);
