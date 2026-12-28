"use client";

import type { ReactNode } from "react";
import { LayoutGrid } from "lucide-react";
import type { CatalogueCategory } from "@/lib/catalogue/catalogue";
import { CategoryIcon } from "./CategoryIcon";
import { keepInSight } from "@/components/storefront/keep-in-sight";
import styles from "./kitchen.module.css";

interface Props {
  categories: Pick<CatalogueCategory, "id" | "name" | "icon" | "imageUrl">[];
  /** "all", a category's id, or null while Popular or Favorites is what is shown. */
  selected: string | null;
  onSelect: (id: string) => void;
}

/** The dish categories down the menu's side; on a phone, one row over it (UI_UX §5.4). */
export function KitchenSidebar({ categories, selected, onSelect }: Props) {
  const row = (id: string, label: string, icon: ReactNode) => (
    <li key={id}>
      <button type="button" className={styles.sideItem} aria-pressed={selected === id} onClick={() => onSelect(id)}>
        {icon}
        {label}
      </button>
    </li>
  );
  return (
    <nav aria-label="Menu" onFocus={keepInSight} className={styles.sidebar}>
      <ul>
        {row("all", "All dishes", <LayoutGrid aria-hidden="true" />)}
        {categories.map((c) =>
          row(
            c.id,
            c.name,
            c.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={c.imageUrl} alt="" width={30} height={30} />
            ) : (
              <CategoryIcon name={c.icon} division="kitchen" />
            ),
          ),
        )}
      </ul>
    </nav>
  );
}
