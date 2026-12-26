#!/usr/bin/env node
/**
 * Uptime check (ARCHITECTURE §9, roadmap M1.9).
 *
 *   node scripts/check-uptime.mjs --root makolamarketplace.com [--root staging.makolamarketplace.com]
 *
 *   --skip-landing              leave the root host out: production before the apex
 *                               domain has moved to this platform (DEPLOY §8)
 *   --expect-version <commit>   also fail unless every host serves that commit (the
 *                               Deploy workflow: the new deployment really is live)
 *   --expect-turnstile          also fail unless every host reports Turnstile on (its
 *                               two keys are set in the hosting environment, ADR-081)
 *
 * Calls `/api/health` on the five hosts of each root over HTTPS and fails (exit 1)
 * unless every host answers 200 with `status: "ok"`, its own app id and `jobs` not
 * "late" (the every-minute database jobs have stopped, or order emails are stuck). The scheduled
 * workflow `.github/workflows/uptime.yml` runs it; it reads nothing but the health
 * response, which holds no personal data.
 */
const roots = [];
const args = process.argv.slice(2);
let expectVersion = "";
let skipLanding = false;
let expectTurnstile = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--root" && args[i + 1]) roots.push(args[++i]);
  else if (args[i] === "--expect-version" && args[i + 1]) expectVersion = args[++i].slice(0, 12);
  else if (args[i] === "--skip-landing") skipLanding = true;
  else if (args[i] === "--expect-turnstile") expectTurnstile = true;
}
for (const value of (process.env.MAKOLA_UPTIME_ROOTS ?? "").split(/[\s,]+/)) if (value) roots.push(value);
if (roots.length === 0) {
  console.log("check:uptime: no root configured (MAKOLA_UPTIME_ROOTS); nothing to check");
  process.exit(0);
}

const apps = [
  ["landing", null],
  ["kitchen", "kitchen"],
  ["store", "store"],
  ["admin", "admin"],
  ["pos", "pos"],
];

async function check(root, app, subdomain) {
  const url = `https://${subdomain ? `${subdomain}.` : ""}${root}/api/health`;
  const started = Date.now();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000), redirect: "manual" });
    const ms = Date.now() - started;
    if (response.status !== 200) return { ok: false, line: `${url}: HTTP ${response.status} (${ms} ms)` };
    const body = await response.json();
    if (body.status !== "ok" || body.app !== app) {
      return { ok: false, line: `${url}: unexpected body ${JSON.stringify({ status: body.status, app: body.app })}` };
    }
    if (body.jobs === "late") {
      return { ok: false, line: `${url}: database jobs are late or order emails are stuck (jobs: "late")` };
    }
    if (expectVersion && body.version !== expectVersion) {
      return { ok: false, line: `${url}: serves ${body.version}, expected ${expectVersion}` };
    }
    if (expectTurnstile && body.turnstile !== "on") {
      return {
        ok: false,
        line: `${url}: Turnstile is off (set NEXT_PUBLIC_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY)`,
      };
    }
    return { ok: true, line: `${url}: ok, ${body.live ? "live" : "holding page"}, ${body.version} (${ms} ms)` };
  } catch (error) {
    return { ok: false, line: `${url}: ${error.name === "TimeoutError" ? "timed out after 10 s" : error.message}` };
  }
}

const checked = skipLanding ? apps.filter(([app]) => app !== "landing") : apps;
const results = await Promise.all(roots.flatMap((root) => checked.map(([app, sub]) => check(root, app, sub))));
for (const r of results) console.log(`  ${r.ok ? "ok  " : "FAIL"}  ${r.line}`);
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `check:uptime: ${failed} host(s) failing` : "check:uptime: ok");
process.exit(failed ? 1 : 0);
