"use client";

import type { ReactNode } from "react";
import type { CatalogueCategory } from "@/lib/catalogue/catalogue";
import { SignInProvider } from "@/components/customer-auth/SignIn";
import { useFlash } from "./AddedFlash";
import { KitchenCart, useKitchenCart } from "./KitchenCart";
import { KitchenSidebar, type KitchenSelection } from "./KitchenSidebar";
import { KitchenTabBar } from "./KitchenTabBar";
import { KitchenTopBar, type KitchenLinks } from "./KitchenTopBar";
import styles from "./kitchen.module.css";

interface Props {
  categories: Pick<CatalogueCategory, "id" | "slug" | "name" | "icon">[];
  links: KitchenLinks;
  selected: KitchenSelection;
  children: ReactNode;
  /** Replaces the Order Cart column; false leaves it out (checkout shows its own summary). */
  aside?: ReactNode | false;
  /** The centre panel's theme: storefront (sign-in, account) or the register's own (checkout, orders). */
  panel?: "storefront" | "register";
}

/**
 * The menu's frame around the other Kitchen pages (sign-in, account): sidebar,
 * top bar and cart stay; the page sits in the centre panel (ADR-049).
 */
export function KitchenFrame({ categories, links, selected, children, aside, panel = "storefront" }: Props) {
  const cart = useKitchenCart();
  const { flash, region } = useFlash();
  return (
    <SignInProvider staffSignInUrl={links.staffSignIn} google={links.googleSignIn}>
      <div className={styles.page}>
        <KitchenSidebar categories={categories} selected={selected} />
        <div className={`theme-pos ${styles.register} ${aside === false ? styles.registerSolo : ""}`}>
          {/* The top bar runs the full width, over the page and the cart (ADR-049 §7). */}
          <KitchenTopBar links={links} />
          <div className={styles.main}>
            {/* The account pages use the storefront theme inside the register frame. */}
            <div
              className={
                panel === "register"
                  ? `${styles.contentPanel} ${styles.registerPanel}`
                  : `theme-storefront ${styles.contentPanel}`
              }
            >
              {children}
            </div>
          </div>
          {aside === false
            ? null
            : (aside ?? (
                <KitchenCart
                  cart={cart}
                  className={styles.frameCart}
                  onProblem={(message) => flash({ kind: "problem", message })}
                />
              ))}
        </div>
        <KitchenTabBar
          active={selected === "account" || selected === "orders" ? "account" : null}
          count={cart?.count ?? 0}
        />
        {region}
      </div>
    </SignInProvider>
  );
}
