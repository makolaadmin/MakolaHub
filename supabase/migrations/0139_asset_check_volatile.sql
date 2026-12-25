-- api.asset_check (0136, ADR-128) was marked stable, but it reads the check through
-- private.asset_check_for, which is volatile because it can also lock the row for the writing
-- functions. `supabase db lint` warns about that, and CI fails on a warning. Reading a check
-- changes nothing either way; it is now volatile like its helper.
alter function api.asset_check(uuid) volatile;
