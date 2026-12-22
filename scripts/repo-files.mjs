import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const BINARY = /\.(png|jpe?g|gif|webp|avif|ico|mp4|webm|mov|woff2?|ttf|otf|pdf|zip)$/i;

/** Every file git would commit (tracked or untracked, never ignored), as text. */
export function repoTextFiles() {
  const out = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
    encoding: "utf8",
  });
  return out
    .split("\0")
    .filter((file) => file && !BINARY.test(file))
    .map((file) => ({ file, text: readFileSync(file, "utf8") }));
}

export function report(name, problems) {
  if (problems.length === 0) {
    console.log(`${name}: ok`);
    return;
  }
  console.error(`${name}: ${problems.length} problem(s)`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exitCode = 1;
}
