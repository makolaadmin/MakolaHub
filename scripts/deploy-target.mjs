#!/usr/bin/env node
/**
 * Prints the settings of a hosted environment, read from the repository, as
 * NAME=value lines (the Deploy workflow appends them to $GITHUB_ENV):
 *
 *   node scripts/deploy-target.mjs staging|production
 *
 *   SUPABASE_PROJECT_REF   remotes.<name>.project_id in supabase/config.jsonc
 *   MAKOLA_ROOT_DOMAIN     DEPLOYMENTS.<name>.rootDomain in packages/config/src/deployments.ts
 *
 * It fails while the ref is still the placeholder, or when the two files disagree
 * (scripts/set-project-refs.mjs writes both).
 */
import { readFileSync } from "node:fs";

const name = process.argv[2];
function stop(message) {
  console.error(`deploy-target: ${message}`);
  process.exit(1);
}
if (name !== "staging" && name !== "production") stop("usage: node scripts/deploy-target.mjs staging|production");

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const config = read("supabase/config.jsonc");
const deployments = read("packages/config/src/deployments.ts");

const ref = new RegExp(`"${name}": \\{\\s*"project_id": "([a-z]{20})"`).exec(config)?.[1];
const pinned = new RegExp(`const ${name.toUpperCase()}_PROJECT_REF: string \\| null = (?:null|"([a-z]{20})");`).exec(
  deployments,
);
const rootDomain = new RegExp(`${name}: \\{[^}]*rootDomain: "([a-z0-9.-]+)"`).exec(deployments)?.[1];

const how =
  "Run: node scripts/set-project-refs.mjs --staging <ref> --production <ref>, then commit (docs/DEPLOY.md §2).";
if (!ref || !pinned || !rootDomain) stop(`could not read the ${name} settings from the repository.`);
if (!pinned[1]) stop(`the ${name} Supabase project ref is not recorded yet. ${how}`);
if (pinned[1] !== ref) stop(`supabase/config.jsonc and deployments.ts name different ${name} projects. ${how}`);

console.log(`SUPABASE_PROJECT_REF=${ref}`);
console.log(`MAKOLA_ROOT_DOMAIN=${rootDomain}`);
