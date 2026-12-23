import "server-only";
import { revalidatePath } from "next/cache";
import type { ApiClient } from "@makola/auth/server";
import type { DivisionCode, WorkspaceKey } from "@makola/config";
import { requireWorkspace } from "@/lib/auth/staff";
import { DIVISION_WORDS, isDivision } from "./division";

/**
 * Which division an Admin write is for (M5.1, ADR-083).
 *
 * A write to something that exists (an offering, an order, an outlet) names it by id, and
 * the database checks the caller's permission in that thing's own division: any division
 * workspace may ask (`ADMIN_DIVISION_KEYS`). A write that creates something says which
 * division it is for; the name comes from the page, so the caller's workspace for exactly
 * that division is checked here and the permission again in the database.
 */
export const ADMIN_DIVISION_KEYS: readonly WorkspaceKey[] = ["admin.kitchen", "admin.store"];

export interface AdminDivision {
  readonly client: ApiClient;
  readonly code: DivisionCode;
  readonly divisionId: string;
}

/** The division named by the page, when the caller works there; an error sentence otherwise. */
export async function adminDivision(code: unknown): Promise<AdminDivision | { readonly error: string }> {
  if (!isDivision(code)) return { error: "Reload the page and try again." };
  const { context, instances } = await requireWorkspace(`admin.${code}`);
  const divisionId = instances.find((i) => i.division_id)?.division_id;
  if (!divisionId) return { error: `The ${DIVISION_WORDS[code].name} is not assigned to you.` };
  return { client: context.client, code, divisionId };
}

/** Both storefronts, the landing page and Admin read the catalogue, stock and promotions. */
export function refreshDivisions(): void {
  for (const path of ["/kitchen", "/store", "/landing", "/admin/kitchen", "/admin/store"]) {
    revalidatePath(path, "layout");
  }
}
