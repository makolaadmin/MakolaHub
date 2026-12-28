import type { Metadata } from "next";
import { loadStore } from "@/components/store/load";
import { TilesPage } from "@/components/store/TilesPage";

export const metadata: Metadata = { title: "Brands | Makola Store" };

/** Every brand with something in the Store, A to Z (ADR-150): its logo, or one of its products until it has one. */
export default async function BrandsPage() {
  const { brands } = await loadStore();
  return (
    <TilesPage
      title="Brands"
      one="brand"
      many="brands"
      small
      tiles={brands.map(({ id, slug, name, count, logoUrl, photoUrl }) => ({
        id,
        href: `/brand/${slug}`,
        name,
        count,
        picture: logoUrl ?? photoUrl,
        logo: logoUrl !== null,
      }))}
    />
  );
}
