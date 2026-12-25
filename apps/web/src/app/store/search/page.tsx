import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { searchItems } from "@/lib/catalogue/search";
import { readFilters } from "@/lib/catalogue/store-shop";
import { loadStore } from "@/components/store/load";
import { ShelfBrowser } from "@/components/store/ShelfBrowser";
import { StoreFrame } from "@/components/store/StoreFrame";
import { Breadcrumbs, categoryLinks, PageBody, toParams } from "@/components/store/StorePage";
import styles from "@/components/store/store.module.css";

// What people search for stays out of search indexes.
export const metadata: Metadata = { title: "Search | Makola Store", robots: { index: false } };

/** Search results (ADR-101): every match, best first, with sort and filters. */
export default async function SearchPage({ searchParams }: PageProps<"/store/search">) {
  const params = toParams(await searchParams);
  const query = (params.get("q") ?? "").trim().slice(0, 80);
  if (!query) redirect("/shop");
  const { items, categories } = await loadStore();
  return (
    <StoreFrame>
      <PageBody>
        <Breadcrumbs trail={[{ label: "Search" }]} />
        <header className={styles.pageHead}>
          <h1>Results for “{query}”</h1>
        </header>
        <ShelfBrowser
          items={searchItems(items, query)}
          initial={readFilters(params, true)}
          links={categoryLinks(categories, null, items.length)}
          query={query}
          empty="Nothing found. Try another word, or browse the categories."
        />
      </PageBody>
    </StoreFrame>
  );
}
