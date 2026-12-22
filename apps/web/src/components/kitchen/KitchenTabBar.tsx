"use client";

import { House, Search, ShoppingCart, UserRound } from "lucide-react";
import { SignInLink } from "@/components/customer-auth/SignIn";
import styles from "./kitchen.module.css";

interface Props {
  active: "home" | "account" | null;
  count: number;
  /** The menu passes its actions; other pages link back to the menu. */
  onHome?: () => void;
  onSearch?: () => void;
  onCart?: () => void;
}

/** Phones only: the app-style tab bar (UI_UX §5.4). */
export function KitchenTabBar({ active, count, onHome, onSearch, onCart }: Props) {
  const items = count;

  const tab = (label: string, icon: React.ReactNode, href: string, onSelect?: () => void, current = false) =>
    onSelect ? (
      <button type="button" className={styles.tab} aria-current={current ? "page" : undefined} onClick={onSelect}>
        {icon}
        {label}
      </button>
    ) : (
      <a className={styles.tab} href={href} aria-current={current ? "page" : undefined}>
        {icon}
        {label}
      </a>
    );

  const cartIcon = (
    <span className={styles.tabIcon}>
      <ShoppingCart aria-hidden="true" />
      {items > 0 ? (
        <span className={styles.tabBadge} aria-hidden="true">
          {items}
        </span>
      ) : null}
    </span>
  );

  return (
    <nav aria-label="Quick links" className={styles.tabBar}>
      {tab("Home", <House aria-hidden="true" />, "/", onHome, active === "home")}
      {tab("Search", <Search aria-hidden="true" />, "/#search", onSearch)}
      {onCart ? (
        <button type="button" className={styles.tab} onClick={onCart}>
          {cartIcon}
          Cart<span className="sr-only">{cartLabel(items)}</span>
        </button>
      ) : (
        <a className={styles.tab} href="/#cart">
          {cartIcon}
          Cart<span className="sr-only">{cartLabel(items)}</span>
        </a>
      )}
      <SignInLink
        className={styles.tab}
        href="/account"
        next="/account"
        signedOutOnly
        aria-current={active === "account" ? "page" : undefined}
      >
        <UserRound aria-hidden="true" />
        Account
      </SignInLink>
    </nav>
  );
}

function cartLabel(count: number): string {
  return count > 0 ? `, ${count} ${count === 1 ? "item" : "items"}` : "";
}
