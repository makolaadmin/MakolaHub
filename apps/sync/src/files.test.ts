import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { filesAfterRound, mirrorPictures, newFilesKey, safeName, sendFiles, type Fetch } from "./files.ts";
import type { Site, SiteFile } from "./site.ts";

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "makola-pictures-"));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

function fakeSite(pictures: string[], files: SiteFile[] = []) {
  const notes: Record<string, string> = {};
  const recorded: { name: string; error: string | null }[] = [];
  const site = {
    picturePaths: async () => pictures,
    filesToSend: async () => files,
    recordFile: async (file: SiteFile, error: string | null) => void recorded.push({ name: file.name, error }),
    note: async (values: Record<string, string>) => void Object.assign(notes, values),
  } as unknown as Site;
  return { site, notes, recorded };
}

describe("pictures", () => {
  it("copies what is missing, once, and removes what the catalogue no longer names", async () => {
    await mkdir(join(folder, "products", "old"), { recursive: true });
    await writeFile(join(folder, "products", "old", "gone.webp"), "x");
    const asked: string[] = [];
    const fetcher: Fetch = async (url) => {
      asked.push(String(url));
      return new Response("picture");
    };
    const options = { cloudUrl: "https://c.example", folder, fetcher, missing: new Set<string>() };
    const { site } = fakeSite(["products/a/1.webp", "brands/b.png"]);
    expect(await mirrorPictures(site, options)).toEqual({ copied: 2, failed: 0, removed: 1, more: false });
    expect(asked).toContain("https://c.example/storage/v1/object/public/product-images/products/a/1.webp");
    expect(await readFile(join(folder, "products", "a", "1.webp"), "utf8")).toBe("picture");
    expect(await readdir(join(folder, "products"))).toEqual(["a"]);
    expect(await mirrorPictures(site, options)).toEqual({ copied: 0, failed: 0, removed: 0, more: false });
    expect(asked).toHaveLength(2);
  });

  it("keeps every picture while the catalogue is empty, and asks again only after a failure", async () => {
    await writeFile(join(folder, "a.webp"), "x");
    const missing = new Set<string>();
    expect((await mirrorPictures(fakeSite([]).site, { cloudUrl: "https://c", folder, missing })).removed).toBe(0);
    const answers: Record<string, number> = { "b.webp": 404, "c.webp": 500 };
    const asked: string[] = [];
    const fetcher: Fetch = async (url) => {
      const name = String(url).split("/").at(-1)!;
      asked.push(name);
      return new Response("no", { status: answers[name] });
    };
    const { site } = fakeSite(["a.webp", "b.webp", "c.webp"]);
    expect(await mirrorPictures(site, { cloudUrl: "https://c", folder, fetcher, missing })).toMatchObject({
      failed: 1,
    });
    await mirrorPictures(site, { cloudUrl: "https://c", folder, fetcher, missing });
    expect(asked.sort()).toEqual(["b.webp", "c.webp", "c.webp"]);
    expect(await readdir(folder)).toEqual(["a.webp"]);
  });

  it("never writes outside its folder", () => {
    for (const name of [
      "../x.webp",
      "/etc/x.webp",
      "a/../../x.webp",
      "a\\..\\x.webp",
      "x.sh",
      "a//b.webp",
      ".x.webp",
    ]) {
      expect(safeName(name), name).toBe(false);
    }
    expect(safeName("products/0a-1/2b_c.webp")).toBe(true);
  });
});

describe("private files", () => {
  const file: SiteFile = { bucket: "stock-invoices", name: "deliveries/o/1.pdf", contentType: "application/pdf" };
  const options = {
    cloudUrl: "https://cloud",
    cloudKey: "sb_publishable_c",
    token: () => "token",
    siteUrl: "http://site",
    siteKey: "sb_publishable_s",
    filesKey: "k",
  };

  it("sends each with the device token, and takes one already there as sent", async () => {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    let answer = new Response("{}");
    const fetcher: Fetch = async (url, init) => {
      calls.push({ url: String(url), headers: init?.headers as Record<string, string> });
      return String(url).startsWith("http://site") ? new Response("pdf") : answer;
    };
    const { site, recorded } = fakeSite([], [file]);
    expect(await sendFiles(site, { ...options, fetcher })).toEqual({ sent: 1, failed: 0 });
    expect(calls[0]!.headers["x-makola-agent-key"]).toBe("k");
    expect(calls[1]).toMatchObject({
      url: "https://cloud/storage/v1/object/stock-invoices/deliveries/o/1.pdf",
      headers: { "x-makola-device-token": "token", "content-type": "application/pdf" },
    });
    // The cloud never sees this server's own key.
    expect(calls[1]!.headers["x-makola-agent-key"]).toBeUndefined();
    answer = new Response('{"error":"Duplicate"}', { status: 400 });
    expect(await sendFiles(site, { ...options, fetcher })).toEqual({ sent: 1, failed: 0 });
    answer = new Response("row-level security", { status: 403 });
    expect(await sendFiles(site, { ...options, fetcher })).toEqual({ sent: 0, failed: 1 });
    expect(recorded.map((r) => r.error)).toEqual([null, null, "send 403: row-level security"]);
  });

  it("keeps only the hash of its key", async () => {
    const { site, notes } = fakeSite([]);
    const key = await newFilesKey(site);
    expect(key.length).toBeGreaterThan(40);
    expect(notes.files_key_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(notes)).not.toContain(key);
  });
});

describe("after a round", () => {
  it("runs when rows came down or a minute has passed, and never throws", async () => {
    let time = 0;
    let asked = 0;
    const site = {
      picturePaths: async () => {
        asked += 1;
        throw new Error("database away");
      },
    } as unknown as Site;
    const events: string[] = [];
    const after = filesAfterRound(site, {
      log: (event) => events.push(event),
      now: () => time,
      pictures: { cloudUrl: "https://c", folder, missing: new Set() },
    });
    time = 1;
    await after(0);
    await after(0);
    expect(asked).toBe(1);
    await after(3);
    expect(asked).toBe(2);
    time += 60_001;
    await after(0);
    expect(asked).toBe(3);
    expect(events).toEqual(["sync.files_error", "sync.files_error", "sync.files_error"]);
  });
});
