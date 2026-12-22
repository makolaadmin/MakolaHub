import type { CatalogueItem } from "@/lib/catalogue/catalogue";
import { formatCents, productUrl } from "@/lib/catalogue/paths";
import styles from "./storefront.module.css";

/** A product tile linking to its page on its division's site. No add-to-cart here (ADR-049). */
export function ProductCard({ item, showDivision = false }: { item: CatalogueItem; showDivision?: boolean }) {
  const weighted = !item.orderableOnline;
  const unit = item.variants[0]?.unit;
  return (
    <a className={styles.card} href={productUrl(item.division, item.slug)} data-division={item.division}>
      <span className={styles.cardMedia}>
        {item.imageUrl ? (
          // Storage images are already sized (900px WebP).
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.imageUrl} alt={item.imageAlt} loading="lazy" width={450} height={450} />
        ) : (
          <span className={styles.cardInitial} aria-hidden="true">
            {item.name.charAt(0)}
          </span>
        )}
        {showDivision && (
          <span className={styles.badge} data-division={item.division}>
            {item.division === "kitchen" ? "Kitchen" : "Store"}
          </span>
        )}
      </span>
      <span className={styles.cardBody}>
        <span className={styles.cardName}>{item.name}</span>
        <span className={styles.cardPrice}>
          {item.variants.length > 1 ? "From " : ""}
          {formatCents(item.fromPriceCents)}
          {weighted && unit ? ` / ${unit}` : ""}
        </span>
        {weighted && <span className={styles.cardCta}>In store only</span>}
      </span>
    </a>
  );
}
