/**
 * The new platform must run on its own (PROJECT_MASTER §2, CLAUDE.md): no code,
 * config or dependency may point at the reference projects or outside the repo.
 * The documentation may name the reference folders; nothing else may.
 */
import { readFileSync } from "node:fs";
import { report, repoTextFiles } from "./repo-files.mjs";

const problems = [];
const REFERENCE = /makolalandingpage|\.\.[\\/]+makola(?![A-Za-z])|[\\/]makola[\\/](?:src|app|public|components|lib)\b/i;
const DOCS = /^(docs\/|README\.md$|CLAUDE\.md$)/;
const SELF = "scripts/check-independence.mjs";

const files = repoTextFiles();
for (const { file, text } of files) {
  if (DOCS.test(file) || file === SELF) continue;
  text.split(/\r?\n/).forEach((line, i) => {
    if (REFERENCE.test(line)) problems.push(`${file}:${i + 1} refers to a reference project`);
  });
  // Imports may not climb out of the repository.
  for (const match of text.matchAll(/(?:from\s+|import\s*\(\s*|require\s*\(\s*)["']((?:\.\.\/){3,}[^"']*)["']/g)) {
    const depth = file.split("/").length - 1;
    const ups = match[1].split("../").length - 1;
    if (ups > depth) problems.push(`${file}: import "${match[1]}" leaves the repository`);
  }
}

// Dependencies come from the registry or this workspace only.
// Every package.json in the repository, so a new package is covered automatically.
const manifests = files.map(({ file }) => file).filter((file) => /(^|\/)package\.json$/.test(file));
if (!manifests.includes("package.json")) problems.push("the root package.json was not found");
for (const manifest of manifests) {
  const pkg = JSON.parse(readFileSync(manifest, "utf8"));
  for (const field of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
    for (const [name, spec] of Object.entries(pkg[field] ?? {})) {
      if (/^(file|link|portal):|^\.\.?\//.test(spec)) problems.push(`${manifest}: ${name} uses a local path (${spec})`);
      if (spec.startsWith("workspace:") && !name.startsWith("@makola/"))
        problems.push(`${manifest}: ${name} is not a Makola workspace package`);
    }
  }
}

// Workspace packages live inside the repository.
const workspace = readFileSync("pnpm-workspace.yaml", "utf8");
if (/\.\.\//.test(workspace)) problems.push("pnpm-workspace.yaml lists a folder outside the repository");

report("check:independence", problems);
