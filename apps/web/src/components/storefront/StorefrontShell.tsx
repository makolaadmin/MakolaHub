import { getAppUrl } from "@makola/config";
import { DIVISION_LABEL, type DivisionCode } from "@/lib/catalogue/paths";
import { CartButton } from "./CartButton";
import styles from "./storefront.module.css";

/** Header and footer of the Kitchen and Store customer sites (UI_UX §5.1). */
export function StorefrontShell({
  division,
  current,
  children,
}: {
  division: DivisionCode;
  current?: "home";
  children: React.ReactNode;
}) {
  const other: DivisionCode = division === "kitchen" ? "store" : "kitchen";
  return (
    <>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <a className={styles.brand} href="/">
            <span className={styles.mark} aria-hidden="true">
              M
            </span>
            {DIVISION_LABEL[division]}
          </a>
          <nav className={styles.nav} aria-label="Main navigation">
            <a href="/" aria-current={current === "home" ? "page" : undefined}>
              {division === "kitchen" ? "Menu" : "Shop"}
            </a>
            <a href={getAppUrl(other)}>{other === "kitchen" ? "Restaurant" : "Groceries"}</a>
            <a href={getAppUrl("landing")}>Marketplace</a>
          </nav>
          <a className={styles.account} href="/account">
            Account
          </a>
          <CartButton />
        </div>
      </header>
      <main className={styles.main}>{children}</main>
      <footer className={styles.footer}>
        <a href={getAppUrl("landing")}>Makola Marketplace</a> · Houston, Texas ·{" "}
        {/* Staff never sign in on customer sites (ADR-042, Q-34). */}
        <a href={getAppUrl("admin", "/sign-in")}>Staff sign-in</a>
      </footer>
    </>
  );
}
