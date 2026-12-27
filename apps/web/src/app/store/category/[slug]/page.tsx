import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isSlug } from "@/lib/catalogue/paths";
import { readFilters } from "@/lib/catalogue/store-shop";
import { loadStore } from "@/components/store/load";
import { ShelfBrowser } from "@/components/store/ShelfBrowser";
import { StoreFrame } from "@/components/store/StoreFrame";
import { PageBody, toParams } from "@/components/store/StorePage";

type Props = PageProps<"/store/category/[slug]">;

async function find(slug: string) {
  const { categories } = await loadStore();
  return isSlug(slug) ? (categories.find((c) => c.slug === slug) ?? null) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const category = await find((await params).slug);
  return { title: category ? `${category.name} | Makola Store` : "Makola Store" };
}

/** The shop with one category ticked (ADR-101): its own page, so it can be linked to. */
export default async function CategoryPage({ params, searchParams }: Props) {
  const category = await find((await params).slug);
  if (!category) notFound();
  const { items, categories, brands } = await loadStore();
  return (
    <StoreFrame>
      <PageBody>
        <ShelfBrowser
          items={items}
          categories={categories.map(({ id, slug, name }) => ({ id, slug, name }))}
          brands={brands.map((b) => b.name)}
          initial={{ ...readFilters(toParams(await searchParams)), categories: [category.slug] }}
          empty="Nothing in this category right now."
        />
      </PageBody>
    </StoreFrame>
  );
}
