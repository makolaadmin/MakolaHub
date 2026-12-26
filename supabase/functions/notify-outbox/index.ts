// notify-outbox (ADR-053): drains public.notification_outbox. pg_cron calls it every
// minute through private.kick_notifications() with a shared secret; it claims due
// rows with api.claim_notifications, sends each email over SMTP and reports the
// outcome with api.complete_notification (retries with backoff in the database).
//
// Environment (Edge Function secrets; never in the repository for real values):
//   NOTIFY_CRON_SECRET          the shared secret pg_cron sends (Vault: notify_outbox_secret)
//   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM
//   SMTP_SECURE                 optional: "true" for TLS from the first byte, "false" for
//                               STARTTLS. Unset: true on ports 465 and 2465.
//   MAIN_SITE_URL               e.g. https://example.com, for the order link (ADR-057).
//                               KITCHEN_SITE_URL still works: its order pages lead there.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by the runtime.
//
// Hosted Edge Functions cannot open ports 25 and 587 (Supabase limits), so the SMTP
// port is 465 (or the provider's alternative such as 2465 or 2525).
//
// A POST with the body {"verify": true} sends nothing: it signs in to the SMTP server
// and answers {"smtp": "ok"} or 502 with the reason. The Deploy workflow calls it after
// every deployment (scripts/deploy-notifications.mjs).

// Exact versions (MAK-025): supabase-js as in pnpm-lock.yaml; nodemailer past every advisory
// published for 6.9.16 (checked with npm audit on 2026-12-26), with the same transport API.
import { createClient } from "jsr:@supabase/supabase-js@2.120.1";
import nodemailer from "npm:nodemailer@11.4.0";
import { renderEmail, type Notification } from "./render.ts";

const env = (name: string) => Deno.env.get(name) ?? "";

function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (request) => {
  if (request.method !== "POST" || !sameSecret(request.headers.get("x-makola-cron") ?? "", env("NOTIFY_CRON_SECRET"))) {
    return new Response("Not found", { status: 404 });
  }
  if (!env("SMTP_HOST") || !env("SMTP_FROM")) {
    return Response.json({ error: "SMTP is not configured" }, { status: 503 });
  }

  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    db: { schema: "api" },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const port = Number(env("SMTP_PORT") || 465);
  const transport = nodemailer.createTransport({
    host: env("SMTP_HOST"),
    port,
    secure: env("SMTP_SECURE") ? env("SMTP_SECURE") === "true" : port === 465 || port === 2465,
    auth: env("SMTP_USER") ? { user: env("SMTP_USER"), pass: env("SMTP_PASS") } : undefined,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });

  const body = await request.json().catch(() => null);
  if (body && typeof body === "object" && (body as { verify?: unknown }).verify === true) {
    try {
      await transport.verify();
      return Response.json({ smtp: "ok" });
    } catch (cause) {
      return Response.json(
        { smtp: "failed", error: cause instanceof Error ? cause.message : String(cause) },
        { status: 502 },
      );
    }
  }

  const { data, error } = await db.rpc("claim_notifications", { p_limit: 20 });
  if (error) return Response.json({ error: error.message }, { status: 500 });

  let sent = 0;
  let failed = 0;
  for (const row of (data ?? []) as Notification[]) {
    let problem: string | null = null;
    try {
      const email = renderEmail(row, env("MAIN_SITE_URL") || env("KITCHEN_SITE_URL"));
      if (!email) throw new Error(`no template for ${row.kind}`);
      await transport.sendMail({ from: env("SMTP_FROM"), to: row.recipient, ...email });
    } catch (cause) {
      problem = cause instanceof Error ? cause.message : String(cause);
    }
    const { error: reportError } = await db.rpc("complete_notification", { p_id: row.id, p_error: problem });
    if (reportError) console.error("complete_notification", row.id, reportError.message);
    if (problem) failed++;
    else sent++;
  }
  return Response.json({ sent, failed });
});
