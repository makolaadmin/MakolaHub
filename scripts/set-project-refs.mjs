#!/usr/bin/env node
/**
 * Records the Supabase project refs of staging and production in the two places
 * that need them (docs/DEPLOY.md §2):
 *
 *   node scripts/set-project-refs.mjs --staging <ref> --production <ref>
 *
 *   - supabase/config.jsonc: `project_id` of remotes.staging and remotes.production,
 *     so `supabase config push` applies the hosted auth settings to the right project;
 *   - packages/config/src/deployments.ts: `supabaseProjectRef`, so a production build
 *     refuses any other project and every other environment refuses production's.
 *
 * A ref is the 20 lower-case letters in the project's URL (https://<ref>.supabase.co).
 * It is an identifier, not a secret. Either flag can be given alone; running it again
 * with the same refs changes nothing. Commit the two files afterwards.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? (args[i + 1] ?? "").trim() : undefined;
};
function stop(message) {
  console.error(`set-project-refs: ${message}`);
  process.exit(1);
}

const refs = { staging: option("staging"), production: option("production") };
if (refs.staging === undefined && refs.production === undefined) {
  stop("usage: node scripts/set-project-refs.mjs --staging <ref> --production <ref>");
}
for (const [name, ref] of Object.entries(refs)) {
  if (ref !== undefined && !/^[a-z]{20}$/.test(ref)) {
    stop(`--${name} must be the 20 lower-case letters of the project URL (https://<ref>.supabase.co), got "${ref}"`);
  }
}
if (refs.staging && refs.staging === refs.production) stop("staging and production must be different projects");

const configFile = fileURLToPath(new URL("../supabase/config.jsonc", import.meta.url));
const deploymentsFile = fileURLToPath(new URL("../packages/config/src/deployments.ts", import.meta.url));
let config = readFileSync(configFile, "utf8");
let deployments = readFileSync(deploymentsFile, "utf8");

/** Replaces exactly one match, or stops: the files must still have the shape this script knows. */
function replaceOnce(text, pattern, replacement, what) {
  const matches = text.match(new RegExp(pattern.source, pattern.flags.replace("g", "") + "g")) ?? [];
  if (matches.length !== 1)
    stop(`${what}: expected one place to change, found ${matches.length}. Edit the file by hand.`);
  return text.replace(pattern, replacement);
}

for (const [name, ref] of Object.entries(refs)) {
  if (!ref) continue;
  config = replaceOnce(
    config,
    new RegExp(`("${name}": \\{\\s*"project_id": ")[a-z]{20}(")`),
    `$1${ref}$2`,
    `supabase/config.jsonc remotes.${name}.project_id`,
  );
  deployments = replaceOnce(
    deployments,
    new RegExp(`(const ${name.toUpperCase()}_PROJECT_REF: string \\| null = )(?:null|"[a-z]{20}");`),
    `$1"${ref}";`,
    `deployments.ts ${name.toUpperCase()}_PROJECT_REF`,
  );
}

const other = (name) => (name === "staging" ? "production" : "staging");
for (const [name, ref] of Object.entries(refs)) {
  if (ref && new RegExp(`"${other(name)}": \\{\\s*"project_id": "${ref}"`).test(config)) {
    stop(`${ref} is already recorded as the ${other(name)} project`);
  }
}

writeFileSync(configFile, config);
writeFileSync(deploymentsFile, deployments);
for (const [name, ref] of Object.entries(refs)) if (ref) console.log(`${name}: ${ref}`);
console.log(
  "Recorded in supabase/config.jsonc and packages/config/src/deployments.ts.\nNext: pnpm test (it checks the two files agree), then commit both files.",
);
