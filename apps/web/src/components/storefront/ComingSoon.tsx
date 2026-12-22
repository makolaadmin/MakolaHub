import { ShoppingBasket } from "lucide-react";
import { getAppUrl } from "@makola/config";
import styles from "./coming-soon.module.css";

/**
 * Groceries (store.) before it opens (owner request, 2026-12-21): one calm card with
 * the name, "Coming soon", one line, and the way to the Kitchen, which is open.
 */
export function ComingSoon() {
  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <span className={styles.icon} aria-hidden="true">
          <ShoppingBasket />
        </span>
        <p className={styles.eyebrow}>Makola Groceries</p>
        <h1 className={styles.title}>Coming soon</h1>
        <p className={styles.text}>We&apos;re stocking the shelves. In the meantime, the Kitchen is open.</p>
        <div className={styles.actions}>
          <a className={styles.primary} href={getAppUrl("kitchen")}>
            Order from the Kitchen
          </a>
          <a className={styles.secondary} href={getAppUrl("landing")}>
            Makola Marketplace
          </a>
        </div>
      </div>
    </main>
  );
}
