"use client";

import { Heart, House, Package, UserRound } from "lucide-react";
import { PosLogo } from "@makola/ui/pos";
import type { CatalogueCategory } from "@/lib/catalogue/catalogue";
import type { DivisionCode } from "@/lib/catalogue/paths";
import { SHOP_WORDS } from "@/lib/catalogue/shop";
import { SignInLink } from "@/components/customer-auth/SignIn";
import { CategoryIcon } from "./CategoryIcon";
import styles from "./kitchen.module.css";

/** "home", "favorites", "account" or a category id. */
export type KitchenSelection = string;

interface Props {
  division: DivisionCode;
  categories: Pick<CatalogueCategory, "id" | "slug" | "name" | "icon">[];
  selected: KitchenSelection;
  /** On the menu the rows filter in place (buttons); elsewhere they are links back to it. */
  onCategory?: (id: string) => void;
  onFavorites?: () => void;
}

/** The sidebar (UI_UX §5.4, ADR-049) of the Kitchen and the Store, shared by the menu and the account pages. */
export function KitchenSidebar({ division, categories, selected, onCategory, onFavorites }: Props) {
  const filters = Boolean(onCategory);
  const words = SHOP_WORDS[division];
  const row = (key: string, label: string, icon: React.ReactNode, href: string, onSelect?: () => void) => (
    <li key={key}>
      {filters && onSelect ? (
        <button type="button" className={styles.sideItem} aria-pressed={selected === key} onClick={onSelect}>
          {icon}
          {label}
        </button>
      ) : href === "/account" ? (
        // Signed out, the account pages open the sign-in dialog instead (owner request, 2026-12-22).
        <SignInLink
          className={styles.sideItem}
          href={href}
          next={href}
          signedOutOnly
          aria-current={selected === key ? "page" : undefined}
        >
          {icon}
          {label}
        </SignInLink>
      ) : (
        <a className={styles.sideItem} href={href} aria-current={selected === key ? "page" : undefined}>
          {icon}
          {label}
        </a>
      )}
    </li>
  );

  return (
    <aside className={styles.sidebar}>
      {/* The Makola Deli wordmark the owner uses in the restaurant (POS logo). */}
      <a className={`theme-pos ${styles.brand}`} href="/" aria-label={words.homeLabel}>
        <PosLogo sublabel={words.sublabel} />
      </a>
      <nav aria-label={words.heading} className={styles.sideNav}>
        <p className={styles.sideHeading}>{words.heading}</p>
        <ul>
          {row("home", "Home", <House aria-hidden="true" />, "/", onCategory && (() => onCategory("all")))}
          {categories.map((c) =>
            row(
              c.id,
              c.name,
              <CategoryIcon name={c.icon} division={division} />,
              `/#${c.slug}`,
              onCategory && (() => onCategory(c.id)),
            ),
          )}
        </ul>
        <hr className={styles.sideRule} />
        <ul className={styles.sideExtra}>
          {row("orders", "Orders", <Package aria-hidden="true" />, "/account")}
          {row("favorites", "Favorites", <Heart aria-hidden="true" />, "/#favorites", onFavorites)}
        </ul>
      </nav>
      {/* Account at the foot of the sidebar (owner request, 2026-12-22); phones use the tab bar's. */}
      <SignInLink
        className={styles.sideAccount}
        href="/account"
        next="/account"
        signedOutOnly
        aria-current={selected === "account" ? "page" : undefined}
      >
        <span className={styles.sideAccountIcon} aria-hidden="true">
          <UserRound />
        </span>
        Account
      </SignInLink>
    </aside>
  );
}
