import { createHmac } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import pg from "pg";
import { origin } from "./env";

/**
 * Helpers for the M1.8 authentication tests. They touch only the LOCAL stack:
 * the database URL defaults to this project's Supabase (port 55322) and the
 * demo staff come from supabase/seed/03_dev_staff.sql.
 */

export const DEV_PASSWORD = "makola-dev-password";
const DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:55322/postgres";
const MAILPIT = process.env.MAKOLA_E2E_MAILPIT ?? "http://127.0.0.1:55324";

/** Runs SQL against the local database (test set-up only, never a hosted project). */
export async function sql(text: string, values: unknown[] = []): Promise<pg.QueryResult> {
  if (!/@(127\.0\.0\.1|localhost):/.test(DATABASE_URL))
    throw new Error("auth e2e set-up runs only against a local database");
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    return await client.query(text, values);
  } finally {
    await client.end();
  }
}

/**
 * Opens the outlets all day with no last-order cutoff, so a run in the evening is not
 * refused as "past the last-order time". Returns a function that puts the hours back.
 */
export async function openAllDay(outletIds: readonly string[]): Promise<() => Promise<void>> {
  const hours = await sql(
    `select division_location_id::text as id, weekday, opens_at::text, closes_at::text
     from public.division_location_hours where division_location_id = any($1::uuid[])`,
    [outletIds],
  );
  const cutoffs = await sql(
    "select id::text, last_order_cutoff_minutes from public.division_locations where id = any($1::uuid[])",
    [outletIds],
  );
  await sql("delete from public.division_location_hours where division_location_id = any($1::uuid[])", [outletIds]);
  await sql(
    `insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
     select o, w, '00:00', '23:59' from unnest($1::uuid[]) o, generate_series(0, 6) w`,
    [outletIds],
  );
  await sql("update public.division_locations set last_order_cutoff_minutes = 0 where id = any($1::uuid[])", [
    outletIds,
  ]);
  return async () => {
    await sql("delete from public.division_location_hours where division_location_id = any($1::uuid[])", [outletIds]);
    await sql(
      `insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
       select (h ->> 'id')::uuid, (h ->> 'weekday')::smallint, (h ->> 'opens_at')::time, (h ->> 'closes_at')::time
       from jsonb_array_elements($1::jsonb) h`,
      [JSON.stringify(hours.rows)],
    );
    for (const c of cutoffs.rows)
      await sql("update public.division_locations set last_order_cutoff_minutes = $2 where id = $1", [
        c.id,
        c.last_order_cutoff_minutes,
      ]);
  };
}

/** Clears sign-in throttling so repeated local runs do not lock the demo accounts. */
export async function resetThrottling(): Promise<void> {
  await sql("delete from private.login_attempts");
  await sql("delete from private.customer_auth_attempts");
  // Every local run orders as a guest from one address: its limit (ADR-130) starts afresh.
  await sql("delete from private.guest_orders");
}

export async function signInStaff(page: Page, host: "admin" | "pos", username: string, next?: string) {
  await page.goto(`${origin(host)}/sign-in${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  await page.getByLabel("Username").fill(username);
  await page.getByRole("textbox", { name: "Password" }).fill(DEV_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function expectSignInPage(page: Page, host: "admin" | "pos") {
  await expect(page).toHaveURL(new RegExp(`^${origin(host).replace(/[.]/g, "\\.")}/sign-in`));
  await expect(page.getByRole("heading", { name: "Staff sign-in" })).toBeVisible();
}

/** RFC 6238 TOTP (SHA-1, 6 digits, 30 s), from a base32 secret. */
export function totp(secret: string, at = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of secret.replace(/=+$/, "").toUpperCase()) {
    bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  }
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / 30)));
  const hmac = createHmac("sha1", key).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0xf;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return code.toString().padStart(6, "0");
}

interface MailpitMessage {
  ID: string;
  To: { Address: string }[];
}

/** The newest message to `address` in Mailpit, or null after waiting. */
export async function latestEmail(address: string, timeoutMs = 10_000): Promise<{ html: string } | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`);
    const list = (await res.json()) as { messages: MailpitMessage[] };
    const first = list.messages[0];
    if (first) {
      const message = (await (await fetch(`${MAILPIT}/api/v1/message/${first.ID}`)).json()) as { HTML: string };
      return { html: message.HTML };
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return null;
}

export async function emailCount(query: string): Promise<number> {
  const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(query)}`);
  return ((await res.json()) as { messages_count: number }).messages_count;
}
