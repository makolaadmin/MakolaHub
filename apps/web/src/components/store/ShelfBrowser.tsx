"use client";

import { Award, ChevronDown, CircleDollarSign, ListFilter, SlidersHorizontal, Store, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useHoldPageScroll } from "@makola/ui";
import type { CatalogueItem } from "@/lib/catalogue/catalogue";
import {
  applyFilters,
  filterCount,
  NO_FILTERS,
  SEARCH_SORT,
  shelfAddress,
  shelfBrands,
  shelfTopPrice,
  showsBrand,
  SORTS,
  type BrandPage,
  type ShelfFilters,
} from "@/lib/catalogue/store-shop";
import { PriceRange } from "./PriceRange";
import { Breadcrumbs } from "./StorePage";
import { StoreProductCard } from "./StoreProductCard";
import { keepInSight } from "@/components/storefront/keep-in-sight";
import styles from "./store.module.css";

/** Products shown at first, and added by each Show more: full rows at five, four, three or two across. */
const PAGE = 60;

/** Brands listed before "Show all brands". */
const BRANDS_SHOWN = 8;

export interface ShelfCategory {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}

interface Props {
  /** Every product of the shop, or every match of a search: the chosen category narrows it here. */
  items: readonly CatalogueItem[];
  categories: readonly ShelfCategory[];
  /** The brands to filter by: one hidden in Admin is not among them. */
  brands: readonly string[];
  /** On a brand's own page (ADR-150), the brand. */
  page?: BrandPage & { readonly logoUrl: string | null };
  initial: ShelfFilters;
  /** The search words, on the search page (kept in the address). */
  query?: string;
  /** Shown when there is nothing at all, before any filter. */
  empty: string;
}

/** What the shelf shows, for its title. */
function shelfTitle(names: readonly string[], offer: boolean): string {
  if (names.length === 0) return offer ? "On offer" : "All groceries";
  return names.length <= 2 ? names.join(", ") : `${names.length} categories`;
}

function FilterPanel({
  filters,
  change,
  categories,
  total,
  brands,
  topPrice,
  search,
}: {
  filters: ShelfFilters;
  change: (next: Partial<ShelfFilters>, settling?: boolean) => void;
  categories: readonly (ShelfCategory & { count: number })[];
  /** All the products, whatever is ticked. */
  total: number;
  brands: { name: string; count: number }[];
  /** The dearest product, in whole dollars. */
  topPrice: number;
  search: boolean;
}) {
  const [allBrands, setAllBrands] = useState(false);
  // The side panel and the phone sheet each have their own group.
  const group = useId();
  const ticked = (name: string) => filters.brands.some((b) => b.toLowerCase() === name.toLowerCase());
  // A ticked brand is always listed, so it can be unticked.
  const shown = allBrands ? brands : brands.filter((b, i) => i < BRANDS_SHOWN || ticked(b.name));
  return (
    <>
      {categories.length > 0 ? (
        <fieldset className={styles.filterGroup}>
          <legend>
            <Store aria-hidden="true" />
            Categories
          </legend>
          <label className={styles.check}>
            <input
              type="radio"
              name={group}
              checked={filters.categories.length === 0}
              onChange={() => change({ categories: [] })}
            />
            <span>{search ? "All results" : "All groceries"}</span>
            <small>{total}</small>
          </label>
          {categories.map(({ slug, name, count }) => {
            const on = filters.categories.includes(slug);
            return (
              <label key={slug} className={styles.check}>
                <input type="radio" name={group} checked={on} onChange={() => change({ categories: [slug] })} />
                <span>{name}</span>
                <small>{count}</small>
              </label>
            );
          })}
        </fieldset>
      ) : null}

      {topPrice > 1 ? (
        <fieldset className={styles.filterGroup}>
          <legend>
            <CircleDollarSign aria-hidden="true" />
            Price range
          </legend>
          <PriceRange
            max={topPrice}
            value={filters.price}
            onChange={(price, settling) => change({ price }, settling)}
          />
        </fieldset>
      ) : null}

      {brands.length > 1 ? (
        <fieldset className={styles.filterGroup}>
          <legend>
            <Award aria-hidden="true" />
            Brand
          </legend>
          {shown.map((brand) => {
            const on = ticked(brand.name);
            return (
              <label key={brand.name} className={styles.check}>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() =>
                    change({
                      brands: on
                        ? filters.brands.filter((b) => b.toLowerCase() !== brand.name.toLowerCase())
                        : [...filters.brands, brand.name],
                    })
                  }
                />
                <span>{brand.name}</span>
                <small>{brand.count}</small>
              </label>
            );
          })}
          <span className={styles.brandLinks}>
            {brands.length > BRANDS_SHOWN ? (
              <button type="button" className={styles.moreLink} onClick={() => setAllBrands((v) => !v)}>
                {allBrands ? "Fewer brands" : `All ${brands.length} brands`}
              </button>
            ) : null}
            <a className={styles.moreLink} href="/brands">
              Shop by brand
            </a>
          </span>
        </fieldset>
      ) : null}

      <fieldset className={styles.filterGroup}>
        <legend>
          <ListFilter aria-hidden="true" />
          Show
        </legend>
        <label className={styles.check}>
          <input type="checkbox" checked={filters.offer} onChange={() => change({ offer: !filters.offer })} />
          <span>On offer</span>
        </label>
        <label className={styles.check}>
          <input type="checkbox" checked={filters.inStock} onChange={() => change({ inStock: !filters.inStock })} />
          <span>In stock</span>
        </label>
      </fieldset>
    </>
  );
}

/**
 * A Store shelf (ADR-101): a category, all groceries or search results, with sort and
 * filters that stay in the address, so a link or Back shows the same shelf.
 */
export function ShelfBrowser({ items, categories, brands: listedBrands, page, initial, query, empty }: Props) {
  const search = query !== undefined;
  // Only categories with something here; a slug in the address that is not one of them is left out.
  // One at a time (owner request, 2026-12-26): an old address with several opens the first.
  const aisles = useMemo(
    () =>
      categories
        .map((c) => ({ ...c, count: items.filter((i) => i.categoryIds.includes(c.id)).length }))
        .filter((c) => c.count > 0),
    [categories, items],
  );
  const [filters, setFilters] = useState<ShelfFilters>(() => ({
    ...initial,
    categories: initial.categories.filter((slug) => aisles.some((c) => c.slug === slug)).slice(0, 1),
  }));
  const [shown, setShown] = useState(PAGE);
  const [sheet, setSheet] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useHoldPageScroll(sheet);

  const within = (slugs: readonly string[]) => {
    const ids = aisles.filter((c) => slugs.includes(c.slug)).map((c) => c.id);
    return ids.length === 0 ? items : items.filter((i) => i.categoryIds.some((id) => ids.includes(id)));
  };
  const titleOf = (shown: ShelfFilters) =>
    page && showsBrand(shown, page)
      ? page.name
      : shelfTitle(
          aisles.filter((c) => shown.categories.includes(c.slug)).map((c) => c.name),
          shown.offer,
        );
  const shelf = within(filters.categories);
  const listed = useMemo(() => new Set(listedBrands), [listedBrands]);
  const brands = shelfBrands(shelf).filter((b) => listed.has(b.name));
  const topPrice = shelfTopPrice(shelf);
  const list = applyFilters(shelf, filters);
  const title = search ? `Results for “${query}”` : titleOf(filters);
  // The path above says the whole shop; no large title there (owner request, 2026-12-23).
  const onPage = page !== undefined && showsBrand(filters, page);
  const quietTitle = !search && !onPage && filters.categories.length === 0;
  // A brand's page is about that brand, as a category's is: it is not one of the filters to clear.
  const chosen = filterCount(filters) - (onPage ? 1 : 0);

  // While an arrow key is held on the price, the address waits: browsers limit how often it may change.
  const addressTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(addressTimer.current), []);

  const change = (next: Partial<ShelfFilters>, settling = false) => {
    const merged = { ...filters, ...next };
    if (next.categories) {
      // A brand that these categories do not have would hide everything, with no box to untick.
      const here = new Set(shelfBrands(within(next.categories)).map((b) => b.name.toLowerCase()));
      merged.brands = merged.brands.filter((b) => here.has(b.toLowerCase()));
    }
    setFilters(merged);
    setShown(PAGE);
    const write = () => {
      window.history.replaceState(null, "", shelfAddress(merged, window.location.pathname, query, page));
      if (!search) document.title = `${titleOf(merged)} | Makola Store`;
    };
    clearTimeout(addressTimer.current);
    if (settling) addressTimer.current = setTimeout(write, 200);
    else write();
  };
  const clear = () =>
    change({
      ...NO_FILTERS,
      sort: filters.sort,
      categories: filters.categories,
      ...(onPage ? { brands: filters.brands } : {}),
    });

  const sorts = search ? [SEARCH_SORT, ...SORTS] : SORTS;

  return (
    <>
      <Breadcrumbs
        trail={[...(onPage ? [{ href: "/brands", label: "Brands" }] : []), { label: search ? "Search" : title }]}
      />
      <div className={styles.shelf}>
        <aside className={styles.filters} aria-label="Filters" onFocus={keepInSight}>
          <FilterPanel
            filters={filters}
            change={change}
            categories={aisles}
            total={items.length}
            brands={brands}
            topPrice={topPrice}
            search={search}
          />
        </aside>

        <div className={styles.shelfMain}>
          <div className={styles.toolbar}>
            {onPage && page.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className={styles.brandLogo} src={page.logoUrl} alt="" width={66} height={66} />
            ) : null}
            <div className={styles.shelfHead}>
              <h1 className={quietTitle ? styles.srOnly : undefined}>{title}</h1>
              <p className={styles.count} role="status">
                {list.length} {list.length === 1 ? "product" : "products"}
              </p>
            </div>
            <div className={styles.toolbarEnd}>
              {chosen > 0 ? (
                <button type="button" className={styles.clearLink} onClick={clear}>
                  Clear filters
                </button>
              ) : null}
              <button
                type="button"
                className={styles.filterButton}
                onClick={() => {
                  dialog.current?.showModal();
                  setSheet(true);
                }}
              >
                <SlidersHorizontal aria-hidden="true" />
                Filters{chosen > 0 ? ` (${chosen})` : ""}
              </button>
              <label className={styles.sort}>
                <span>Sort by</span>
                <span className={styles.sortBox}>
                  <select
                    aria-label="Sort by"
                    value={filters.sort}
                    onChange={(event) => change({ sort: event.target.value as ShelfFilters["sort"] })}
                  >
                    {sorts.map((sort) => (
                      <option key={sort.value} value={sort.value}>
                        {sort.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown aria-hidden="true" />
                </span>
              </label>
            </div>
          </div>

          {items.length === 0 ? (
            <p className={styles.emptyShelf}>{empty}</p>
          ) : list.length === 0 ? (
            <div className={styles.emptyShelf}>
              <p>Nothing matches these filters.</p>
              <button type="button" className={styles.secondaryButton} onClick={clear}>
                Clear filters
              </button>
            </div>
          ) : (
            <>
              <ul className={styles.grid} aria-label="Products">
                {list.slice(0, shown).map((item, i) => (
                  <li key={item.offeringId}>
                    <StoreProductCard item={item} eager={i < 8} />
                  </li>
                ))}
              </ul>
              {list.length > shown ? (
                <div className={styles.showMore}>
                  <p>
                    Showing {shown} of {list.length}
                  </p>
                  <button type="button" className={styles.secondaryButton} onClick={() => setShown((n) => n + PAGE)}>
                    Show more
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>

        <dialog
          ref={dialog}
          className={styles.sheet}
          aria-labelledby={`${id}-sheet`}
          onClose={() => setSheet(false)}
          onClick={(event) => {
            if (event.target === dialog.current) dialog.current?.close();
          }}
        >
          <div className={styles.sheetHead}>
            <h2 id={`${id}-sheet`}>Filters</h2>
            <button
              type="button"
              className={styles.iconButton}
              aria-label="Close filters"
              onClick={() => dialog.current?.close()}
            >
              <X aria-hidden="true" />
            </button>
          </div>
          <div className={styles.sheetBody}>
            {/* Only while open, so the page never holds two sets of the same filters. */}
            {sheet ? (
              <FilterPanel
                filters={filters}
                change={change}
                categories={aisles}
                total={items.length}
                brands={brands}
                topPrice={topPrice}
                search={search}
              />
            ) : null}
          </div>
          <div className={styles.sheetFoot}>
            <button type="button" className={styles.secondaryButton} onClick={clear} disabled={chosen === 0}>
              Clear
            </button>
            <button type="button" className={styles.primaryButton} onClick={() => dialog.current?.close()}>
              Show {list.length} {list.length === 1 ? "product" : "products"}
            </button>
          </div>
        </dialog>
      </div>
    </>
  );
}
