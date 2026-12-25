/**
 * The cloud's sync API (api.sync_*), called over HTTPS through PostgREST with the
 * publishable key and the site's device token. Connections always start here
 * (outbound only, OFFLINE_FIRST §3.1).
 */

export interface SyncEvent {
  readonly event_id: string;
  readonly seq: number;
  readonly aggregate_type: string;
  readonly event_type: string;
  readonly payload: Record<string, unknown>;
  readonly payload_hash: string;
}

/**
 * Outbox events exactly as the site's database wrote them (a JSON array). They pass
 * through as text: parsing them in JavaScript would rewrite numbers (2.000 → 2) and
 * the cloud would then find each payload no longer matches its hash.
 */
export interface UploadBatch {
  readonly json: string;
  readonly count: number;
}

export type IngestResult = "applied" | "duplicate" | "deferred" | "rejected";

export interface EventResult {
  readonly event_id: string;
  readonly result: IngestResult;
  readonly error?: string;
}

export interface ChangeEntry {
  readonly pos: number;
  readonly entity: string;
  readonly op: "upsert" | "delete";
  readonly payload: Record<string, unknown>;
}

export interface Hello {
  readonly site_id: string;
  readonly location_id: string;
  readonly code: string;
  readonly status: string;
  readonly head_pos: number;
  readonly staff_auth_hash: string;
  readonly server_time: string;
}

export interface Pull {
  readonly entries: ChangeEntry[];
  readonly head_pos: number;
  readonly more: boolean;
  readonly staff_auth_hash: string;
}

export interface StaffAuth {
  readonly hash: string;
  readonly users: unknown[];
  readonly identities: unknown[];
  readonly factors: unknown[];
  readonly profiles: unknown[];
}

export interface Cloud {
  hello(version: string): Promise<Hello>;
  ingest(batch: UploadBatch): Promise<EventResult[]>;
  pull(afterPos: number, limit: number): Promise<Pull>;
  staffAuth(): Promise<StaffAuth>;
}

/** A refusal the agent must not retry blindly (the site was revoked or suspended). */
export class CloudRefused extends Error {
  readonly code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

type Fetch = typeof fetch;

export function httpCloud(url: string, key: string, token: () => string, fetcher: Fetch = fetch): Cloud {
  /** body is sent as given when it is already JSON text. */
  async function rpc<T>(fn: string, body: unknown): Promise<T> {
    const response = await fetcher(`${url}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: {
        apikey: key,
        "content-type": "application/json",
        "content-profile": "api",
        "x-makola-device-token": token(),
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const text = await response.text();
    if (!response.ok) {
      let message = text.slice(0, 300);
      try {
        message = (JSON.parse(text) as { message?: string }).message ?? message;
      } catch {
        // not JSON: keep the text
      }
      const code = /^(MAKOLA_[A-Z_]+)/.exec(message)?.[1] ?? `HTTP_${response.status}`;
      if (code === "MAKOLA_DEVICE_UNAUTHORIZED" || code === "MAKOLA_DEVICE_REVOKED" || code === "MAKOLA_FORBIDDEN") {
        throw new CloudRefused(message, code);
      }
      throw new Error(`${fn}: ${message}`);
    }
    return JSON.parse(text) as T;
  }

  return {
    hello: (version) => rpc<Hello>("sync_hello", { p: { software_version: version } }),
    ingest: async (batch) =>
      (await rpc<{ results: EventResult[] }>("sync_ingest", `{"p":{"events":${batch.json}}}`)).results,
    pull: (afterPos, limit) => rpc<Pull>("sync_pull", { p: { after_pos: afterPos, limit } }),
    staffAuth: () => rpc<StaffAuth>("sync_staff_auth", { p: {} }),
  };
}

/** Pairs the server once with the code from the online Admin; returns the token. */
export async function pairSite(url: string, key: string, code: string, fetcher: Fetch = fetch): Promise<string> {
  const response = await fetcher(`${url}/rest/v1/rpc/device_pair`, {
    method: "POST",
    headers: { apikey: key, "content-type": "application/json", "content-profile": "api" },
    body: JSON.stringify({
      p_code: code,
      p_platform_info: { user_agent: "makola-sync" },
      p_expected_kind: "site_server",
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const result = (await response.json()) as { ok?: boolean; token?: string; error?: string };
  if (!response.ok || !result.ok || !result.token) {
    throw new Error(`pairing failed: ${result.error ?? response.status}`);
  }
  return result.token;
}
