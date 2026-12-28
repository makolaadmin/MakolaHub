import "server-only";
import type { ApiClient } from "@makola/auth/server";
import { productImageUrl } from "@/lib/catalogue/catalogue";
import { readAllPages } from "./order-pages";

/** A Kitchen menu category as Admin shows it (ADR-068). */
export interface AdminCategoryRow {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly icon: string | null;
  /** Its photo (0091): the Store's tile, the Kitchen's menu; without one, the icon. */
  readonly imageUrl: string | null;
  readonly isVisible: boolean;
  /** Products in it, archived ones left out. */
  readonly productCount: number;
}

/** The division's categories in menu order; row-level security needs catalogue.view. */
export async function listCategoryRows(client: ApiClient, divisionId: string): Promise<AdminCategoryRow[]> {
  const db = client.schema("public");
  const { data, error } = await db
    .from("categories")
    .select("id, name, slug, icon, image_path, is_visible, sort_order")
    .eq("division_id", divisionId)
    .is("archived_at", null)
    .order("sort_order")
    .order("name");
  if (error) throw new Error(`categories: ${error.message}`);
  if (!data?.length) return [];
  // Page by page: a busy division has more than the API's 1,000 rows a request (MAK-021).
  const { rows: links, complete } = await readAllPages(
    async (offset, limit) => {
      const { data: page, error: linkError } = await db
        .from("category_assignments")
        .select("category_id, offering_id, division_offerings!inner(status)")
        .in(
          "category_id",
          data.map((c) => c.id),
        )
        .neq("division_offerings.status", "archived")
        .order("category_id")
        .order("offering_id")
        .range(offset, offset + limit - 1);
      if (linkError) throw new Error(`category_assignments: ${linkError.message}`);
      return (page ?? []).map((l) => ({ id: `${l.category_id}:${l.offering_id}`, category_id: l.category_id }));
    },
    1000,
    100,
  );
  if (!complete) throw new Error("category_assignments: more than 100,000 links");
  return data.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    icon: c.icon,
    imageUrl: productImageUrl(c.image_path),
    isVisible: c.is_visible,
    productCount: links.filter((l) => l.category_id === c.id).length,
  }));
}
