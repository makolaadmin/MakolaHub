import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isSlug } from "@/lib/catalogue/paths";
import { readFilters } from "@/lib/catalogue/store-shop";
import { loadStore } from "@/components/store/load";
import { ShelfBrowser } from "@/components/store/ShelfBrowser";
import { StoreFrame } from "@/components/store/StoreFrame";
import { PageBody, toParams } from "@/components/store/StorePage";

type Props = PageProps<"/store/brand/[slug]">;

async function find(slug: string) {
  const { brands } = await loadStore();
  return isSlug(slug) ? (brands.find((b) => b.slug === slug) ?? null) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const brand = await find((await params).slug);
  return { title: brand ? `${brand.name} | Makola Store` : "Makola Store" };
}

/** The shop with one brand ticked (ADR-150): its own page, so it can be linked to. */
export default async function BrandPage({ params, searchParams }: Props) {
  const brand = await find((await params).slug);
  if (!brand) notFound();
  const { items, categories, brands } = await loadStore();
  return (
    <StoreFrame>
      <PageBody>
        <ShelfBrowser
          items={items}
          categories={categories.map(({ id, slug, name }) => ({ id, slug, name }))}
          brands={brands.map((b) => b.name)}
          page={{ slug: brand.slug, name: brand.name, logoUrl: brand.logoUrl }}
          initial={{ ...readFilters(toParams(await searchParams)), categories: [], brands: [brand.name] }}
          empty="Nothing from this brand right now."
        />
      </PageBody>
    </StoreFrame>
  );
}
