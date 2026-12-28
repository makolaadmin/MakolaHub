"use client";

import {
  Award,
  ChevronDown,
  ChevronRight,
  CircleDollarSign,
  ListFilter,
  SlidersHorizontal,
  Store,
  X,
} from "lucide-react";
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
  TOP_ROWS,
  topRows,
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

/**
 * The end of a list at the side (owner request, 2026-12-27). On the whole shop it opens the page
 * with all of them; where the list belongs to one shelf or search, it unfolds here instead.
 */
function More({
  what,
  href,
  all,
  hidden,
  onToggle,
}: {
  what: "categories" | "brands";
  href?: string;
  all: boolean;
  /** How many are not listed. */
  hidden: number;
  onToggle: () => void;
}) {
  if (href) {
    return (
      <a className={styles.more} href={href}>
        More {what}
        <ChevronRight aria-hidden="true" />
      </a>
    );
  }
  return hidden > 0 || all ? (
    <button type="button" className={styles.more} aria-expanded={all} onClick={onToggle}>
      {all ? "Fewer" : "More"} {what}
      <ChevronDown aria-hidden="true" />
    </button>
  ) : null;
}

function FilterPanel({
  filters,
  change,
  categories,
  brands,
  topPrice,
  search,
}: {
  filters: ShelfFilters;
  change: (next: Partial<ShelfFilters>, settling?: boolean) => void;
  categories: readonly (ShelfCategory & { count: number })[];
  brands: { name: string; count: number }[];
  /** The dearest product, in whole dollars. */
  topPrice: number;
  search: boolean;
}) {
  const [allCategories, setAllCategories] = useState(false);
  const [allBrands, setAllBrands] = useState(false);
  const ticked = (name: string) => filters.brands.some((b) => b.toLowerCase() === name.toLowerCase());
  const topCategories = topRows(categories, (c) => filters.categories.includes(c.slug));
  const topBrands = topRows(brands, (b) => ticked(b.name));
  const wholeShop = !search && filters.categories.length === 0;
  return (
    <>
      {categories.length > 0 ? (
        <fieldset className={styles.filterGroup}>
          <legend>
            <Store aria-hidden="true" />
            Categories
          </legend>
          {(allCategories ? categories : topCategories).map(({ slug, name, count }) => {
            const on = filters.categories.includes(slug);
            return (
              <label key={slug} className={styles.check}>
                <input
                  type="checkbox"
                  checked={on}
                  // One at a time; tapped again it goes, and the whole shop is back.
                  onChange={() => change({ categories: on ? [] : [slug] })}
                />
                <span>{name}</span>
                <small>{count}</small>
              </label>
            );
          })}
          <More
            what="categories"
            href={search ? undefined : "/categories"}
            all={allCategories && categories.length > TOP_ROWS}
            hidden={categories.length - topCategories.length}
            onToggle={() => setAllCategories((v) => !v)}
          />
        </fieldset>
      ) : null}

      {topPrice > 1 ? (
        <fieldset className={`${styles.filterGroup} ${styles.priceGroup}`}>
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
          {(allBrands ? brands : topBrands).map((brand) => {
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
          <More
            what="brands"
            href={wholeShop ? "/brands" : undefined}
            all={allBrands && brands.length > TOP_ROWS}
            hidden={brands.length - topBrands.length}
            onToggle={() => setAllBrands((v) => !v)}
          />
        </fieldset>
      ) : null}

      <fieldset className={styles.filterGroup}>
        <legend>
          <ListFilter aria-hidden="true" />
          Show
        </legend>
        <div className={styles.pair}>
          <label className={styles.check}>
            <input type="checkbox" checked={filters.offer} onChange={() => change({ offer: !filters.offer })} />
            <span>On offer</span>
          </label>
          <label className={styles.check}>
            <input type="checkbox" checked={filters.inStock} onChange={() => change({ inStock: !filters.inStock })} />
            <span>In stock</span>
          </label>
        </div>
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
  // The Store's home: every product, and no trail (owner request, 2026-12-27). A page that opened as
  // the home never gets one, and one that opened with it keeps its room, so a tick moves nothing.
  const wholeShop = !search && !onPage && filters.categories.length === 0 && !filters.offer;
  const [openedAsHome] = useState(wholeShop);

  return (
    <>
      {openedAsHome ? null : (
        <div className={wholeShop ? styles.noTrail : undefined}>
          <Breadcrumbs
            trail={[...(onPage ? [{ href: "/brands", label: "Brands" }] : []), { label: search ? "Search" : title }]}
          />
        </div>
      )}
      <div className={styles.shelf}>
        <aside className={styles.filters} aria-label="Filters" onFocus={keepInSight}>
          <FilterPanel
            filters={filters}
            change={change}
            categories={aisles}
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
