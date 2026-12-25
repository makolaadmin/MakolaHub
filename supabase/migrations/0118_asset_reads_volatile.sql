-- The asset page's reads (0098) start from private.asset_for, which may lock the asset for a
-- write and so is VOLATILE; a STABLE caller of it is refused by `db lint` (CI, --fail-on
-- warning). Nothing else changes: they still only read.
alter function api.asset(uuid) volatile;
alter function api.asset_history(uuid) volatile;
