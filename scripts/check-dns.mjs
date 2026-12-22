#!/usr/bin/env node
/**
 * DNS hygiene check (DOMAIN §7.7, roadmap M1.9, KNOWN_ISSUES R-12).
 *
 *   node scripts/check-dns.mjs --root makolamarketplace.com [--staging] [--expect-live]
 *
 * Read-only: public DNS queries through 1.1.1.1 and 8.8.8.8. Fails (exit 1) when:
 * - a wildcard record exists (a random label resolves);
 * - `staff-login.<root>` has any record (staff login addresses must be undeliverable);
 * - with --expect-live: an app host is missing, does not point at Vercel, or is
 *   proxied by Cloudflare (Vercel records must be "DNS only").
 * Without --expect-live, missing hosts and the apex still pointing elsewhere are
 * reported as information (the state before the steps of DOMAIN §7.7 and §7.11).
 */
import { Resolver } from "node:dns/promises";
import { randomBytes } from "node:crypto";

const args = process.argv.slice(2);
const rootIndex = args.indexOf("--root");
const root = rootIndex >= 0 ? args[rootIndex + 1] : process.env.MAKOLA_DNS_ROOT;
const expectLive = args.includes("--expect-live");
const withStaging = args.includes("--staging");
if (!root || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(root)) {
  console.error("usage: node scripts/check-dns.mjs --root <domain> [--staging] [--expect-live]");
  process.exit(2);
}

const resolver = new Resolver({ timeout: 4000, tries: 2 });
resolver.setServers(["1.1.1.1", "8.8.8.8"]);

async function lookup(type, name) {
  try {
    return await resolver.resolve(name, type);
  } catch (error) {
    if (["ENOTFOUND", "ENODATA", "NXDOMAIN"].includes(error.code)) return [];
    throw new Error(`${type} ${name}: ${error.code ?? error.message}`);
  }
}

/** Cloudflare's published proxy ranges (www.cloudflare.com/ips). */
const CLOUDFLARE_V4 = [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
];
/** Vercel's documented apex addresses; CNAME targets are matched by name. */
const VERCEL_V4 = ["76.76.21.0/24", "216.198.79.0/24"];
const VERCEL_CNAME = /(^|\.)vercel-dns(-\d+)?\.com\.?$/;

function inRange(ip, cidr) {
  const [base, bits] = cidr.split("/");
  const toInt = (v) => v.split(".").reduce((n, part) => (n << 8) + Number(part), 0) >>> 0;
  const mask = bits === "0" ? 0 : (~0 << (32 - Number(bits))) >>> 0;
  return (toInt(ip) & mask) === (toInt(base) & mask);
}
const isCloudflare = (ips4, ips6) =>
  ips4.some((ip) => CLOUDFLARE_V4.some((r) => inRange(ip, r))) || ips6.some((ip) => /^2606:4700:/i.test(ip));
const isVercel = (cname, ips4) =>
  cname.some((c) => VERCEL_CNAME.test(c)) ||
  (ips4.length > 0 && ips4.every((ip) => VERCEL_V4.some((r) => inRange(ip, r))));

const failures = [];
const notes = [];
/** Not yet live: reported, not failed, without --expect-live. */
const pending = [];

// 1. No wildcard.
const probe = `zz-${randomBytes(6).toString("hex")}.${root}`;
const wildcard = [...(await lookup("A", probe)), ...(await lookup("AAAA", probe)), ...(await lookup("CNAME", probe))];
if (wildcard.length > 0) failures.push(`wildcard record: ${probe} resolves (${wildcard.join(", ")})`);
else notes.push("no wildcard record");

// 2. staff-login has no records at all.
for (const name of [`staff-login.${root}`, `zz-${randomBytes(4).toString("hex")}.staff-login.${root}`]) {
  for (const type of ["A", "AAAA", "CNAME", "MX", "TXT"]) {
    const found = await lookup(type, name);
    if (found.length > 0) failures.push(`${name} has a ${type} record: ${JSON.stringify(found)}`);
  }
}
if (!failures.some((f) => f.includes("staff-login"))) notes.push(`staff-login.${root} has no records`);

// 3. App hosts.
const prefixes = [null, "www", "kitchen", "store", "admin", "pos"];
const hosts = prefixes.map((p) => (p ? `${p}.${root}` : root));
if (withStaging) {
  hosts.push(`staging.${root}`, ...["kitchen", "store", "admin", "pos"].map((p) => `${p}.staging.${root}`));
}
for (const host of hosts) {
  const [cname, ips4, ips6] = await Promise.all([lookup("CNAME", host), lookup("A", host), lookup("AAAA", host)]);
  const target = cname.length ? `CNAME ${cname.join(", ")}` : ips4.length ? `A ${ips4.join(", ")}` : "no record";
  let problem = null;
  if (cname.length === 0 && ips4.length === 0 && ips6.length === 0) problem = "missing";
  else if (isCloudflare(ips4, ips6)) problem = "proxied by Cloudflare (Vercel records must be DNS only)";
  else if (!isVercel(cname, ips4)) problem = "does not point at Vercel";
  const line = `${host}: ${target}${problem ? ` — ${problem}` : " — Vercel"}`;
  if (!problem) notes.push(line);
  else if (expectLive) failures.push(line);
  else pending.push(line);
}

// 4. Email stays intact; CAA, if any, allows Vercel's certificate authority.
const mx = await lookup("MX", root);
notes.push(mx.length ? `MX kept (${mx.length} records)` : "no MX records: email for the domain is not configured");
const caa = await lookup("CAA", root);
if (caa.length > 0 && !caa.some((r) => r.issue === "letsencrypt.org")) {
  failures.push(`CAA records exist but do not allow letsencrypt.org (Vercel certificates): ${JSON.stringify(caa)}`);
}

for (const note of notes) console.log(`  ok    ${note}`);
for (const line of pending) console.log(`  todo  ${line}`);
for (const failure of failures) console.log(`  FAIL  ${failure}`);
console.log(failures.length ? `check:dns: ${failures.length} problem(s)` : "check:dns: ok");
process.exit(failures.length ? 1 : 0);
