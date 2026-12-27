import "server-only";
import type { ApiClient } from "@makola/auth/server";
import { productImageUrl } from "@/lib/catalogue/catalogue";
import { readAllPages } from "./order-pages";

/** A brand as Admin shows it (ADR-150). */
export interface AdminBrandRow {
  readonly id: string;
  readonly name: string;
  readonly logoUrl: string | null;
  readonly isVisible: boolean;
  /** Products with it, archived ones too: a brand with none can be deleted. */
  readonly productCount: number;
}

/** The API answers at most 1,000 rows a request; an import can bring more brands than that. */
const PAGE = 1000;

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, "en", { sensitivity: "base" });

/** A division's brands, A to Z; row-level security needs catalogue.view. */
export async function listBrandRows(client: ApiClient, divisionId: string): Promise<AdminBrandRow[]> {
  const db = client.schema("public");
  const [brands, products] = await Promise.all([
    readAllPages(
      async (offset, limit) => {
        const { data, error } = await db
          .from("brands")
          .select("id, name, image_path, is_visible")
          .eq("division_id", divisionId)
          .order("id")
          .range(offset, offset + limit - 1);
        if (error) throw new Error(`brands: ${error.message}`);
        return data ?? [];
      },
      PAGE,
      20,
    ),
    readAllPages(
      async (offset, limit) => {
        const { data, error } = await db
          .from("products")
          .select("id, brand_id")
          .eq("created_by_division_id", divisionId)
          .not("brand_id", "is", null)
          .order("id")
          .range(offset, offset + limit - 1);
        if (error) throw new Error(`products: ${error.message}`);
        return data ?? [];
      },
      PAGE,
      100,
    ),
  ]);
  if (!brands.complete || !products.complete) throw new Error("brands: too many rows to count");
  const counts = new Map<string, number>();
  for (const { brand_id: id } of products.rows) if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  return brands.rows
    .map((b) => ({
      id: b.id,
      name: b.name,
      logoUrl: productImageUrl(b.image_path),
      isVisible: b.is_visible,
      productCount: counts.get(b.id) ?? 0,
    }))
    .sort(byName);
}

/** The names a product's Brand box suggests, hidden brands too. */
export async function listBrandNames(client: ApiClient, divisionId: string): Promise<string[]> {
  const { rows } = await readAllPages(
    async (offset, limit) => {
      const { data, error } = await client
        .schema("public")
        .from("brands")
        .select("id, name")
        .eq("division_id", divisionId)
        .order("id")
        .range(offset, offset + limit - 1);
      if (error) throw new Error(`brands: ${error.message}`);
      return data ?? [];
    },
    PAGE,
    20,
  );
  return rows.sort(byName).map((b) => b.name);
}
