-- 0141: trigger conditions call private.sync_applying() (0140) as whoever writes
-- the row, so every role that writes rows may run it. It only reads the
-- transaction's makola.sync_apply setting (ADR-133).
grant execute on function private.sync_applying() to anon, authenticated, service_role;
