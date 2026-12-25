import { readFilters } from "@/lib/catalogue/store-shop";
import { loadStore } from "./load";
import { ShelfBrowser } from "./ShelfBrowser";
import { StoreFrame } from "./StoreFrame";
import { Breadcrumbs, categoryLinks, PageBody, toParams } from "./StorePage";
import styles from "./store.module.css";

/**
 * Every grocery sold online, with the categories, sort and filters at the side
 * (ADR-101). It is the Store's main page, at `/` and at `/shop` (ADR-104 §4), so
 * Groceries on the marketplace opens the whole shop. "On offer" is ?offer=1.
 */
export async function AllGroceries({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const { items, categories } = await loadStore();
  const filters = readFilters(toParams(searchParams));
  const title = filters.offer ? "On offer" : "All groceries";
  return (
    <StoreFrame>
      <PageBody>
        <Breadcrumbs trail={[{ label: title }]} />
        {/* The path above says it; no large title (owner request, 2026-12-23). Screen readers keep the heading. */}
        <h1 className={styles.srOnly}>{title}</h1>
        <ShelfBrowser
          items={items}
          initial={filters}
          links={categoryLinks(categories, filters.offer ? null : "all", items.length)}
          empty="Nothing is available online right now. Please check back soon."
        />
      </PageBody>
    </StoreFrame>
  );
}
