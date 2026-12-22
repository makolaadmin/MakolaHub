import "server-only";
import type { ApiClient } from "@makola/auth/server";

/**
 * Options & extras (ADR-067): the choice groups a dish offers (Protein, Extras,
 * Sauces). Read with the staff session; row-level security limits them to divisions
 * the caller may view (catalogue.view). Writes go through lib/admin/option-actions.ts.
 */

export interface AdminOption {
  readonly id: string;
  readonly name: string;
  readonly priceDeltaCents: number;
  readonly isDefault: boolean;
  readonly isAvailable: boolean;
}

export interface AdminOptionGroup {
  readonly id: string;
  readonly name: string;
  readonly minSelect: number;
  readonly maxSelect: number;
  readonly options: readonly AdminOption[];
  /** How many of the division's dishes offer this group. */
  readonly dishCount: number;
}

export async function listOptionGroups(client: ApiClient, divisionId: string): Promise<AdminOptionGroup[]> {
  const db = client.schema("public");
  const { data: groups, error } = await db
    .from("modifier_groups")
    .select("id, name, min_select, max_select")
    .eq("division_id", divisionId)
    .is("archived_at", null);
  if (error) throw new Error(`modifier_groups: ${error.message}`);
  if (!groups?.length) return [];
  const ids = groups.map((g) => g.id);
  const [{ data: options, error: optionError }, { data: links, error: linkError }] = await Promise.all([
    db
      .from("modifier_options")
      .select("id, group_id, name, price_delta_cents, is_default, is_available, sort_order")
      .in("group_id", ids)
      .is("archived_at", null)
      .order("sort_order"),
    db.from("offering_modifier_groups").select("group_id").in("group_id", ids),
  ]);
  if (optionError) throw new Error(`modifier_options: ${optionError.message}`);
  if (linkError) throw new Error(`offering_modifier_groups: ${linkError.message}`);
  return groups
    .map((g) => ({
      id: g.id,
      name: g.name,
      minSelect: g.min_select,
      maxSelect: g.max_select,
      options: (options ?? [])
        .filter((o) => o.group_id === g.id)
        .map((o) => ({
          id: o.id,
          name: o.name,
          priceDeltaCents: Number(o.price_delta_cents),
          isDefault: o.is_default,
          isAvailable: o.is_available,
        })),
      dishCount: (links ?? []).filter((l) => l.group_id === g.id).length,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

/** The groups a dish offers, in its order. */
export async function listOfferingGroupIds(client: ApiClient, offeringId: string): Promise<string[]> {
  const { data, error } = await client
    .schema("public")
    .from("offering_modifier_groups")
    .select("group_id, sort_order")
    .eq("offering_id", offeringId)
    .order("sort_order");
  if (error) throw new Error(`offering_modifier_groups: ${error.message}`);
  return (data ?? []).map((l) => l.group_id);
}
