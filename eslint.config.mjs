import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/**
 * Lint rules for the whole workspace. Project rules beyond the Next.js presets:
 * - hostnames come only from @makola/config (CLAUDE.md: never hard-code hostnames);
 * - the secret key is read only in packages/database/src/admin.ts (ADR-002);
 * - package dependency direction (ADR-002), enforced with no-restricted-imports.
 */
const hostLiteral =
  "/makolamarketplace\\.com|localhost:\\d|\\.localhost\\b|localtest\\.me|127\\.0\\.0\\.1|vercel\\.app/";
const hostMessage = "Do not hard-code hostnames. Use getAppUrl() or the app registry in @makola/config.";

const hostSelectors = [
  { selector: `Literal[value=${hostLiteral}]`, message: hostMessage },
  { selector: `TemplateElement[value.raw=${hostLiteral}]`, message: hostMessage },
];
const secretKeySelector = {
  selector:
    "MemberExpression[object.object.name='process'][object.property.name='env'][property.name='SUPABASE_SECRET_KEY']",
  message: "SUPABASE_SECRET_KEY is read only in packages/database/src/admin.ts.",
};

/** ADR-002: which workspace packages each package may import. */
const packageBoundaries = {
  config: [],
  domain: [],
  database: ["domain", "config"],
  auth: ["database", "config"],
  ui: ["domain"],
  print: ["database", "domain", "config"],
};
const allPackages = Object.keys(packageBoundaries);

const boundaryBlocks = Object.entries(packageBoundaries).map(([name, allowed]) => {
  const forbidden = allPackages.filter((p) => p !== name && !allowed.includes(p));
  return {
    files: [`packages/${name}/**/*.{ts,tsx,mts,mjs}`],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [...forbidden.flatMap((p) => [`@makola/${p}`, `@makola/${p}/*`]), "@makola/web", "@makola/web/*"],
              message: allowed.length
                ? `@makola/${name} may import only ${allowed.map((p) => `@makola/${p}`).join(", ")} (ADR-002).`
                : `@makola/${name} may not import other workspace packages (ADR-002).`,
            },
            {
              group: ["../../*", "**/apps/*"],
              message: "Import other packages by their @makola/* name, never by relative path (ADR-002).",
            },
          ],
        },
      ],
    },
  };
});

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    settings: { next: { rootDir: "apps/web/" } },
  },
  {
    files: ["apps/**/*.{ts,tsx}", "packages/**/*.{ts,tsx}"],
    ignores: ["packages/config/**", "**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": ["error", ...hostSelectors, secretKeySelector],
    },
  },
  {
    files: ["packages/database/src/admin.ts"],
    rules: {
      "no-restricted-syntax": ["error", ...hostSelectors],
    },
  },
  ...boundaryBlocks,
  globalIgnores([
    ".next/**",
    "**/.next/**",
    // The shop server's site-mode dev build (scripts/site-dev.mjs web).
    "**/.next-site/**",
    "out/**",
    "build/**",
    "**/next-env.d.ts",
    "test-results/**",
    "playwright-report/**",
    "node_modules/**",
  ]),
]);
