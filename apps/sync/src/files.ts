/**
 * Files, beside the rows (ADR-157). Product pictures come down from the online system's public
 * bucket into a folder the shop server serves; invoices and asset files kept here go up, so the
 * online Admin can open them and a broken server does not lose them. Neither holds up a sale:
 * a failure is logged and tried again later.
 */
import { randomBytes, createHash } from "node:crypto";
import { mkdir, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import type { Log } from "./agent.ts";
import type { Site } from "./site.ts";

export const PICTURES_AT_ONCE = 6;
/** One pass is at most this many files, so orders never wait long behind pictures. */
export const FILES_PER_PASS = 60;
const MAX_BYTES = 20 * 1024 * 1024;
const TIMEOUT_MS = 30_000;

export type Fetch = typeof fetch;

/** A name the online system gives a file: folders and a file name, never a way out of the folder. */
export function safeName(name: string): boolean {
  return /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\.(webp|jpg|jpeg|png)$/.test(name);
}

async function filesIn(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => []);
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).split(sep).join("/"));
}

const objectPath = (name: string) => name.split("/").map(encodeURIComponent).join("/");

export interface PicturesOptions {
  readonly cloudUrl: string;
  readonly folder: string;
  readonly fetcher?: Fetch;
  /** Pictures the online system does not have, not asked for again until the agent restarts. */
  readonly missing: Set<string>;
}

/** Downloads the pictures the catalogue names and the folder lacks; removes those no longer named. */
export async function mirrorPictures(site: Site, options: PicturesOptions) {
  const fetcher = options.fetcher ?? fetch;
  const named = new Set((await site.picturePaths()).filter(safeName));
  const here = await filesIn(options.folder);
  const have = new Set(here);
  const wanted = [...named].filter((name) => !have.has(name) && !options.missing.has(name));
  const batch = wanted.slice(0, FILES_PER_PASS);
  let copied = 0;
  let failed = 0;

  async function copy(name: string): Promise<void> {
    const response = await fetcher(`${options.cloudUrl}/storage/v1/object/public/product-images/${objectPath(name)}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 400 || response.status === 404) {
      await response.body?.cancel();
      options.missing.add(name);
      return;
    }
    if (!response.ok) throw new Error(`picture ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_BYTES) throw new Error("picture of an unexpected size");
    const target = join(options.folder, ...name.split("/"));
    await mkdir(dirname(target), { recursive: true });
    // Written beside it first: a power cut never leaves half a picture under the real name.
    await writeFile(`${target}.part`, bytes);
    await rename(`${target}.part`, target);
    copied += 1;
  }

  const queue = [...batch];
  await Promise.all(
    Array.from({ length: PICTURES_AT_ONCE }, async () => {
      for (let name = queue.shift(); name; name = queue.shift()) {
        await copy(name).catch(() => {
          failed += 1;
        });
      }
    }),
  );

  // An empty list means the catalogue is not here yet, never that every picture is gone.
  let removed = 0;
  if (named.size > 0) {
    for (const name of here.filter((file) => !named.has(file))) {
      await rm(join(options.folder, ...name.split("/")), { force: true });
      await rmdir(dirname(join(options.folder, ...name.split("/")))).catch(() => undefined); // not empty
      removed += 1;
    }
  }
  return { copied, failed, removed, more: wanted.length > batch.length && copied > 0 };
}

export interface SendOptions {
  readonly cloudUrl: string;
  readonly cloudKey: string;
  readonly token: () => string;
  /** This server's own gateway and publishable key. */
  readonly siteUrl: string;
  readonly siteKey: string;
  /** Made by `newFilesKey` at each start; the database keeps only its hash. */
  readonly filesKey: string;
  readonly fetcher?: Fetch;
}

/** The key the agent shows this server's own file store; it lives in memory only. */
export async function newFilesKey(site: Site): Promise<string> {
  const key = randomBytes(32).toString("base64url");
  await site.note({ files_key_hash: createHash("sha256").update(key).digest("hex") });
  return key;
}

/** Sends the invoices and asset files the online system has not received yet. */
export async function sendFiles(site: Site, options: SendOptions) {
  const fetcher = options.fetcher ?? fetch;
  let sent = 0;
  let failed = 0;
  for (const file of await site.filesToSend(10)) {
    const path = `${file.bucket}/${objectPath(file.name)}`;
    let error: string | null = null;
    try {
      const read = await fetcher(`${options.siteUrl}/storage/v1/object/authenticated/${path}`, {
        headers: { apikey: options.siteKey, "x-makola-agent-key": options.filesKey },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!read.ok) throw new Error(`read ${read.status}`);
      const response = await fetcher(`${options.cloudUrl}/storage/v1/object/${path}`, {
        method: "POST",
        headers: {
          apikey: options.cloudKey,
          "x-makola-device-token": options.token(),
          "content-type": file.contentType ?? read.headers.get("content-type") ?? "application/octet-stream",
        },
        body: await read.arrayBuffer(),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const text = await response.text();
      // Already there: an earlier try arrived, and only its answer was lost.
      if (!response.ok && !/"(Duplicate|KeyAlreadyExists)"|already exists/i.test(text)) {
        throw new Error(`send ${response.status}: ${text.slice(0, 200)}`);
      }
      sent += 1;
    } catch (problem) {
      failed += 1;
      error = problem instanceof Error ? problem.message : String(problem);
    }
    await site.recordFile(file, error);
  }
  return { sent, failed };
}

export interface FilesWork {
  readonly pictures?: PicturesOptions;
  readonly send?: SendOptions;
  readonly log: Log;
  readonly everyMs?: number;
  readonly now?: () => number;
}

/** Runs after a round: at once when rows came down or files are left, otherwise every minute. */
export function filesAfterRound(site: Site, work: FilesWork): (pulled: number) => Promise<void> {
  const now = work.now ?? Date.now;
  let next = 0;
  return async (pulled) => {
    if (pulled === 0 && now() < next) return;
    next = now() + (work.everyMs ?? 60_000);
    try {
      if (work.pictures) {
        const { more, ...result } = await mirrorPictures(site, work.pictures);
        if (result.copied || result.failed || result.removed) work.log("sync.pictures", result);
        if (more) next = 0;
      }
      if (work.send) {
        const result = await sendFiles(site, work.send);
        if (result.sent || result.failed) work.log("sync.files", result);
      }
    } catch (error) {
      work.log("sync.files_error", { message: error instanceof Error ? error.message : String(error) });
    }
  };
}
