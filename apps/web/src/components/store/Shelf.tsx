import type { CatalogueItem } from "@/lib/catalogue/catalogue";
import { StoreProductCard } from "./StoreProductCard";
import styles from "./store.module.css";

/**
 * A row of products with a title and View all (ADR-101): the home page's shelves
 * and "More from" under a product. The cards wrap; they never scroll sideways.
 */
export function Shelf({
  title,
  href,
  items,
  id,
  total,
}: {
  title: string;
  href: string;
  items: readonly CatalogueItem[];
  /** An anchor, so the landing page's category links land on the shelf. */
  id?: string;
  /** How many the whole shelf has, when more than shown. */
  total?: number;
}) {
  const headingId = `${id ?? title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-title`;
  return (
    <section className={styles.shelfRow} id={id} aria-labelledby={headingId}>
      <div className={styles.rowHead}>
        <h2 id={headingId}>{title}</h2>
        <a className={styles.viewAll} href={href}>
          View all{total !== undefined && total > items.length ? ` ${total}` : ""}
          <span className={styles.srOnly}> {title}</span>
        </a>
      </div>
      <ul className={styles.row}>
        {items.map((item) => (
          <li key={item.offeringId}>
            <StoreProductCard item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}
