// pnpm db:snapshot — writes supabase/snapshot/schema.sql, a schema-only dump of the
// project's schemas after all migrations. Reviewers read it to see the whole schema
// in one place; CI runs it with --check to make sure it is fresh.
import { readFileSync, renameSync, existsSync, rmSync } from "node:fs";
import path from "node:path";
import { repoRoot, supabase } from "./supabase-cli.mjs";

const target = path.join(repoRoot, "supabase/snapshot/schema.sql");
const check = process.argv.includes("--check");
const tmp = path.join(repoRoot, "supabase/snapshot/.schema.sql.tmp");

supabase(["db", "dump", "--local", "--schema", "public,api,private,sync", "-f", path.relative(repoRoot, tmp)]);
const normalise = (text) => text.replace(/\r\n/g, "\n");
const dumped = normalise(readFileSync(tmp, "utf8"));
if (!dumped.includes("CREATE TABLE")) {
  rmSync(tmp, { force: true });
  console.error("db:snapshot: the dump contains no tables; nothing written.");
  process.exit(1);
}

if (check) {
  rmSync(tmp, { force: true });
  const current = existsSync(target) ? normalise(readFileSync(target, "utf8")) : "";
  if (current !== dumped) {
    console.error("db:snapshot --check: supabase/snapshot/schema.sql is stale. Run pnpm db:reset && pnpm db:snapshot.");
    process.exit(1);
  }
  console.log("db:snapshot --check: up to date");
} else {
  renameSync(tmp, target);
  console.log(`db:snapshot: wrote ${path.relative(repoRoot, target)}`);
}
