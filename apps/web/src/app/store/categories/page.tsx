import type { Metadata } from "next";
import { loadStore } from "@/components/store/load";
import { TilesPage } from "@/components/store/TilesPage";

export const metadata: Metadata = { title: "Categories | Makola Store" };

/** Every category with something in the Store, in shop order: More categories opens it. */
export default async function CategoriesPage() {
  const { categories } = await loadStore();
  return (
    <TilesPage
      title="Categories"
      one="category"
      many="categories"
      tiles={categories.map(({ id, slug, name, count, tileUrl }) => ({
        id,
        href: `/category/${slug}`,
        name,
        count,
        picture: tileUrl,
      }))}
    />
  );
}
