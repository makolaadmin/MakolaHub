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

/** Validates a secret key. `name` labels the error; only admin.ts names the variable. */
export function parseSecretKey(value: string | undefined, name: string): string {
  const result = secretKey.safeParse(value ?? "");
  if (!result.success) {
    throw new SupabaseEnvError(result.error.issues.map((issue) => `${name}: ${issue.message}`));
  }
  return result.data;
}
