"use server";

import { readDeployment } from "@makola/config";
import { getStaffContext } from "@/lib/auth/staff";

/** What the shop server's sync light shows (api.site_sync_status, ADR-133). */
export interface SiteSync {
  readonly state: "synced" | "catching_up" | "offline";
  readonly waiting: number;
  readonly failures: number;
  readonly last_success_at: string | null;
  /** 72 hours without contact: what needs two-step sign-in is off (ADR-157). */
  readonly restricted: boolean;
}

/**
 * The sync light's state, on a shop server only; null on the online system, for someone
 * not signed in, or when the database will not say. It never redirects.
 */
export async function readSiteSync(): Promise<SiteSync | null> {
  if (readDeployment() !== "site") return null;
  const context = await getStaffContext();
  if (!context) return null;
  const { data, error } = await context.client.rpc("site_sync_status");
  if (error || !data) return null;
  return data as unknown as SiteSync;
}
