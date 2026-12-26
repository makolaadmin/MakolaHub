"use server";

import { revalidatePath } from "next/cache";
import type { ApiClient } from "@makola/auth/server";
import { requireWorkspace } from "@/lib/auth/staff";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Options & extras writes (ADR-067). The database checks every permission
 * (catalogue.edit; catalogue.price with two-step verification for extra prices;
 * catalogue.archive; catalogue.availability) and every value.
 */

export interface OptionGroupInput {
  readonly id: string | null;
  readonly name: string;
  readonly minSelect: number;
  readonly maxSelect: number;
  readonly options: readonly {
    readonly id: string | null;
    readonly name: string;
    /** Typed by staff, e.g. "1.50"; empty is free. */
    readonly price: string;
    readonly isDefault: boolean;
    readonly isAvailable: boolean;
  }[];
}

export interface OptionActionResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly id?: string;
}

function friendly(message: string): string {
  const [code, ...rest] = message.split(": ");
  const detail = rest.join(": ");
  switch (code) {
    case "MAKOLA_FORBIDDEN":
      if (detail.includes("catalogue.price"))
        return "Extra prices need a manager signed in with two-step verification.";
      return detail.includes("catalogue.archive")
        ? "Archiving and deleting need a manager signed in with two-step verification."
        : "You don't have permission to do that.";
    case "MAKOLA_INVALID_INPUT":
      return detail ? detail.charAt(0).toUpperCase() + detail.slice(1) + "." : "Check the group.";
    case "MAKOLA_NOT_FOUND":
      return "This group no longer exists.";
    case "MAKOLA_IN_USE":
      // The database says what still uses it and what to do instead (ADR-129).
      return detail ? detail.charAt(0).toUpperCase() + detail.slice(1) + "." : "It is in use.";
    default:
      reportUnexpected("admin/option-actions", message);
      return "Something went wrong. Please try again.";
  }
}

async function rpc(client: ApiClient, fn: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await client.rpc(fn as never, args as never);
  if (error) throw new Error(error.message);
  return data;
}

function refresh() {
  // Menus read the groups; the dish dialog shows them.
  revalidatePath("/kitchen", "layout");
  revalidatePath("/admin/kitchen", "layout");
  revalidatePath("/admin/products", "layout");
}

export async function saveOptionGroup(input: OptionGroupInput): Promise<OptionActionResult> {
  const { context, instances } = await requireWorkspace("admin.kitchen");
  const divisionId = instances[0]?.division_id;
  if (!divisionId) return { ok: false, error: "No Kitchen division is assigned to you." };
  const options = [];
  for (const o of input.options.slice(0, 50)) {
    const clean = o.price.replace(/[$,\s]/g, "");
    if (clean && !/^\d{1,5}(\.\d{1,2})?$/.test(clean)) return { ok: false, error: "Enter each price like 1.50." };
    options.push({
      ...(o.id ? { id: o.id } : {}),
      name: o.name.trim().slice(0, 80),
      price_delta_cents: clean ? Math.round(Number(clean) * 100) : 0,
      is_default: o.isDefault,
      is_available: o.isAvailable,
    });
  }
  try {
    const id = (await rpc(context.client, "save_modifier_group", {
      p: {
        ...(input.id ? { id: input.id } : { division_id: divisionId }),
        name: input.name.trim().slice(0, 80),
        min_select: input.minSelect,
        max_select: input.maxSelect,
        options,
      },
    })) as string;
    refresh();
    return { ok: true, id };
  } catch (error) {
    return { ok: false, error: friendly(error instanceof Error ? error.message : "") };
  }
}

export async function archiveOptionGroup(groupId: string): Promise<OptionActionResult> {
  const { context } = await requireWorkspace("admin.kitchen");
  try {
    await rpc(context.client, "archive_modifier_group", { p_group_id: groupId });
    refresh();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: friendly(error instanceof Error ? error.message : "") };
  }
}

/** Delete a group made by mistake (ADR-129): only one no product offers and no order chose. */
export async function deleteOptionGroup(groupId: string): Promise<OptionActionResult> {
  const { context } = await requireWorkspace("admin.kitchen");
  try {
    await rpc(context.client, "delete_modifier_group", { p_group_id: groupId });
    refresh();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: friendly(error instanceof Error ? error.message : "") };
  }
}

export async function setOptionAvailable(optionId: string, available: boolean): Promise<OptionActionResult> {
  const { context } = await requireWorkspace("admin.kitchen");
  try {
    await rpc(context.client, "set_modifier_option_available", { p_option_id: optionId, p_available: available });
    refresh();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: friendly(error instanceof Error ? error.message : "") };
  }
}
