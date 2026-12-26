#!/usr/bin/env node
/**
 * A second local Supabase stack that plays a location's Local Operations Server
 * (Phase L, ADR-133). It runs the same migrations as the main stack, on ports
 * 5632x, under the project id makola-site, with only the services a site runs:
 * Postgres, Auth, PostgREST, Realtime and Kong (OFFLINE_FIRST §3.2).
 *
 *   node scripts/site-dev.mjs start    prepare .site-dev/ and start the stack
 *   node scripts/site-dev.mjs stop     stop it (data kept)
 *   node scripts/site-dev.mjs reset    re-create the database from the migrations
 *   node scripts/site-dev.mjs prepare  only write .site-dev/ (config and migrations)
 *   node scripts/site-dev.mjs test     spike L1: load the seed, run every pgTAP file
 *                                      against the site stack, then reset it clean
 *   node scripts/site-dev.mjs register a test location and site in the main (cloud)
 *                                      database; prints a pairing code for apps/sync
 *   node scripts/site-dev.mjs unregister  remove that location and everything at it
 *   node scripts/site-dev.mjs web      the staff apps in site mode on :3100
 *                                      (admin.bellfort.localtest.me:3100, pos.…)
 *
 * No seed is loaded: a site receives its business data from the cloud (L3).
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const work = join(root, ".site-dev");
const target = join(work, "supabase");

/** Strips // comments (outside strings) and trailing commas, then parses. */
export function parseJsonc(text) {
  let out = "";
  let inString = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (inString) {
      out += c;
      if (c === "\\") {
        out += text[i + 1];
        i += 1;
      } else if (c === '"') inString = false;
    } else if (c === '"') {
      inString = true;
      out += c;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i += 1;
      out += "\n";
    } else out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

/** The main stack's ports, moved up by 1000 (5532x → 5632x). */
const shift = (port) => (typeof port === "number" && port >= 55000 && port < 56000 ? port + 1000 : port);

export function siteConfig(main) {
  const config = structuredClone(main);
  config.project_id = "makola-site";
  config.api.port = shift(config.api.port);
  config.db.port = shift(config.db.port);
  config.db.shadow_port = shift(config.db.shadow_port);
  config.db.pooler.port = shift(config.db.pooler.port);
  config.db.seed = { enabled: false, sql_paths: [] };
  config.studio = { ...config.studio, enabled: false, port: shift(config.studio.port) };
  config.local_smtp = { ...config.local_smtp, enabled: false, port: shift(config.local_smtp.port) };
  // Storage stays: migration 0007 creates buckets, and files are kept at the site.
  config.storage = { ...config.storage, buckets: {} };
  config.edge_runtime = { ...config.edge_runtime, enabled: false, inspector_port: 8283 };
  config.analytics = { ...config.analytics, enabled: false, port: shift(config.analytics.port) };
  config.auth.site_url = "http://admin.bellfort.localtest.me:3100";
  config.auth.additional_redirect_urls = [
    "http://admin.bellfort.localtest.me:3100/**",
    "http://pos.bellfort.localtest.me:3100/**",
  ];
  delete config.remotes;
  return config;
}

function prepare({ withSeed = false } = {}) {
  const main = parseJsonc(readFileSync(join(root, "supabase", "config.jsonc"), "utf8"));
  rmSync(join(target, "migrations"), { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  cpSync(join(root, "supabase", "migrations"), join(target, "migrations"), { recursive: true });
  cpSync(join(root, "supabase", "templates"), join(target, "templates"), { recursive: true });
  const config = siteConfig(main);
  rmSync(join(target, "seed"), { recursive: true, force: true });
  rmSync(join(target, "tests"), { recursive: true, force: true });
  if (withSeed) {
    // Only for the spike's test run: the suite expects the demo business.
    config.db.seed = main.db.seed;
    cpSync(join(root, "supabase", "seed"), join(target, "seed"), { recursive: true });
    cpSync(join(root, "supabase", "tests"), join(target, "tests"), { recursive: true });
  }
  writeFileSync(join(target, "config.jsonc"), JSON.stringify(config, null, 2));
}

function supabase(args) {
  // Quoted: the path may hold spaces, and Windows needs a shell to find npx.
  const result = spawnSync("npx", ["supabase", ...args, "--workdir", JSON.stringify(work)], {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const command = process.argv[2] ?? "start";
if (command === "test") {
  prepare({ withSeed: true });
  supabase(["db", "reset", "--local"]);
  const tested = spawnSync("npx", ["supabase", "test", "db", "--workdir", JSON.stringify(work)], {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  prepare();
  supabase(["db", "reset", "--local"]);
  process.exit(tested.status ?? 1);
}
if (command === "register" || command === "unregister") {
  // register: the main ("cloud") database gets a test location and a site for it, and
  // the pairing code is printed. unregister: all of that is removed again.
  const sql = readFileSync(join(root, "scripts", `site-dev-${command}.sql`));
  const result = spawnSync("docker", ["exec", "-i", "supabase_db_makola-rev", "psql", "-U", "postgres", "-q"], {
    input: sql,
    stdio: ["pipe", "inherit", "inherit"],
  });
  process.exit(result.status ?? 1);
}
if (command === "web") {
  // The staff apps in site mode (ADR-133) on :3100, against the site stack, built into
  // apps/web/.next-site so the main dev server on :3000 is untouched.
  const status = spawnSync("npx", ["supabase", "status", "-o", "env", "--workdir", JSON.stringify(work)], {
    cwd: root,
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  const value = (name) => new RegExp(`^${name}="?([^"\n]*)"?$`, "m").exec(status.stdout ?? "")?.[1];
  const env = {
    ...process.env,
    MAKOLA_DEPLOYMENT: "site",
    MAKOLA_DIST_DIR: ".next-site",
    MAKOLA_APP_ENV: "development",
    NEXT_PUBLIC_MAKOLA_APP_ENV: "development",
    NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN: "bellfort.localtest.me:3100",
    NEXT_PUBLIC_SUPABASE_URL: value("API_URL") ?? "http://127.0.0.1:56321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: value("PUBLISHABLE_KEY") ?? "",
    // The local site stack's own key, for its own dev server (as CI writes .env.local); never the cloud's.
    SUPABASE_SECRET_KEY: value("SECRET_KEY") ?? "", // check-secrets: allow (local stack, server environment only)
  };
  const web = spawnSync("npx", ["next", "dev", "--port", "3100"], {
    cwd: join(root, "apps", "web"),
    env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  process.exit(web.status ?? 1);
}
if (["start", "reset", "prepare"].includes(command)) prepare();
if (command === "start")
  supabase(["start", "-x", "studio,mailpit,imgproxy,edge-runtime,logflare,vector,supavisor,postgres-meta"]);
else if (command === "stop") supabase(["stop"]);
else if (command === "reset") supabase(["db", "reset", "--local"]);
else if (command !== "prepare") {
  console.error(`unknown command ${command}`);
  process.exit(2);
}
