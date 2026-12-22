"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShoppingBasket, Store } from "lucide-react";
import { SearchField, TopBar } from "@makola/ui/pos";
import styles from "./kitchen.module.css";

export interface KitchenLinks {
  marketplace: string;
  store: string;
  /** Admin's sign-in, linked from the sign-in dialog. */
  staffSignIn: string;
  /** Whether the sign-in dialog offers Google (ADR-055); read on the server. */
  googleSignIn: boolean;
}

interface Props {
  links: KitchenLinks;
  /** The menu filters as you type; elsewhere, Enter opens the menu with what was typed. */
  query?: string;
  onQuery?: (value: string) => void;
}

/**
 * Search and the two shortcuts above every Kitchen page (UI_UX §3.3), drawn in
 * the storefront style. The shortcuts sit right after the search; on the pages other
 * than the menu (checkout, orders) the search and the shortcuts are centred together
 * on the bar. Account is at the foot of the sidebar (owner request, 2026-12-22).
 */
export function KitchenTopBar({ links, query, onQuery }: Props) {
  const router = useRouter();
  // Off the menu the field is the page's own: clicking it stays here.
  const [draft, setDraft] = useState("");
  const search = (
    <SearchField
      label="Search dishes"
      placeholder="Search dishes…"
      value={onQuery ? (query ?? "") : draft}
      onChange={onQuery ?? setDraft}
    />
  );
  return (
    <TopBar className={`theme-storefront ${styles.topBar} ${onQuery ? "" : styles.topBarPage}`}>
      <div className={styles.barGroup}>
        {onQuery ? (
          search
        ) : (
          <form
            className={styles.searchLink}
            onSubmit={(event) => {
              event.preventDefault();
              const text = draft.trim();
              if (text) router.push(`/#search=${encodeURIComponent(text)}`);
            }}
          >
            {search}
          </form>
        )}
        <nav className={styles.shortcuts} aria-label="Other Makola shops">
          <a className={styles.shortcut} href={links.store}>
            <ShoppingBasket aria-hidden="true" />
            Groceries
          </a>
          <a className={styles.shortcut} href={links.marketplace}>
            <Store aria-hidden="true" />
            Marketplace
          </a>
        </nav>
      </div>
    </TopBar>
  );
}
