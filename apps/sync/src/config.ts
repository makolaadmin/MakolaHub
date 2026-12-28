/**
 * The agent's settings, from its environment (infra/site/site.env on the server).
 * The site never holds a cloud secret: it reaches the cloud with the publishable
 * key and its own device token (ADR-027, ADR-133, OFFLINE_FIRST §13).
 */
export interface AgentConfig {
  /** The cloud project's URL, e.g. https://<ref>.supabase.co. */
  readonly cloudUrl: string;
  /** The cloud's publishable key (public by design). */
  readonly cloudKey: string;
  /** Where the device token is kept (readable by the agent's user only). */
  readonly tokenFile: string;
  /** The site database, as its owner (needed to apply rows with triggers off). */
  readonly siteDatabaseUrl: string;
  /** How long to wait between rounds when there is nothing to do. */
  readonly idleMs: number;
  /** Where the product pictures are kept for the shop's screens; unset, none are copied. */
  readonly picturesDir: string | null;
  /** This server's own gateway and publishable key, for sending private files; unset, none are sent. */
  readonly siteUrl: string | null;
  readonly siteKey: string | null;
  readonly version: string;
}

export class ConfigError extends Error {}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new ConfigError(`${name} is required`);
  return value;
}

export function readConfig(env: NodeJS.ProcessEnv, version: string): AgentConfig {
  const cloudUrl = required(env, "MAKOLA_CLOUD_URL").replace(/\/+$/, "");
  let url: URL;
  try {
    url = new URL(cloudUrl);
  } catch {
    throw new ConfigError("MAKOLA_CLOUD_URL is not a URL");
  }
  // Plain http is for a developer's machine only; a site talks to the cloud over TLS.
  if (url.protocol !== "https:" && env.MAKOLA_ALLOW_HTTP !== "1") {
    throw new ConfigError("MAKOLA_CLOUD_URL must use https");
  }
  const idle = Number(env.MAKOLA_SYNC_IDLE_MS ?? "5000");
  if (!Number.isInteger(idle) || idle < 500 || idle > 60_000) {
    throw new ConfigError("MAKOLA_SYNC_IDLE_MS must be a whole number of milliseconds between 500 and 60000");
  }
  return {
    cloudUrl,
    cloudKey: required(env, "MAKOLA_CLOUD_PUBLISHABLE_KEY"),
    tokenFile: required(env, "MAKOLA_SITE_TOKEN_FILE"),
    siteDatabaseUrl: required(env, "MAKOLA_SITE_DATABASE_URL"),
    idleMs: idle,
    picturesDir: env.MAKOLA_PICTURES_DIR?.trim() || null,
    siteUrl: env.MAKOLA_SITE_URL?.trim().replace(/\/+$/, "") || null,
    siteKey: env.MAKOLA_SITE_PUBLISHABLE_KEY?.trim() || null,
    version,
  };
}
