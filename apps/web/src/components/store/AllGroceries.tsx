import { readFilters } from "@/lib/catalogue/store-shop";
import { loadStore } from "./load";
import { ShelfBrowser } from "./ShelfBrowser";
import { StoreFrame } from "./StoreFrame";
import { PageBody, toParams } from "./StorePage";

/**
 * Every grocery sold online, with the categories, sort and filters at the side
 * (ADR-101). It is the Store's main page, at `/` and at `/shop` (ADR-104 §4), so
 * Groceries on the marketplace opens the whole shop. "On offer" is ?offer=1.
 */
export async function AllGroceries({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const { items, categories, brands } = await loadStore();
  return (
    <StoreFrame>
      <PageBody>
        <ShelfBrowser
          items={items}
          categories={categories.map(({ id, slug, name }) => ({ id, slug, name }))}
          brands={brands.map((b) => b.name)}
          initial={readFilters(toParams(searchParams))}
          empty="Nothing is available online right now. Please check back soon."
        />
      </PageBody>
    </StoreFrame>
  );
}
