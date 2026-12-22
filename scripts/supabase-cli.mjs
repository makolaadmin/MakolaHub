// Runs the project's Supabase CLI (the npm devDependency) and returns its output.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// The CLI's own launcher script, run with this Node (no shell, so no argument re-parsing).
const cli = path.join(
  path.dirname(createRequire(import.meta.url).resolve("supabase/package.json")),
  "dist/supabase.js",
);

export function supabase(args, { capture = true } = {}) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = capture ? `\n${result.stderr || result.stdout}` : "";
    throw new Error(`supabase ${args.join(" ")} exited with ${result.status}${detail}`);
  }
  return result.stdout ?? "";
}
