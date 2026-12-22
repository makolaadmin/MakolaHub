#!/usr/bin/env node
/**
 * Order emails on a hosted project (ADR-053): everything the notify-outbox Edge
 * Function needs, in one step of the Deploy workflow.
 *
 *   node scripts/deploy-notifications.mjs --remote <project-ref>
 *
 *   1. sets the function's secrets (the cron secret, SMTP settings, the Kitchen URL);
 *   2. deploys the function;
 *   3. stores its URL and the cron secret in the database Vault, where pg_cron's
 *      private.kick_notifications() reads them every minute;
 *   4. checks the result: both Vault secrets exist, the function answers to the secret,
 *      and it can sign in to the SMTP server.
 *
 * Without any one of these, order emails are queued and never sent, with no error.
 * Every value comes from the environment (GitHub secrets and variables); none is
 * printed. Running it again changes nothing that is already right.
 *
 *   --local   only step 3 and the Vault check, against the local stack (a test of the SQL)
 *
 * Environment: SUPABASE_ACCESS_TOKEN (the CLI's), NOTIFY_CRON_SECRET, SMTP_HOST,
 * SMTP_USER, SMTP_PASS, SMTP_FROM_ADDRESS, MAKOLA_ROOT_DOMAIN and, optionally,
 * NOTIFY_FROM_NAME (default "Makola Kitchen") and SMTP_PORT (default 465, the port
 * Supabase Auth uses too: supabase/config.jsonc, remotes).
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { supabase } from "./supabase-cli.mjs";

const args = process.argv.slice(2);
const local = args.includes("--local");
const remoteIndex = args.indexOf("--remote");
const ref = remoteIndex >= 0 ? (args[remoteIndex + 1] ?? "") : "";

function stop(message) {
  console.error(`deploy-notifications: ${message}`);
  process.exit(1);
}
if (!local && !/^[a-z]{20}$/.test(ref)) stop("usage: node scripts/deploy-notifications.mjs --remote <project-ref>");

const env = (name) => (process.env[name] ?? "").trim();
const problems = [];
const cronSecret = env("NOTIFY_CRON_SECRET");
if (!/^[A-Za-z0-9_-]{32,128}$/.test(cronSecret)) {
  problems.push("NOTIFY_CRON_SECRET: 32 to 128 letters, digits, dashes or underscores");
}
const smtp = {
  host: env("SMTP_HOST"),
  port: env("SMTP_PORT") || "465",
  user: env("SMTP_USER"),
  pass: process.env.SMTP_PASS ?? "",
  fromAddress: env("SMTP_FROM_ADDRESS"),
  fromName: env("NOTIFY_FROM_NAME") || "Makola Kitchen",
};
const root = env("MAKOLA_ROOT_DOMAIN").toLowerCase();
if (!local) {
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(smtp.host)) problems.push("SMTP_HOST: the provider's SMTP server name");
  if (!/^\d{2,5}$/.test(smtp.port)) problems.push("SMTP_PORT: a port number");
  // Supabase Edge Functions cannot open these two ports.
  else if (smtp.port === "25" || smtp.port === "587") {
    problems.push(
      `SMTP_PORT: Supabase Edge Functions cannot connect to port ${smtp.port}. Use 465 (or your provider's other port, such as 2465 or 2525)`,
    );
  }
  if (!smtp.user) problems.push("SMTP_USER: the SMTP user name");
  if (!smtp.pass) problems.push("SMTP_PASS: the SMTP password or API key");
  if (!/^[^@\s<>"]+@[^@\s<>"]+\.[a-z]{2,}$/i.test(smtp.fromAddress)) {
    problems.push("SMTP_FROM_ADDRESS: the address order emails come from, e.g. orders@mail.example.com");
  }
  if (/[<>"\r\n]/.test(smtp.fromName)) problems.push('NOTIFY_FROM_NAME: a plain name without < > or "');
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(root)) problems.push("MAKOLA_ROOT_DOMAIN: the root domain of this environment");
}
if (problems.length) stop(`fix these values first:\n  - ${problems.join("\n  - ")}`);

const target = local ? [] : [`--remote=${ref}`, "--yes"];
const functionUrl = local
  ? env("NOTIFY_OUTBOX_URL") || "http://kong:8000/functions/v1/notify-outbox"
  : `https://${ref}.supabase.co/functions/v1/notify-outbox`;

/** Runs the CLI without ever echoing its arguments (they can hold secrets). */
function cli(what, cliArgs) {
  try {
    return supabase(cliArgs);
  } catch (error) {
    // The error text of supabase-cli.mjs starts with the full command line: keep only the CLI's own output.
    const detail = String(error.message).split("\n").slice(1).join("\n").trim();
    stop(`${what} failed.\n${redact(detail) || "(no output)"}`);
  }
}
function redact(text) {
  let out = text;
  for (const secret of [cronSecret, smtp.pass]) if (secret) out = out.split(secret).join("***");
  return out;
}

if (!local) {
  console.log("1/4 Function secrets");
  cli("Setting the function secrets", [
    "secrets",
    "set",
    ...target,
    `NOTIFY_CRON_SECRET=${cronSecret}`,
    `SMTP_HOST=${smtp.host}`,
    `SMTP_PORT=${smtp.port}`,
    `SMTP_USER=${smtp.user}`,
    `SMTP_PASS=${smtp.pass}`,
    `SMTP_FROM=${smtp.fromName} <${smtp.fromAddress}>`,
    `KITCHEN_SITE_URL=https://kitchen.${root}`,
  ]);

  console.log("2/4 Deploying notify-outbox");
  cli("Deploying the function", ["functions", "deploy", "notify-outbox", "--use-api", ...target]);
}

console.log(`${local ? "" : "3/4 "}Vault secrets notify_outbox_url and notify_outbox_secret`);
// The secret holds only [A-Za-z0-9_-] and the URL is built here, so neither can end the quoted strings.
const sql = `do $vault$
declare
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = 'notify_outbox_url';
  if v_id is null then
    perform vault.create_secret('${functionUrl}', 'notify_outbox_url');
  else
    perform vault.update_secret(v_id, '${functionUrl}');
  end if;
  select id into v_id from vault.secrets where name = 'notify_outbox_secret';
  if v_id is null then
    perform vault.create_secret('${cronSecret}', 'notify_outbox_secret');
  else
    perform vault.update_secret(v_id, '${cronSecret}');
  end if;
end
$vault$;
`;
const dir = mkdtempSync(path.join(tmpdir(), "makola-notify-"));
const file = path.join(dir, "vault.sql");
try {
  writeFileSync(file, sql, { mode: 0o600 });
  cli("Storing the Vault secrets", ["db", "query", ...target, "--agent", "no", "--file", file]);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(`${local ? "" : "4/4 "}Checking`);
const found = cli("Reading the Vault", [
  "db",
  "query",
  ...(local ? [] : [`--remote=${ref}`]),
  "--read-only",
  "--agent",
  "no",
  "--output-format",
  "json",
  "select count(*)::int as n, bool_and(decrypted_secret <> '') as filled from vault.decrypted_secrets where name in ('notify_outbox_url', 'notify_outbox_secret')",
]);
let rows;
try {
  const parsed = JSON.parse(found);
  rows = Array.isArray(parsed) ? parsed : parsed.rows;
} catch {
  stop("the Vault check returned something unexpected; run the workflow again, and check Supabase → Database → Vault");
}
if (rows?.[0]?.n !== 2 || rows[0].filled !== true) {
  stop("the Vault does not hold both notify_outbox_url and notify_outbox_secret");
}
console.log("  Vault: both secrets are set");

if (!local) {
  // A new deployment and new secrets can take a few seconds to reach the function.
  let last = "";
  for (let attempt = 1; attempt <= 8; attempt++) {
    try {
      const response = await fetch(functionUrl, {
        method: "POST",
        headers: { "content-type": "application/json", "x-makola-cron": cronSecret },
        body: JSON.stringify({ verify: true }),
        signal: AbortSignal.timeout(45_000),
      });
      const text = await response.text();
      if (response.status === 200 && /"smtp"\s*:\s*"ok"/.test(text)) {
        console.log("  Function: answers to the cron secret and signed in to the SMTP server");
        console.log("Order emails are ready.");
        process.exit(0);
      }
      last =
        response.status === 404
          ? "the function did not accept the cron secret (HTTP 404): it is not deployed yet, or NOTIFY_CRON_SECRET did not reach it"
          : response.status === 503
            ? "the function says SMTP is not configured (its SMTP_HOST or SMTP_FROM secret is empty)"
            : response.status === 502
              ? `the SMTP server refused the sign-in: ${redact(text).slice(0, 300)}`
              : `HTTP ${response.status}: ${redact(text).slice(0, 300)}`;
      // A wrong password or a blocked port does not fix itself: stop at once.
      if (response.status === 502) break;
    } catch (error) {
      last = error.name === "TimeoutError" ? "the function did not answer within 45 s" : error.message;
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  stop(`order emails are not working: ${last}`);
}
console.log("Vault secrets are set on the local database.");
