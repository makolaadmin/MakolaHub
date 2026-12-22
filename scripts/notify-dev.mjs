#!/usr/bin/env node
// Local setup for order emails (ADR-053). Reads NOTIFY_CRON_SECRET from
// supabase/functions/.env and stores it, with the local function URL, in the database
// Vault, so pg_cron's private.kick_notifications() can call the notify-outbox function.
// Hosted projects get them from the Deploy workflow (scripts/deploy-notifications.mjs).
// Usage: pnpm notify:dev   (DATABASE_URL overrides the local database URL).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";

const url = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:55322/postgres";
const envFile = fileURLToPath(new URL("../supabase/functions/.env", import.meta.url));
// Inside the Docker network the database reaches the API gateway as kong:8000.
const functionUrl = process.env.NOTIFY_OUTBOX_URL ?? "http://kong:8000/functions/v1/notify-outbox";

let text;
try {
  text = readFileSync(envFile, "utf8");
} catch {
  console.error("supabase/functions/.env is missing. Copy supabase/functions/.env.example and set NOTIFY_CRON_SECRET.");
  process.exit(1);
}
const secret = /^NOTIFY_CRON_SECRET=(.+)$/m.exec(text)?.[1]?.trim();
if (!secret || secret.length < 24) {
  console.error("Set NOTIFY_CRON_SECRET (24+ characters) in supabase/functions/.env.");
  process.exit(1);
}

const db = new pg.Client({ connectionString: url });
await db.connect();
try {
  for (const [name, value] of [
    ["notify_outbox_url", functionUrl],
    ["notify_outbox_secret", secret],
  ]) {
    const { rows } = await db.query("select id from vault.secrets where name = $1", [name]);
    if (rows.length) await db.query("select vault.update_secret($1, $2)", [rows[0].id, value]);
    else await db.query("select vault.create_secret($1, $2)", [value, name]);
  }
  console.log(
    "Vault secrets set: notify_outbox_url, notify_outbox_secret. Restart the edge runtime (supabase stop && supabase start) if you changed the .env.",
  );
} finally {
  await db.end();
}
