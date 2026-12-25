import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isSlug } from "@/lib/catalogue/paths";
import { readFilters } from "@/lib/catalogue/store-shop";
import { inCategory, loadStore } from "@/components/store/load";
import { ShelfBrowser } from "@/components/store/ShelfBrowser";
import { StoreFrame } from "@/components/store/StoreFrame";
import { Breadcrumbs, categoryLinks, PageBody, toParams } from "@/components/store/StorePage";
import styles from "@/components/store/store.module.css";

type Props = PageProps<"/store/category/[slug]">;

async function find(slug: string) {
  const { categories } = await loadStore();
  return isSlug(slug) ? (categories.find((c) => c.slug === slug) ?? null) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const category = await find((await params).slug);
  return { title: category ? `${category.name} | Makola Store` : "Makola Store" };
}

/** One category's shelf (ADR-101), with sort and filters. */
export default async function CategoryPage({ params, searchParams }: Props) {
  const category = await find((await params).slug);
  if (!category) notFound();
  const { items, categories } = await loadStore();
  const shelf = inCategory(items, category.id);
  return (
    <StoreFrame>
      <PageBody>
        <Breadcrumbs trail={[{ label: category.name }]} />
        <header className={styles.pageHead}>
          <h1>{category.name}</h1>
        </header>
        <ShelfBrowser
          items={shelf}
          initial={readFilters(toParams(await searchParams))}
          links={categoryLinks(categories, category.id, items.length)}
          empty="Nothing in this category right now."
        />
      </PageBody>
    </StoreFrame>
  );
}
