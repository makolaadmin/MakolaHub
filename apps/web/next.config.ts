import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";
import { EnvError, parseDeployment, readServerEnv } from "@makola/config";
import { supabaseServerEnvProblems } from "@makola/database";
import { readStripeConfig, type StripeEnv } from "./src/lib/payments/config";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

export default function config(phase: string): NextConfig {
  // Environment files live at the repository root (DOMAIN §3), shared by every
  // workspace. Next.js has already loaded apps/web (which holds no env files) and
  // caches that result, so force a reload from the root. Values set in the real
  // process environment still win. Restart `pnpm dev` after editing a root env file.
  loadEnvConfig(repoRoot, phase === PHASE_DEVELOPMENT_SERVER, undefined, true);

  // The shop server's own build (ADR-157): one folder with everything it needs to run.
  const isSite = parseDeployment(process.env.MAKOLA_DEPLOYMENT) === "site";

  // A build for a misconfigured environment fails here, before any deployment
  // exists (DOMAIN §4 "Guards"; the server checks again at startup).
  if (phase === PHASE_PRODUCTION_BUILD) {
    try {
      readServerEnv();
    } catch (error) {
      if (error instanceof EnvError) throw new Error(`${error.message}\nSee docs/DOMAIN_AND_ENVIRONMENT_SETUP.md §4.`);
      throw error;
    }
    // A hosted build needs the Supabase URL and both keys: without the secret key every
    // sign-in fails, and nothing else would say so until a customer tried.
    if (process.env.MAKOLA_APP_ENV !== "development") {
      // A shop server's image holds no secret key: instrumentation-node.ts asks for it at startup.
      const problems = supabaseServerEnvProblems(process.env, { secret: !isSite });
      if (problems.length > 0) {
        throw new Error(
          `Invalid Supabase configuration:\n${problems.map((p) => `  - ${p}`).join("\n")}\nSee docs/DOMAIN_AND_ENVIRONMENT_SETUP.md §4.`,
        );
      }
    }
    // Card payment (ADR-074): keys that are set must be valid and in the allowed mode
    // (live only with MAKOLA_PAYMENTS_LIVE=true, which refuses test keys).
    const stripe = readStripeConfig(process.env as StripeEnv);
    if (!stripe.configured && (process.env.STRIPE_SECRET_KEY || process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY)) {
      throw new Error(`Stripe: ${stripe.problem}.\nSee docs/DOMAIN_AND_ENVIRONMENT_SETUP.md §4.`);
    }
  }

  const isProduction = process.env.MAKOLA_APP_ENV === "production";
  // The configured root domain without its port (localtest.me in development).
  const rootHost = (process.env.NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN ?? "").replace(/:\d+$/, "");

  return {
    reactStrictMode: true,
    // A second dev server (the shop server's site mode on :3100, scripts/site-dev.mjs web)
    // builds into its own folder, so it never disturbs the main one.
    distDir: process.env.MAKOLA_DIST_DIR || ".next",
    ...(isSite && phase === PHASE_PRODUCTION_BUILD
      ? { output: "standalone" as const, outputFileTracingRoot: repoRoot }
      : {}),
    // Development hosts (DOMAIN §3): the dev server accepts its own subdomains.
    allowedDevOrigins: rootHost ? [rootHost, `*.${rootHost}`] : [],
    poweredByHeader: false,
    // The deployed commit, for /api/health (the Deploy workflow sets MAKOLA_BUILD_SHA and
    // its smoke test expects to see it; Vercel's own variable covers Git deployments).
    env: { MAKOLA_BUILD_SHA: process.env.MAKOLA_BUILD_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "" },
    // The idle dev badge covers the admin avatar and the Kitchen's phone tab bar;
    // errors still show (development only).
    devIndicators: false,
    // Agent guidance lives in the root CLAUDE.md (which already points at the
    // installed Next.js docs); do not let `next dev` write AGENTS.md files.
    agentRules: false,
    transpilePackages: ["@makola/auth", "@makola/config", "@makola/database", "@makola/domain", "@makola/ui"],
    images: {
      qualities: [75],
      formats: ["image/avif", "image/webp"],
      localPatterns: [{ pathname: "/media/**", search: "" }],
    },
    experimental: {
      agentUpgrade: false,
      globalNotFound: true,
      // forbidden() renders the 403 page when a staff member opens a workspace they
      // are not authorized for (ADR-047).
      authInterrupts: true,
      // Product photos (FR-M-07) arrive through a Server Action: up to 4 MB plus
      // multipart overhead, within the hosting limit of 4.5 MB (SECURITY §7). The
      // server re-encodes every photo (lib/admin/image.ts).
      serverActions: { bodySizeLimit: "4.5mb" },
    },
    async headers() {
      return [
        {
          source: "/:path*",
          headers: isProduction
            ? [...securityHeaders, { key: "Strict-Transport-Security", value: "max-age=63072000" }]
            : securityHeaders,
        },
        // Admin only: the invoice scanner uses the camera (ADR-112), on any page, because the
        // policy of the page first opened stays while people move around.
        ...(rootHost
          ? [
              {
                source: "/:path*",
                has: [{ type: "host" as const, value: `admin\\.${rootHost.replaceAll(".", "\\.")}` }],
                headers: [
                  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
                ],
              },
            ]
          : []),
        // The Pay page only: Apple Pay and Google Pay use the Payment Request API from
        // Stripe's frame (SECURITY §7). The later entry wins for the same header.
        {
          source: "/orders/:ref/pay",
          headers: [
            {
              key: "Permissions-Policy",
              value: 'camera=(), microphone=(), geolocation=(), payment=(self "https://js.stripe.com")',
            },
          ],
        },
        {
          source: "/media/:path*",
          headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
        },
      ];
    },
  };
}
