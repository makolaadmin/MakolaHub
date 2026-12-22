import { navItems } from "../content";
import styles from "../landing.module.css";

/** One row of plain links in the header (ADR-049). Product filters live with the products. */
export function MainNav({ restaurantUrl, groceriesUrl }: { restaurantUrl: string; groceriesUrl: string }) {
  return (
    <nav className={styles.nav} aria-label="Main navigation">
      {navItems.map((item) => (
        <a
          key={item.label}
          href={typeof item.href === "string" ? item.href : item.href.app === "kitchen" ? restaurantUrl : groceriesUrl}
        >
          {item.label}
        </a>
      ))}
    </nav>
  );
}
