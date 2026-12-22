"use client";

import type { CatalogueItem } from "@/lib/catalogue/catalogue";
import { ProductCard } from "@/components/storefront/ProductCard";
import { productsSection } from "../content";
import { useLanding } from "./LandingProvider";
import styles from "../landing.module.css";

export function ProductFilters() {
  const { active, filterAndShow } = useLanding();
  return (
    <div className={styles.filters} role="group" aria-label={productsSection.filtersLabel}>
      {productsSection.filters.map((f) => (
        <button
          key={f.filter}
          type="button"
          className={`${styles.filter} ${active === f.filter ? styles.active : ""}`}
          aria-pressed={active === f.filter}
          onClick={() => filterAndShow(f.filter)}
        >
          {f.label}
        </button>
      ))}
    </div>
  );
}

/** Catalogue items from both divisions. Each card links to its product page (ADR-049). */
export function ProductGrid({ items }: { items: readonly CatalogueItem[] }) {
  const { active, term } = useLanding();
  const query = term.trim().toLowerCase();
  const visible = items.map(
    (item) =>
      (active === "All" || item.division === active) &&
      (!query || `${item.name}\n${item.description ?? ""}\n${item.division}`.toLowerCase().includes(query)),
  );
  const shown = visible.filter(Boolean).length;

  if (items.length === 0) return <p className={styles.empty}>{productsSection.unavailable}</p>;
  return (
    <>
      <div className={styles.products} data-reveal="stagger">
        {items.map((item, i) => (
          <div key={item.offeringId} hidden={!visible[i]} className={styles.productSlot}>
            <ProductCard item={item} showDivision />
          </div>
        ))}
      </div>
      <p className={styles.empty} hidden={shown > 0}>
        {productsSection.empty}
      </p>
    </>
  );
}
