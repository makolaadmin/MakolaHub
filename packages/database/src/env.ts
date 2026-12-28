import { z } from "zod";

/**
 * Supabase connection settings (DOMAIN_AND_ENVIRONMENT_SETUP §4).
 * The URL and publishable key are public. The secret key is read only by
 * `admin.ts`, on the server, and is never prefixed with NEXT_PUBLIC_.
 */

const url = z.url({ protocol: /^https?$/, error: "must be an http(s) URL" }).transform((v) => v.replace(/\/+$/, ""));

const publishableKey = z
  .string()
  .trim()
  .refine((v) => !v.startsWith("sb_secret_"), "a secret key was given where the publishable key belongs")
  .refine((v) => v.startsWith("sb_publishable_"), "must be a publishable key (sb_publishable_…)");

const secretKey = z
  .string()
  .trim()
  .refine((v) => v.startsWith("sb_secret_"), "must be a secret key (sb_secret_…)");

export interface SupabasePublicEnv {
  readonly url: string;
  readonly publishableKey: string;
}

export class SupabaseEnvError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Invalid Supabase configuration:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "SupabaseEnvError";
  }
}

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: url,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
});

function problems(error: z.ZodError): string[] {
  return error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`);
}

export function parseSupabasePublicEnv(input: Record<string, string | undefined>): SupabasePublicEnv {
  const result = publicSchema.safeParse(input);
  if (!result.success) throw new SupabaseEnvError(problems(result.error));
  return {
    url: result.data.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: result.data.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };
}

/** Reads the public Supabase settings. Literal references let Next.js inline them. */
export function readSupabasePublicEnv(): SupabasePublicEnv {
  return parseSupabasePublicEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
}

/**
 * Where this server reaches Supabase. A shop server's web app calls the gateway beside it
 * (`MAKOLA_SUPABASE_INTERNAL_URL`, ADR-157); browsers keep the public address, which passes
 * only realtime signals and pictures. Everywhere else the two are the same.
 */
export function supabaseServerUrl(publicUrl: string, internal: string | undefined): string {
  if (!internal?.trim()) return publicUrl;
  const result = url.safeParse(internal.trim());
  if (!result.success) {
    throw new SupabaseEnvError([`MAKOLA_SUPABASE_INTERNAL_URL: ${result.error.issues[0]?.message ?? "not a URL"}`]);
  }
  return result.data;
}

/** The Supabase settings for calls this server makes itself. */
export function readSupabaseServerEnv(): SupabasePublicEnv {
  const env = readSupabasePublicEnv();
  return { ...env, url: supabaseServerUrl(env.url, process.env.MAKOLA_SUPABASE_INTERNAL_URL) };
}

/** A link Supabase made for the address this server calls, as a browser can open it. */
export function toBrowserUrl(link: string, serverUrl: string, publicUrl: string): string {
  return serverUrl !== publicUrl && link.startsWith(`${serverUrl}/`) ? publicUrl + link.slice(serverUrl.length) : link;
}

/** `toBrowserUrl` with this server's own settings, for signed links to private files. */
export function browserUrl(link: string): string {
  return toBrowserUrl(link, readSupabaseServerEnv().url, readSupabasePublicEnv().url);
}

/** Validates a secret key. `name` labels the error; only admin.ts names the variable. */
export function parseSecretKey(value: string | undefined, name: string): string {
  const result = secretKey.safeParse(value ?? "");
  if (!result.success) {
    throw new SupabaseEnvError(result.error.issues.map((issue) => `${name}: ${issue.message}`));
  }
  return result.data;
}

/**
 * Build-time check of a hosted environment (staging, production): the URL and both
 * keys are present and of the right kind. It returns the problems and uses no value:
 * only admin.ts reads the secret key.
 */
export function supabaseServerEnvProblems(
  source: Record<string, string | undefined>,
  options: { readonly secret?: boolean } = {},
): string[] {
  const found: string[] = [];
  try {
    parseSupabasePublicEnv(source);
  } catch (error) {
    if (error instanceof SupabaseEnvError) found.push(...error.problems);
    else throw error;
  }
  // A shop server's image is built without its secret key, so no layer holds it; startup checks it.
  if (options.secret === false) return found;
  const name = "SUPABASE_SECRET_KEY"; // check-secrets: allow (validated here, never read)
  const secret = secretKey.safeParse(source[name] ?? "");
  if (!secret.success) found.push(...secret.error.issues.map((issue) => `${name}: ${issue.message}`));
  return found;
}
