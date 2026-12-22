#!/usr/bin/env node
// Local Stripe events without the Stripe CLI (ADR-074). Stripe cannot reach a laptop,
// so this polls the test account's events and posts each one to the local webhook,
// signed with STRIPE_WEBHOOK_SECRET exactly as Stripe signs them (t=…,v1=HMAC-SHA256).
// The webhook route verifies it the same way it verifies a real delivery.
// Test mode only: it refuses live keys. Hosted environments register a real endpoint.
// Usage: pnpm stripe:forward   (Ctrl+C to stop). From now on only; nothing is replayed.
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const envPath = fileURLToPath(new URL("../.env.local", import.meta.url));
const text = readFileSync(envPath, "utf8");
const read = (name) => process.env[name] ?? new RegExp(`^${name}=(.*)$`, "m").exec(text)?.[1]?.trim() ?? "";

const secretKey = read("STRIPE_SECRET_KEY");
const webhookSecret = read("STRIPE_WEBHOOK_SECRET");
const root = read("NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN");
if (!/^(sk|rk)_test_/.test(secretKey)) {
  console.error("STRIPE_SECRET_KEY must be a test key (sk_test_… or rk_test_…). This script never runs in live mode.");
  process.exit(1);
}
if (!webhookSecret.startsWith("whsec_")) {
  console.error("STRIPE_WEBHOOK_SECRET is not set. Run pnpm payments:dev first.");
  process.exit(1);
}
if (!root) {
  console.error("Set NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN in .env.local.");
  process.exit(1);
}
const scheme = read("NEXT_PUBLIC_MAKOLA_URL_SCHEME") || "http";
const target = process.env.STRIPE_FORWARD_URL ?? `${scheme}://kitchen.${root}/api/webhooks/stripe`;
const once = process.argv.includes("--once");

const seen = new Set();
let since = Math.floor(Date.now() / 1000) - (once ? 3600 : 5);

async function listEvents() {
  const query = new URLSearchParams({ limit: "100", "created[gte]": String(since) });
  const response = await fetch(`https://api.stripe.com/v1/events?${query}`, {
    headers: { authorization: `Bearer ${secretKey}` },
  });
  if (!response.ok) throw new Error(`Stripe answered ${response.status}`);
  const body = await response.json();
  return body.data.filter((event) => !seen.has(event.id)).sort((a, b) => a.created - b.created);
}

async function forward(event) {
  const payload = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", webhookSecret).update(`${t}.${payload}`).digest("hex");
  const response = await fetch(target, {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": `t=${t},v1=${v1}` },
    body: payload,
  });
  return response.status;
}

async function tick() {
  const events = await listEvents();
  let oldestFailed = Infinity;
  for (const event of events) {
    const status = await forward(event);
    // A 5xx is retried on the next poll, as Stripe retries a failed delivery.
    if (status < 500) seen.add(event.id);
    else oldestFailed = Math.min(oldestFailed, event.created);
    console.log(`${new Date().toISOString()} ${event.type} ${event.id} → ${status}`);
  }
  if (events.length) since = Math.max(since, Math.min(oldestFailed, events.at(-1).created) - 5);
}

console.log(`Forwarding Stripe test events to ${target}${once ? " (once)" : ""}. Ctrl+C to stop.`);
if (once) {
  await tick();
} else {
  for (;;) {
    try {
      await tick();
    } catch (error) {
      console.error(`${new Date().toISOString()} ${error instanceof Error ? error.message : error}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}
