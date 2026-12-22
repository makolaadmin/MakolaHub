"use server";

import { revalidatePath } from "next/cache";
import type { ApiClient } from "@makola/auth/server";
import { requireWorkspace } from "@/lib/auth/staff";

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

async function run(fn: string, args: (divisionId: string) => Record<string, unknown>): Promise<CategoryActionResult> {
  const { context, instances } = await requireWorkspace("admin.kitchen");
  const divisionId = instances[0]?.division_id;
  if (!divisionId) return { ok: false, error: "No Kitchen division is assigned to you." };
  const client: ApiClient = context.client;
  const { error } = await client.rpc(fn as never, args(divisionId) as never);
  if (error) return { ok: false, error: friendly(error.message) };
  // The menu's sidebar, the landing page's tiles and Admin read the categories.
  revalidatePath("/kitchen", "layout");
  revalidatePath("/landing", "layout");
  revalidatePath("/admin/kitchen", "layout");
  return { ok: true };
}

export async function saveCategory(input: {
  id: string | null;
  name: string;
  icon: string | null;
  isVisible: boolean;
}): Promise<CategoryActionResult> {
  return run("save_category", (divisionId) => ({
    p: {
      ...(input.id ? { id: input.id } : { division_id: divisionId }),
      name: input.name.trim().slice(0, 60),
      icon: input.icon,
      is_visible: input.isVisible,
    },
  }));
}

export async function reorderCategories(ids: readonly string[]): Promise<CategoryActionResult> {
  return run("reorder_categories", (divisionId) => ({ p_division_id: divisionId, p_ids: [...ids].slice(0, 200) }));
}

export async function archiveCategory(id: string): Promise<CategoryActionResult> {
  return run("archive_category", () => ({ p_category_id: id }));
}
