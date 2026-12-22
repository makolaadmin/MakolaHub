import { readLiveApps, readPublicEnv } from "@makola/config";
import { createEphemeralClient } from "@makola/auth/server";
import { getCurrentApp } from "@/lib/current-app";

/**
 * GET /api/health on every host, for the external uptime monitor (Q-38, ADR-077) and
 * deploy smoke tests. Answers even for an app that is not live yet, so monitoring
 * covers all five hosts (M1.9). It asks the database too (`api.health`, with the
 * publishable key): 503 when the database cannot answer; `"jobs": "late"` when the
 * every-minute jobs have stopped or emails are stuck, which the monitor's keyword
 * check alerts on. `version` is the deployed commit; nothing here is sensitive.
 */
export async function GET() {
  const app = await getCurrentApp();
  let database: "ok" | "down" = "down";
  let jobs: "ok" | "late" | "unknown" = "unknown";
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
  return Response.json(
    {
      status: database === "ok" ? "ok" : "down",
      app,
      live: readLiveApps().includes(app),
      env: readPublicEnv().appEnv,
      database,
      jobs,
      version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? "local",
      time: new Date().toISOString(),
    },
    { status: database === "ok" ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
