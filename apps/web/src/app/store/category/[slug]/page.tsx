import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listCategories } from "@/lib/catalogue/catalogue";
import { isSlug } from "@/lib/catalogue/paths";
import { readFilters } from "@/lib/catalogue/store-shop";
import { loadStore } from "@/components/store/load";
import { ShelfBrowser } from "@/components/store/ShelfBrowser";
import { StoreFrame } from "@/components/store/StoreFrame";
import { Breadcrumbs, PageBody, toParams } from "@/components/store/StorePage";
import styles from "@/components/store/store.module.css";

type Props = PageProps<"/store/category/[slug]">;

async function find(slug: string) {
  if (!isSlug(slug)) return null;
  // Every category on show, also one with nothing for sale just now: the main page still links to it.
  return (await listCategories("store")).find((c) => c.slug === slug) ?? null;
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
  if (!categories.some((c) => c.id === category.id)) {
    return (
      <StoreFrame>
        <PageBody>
          <Breadcrumbs trail={[{ label: category.name }]} />
          <div className={`${styles.shelfHead} ${styles.brandsHead}`}>
            <h1>{category.name}</h1>
          </div>
          <div className={styles.emptyShelf}>
            <p>Nothing here right now.</p>
            <a className={styles.secondaryButton} href="/">
              See all products
            </a>
          </div>
        </PageBody>
      </StoreFrame>
    );
  }
  return (
    <StoreFrame>
      <PageBody>
        <ShelfBrowser
          items={items}
          categories={categories.map(({ id, slug, name }) => ({ id, slug, name }))}
          brands={brands.map((b) => b.name)}
          initial={{ ...readFilters(toParams(await searchParams)), categories: [category.slug] }}
          empty="Nothing here right now."
        />
      </PageBody>
    </StoreFrame>
  );
}
