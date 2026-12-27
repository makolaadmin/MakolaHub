-- 0165: private.landing_links reads JSON through functions PostgreSQL counts as stable, so it is
-- stable too, not immutable as 0164 said. Nothing it answers changes.
alter function private.landing_links(jsonb, text, integer, integer) stable;
