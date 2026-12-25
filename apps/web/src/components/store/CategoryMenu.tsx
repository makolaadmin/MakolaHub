"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDownIcon, MenuIcon } from "@/app/landing/_components/icons";
import landing from "@/app/landing/landing.module.css";
import styles from "./store.module.css";

export interface MenuCategory {
  readonly slug: string;
  readonly name: string;
  readonly tileUrl: string | null;
  readonly count: number;
}

/**
 * The header's "All categories" button (ADR-101), like the landing page's Browse
 * button: a disclosure with ordinary links, not an ARIA menu. Closes on Escape
 * (focus returns to the button), on a press outside, and when focus leaves it.
 */
export function CategoryMenu({ categories }: { categories: readonly MenuCategory[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div
      ref={root}
      className={landing.dropdown}
      onBlur={(event) => {
        if (!root.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className={landing.categoryTrigger}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        <MenuIcon />
        <span>All categories</span>
        <ChevronDownIcon />
      </button>
      <div id={panelId} className={`${landing.panel} ${styles.menuPanel}`} hidden={!open}>
        <ul className={styles.menuList}>
          <li>
            <a href="/shop">
              <span className={styles.menuThumb} aria-hidden="true">
                All
              </span>
              <span>All groceries</span>
            </a>
          </li>
          {categories.map((category) => (
            <li key={category.slug}>
              <a href={`/category/${category.slug}`}>
                <span className={styles.menuThumb} aria-hidden="true">
                  {category.tileUrl ? (
                    // Storage images are already sized (900px WebP).
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={category.tileUrl} alt="" width={36} height={36} loading="lazy" />
                  ) : (
                    category.name.charAt(0)
                  )}
                </span>
                <span>{category.name}</span>
                <small>{category.count}</small>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
