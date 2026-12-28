/**
 * One round of synchronization, and the loop around it (OFFLINE_FIRST §8, ADR-133).
 *
 *   1. upload  the site's outbox, oldest first, in batches; a batch stops at the
 *              first event the cloud defers (its parent is not there yet).
 *   2. pull    the cloud's change log after the site's cursor; each page is
 *              applied in one transaction with the cursor, so a crash never skips
 *              or repeats a row.
 *   3. staff   the staff accounts, when the cloud's hash differs from ours.
 *
 * The internet going away only delays this: staff apps keep using the site's own
 * database. Errors back off from 2 seconds to 5 minutes, with jitter, forever.
 */
import { CloudRefused, type Cloud } from "./cloud.ts";
import type { Site } from "./site.ts";

export const UPLOAD_BATCH = 200;
export const PULL_PAGE = 500;

export interface RoundResult {
  readonly uploaded: number;
  readonly rejected: number;
  readonly pulled: number;
  readonly staffUpdated: boolean;
  /** True when another round should follow at once (a batch or page was full). */
  readonly more: boolean;
}

export type Log = (event: string, fields?: Record<string, unknown>) => void;

export async function uploadOnce(cloud: Cloud, site: Site): Promise<{ sent: number; rejected: number; more: boolean }> {
  const batch = await site.pendingUpload(UPLOAD_BATCH);
  if (batch.count === 0) return { sent: 0, rejected: 0, more: false };
  const results = await cloud.ingest(batch);
  await site.recordUpload(results);
  const done = results.filter((r) => r.result === "applied" || r.result === "duplicate").length;
  const rejected = results.filter((r) => r.result === "rejected").length;
  const deferred = results.some((r) => r.result === "deferred");
  return { sent: done, rejected, more: !deferred && batch.count === UPLOAD_BATCH };
}

export async function pullOnce(
  cloud: Cloud,
  site: Site,
): Promise<{ applied: number; more: boolean; staffHash: string }> {
  const { cursor } = await site.status();
  const page = await cloud.pull(cursor, PULL_PAGE);
  if (page.entries.length > 0) await site.applyEntries(page.entries);
  return { applied: page.entries.length, more: page.more, staffHash: page.staff_auth_hash };
}

export async function round(cloud: Cloud, site: Site): Promise<RoundResult> {
  const up = await uploadOnce(cloud, site);
  const down = await pullOnce(cloud, site);
  const { staffHash } = await site.status();
  let staffUpdated = false;
  if (down.staffHash && down.staffHash !== staffHash) {
    await site.applyStaffAuth(await cloud.staffAuth());
    staffUpdated = true;
  }
  return {
    uploaded: up.sent,
    rejected: up.rejected,
    pulled: down.applied,
    staffUpdated,
    more: up.more || down.more,
  };
}

/** 2 s, 4 s, 8 s … up to 5 minutes, each with up to 25% jitter. */
export function backoffMs(failures: number, random: () => number = Math.random): number {
  const base = Math.min(2000 * 2 ** Math.max(failures - 1, 0), 300_000);
  return Math.round(base * (1 + random() * 0.25));
}

export interface LoopOptions {
  readonly idleMs: number;
  readonly log: Log;
  readonly signal: AbortSignal;
  readonly sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  /** After a good round, with the rows it brought: the files (files.ts). It never throws. */
  readonly afterRound?: (pulled: number) => Promise<void>;
}

export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

export async function runLoop(cloud: Cloud, site: Site, options: LoopOptions): Promise<void> {
  const wait = options.sleep ?? sleep;
  let failures = 0;
  while (!options.signal.aborted) {
    try {
      const result = await round(cloud, site);
      await site.note({ last_success_at: new Date().toISOString() });
      if (failures > 0) options.log("sync.recovered", { after_failures: failures });
      failures = 0;
      if (result.uploaded || result.pulled || result.rejected || result.staffUpdated) {
        options.log("sync.round", { ...result });
      }
      if (result.rejected) options.log("sync.rejected", { count: result.rejected });
      // Rows first: files wait until every row that is ready has been exchanged.
      if (!result.more) await options.afterRound?.(result.pulled);
      await wait(result.more ? 0 : options.idleMs, options.signal);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await site.note({ last_error: message, last_error_at: new Date().toISOString() }).catch(() => undefined); // the site database itself may be what failed
      if (error instanceof CloudRefused) {
        // Revoked or suspended: keep serving the site, try again slowly, say so loudly.
        options.log("sync.refused", { code: error.code });
        await wait(300_000, options.signal);
        continue;
      }
      failures += 1;
      const delay = backoffMs(failures);
      options.log("sync.error", { message, retry_ms: delay });
      await wait(delay, options.signal);
    }
  }
}

/**
 * First start of a fresh server: drop the migrations' reference rows, pull
 * everything the cloud seeded for the site, copy the staff accounts, then become
 * the site. Run once, before staff use the server.
 */
export async function initialise(cloud: Cloud, site: Site, version: string, log: Log): Promise<string> {
  const before = await site.status();
  const hello = await cloud.hello(version);
  if (before.siteId && before.siteId !== hello.site_id) {
    throw new Error("this database already belongs to another site");
  }
  if (!before.siteId) {
    await site.prepareFresh();
    log("sync.init.prepared");
  }
  let pulled = 0;
  for (;;) {
    const page = await pullOnce(cloud, site);
    pulled += page.applied;
    if (!page.more) break;
  }
  await site.applyStaffAuth(await cloud.staffAuth());
  if (!before.siteId) await site.becomeSite(hello.site_id);
  log("sync.init.done", { site: hello.code, rows: pulled });
  return hello.site_id;
}
