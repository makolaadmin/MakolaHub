#!/usr/bin/env node
// Local setup for online card payments (ADR-074). The payments job runs as
// pg_cron → pg_net → POST /api/payments/sweep on the Next.js server, which uses the
// Stripe secret key; the database needs where to call and the shared secret.
//
// 1. Adds the local-only values to .env.local when missing: PAYMENTS_SWEEP_SECRET
//    and a local STRIPE_WEBHOOK_SECRET (pnpm stripe:forward signs events with it).
//    It never writes Stripe API keys: add STRIPE_SECRET_KEY=sk_test_… and
//    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_… yourself.
// 2. Stores payments_sweep_url, payments_sweep_host and payments_sweep_secret in the
//    database Vault. Inside Docker the database reaches the dev server as
//    host.docker.internal; the Host header picks the Kitchen app (the proxy routes by host).
// Hosted projects set the three Vault secrets once by hand (docs/DOMAIN_AND_ENVIRONMENT_SETUP.md §7.13).
// Usage: pnpm payments:dev   (DATABASE_URL overrides the local database URL). Restart pnpm dev afterwards.
import { randomBytes } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";

const envPath = fileURLToPath(new URL("../.env.local", import.meta.url));
const url = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:55322/postgres";

let text;
try {
  text = readFileSync(envPath, "utf8");
} catch {
  console.error(".env.local is missing at the repository root. Copy .env.example first.");
  process.exit(1);
}
const read = (name) => new RegExp(`^${name}=(.*)$`, "m").exec(text)?.[1]?.trim() ?? "";

const added = [];
let sweepSecret = read("PAYMENTS_SWEEP_SECRET");
if (sweepSecret.length < 24) {
  sweepSecret = randomBytes(24).toString("base64url");
  added.push(`PAYMENTS_SWEEP_SECRET=${sweepSecret}`);
}
if (!/^whsec_[A-Za-z0-9+/=]{10,}$/.test(read("STRIPE_WEBHOOK_SECRET"))) {
  added.push(`STRIPE_WEBHOOK_SECRET=whsec_${randomBytes(24).toString("base64").replace(/[+/=]/g, "")}`);
}
if (added.length) {
  appendFileSync(
    envPath,
    `${text.endsWith("\n") ? "" : "\n"}\n# Online payments, local only (pnpm payments:dev, ADR-074)\n${added.join("\n")}\n`,
  );
  console.log(`Added to .env.local: ${added.map((line) => line.split("=")[0]).join(", ")}.`);
}

const root = read("NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN");
const port = /:(\d+)$/.exec(root)?.[1] ?? "3000";
if (!root) {
  console.error("Set NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN in .env.local.");
  process.exit(1);
}
const sweepUrl = process.env.PAYMENTS_SWEEP_URL ?? `http://host.docker.internal:${port}/api/payments/sweep`;
const sweepHost = process.env.PAYMENTS_SWEEP_HOST ?? `kitchen.${root}`;

const db = new pg.Client({ connectionString: url });
await db.connect();
try {
  for (const [name, value] of [
    ["payments_sweep_url", sweepUrl],
    ["payments_sweep_host", sweepHost],
    ["payments_sweep_secret", sweepSecret],
  ]) {
    const { rows } = await db.query("select id from vault.secrets where name = $1", [name]);
    if (rows.length) await db.query("select vault.update_secret($1, $2)", [rows[0].id, value]);
    else await db.query("select vault.create_secret($1, $2)", [value, name]);
  }
  console.log(
    `Vault secrets set: payments_sweep_url (${sweepUrl}), payments_sweep_host (${sweepHost}), payments_sweep_secret.`,
  );
  if (!read("STRIPE_SECRET_KEY") || !read("NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY")) {
    console.log(
      "Next: add STRIPE_SECRET_KEY=sk_test_… and NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_… to .env.local.",
    );
  }
  console.log("Restart pnpm dev, then run pnpm stripe:forward in another terminal to receive Stripe events.");
} finally {
  await db.end();
}
