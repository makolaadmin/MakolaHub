import { APP_IDS, isAppId, type AppId } from "./apps";
import { EnvError, type AppEnv } from "./env";

/**
 * The hosted environments (DOMAIN §5.1 and §7, roadmap M1.9). Supabase project refs
 * are identifiers, not secrets. They stay `null` until the owner creates the
 * projects; the guards below then pin each environment to its own project.
 */
export interface Deployment {
  readonly appEnv: AppEnv;
  readonly rootDomain: string;
  readonly supabaseProjectRef: string | null;
}

// Written by scripts/set-project-refs.mjs, together with the remotes block of
// supabase/config.jsonc (a test keeps the two in step). null until the projects exist.
const STAGING_PROJECT_REF: string | null = null;
const PRODUCTION_PROJECT_REF: string | null = null;

export const DEPLOYMENTS: { readonly staging: Deployment; readonly production: Deployment } = {
  staging: {
    appEnv: "preview",
    rootDomain: "staging.makolamarketplace.com",
    supabaseProjectRef: STAGING_PROJECT_REF,
  },
  production: {
    appEnv: "production",
    rootDomain: "makolamarketplace.com",
    supabaseProjectRef: PRODUCTION_PROJECT_REF,
  },
};

const PROJECT_REF = /^[a-z]{20}$/;

/** The apps a shop server serves. */
const SITE_APPS: readonly AppId[] = ["admin", "pos"];

export function parseDeployment(value: string | undefined): DeploymentKind {
  const raw = value?.trim() ?? "";
  if (raw === "" || raw === "cloud") return "cloud";
  if (raw === "site") return "site";
  throw new EnvError(["MAKOLA_DEPLOYMENT: must be cloud or site"]);
}

/**
 * Where this server runs (ADR-133): the online system ("cloud"), or a location's own
 * shop server ("site"), which serves only the staff apps against its own database.
 */
export type DeploymentKind = "cloud" | "site";

export interface SupabaseTargetInput {
  readonly deployment?: DeploymentKind;
  readonly appEnv: AppEnv;
  readonly rootDomain: string;
  readonly supabaseUrl: string | undefined;
  readonly projectRef: string | undefined;
}

/**
 * Keeps each environment on its own Supabase project (DOMAIN §4, "Guards"):
 * production must name its project and use it; nothing else may touch the
 * production project; staging must use the staging project once it is known.
 * Returns the problems found (empty when the target is acceptable).
 */
export function checkSupabaseTarget(input: SupabaseTargetInput, deployments = DEPLOYMENTS): string[] {
  const problems: string[] = [];
  const urlRef = refFromUrl(input.supabaseUrl);
  const ref = input.projectRef?.trim() || undefined;
  const prodRef = deployments.production.supabaseProjectRef;
  const stagingRef = deployments.staging.supabaseProjectRef;

  if (ref !== undefined && !PROJECT_REF.test(ref))
    problems.push("SUPABASE_PROJECT_REF: must be a 20-letter project ref");

  // A shop server uses its own database and never a hosted project: its staff apps
  // writing to the online database would bypass the sync (ADR-133).
  if (input.deployment === "site") {
    if (urlRef || ref) problems.push("NEXT_PUBLIC_SUPABASE_URL: a site uses its own Supabase, never a hosted project");
    return problems;
  }

  if (input.appEnv === "production") {
    if (input.rootDomain !== deployments.production.rootDomain) {
      problems.push(`NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN: production must use ${deployments.production.rootDomain}`);
    }
    if (!ref) problems.push("SUPABASE_PROJECT_REF: required in production");
    if (ref && urlRef !== ref) {
      problems.push("NEXT_PUBLIC_SUPABASE_URL: must be https://<SUPABASE_PROJECT_REF>.supabase.co in production");
    }
    if (ref && prodRef && ref !== prodRef) problems.push("SUPABASE_PROJECT_REF: is not the production project");
    return problems;
  }

  if (prodRef && (ref === prodRef || urlRef === prodRef)) {
    problems.push(`a ${input.appEnv} environment must never use the production Supabase project`);
  }
  if (input.rootDomain === deployments.staging.rootDomain && stagingRef && urlRef !== stagingRef) {
    problems.push("NEXT_PUBLIC_SUPABASE_URL: staging must use the staging Supabase project");
  }
  return problems;
}

function refFromUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const { protocol, hostname } = new URL(url);
    const match = /^([a-z]{20})\.supabase\.co$/.exec(hostname);
    return protocol === "https:" && match ? match[1] : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Which apps a deployment serves (roadmap M1.9: until the Kitchen launch,
 * production serves only the landing page; every other host shows a holding
 * page). `MAKOLA_LIVE_APPS` is a comma-separated list of app ids, or `all`.
 * Unset: every app outside production, only `landing` in production.
 * On a shop server (ADR-133) only the staff apps exist: unset means `admin,pos`, and a
 * customer app is refused (customers always order online).
 */
export function parseLiveApps(
  value: string | undefined,
  appEnv: AppEnv,
  deployment: DeploymentKind = "cloud",
): readonly AppId[] {
  const raw = value?.trim() ?? "";
  if (deployment === "site") {
    const items = raw === "" ? SITE_APPS : raw.split(",").map((item) => item.trim());
    const refused = items.filter((item) => !(SITE_APPS as readonly string[]).includes(item));
    if (refused.length > 0)
      throw new EnvError([`MAKOLA_LIVE_APPS: a site serves only admin and pos, not ${refused.join(", ")}`]);
    return APP_IDS.filter((app) => items.includes(app));
  }
  if (raw === "") return appEnv === "production" ? ["landing"] : APP_IDS;
  if (raw === "all") return APP_IDS;
  const items = raw.split(",").map((item) => item.trim());
  const unknown = items.filter((item) => !isAppId(item));
  if (unknown.length > 0) throw new EnvError([`MAKOLA_LIVE_APPS: unknown app ${unknown.join(", ")}`]);
  const apps = APP_IDS.filter((app) => items.includes(app));
  if (!apps.includes("landing")) throw new EnvError(["MAKOLA_LIVE_APPS: must include landing"]);
  return apps;
}
