import "server-only";
import { revalidatePath } from "next/cache";
import type { ApiClient } from "@makola/auth/server";
import type { DivisionCode, WorkspaceInstance, WorkspaceKey } from "@makola/config";
import { getMyPermissions, getMyWorkspaces, requireWorkspace } from "@/lib/auth/staff";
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

/** Of the divisions a page was opened with, those where the person holds the permission: what a page of both lists (ADR-093). */
export async function divisionsWith(
  instances: readonly WorkspaceInstance[],
  permission: string,
): Promise<DivisionCode[]> {
  const mine = await getMyPermissions();
  return (Object.keys(DIVISION_WORDS) as DivisionCode[]).filter(
    (code) => mine[code]?.includes(permission) && instances.some((i) => i.division_code === code),
  );
}

/** The same divisions with their ids, for pages that read each one's rows. */
export async function divisionScopes(
  instances: readonly WorkspaceInstance[],
  permission: string,
): Promise<{ readonly code: DivisionCode; readonly id: string }[]> {
  const codes = await divisionsWith(instances, permission);
  return codes.flatMap((code) => {
    const id = instances.find((i) => i.division_code === code && i.division_id)?.division_id;
    return id ? [{ code, id }] : [];
  });
}

/** The divisions whose page of one kind the person may open: the choices of its Kitchen or Store dropdown. Any one permission opens it. */
export async function divisionsForPage(...permissions: string[]): Promise<DivisionCode[]> {
  const [mine, workspaces] = await Promise.all([getMyPermissions(), getMyWorkspaces()]);
  return (Object.keys(DIVISION_WORDS) as DivisionCode[]).filter(
    (code) =>
      permissions.some((p) => mine[code]?.includes(p)) &&
      workspaces.some((w) => w.key === `admin.${code}` && w.status === "available"),
  );
}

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
  for (const path of [
    "/kitchen",
    "/store",
    "/landing",
    "/admin/kitchen",
    "/admin/store",
    "/admin/products",
    "/admin/categories",
    "/admin/brands",
    "/admin/promotions",
    "/admin/stock",
    "/admin/suppliers",
    "/admin/purchase-orders",
    "/admin/transfers",
  ]) {
    revalidatePath(path, "layout");
  }
}
