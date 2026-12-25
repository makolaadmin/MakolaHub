/**
 * The site's own database, reached directly as its owner: applying the cloud's
 * rows needs session_replication_role = replica, which only the owner may set
 * (OFFLINE_FIRST §8.4, ADR-133). Every step is one transaction.
 */
import pg from "pg";
import type { ChangeEntry, EventResult, StaffAuth, UploadBatch } from "./cloud.ts";

export interface SiteStatus {
  readonly siteId: string | null;
  readonly cursor: number;
  readonly staffHash: string | null;
}

export interface Site {
  status(): Promise<SiteStatus>;
  pendingUpload(limit: number): Promise<UploadBatch>;
  recordUpload(results: readonly EventResult[]): Promise<void>;
  applyEntries(entries: readonly ChangeEntry[]): Promise<void>;
  applyStaffAuth(auth: StaffAuth): Promise<void>;
  prepareFresh(): Promise<void>;
  becomeSite(siteId: string): Promise<void>;
  /** The agent's own notes for the site's sync light (sync.agent_state). */
  note(values: Readonly<Record<string, string>>): Promise<void>;
  close(): Promise<void>;
}

export function pgSite(connectionString: string): Site {
  const pool = new pg.Pool({ connectionString, max: 2, application_name: "makola-sync" });

  async function inTransaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query("begin");
      const result = await work(client);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  return {
    async status() {
      const { rows } = await pool.query<{ site_id: string | null; cursor: string | null; staff_hash: string | null }>(
        `select (select site_id from private.deployment) as site_id,
                (select last_seq from sync.cursor where source = 'cloud') as cursor,
                (select value from sync.agent_state where key = 'staff_auth_hash') as staff_hash`,
      );
      const row = rows[0];
      return { siteId: row?.site_id ?? null, cursor: Number(row?.cursor ?? 0), staffHash: row?.staff_hash ?? null };
    },

    async pendingUpload(limit) {
      // As text, untouched (see UploadBatch).
      const { rows } = await pool.query<{ json: string; count: number }>(
        "select e::text as json, jsonb_array_length(e) as count from sync.pending_upload($1) e",
        [limit],
      );
      return { json: rows[0]?.json ?? "[]", count: rows[0]?.count ?? 0 };
    },

    async recordUpload(results) {
      await pool.query("select sync.record_upload($1)", [JSON.stringify(results)]);
    },

    async applyEntries(entries) {
      const payload = JSON.stringify(entries);
      await inTransaction(async (client) => {
        await client.query("set local session_replication_role = replica");
        await client.query("select sync.apply_entries($1)", [payload]);
        // Back on: what the site does with what arrived is captured for upload as usual.
        await client.query("set local session_replication_role = origin");
        await client.query("select sync.after_apply($1)", [payload]);
      });
    },

    async applyStaffAuth(auth) {
      await inTransaction(async (client) => {
        await client.query("set local session_replication_role = replica");
        await client.query("select sync.apply_staff_auth($1)", [JSON.stringify(auth)]);
        await client.query(
          `insert into sync.agent_state (key, value) values ('staff_auth_hash', $1)
           on conflict (key) do update set value = excluded.value, updated_at = now()`,
          [auth.hash],
        );
      });
    },

    async prepareFresh() {
      await inTransaction((client) => client.query("select sync.prepare_fresh_site()"));
    },

    async becomeSite(siteId) {
      await inTransaction((client) => client.query("select sync.become_site($1)", [siteId]));
    },

    async note(values) {
      for (const [key, value] of Object.entries(values)) {
        await pool.query(
          `insert into sync.agent_state (key, value) values ($1, $2)
           on conflict (key) do update set value = excluded.value, updated_at = now()`,
          [key, value.slice(0, 500)],
        );
      }
    },

    close: () => pool.end(),
  };
}
