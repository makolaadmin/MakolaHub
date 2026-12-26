/**
 * Release safety (audit MAK-022, ADR-144). Deploy applies migrations minutes before the new app
 * is live, and an app rollback pairs the previous app with the new schema. So a migration must
 * keep the previous release working (expand, migrate, contract: ARCHITECTURE §9):
 * - an `api` function the app calls is not dropped or renamed in the release that replaces it;
 *   the old signature stays as a thin wrapper, and goes in a later release;
 * - a `public` table, view or column is not dropped or renamed while the running app reads it.
 *
 * This check refuses such a statement in a new migration unless the file says why it is safe,
 * on a line of its own: `-- compat: <reason>` (for example "contract step: 0172 moved every
 * caller to save_reward_program(jsonb) one release ago").
 *
 * Migrations up to 0159 were written before any release (no hosted project existed), so they
 * are not checked. Usage: node scripts/check-migration-compat.mjs [--dir <folder>]
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const FIRST_CHECKED = 160;
const args = process.argv.slice(2);
const dirIndex = args.indexOf("--dir");
const dir = dirIndex >= 0 ? args[dirIndex + 1] : "supabase/migrations";

const RULES = [
  { re: /\bdrop\s+function\s+(?:if\s+exists\s+)?api\./i, what: "drops an api function" },
  { re: /\balter\s+function\s+api\.[^;]*?\brename\s+to\b/i, what: "renames an api function" },
  {
    re: /\bdrop\s+(?:table|view|materialized\s+view)\s+(?:if\s+exists\s+)?public\./i,
    what: "drops a public table or view",
  },
  {
    re: /\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?public\.[a-z_]+\s+(?:drop\s+column|rename\s+(?:column\s+)?[a-z_]+\s+to|rename\s+to)\b/i,
    what: "drops or renames a public column or table",
  },
];

/** The SQL without comments, so a commented-out statement is not flagged. */
function code(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

const problems = [];
for (const name of readdirSync(dir)
  .filter((f) => /^\d{4}_.*\.sql$/.test(f))
  .sort()) {
  if (Number(name.slice(0, 4)) < FIRST_CHECKED) continue;
  const text = readFileSync(path.join(dir, name), "utf8");
  if (/^\s*--\s*compat:\s*\S/im.test(text)) continue;
  const sql = code(text);
  for (const rule of RULES) {
    if (rule.re.test(sql)) {
      problems.push(`${name} ${rule.what}: keep the previous release working, or add "-- compat: <why it is safe>"`);
    }
  }
}

if (problems.length) {
  console.error("check:migrations: a migration could break the app that is still running:");
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log("check:migrations: ok");
