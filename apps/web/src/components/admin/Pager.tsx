"use client";

import type { MouseEvent, ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { pageItems, pageRange } from "@/lib/admin/pages";
import styles from "./pager.module.css";

type Props = {
  page: number;
  size: number;
  total: number;
  /** Said after the count, such as what the rows cost in all. */
  note?: ReactNode;
  /** For a short table that says its count elsewhere: nothing until there is a second page. */
  quiet?: boolean;
} & (
  | { /** The address of a page; the list keeps its search and filters in it. */ hrefFor: (page: number) => string }
  | { /** For a list the browser holds (`usePages`). */ onPage: (page: number) => void }
);

/** Shows the list from its top again, below the header, as a new address would. */
function toTop(from: HTMLElement) {
  const top = from.closest("section")?.getBoundingClientRect().top ?? 0;
  if (top < 88) window.scrollBy({ top: top - 88, behavior: "instant" });
}

/** The foot of a long list (UI_UX §4.6a): "1–50 of 149", then arrows and page numbers. */
export function Pager({ page, size, total, note, quiet, ...to }: Props) {
  const pages = Math.ceil(total / size);
  if (total <= 0 || (quiet && pages <= 1)) return null;

  const item = (target: number, label: string, body: ReactNode) => {
    // The same element at the first and last page, so the keyboard stays on it.
    const off = target < 1 || target > pages;
    const shared = {
      className: styles.item,
      "aria-label": label,
      "aria-current": typeof body === "number" && target === page ? ("page" as const) : undefined,
      "aria-disabled": off || undefined,
      tabIndex: off ? -1 : undefined,
    };
    if ("hrefFor" in to) {
      return (
        <Link
          {...shared}
          href={to.hrefFor(off ? page : target)}
          onClick={off ? (event: MouseEvent) => event.preventDefault() : undefined}
        >
          {body}
        </Link>
      );
    }
    return (
      <button
        {...shared}
        type="button"
        onClick={(event) => {
          if (off) return;
          toTop(event.currentTarget);
          to.onPage(target);
        }}
      >
        {body}
      </button>
    );
  };

  return (
    <div className={styles.foot}>
      <span aria-live="polite">
        {pageRange(page, size, total)}
        {note}
      </span>
      {pages > 1 ? (
        <nav className={styles.pages} aria-label="Pages">
          {item(page - 1, "Previous page", <ChevronLeft aria-hidden="true" />)}
          {pageItems(page, pages).map((n, slot) => (
            <span key={n ?? `gap-${slot}`} className={styles.slot}>
              {n === null ? <span aria-hidden="true">…</span> : item(n, `Page ${n}`, n)}
            </span>
          ))}
          {item(page + 1, "Next page", <ChevronRight aria-hidden="true" />)}
        </nav>
      ) : null}
    </div>
  );
}
