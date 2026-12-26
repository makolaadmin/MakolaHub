import { z } from "zod";
import type { AppId } from "./apps";
import { checkSupabaseTarget, parseDeployment, parseLiveApps, type DeploymentKind } from "./deployments";

// The enforced CSP has no unsafe-eval (ADR-077). Zod otherwise probes for eval with
// `new Function`, which the browser reports as a violation on every page load.
z.config({ jitless: true });

/**
 * Environment schema (DOMAIN_AND_ENVIRONMENT_SETUP §4). Public values are read with
 * literal `process.env.NEXT_PUBLIC_*` references so Next.js can inline them.
 * Nothing secret ever has the NEXT_PUBLIC_ prefix.
 */

export const APP_ENVS = ["development", "preview", "production"] as const;
export type AppEnv = (typeof APP_ENVS)[number];

const hostWithOptionalPort = /^[a-z0-9.-]+(:\d{1,5})?$/;

const publicSchema = z
  .object({
    NEXT_PUBLIC_MAKOLA_APP_ENV: z.enum(APP_ENVS),
    NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN: z
      .string()
      .min(1)
      .transform((v) => v.trim().toLowerCase().replace(/\.$/, ""))
      .refine((v) => hostWithOptionalPort.test(v), "must be a host name, optionally with a port (e.g. localhost:3000)"),
    NEXT_PUBLIC_MAKOLA_URL_SCHEME: z.enum(["http", "https"]).optional(),
  })
  .superRefine((env, ctx) => {
    const isLocal = /^(localhost|127\.0\.0\.1|localtest\.me)(:\d+)?$/.test(env.NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN);
    if (env.NEXT_PUBLIC_MAKOLA_APP_ENV === "production" && isLocal) {
      ctx.addIssue({
        code: "custom",
        path: ["NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN"],
        message: "a production build cannot use a local root domain",
      });
    }
    if (env.NEXT_PUBLIC_MAKOLA_APP_ENV === "production" && env.NEXT_PUBLIC_MAKOLA_URL_SCHEME === "http") {
      ctx.addIssue({ code: "custom", path: ["NEXT_PUBLIC_MAKOLA_URL_SCHEME"], message: "production must use https" });
    }
  });

export type PublicEnvInput = Partial<Record<keyof z.input<typeof publicSchema>, string | undefined>>;

export interface PublicEnv {
  readonly appEnv: AppEnv;
  /** Root host, including the port in development (e.g. `localhost:3000`). */
  readonly rootDomain: string;
  readonly scheme: "http" | "https";
}

export class EnvError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Invalid Makola environment configuration:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "EnvError";
  }
}

function formatIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`);
}

export function parsePublicEnv(input: PublicEnvInput): PublicEnv {
  const result = publicSchema.safeParse(input);
  if (!result.success) throw new EnvError(formatIssues(result.error));
  const env = result.data;
  return {
    appEnv: env.NEXT_PUBLIC_MAKOLA_APP_ENV,
    rootDomain: env.NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN,
    scheme: env.NEXT_PUBLIC_MAKOLA_URL_SCHEME ?? (env.NEXT_PUBLIC_MAKOLA_APP_ENV === "development" ? "http" : "https"),
  };
}

let cached: PublicEnv | undefined;

/** Reads and validates the public environment (cached after the first call). */
export function readPublicEnv(): PublicEnv {
  cached ??= parsePublicEnv({
    NEXT_PUBLIC_MAKOLA_APP_ENV: process.env.NEXT_PUBLIC_MAKOLA_APP_ENV,
    NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN: process.env.NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN,
    NEXT_PUBLIC_MAKOLA_URL_SCHEME: process.env.NEXT_PUBLIC_MAKOLA_URL_SCHEME,
  });
  return cached;
}

const serverSchema = z.object({
  MAKOLA_APP_ENV: z.enum(APP_ENVS),
  MAKOLA_TRUST_FORWARDED_HOST: z.enum(["true", "false"]).default("false"),
  // Customer "Continue with Google" (ADR-055). true only once Supabase Auth has the Google credentials.
  MAKOLA_GOOGLE_SIGN_IN: z.enum(["true", "false"]).default("false"),
  // Finance's own code (ADR-121): empty or 0 is no lock. Anything but a whole number stops the
  // server at startup, so a typo never turns the lock off without a word (MAK-047).
  MAKOLA_FINANCE_CODE_MINUTES: z
    .string()
    .regex(/^\s*\d{0,6}\s*$/, "must be a whole number of minutes (empty or 0 for no lock)")
    .optional(),
});

export interface ServerEnv extends PublicEnv {
  readonly trustForwardedHost: boolean;
  /** The online system, or a location's shop server (`MAKOLA_DEPLOYMENT`, ADR-133). */
  readonly deployment: DeploymentKind;
  /** Apps this deployment serves; the others answer with a holding page (M1.9). */
  readonly liveApps: readonly AppId[];
}

let cachedLiveApps: readonly AppId[] | undefined;

/** Whether this server is the online system or a shop server (validated at startup). Server only. */
export function readDeployment(): DeploymentKind {
  return parseDeployment(process.env.MAKOLA_DEPLOYMENT);
}

/** The live apps for this server (`MAKOLA_LIVE_APPS`, validated at startup). Cached. */
export function readLiveApps(): readonly AppId[] {
  cachedLiveApps ??= parseLiveApps(process.env.MAKOLA_LIVE_APPS, readPublicEnv().appEnv, readDeployment());
  return cachedLiveApps;
}

/** Whether this deployment serves the app, rather than its holding page. Server only. */
export function isAppLive(app: AppId): boolean {
  return readLiveApps().includes(app);
}

/**
 * Validates server and public variables together. Called at startup from
 * `instrumentation.ts`, so a misconfigured server refuses to start.
 * Also pins the environment to its Supabase project (`checkSupabaseTarget`) and
 * validates `MAKOLA_LIVE_APPS`. The Supabase keys themselves are checked by
 * `@makola/database`; Stripe variables join in Phase 3.
 */
export function readServerEnv(source: NodeJS.ProcessEnv = process.env): ServerEnv {
  const problems: string[] = [];
  let publicEnv: PublicEnv | undefined;
  try {
    publicEnv = parsePublicEnv({
      NEXT_PUBLIC_MAKOLA_APP_ENV: source.NEXT_PUBLIC_MAKOLA_APP_ENV,
      NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN: source.NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN,
      NEXT_PUBLIC_MAKOLA_URL_SCHEME: source.NEXT_PUBLIC_MAKOLA_URL_SCHEME,
    });
  } catch (error) {
    if (error instanceof EnvError) problems.push(...error.problems);
    else throw error;
  }
  const server = serverSchema.safeParse(source);
  if (!server.success) problems.push(...formatIssues(server.error));
  if (publicEnv && server.success && publicEnv.appEnv !== server.data.MAKOLA_APP_ENV) {
    problems.push("MAKOLA_APP_ENV and NEXT_PUBLIC_MAKOLA_APP_ENV must have the same value");
  }
  for (const name of Object.keys(source)) {
    if (name.startsWith("NEXT_PUBLIC_") && /SECRET|SERVICE|PRIVATE/.test(name)) {
      problems.push(`${name}: secret-looking names must never use the NEXT_PUBLIC_ prefix`);
    }
  }
  let liveApps: readonly AppId[] = [];
  let deployment: DeploymentKind = "cloud";
  try {
    deployment = parseDeployment(source.MAKOLA_DEPLOYMENT);
  } catch (error) {
    if (error instanceof EnvError) problems.push(...error.problems);
    else throw error;
  }
  if (publicEnv) {
    problems.push(
      ...checkSupabaseTarget({
        deployment,
        appEnv: publicEnv.appEnv,
        rootDomain: publicEnv.rootDomain,
        supabaseUrl: source.NEXT_PUBLIC_SUPABASE_URL,
        projectRef: source.SUPABASE_PROJECT_REF,
      }),
    );
    try {
      liveApps = parseLiveApps(source.MAKOLA_LIVE_APPS, publicEnv.appEnv, deployment);
    } catch (error) {
      if (error instanceof EnvError) problems.push(...error.problems);
      else throw error;
    }
  }
  if (problems.length > 0 || !publicEnv || !server.success) throw new EnvError(problems);
  return {
    ...publicEnv,
    trustForwardedHost: server.data.MAKOLA_TRUST_FORWARDED_HOST === "true",
    deployment,
    liveApps,
  };
}
