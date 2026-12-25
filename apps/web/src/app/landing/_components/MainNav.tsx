import styles from "../landing.module.css";

/** One row of plain links in the header (ADR-049). Product filters live with the products. */
export function MainNav({ links }: { links: ReadonlyArray<{ label: string; href: string }> }) {
  return (
    <nav className={styles.nav} aria-label="Main navigation">
      {links.map((item) => (
        <a key={item.label} href={item.href}>
          {item.label}
        </a>
      ))}
    </nav>
  );
}
