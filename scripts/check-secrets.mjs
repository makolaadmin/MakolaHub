/**
 * No credentials in the repository (SECURITY_AND_PERMISSIONS, CLAUDE.md).
 * Scans every file git would commit; ignored files such as .env.local are skipped
 * because they are never committed, and the script checks that they are ignored.
 */
import { execFileSync } from "node:child_process";
import { report, repoTextFiles } from "./repo-files.mjs";

const problems = [];

const patterns = [
  { name: "Supabase secret key", re: /sb_secret_[A-Za-z0-9_-]{16,}/ },
  { name: "Supabase legacy service JWT", re: /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/ },
  { name: "Stripe secret key", re: /\b(sk|rk)_(live|test)_[A-Za-z0-9]{16,}/ },
  { name: "Stripe webhook secret", re: /whsec_[A-Za-z0-9]{16,}/ },
  { name: "private key", re: /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/ },
  { name: "AWS access key", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "GitHub token", re: /\bgh[pousr]_[A-Za-z0-9]{30,}/ },
  { name: "secret in a public variable", re: /NEXT_PUBLIC_[A-Z0-9_]*(SECRET|SERVICE_ROLE|PRIVATE)[A-Z0-9_]*\s*[=:]/ },
];

// The secret key is read in exactly one module (ADR-002, CLAUDE.md).
const SECRET_KEY_HOME = "packages/database/src/admin.ts";
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const NAMES_THE_RULE = new Set(["scripts/check-secrets.mjs", "eslint.config.mjs"]);

for (const { file, text } of repoTextFiles()) {
  if (CODE.test(file) && file !== SECRET_KEY_HOME && !NAMES_THE_RULE.has(file)) {
    text.split(/\r?\n/).forEach((line, i) => {
      if (line.includes("SUPABASE_SECRET_KEY") && !line.includes("check-secrets: allow")) {
        problems.push(`${file}:${i + 1} uses SUPABASE_SECRET_KEY outside ${SECRET_KEY_HOME}`);
      }
    });
  }
  if (file === "scripts/check-secrets.mjs") continue;
  text.split(/\r?\n/).forEach((line, i) => {
    // A deliberate fixture is marked on its own line, so each exception is reviewed.
    if (line.includes("check-secrets: allow")) return;
    for (const { name, re } of patterns) {
      if (re.test(line)) problems.push(`${file}:${i + 1} looks like a ${name}`);
    }
  });
  if (/(^|\/)\.env(\.|$)/.test(file) && !file.endsWith(".env.example"))
    problems.push(`${file} is an environment file and would be committed`);
}

for (const file of [".env", ".env.local", ".env.development.local", ".env.production.local"]) {
  try {
    execFileSync("git", ["check-ignore", "-q", file]);
  } catch {
    problems.push(`${file} is not ignored by git`);
  }
}

report("check:secrets", problems);
