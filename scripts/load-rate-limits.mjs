#!/usr/bin/env node
/**
 * Rate-limit load test (M3.8, ADR-077): `pnpm load:rate-limits`.
 *
 * Fires parallel bursts at the database functions that enforce the sign-in, sign-up
 * and pairing limits, each call on its own connection as a real server would make
 * it, and checks that no burst gets more tries through than the limit allows.
 * A limit that only holds for one request at a time fails here.
 *
 * LOCAL ONLY: it refuses any database but this project's local Supabase, and removes
 * every row it wrote. Bursts are sized above each limit:
 *   - customer sign-in, one email:     5 failures per 15 min
 *   - customer sign-in, one connection: 20 failures per 15 min
 *   - customer sign-up, one email:     3 per hour
 *   - staff sign-in, one username:     5 failures per 15 min
 *   - device pairing, whole platform:  30 wrong codes per 10 min
 */
import { createHash, randomBytes } from "node:crypto";
import pg from "pg";

const DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:55322/postgres";
if (!/@(127\.0\.0\.1|localhost):/.test(DATABASE_URL)) {
  console.error("load:rate-limits runs only against a local database");
  process.exit(2);
}
const BURST = Number(process.env.MAKOLA_LOAD_BURST ?? 40);
const hex = () => createHash("sha256").update(randomBytes(16)).digest("hex");

/** Runs `count` calls at once, each on its own connection, and returns their results. */
async function burst(count, role, call) {
  const clients = await Promise.all(
    Array.from({ length: count }, async () => {
      const client = new pg.Client({ connectionString: DATABASE_URL });
      await client.connect();
      await client.query(`set role ${role}`);
      return client;
    }),
  );
  try {
    return await Promise.all(clients.map((client, i) => call(client, i)));
  } finally {
    await Promise.all(clients.map((client) => client.end()));
  }
}

const admin = new pg.Client({ connectionString: DATABASE_URL });
await admin.connect();
const started = (await admin.query("select now() as t")).rows[0].t;
const emails = [];
const ips = [];
const usernames = [];
const results = [];

function report(name, allowed, limit) {
  const ok = allowed <= limit;
  results.push(ok);
  console.log(`${ok ? "ok  " : "FAIL"}  ${name}: ${allowed} of ${BURST} let through (limit ${limit})`);
}

try {
  // 1. One email, many connections: at most 5 sign-in tries get through.
  const email = hex();
  emails.push(email);
  const one = await burst(BURST, "service_role", async (c) => {
    const ip = hex();
    ips.push(ip);
    const { rows } = await c.query("select api.customer_auth_begin('sign_in', $1, $2) as r", [email, ip]);
    await c.query("select api.customer_auth_finish($1, false)", [rows[0].r.attempt_id]);
    return rows[0].r.allowed;
  });
  report("customer sign-in, one email", one.filter(Boolean).length, 5);

  // 2. One connection, many emails: at most 20.
  const ip = hex();
  ips.push(ip);
  const fromIp = await burst(BURST, "service_role", async (c) => {
    const e = hex();
    emails.push(e);
    const { rows } = await c.query("select api.customer_auth_begin('sign_in', $1, $2) as r", [e, ip]);
    await c.query("select api.customer_auth_finish($1, false)", [rows[0].r.attempt_id]);
    return rows[0].r.allowed;
  });
  report("customer sign-in, one connection", fromIp.filter(Boolean).length, 20);

  // 3. Sign-up, one email: at most 3.
  const signUp = hex();
  emails.push(signUp);
  const ups = await burst(BURST, "service_role", async (c) => {
    const i = hex();
    ips.push(i);
    const { rows } = await c.query("select api.customer_auth_begin('sign_up', $1, $2) as r", [signUp, i]);
    return rows[0].r.allowed;
  });
  report("customer sign-up, one email", ups.filter(Boolean).length, 3);

  // 4. Staff sign-in, one (made-up) username: at most 5.
  const username = `load-${randomBytes(4).toString("hex")}`;
  usernames.push(username);
  const staff = await burst(BURST, "service_role", async (c) => {
    const i = hex();
    ips.push(i);
    const { rows } = await c.query("select api.staff_sign_in_begin($1, $2) as r", [username, i]);
    await c.query("select api.staff_sign_in_finish($1, false)", [rows[0].r.attempt_id]);
    return rows[0].r.allowed;
  });
  report("staff sign-in, one username", staff.filter(Boolean).length, 5);

  // 5. Pairing: wrong codes from anyone; at most 30 are even checked.
  const before = Number(
    (
      await admin.query(
        "select count(*) from private.device_pairing_failures where failed_at > now() - interval '10 minutes'",
      )
    ).rows[0].count,
  );
  const pairs = await burst(BURST, "anon", async (c) => {
    // Valid alphabet, so each one is looked up (and fails) rather than rejected on shape.
    const code = Array.from({ length: 8 }, () => "23456789ABCDEFGHJKMNPQRSTUVWXYZ"[randomBytes(1)[0] % 31]).join("");
    const { rows } = await c.query("select api.device_pair($1) as r", [code]);
    return rows[0].r.error;
  });
  const checked = pairs.filter((e) => e !== "rate_limited").length;
  report("device pairing, platform-wide", checked, Math.max(0, 30 - before));
} finally {
  await admin.query("delete from private.customer_auth_attempts where email_hash = any($1) or ip_hash = any($2)", [
    emails,
    ips,
  ]);
  await admin.query("delete from private.login_attempts where username = any($1::extensions.citext[])", [usernames]);
  await admin.query("delete from private.device_pairing_failures where failed_at >= $1", [started]);
  await admin.end();
}

if (results.includes(false)) {
  console.error("load:rate-limits: a limit let a burst through");
  process.exit(1);
}
console.log("load:rate-limits: every limit held");
