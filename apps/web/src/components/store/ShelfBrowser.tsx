"use client";

import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { useHoldPageScroll } from "@makola/ui";
import type { CatalogueItem } from "@/lib/catalogue/catalogue";
import {
  applyFilters,
  filterCount,
  filtersQuery,
  NO_FILTERS,
  PRICE_BANDS,
  SEARCH_SORT,
  shelfBrands,
  SORTS,
  type ShelfFilters,
} from "@/lib/catalogue/store-shop";
import { StoreProductCard } from "./StoreProductCard";
import { keepInSight } from "@/components/storefront/keep-in-sight";
import styles from "./store.module.css";

/** Products shown at first, and added by each Show more: ten full rows of five (owner request, 2026-12-24). */
const PAGE = 50;

/** Brands listed before "Show all brands". */
const BRANDS_SHOWN = 8;

export interface ShelfLink {
  readonly href: string;
  readonly name: string;
  readonly count: number;
  readonly current: boolean;
}

interface Props {
  items: readonly CatalogueItem[];
  initial: ShelfFilters;
  /** The categories down the side, as links. */
  links: readonly ShelfLink[];
  /** The search words, on the search page (kept in the address). */
  query?: string;
  /** Shown when the shelf itself is empty, before any filter. */
  empty: string;
}

function FilterPanel({
  filters,
  change,
  links,
  brands,
  idPrefix,
}: {
  filters: ShelfFilters;
  change: (next: Partial<ShelfFilters>) => void;
  links: readonly ShelfLink[];
  brands: { name: string; count: number }[];
  idPrefix: string;
}) {
  const [allBrands, setAllBrands] = useState(false);
  const shown = allBrands ? brands : brands.slice(0, BRANDS_SHOWN);
  return (
    <>
      {links.length > 0 ? (
        <section className={styles.filterGroup} aria-labelledby={`${idPrefix}-cats`}>
          <h2 id={`${idPrefix}-cats`}>Categories</h2>
          <ul className={styles.filterLinks}>
            {links.map((link) => (
              <li key={link.href}>
                <a href={link.href} aria-current={link.current ? "page" : undefined}>
                  <span>{link.name}</span>
                  <small>{link.count}</small>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <fieldset className={styles.filterGroup}>
        <legend>Price</legend>
        {[{ value: null, label: "Any price" }, ...PRICE_BANDS].map((band) => (
          <label key={band.value ?? "any"} className={styles.check}>
            <input
              type="radio"
              name={`${idPrefix}-price`}
              checked={filters.price === band.value}
              onChange={() => change({ price: band.value })}
            />
            <span>{band.label}</span>
          </label>
        ))}
      </fieldset>

      {brands.length > 1 ? (
        <fieldset className={styles.filterGroup}>
          <legend>Brand</legend>
          {shown.map((brand) => {
            const on = filters.brands.some((b) => b.toLowerCase() === brand.name.toLowerCase());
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
          {brands.length > BRANDS_SHOWN ? (
            <button type="button" className={styles.moreLink} onClick={() => setAllBrands((v) => !v)}>
              {allBrands ? "Fewer brands" : `All ${brands.length} brands`}
            </button>
          ) : null}
        </fieldset>
      ) : null}

      <fieldset className={styles.filterGroup}>
        <legend>Show</legend>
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
export function ShelfBrowser({ items, initial, links, query, empty }: Props) {
  const search = query !== undefined;
  const [filters, setFilters] = useState(initial);
  const [shown, setShown] = useState(PAGE);
  const [sheet, setSheet] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useHoldPageScroll(sheet);

  const brands = useMemo(() => shelfBrands(items), [items]);
  const list = useMemo(() => applyFilters(items, filters), [items, filters]);
  const chosen = filterCount(filters);

  const change = (next: Partial<ShelfFilters>) => {
    const merged = { ...filters, ...next };
    setFilters(merged);
    setShown(PAGE);
    const extra: Record<string, string> = search && query ? { q: query } : {};
    window.history.replaceState(null, "", `${window.location.pathname}${filtersQuery(merged, search, extra)}`);
  };
  const clear = () => change({ ...NO_FILTERS, sort: filters.sort });

  const sorts = search ? [SEARCH_SORT, ...SORTS] : SORTS;

  return (
    <div className={styles.shelf}>
      <aside className={styles.filters} aria-label="Filters" onFocus={keepInSight}>
        <FilterPanel filters={filters} change={change} links={links} brands={brands} idPrefix={`${id}-side`} />
      </aside>

      <div className={styles.shelfMain}>
        <div className={styles.toolbar}>
          <p className={styles.count} role="status">
            {list.length} {list.length === 1 ? "product" : "products"}
          </p>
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
            <FilterPanel filters={filters} change={change} links={links} brands={brands} idPrefix={`${id}-sheet`} />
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
  );
}
