import styles from "../landing.module.css";

/** One row of plain links in the header (ADR-049). Product filters live with the products. */
export function MainNav({ links }: { links: ReadonlyArray<{ label: string; href: string }> }) {
  return (
    <nav className={styles.nav} aria-label="Main navigation">
      {links.map((item, i) => (
        <a key={`${i}-${item.href}`} href={item.href}>
          {item.label}
        </a>
      ))}
    </nav>
  );
}
