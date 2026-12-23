import { readLiveApps, readPublicEnv } from "@makola/config";
import { createEphemeralClient } from "@makola/auth/server";
import { secretKeyWorks } from "@makola/database/admin";
import { getCurrentApp } from "@/lib/current-app";
import { turnstileSiteKey } from "@/lib/security/turnstile";

/**
 * GET /api/health on every host, for the external uptime monitor (Q-38, ADR-077) and
 * deploy smoke tests. Answers even for an app that is not live yet, so monitoring
 * covers all five hosts (M1.9). It asks the database too (`api.health`, with the
 * publishable key): 503 when the database cannot answer; `"jobs": "late"` when the
 * every-minute jobs have stopped or emails are stuck, which the monitor's keyword
 * check alerts on. `server` is "down" when the server's secret key is missing or
 * refused: then nobody can sign in, although the menu still loads. `turnstile` says
 * whether both Turnstile keys are set (the deploy check expects "on", ADR-081).
 * `version` is the deployed commit; nothing here is sensitive.
 */

// A key that worked is not asked about again for a minute: monitors call every host.
let keyOkUntil = 0;
async function serverKeyOk(): Promise<boolean> {
  if (Date.now() < keyOkUntil) return true;
  const ok = await secretKeyWorks();
  if (ok) keyOkUntil = Date.now() + 60_000;
  return ok;
}

export async function GET() {
  const app = await getCurrentApp();
  let database: "ok" | "down" = "down";
  let jobs: "ok" | "late" | "unknown" = "unknown";
  const serverKey = serverKeyOk();
  try {
    const { data, error } = await createEphemeralClient().rpc("health").abortSignal(AbortSignal.timeout(4000));
    if (!error && data) {
      const result = data as { database?: string; jobs?: string };
      database = result.database === "ok" ? "ok" : "down";
      jobs = result.jobs === "late" ? "late" : "ok";
    }
  } catch {
    // Unreachable or timed out: reported as down.
  }
  const server = (await serverKey) ? "ok" : "down";
  const healthy = database === "ok" && server === "ok";
  return Response.json(
    {
      status: healthy ? "ok" : "down",
      app,
      live: readLiveApps().includes(app),
      env: readPublicEnv().appEnv,
      database,
      server,
      jobs,
      turnstile: turnstileSiteKey() ? "on" : "off",
      version: process.env.MAKOLA_BUILD_SHA?.slice(0, 12) || "local",
      time: new Date().toISOString(),
    },
    { status: healthy ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
