"use server";

import { adminDivision, refreshDivisions } from "./division-server";

/**
 * Category writes (ADR-068). The database checks the permissions (catalogue.edit;
 * catalogue.archive to archive) and every value.
 */

export interface CategoryActionResult {
  readonly ok: boolean;
  readonly error?: string;
}

function friendly(message: string): string {
  const [code, ...rest] = message.split(": ");
  const detail = rest.join(": ");
  switch (code) {
    case "MAKOLA_FORBIDDEN":
      return detail.includes("catalogue.archive")
        ? "Archiving needs a manager signed in with two-step verification."
        : "You don't have permission to do that.";
    case "MAKOLA_INVALID_INPUT":
      return detail ? detail.charAt(0).toUpperCase() + detail.slice(1) + "." : "Check the category.";
    case "MAKOLA_NOT_FOUND":
      return "This category no longer exists.";
    default:
      return "Something went wrong. Please try again.";
  }
}

async function run(
  division: string,
  fn: string,
  args: (divisionId: string) => Record<string, unknown>,
): Promise<CategoryActionResult> {
  const scope = await adminDivision(division);
  if ("error" in scope) return { ok: false, error: scope.error };
  const { error } = await scope.client.rpc(fn as never, args(scope.divisionId) as never);
  if (error) return { ok: false, error: friendly(error.message) };
  // The menu's sidebar, the landing page's tiles and Admin read the categories.
  refreshDivisions();
  return { ok: true };
}

export async function saveCategory(
  division: string,
  input: { id: string | null; name: string; icon: string | null; isVisible: boolean },
): Promise<CategoryActionResult> {
  return run(division, "save_category", (divisionId) => ({
    p: {
      ...(input.id ? { id: input.id } : { division_id: divisionId }),
      name: input.name.trim().slice(0, 60),
      icon: input.icon,
      is_visible: input.isVisible,
    },
  }));
}

export async function reorderCategories(division: string, ids: readonly string[]): Promise<CategoryActionResult> {
  return run(division, "reorder_categories", (divisionId) => ({
    p_division_id: divisionId,
    p_ids: [...ids].slice(0, 200),
  }));
}

export async function archiveCategory(division: string, id: string): Promise<CategoryActionResult> {
  return run(division, "archive_category", () => ({ p_category_id: id }));
}
