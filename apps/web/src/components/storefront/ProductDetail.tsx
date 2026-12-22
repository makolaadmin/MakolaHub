import { notFound } from "next/navigation";
import { getProduct } from "@/lib/catalogue/catalogue";
import { DIVISION_LABEL, formatCents, isSlug, type DivisionCode } from "@/lib/catalogue/paths";
import { AddToCart } from "./AddToCart";
import { StorefrontShell } from "./StorefrontShell";
import styles from "./storefront.module.css";

/** A product page on its division's site, the target of every product link (ADR-049). */
export async function ProductDetail({ division, slug }: { division: DivisionCode; slug: string }) {
  const product = isSlug(slug) ? await getProduct(division, slug) : null;
  if (!product) notFound();
  const { item, modifierGroups } = product;
  const weighted = !item.orderableOnline;
  const unit = item.variants[0]?.unit;
  return (
    <StorefrontShell division={division}>
      <nav className={styles.crumbs} aria-label="Breadcrumb">
        <a href="/">{division === "kitchen" ? "Menu" : "Shop"}</a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{item.name}</span>
      </nav>
      <article className={styles.product}>
        <div className={styles.productMedia}>
          {item.imageUrl && (
            // Storage images are already sized (900px WebP).
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.imageUrl} alt={item.imageAlt} width={900} height={900} />
          )}
        </div>
        <div className={styles.productInfo}>
          <span className={styles.divisionTag} data-division={division}>
            {DIVISION_LABEL[division]}
          </span>
          <h1>{item.name}</h1>
          <span className={styles.productPrice}>
            {item.variants.length > 1 ? "From " : ""}
            {formatCents(item.fromPriceCents)}
            {weighted && unit ? ` / ${unit}` : ""}
          </span>
          {item.description && <p className={styles.productDescription}>{item.description}</p>}
          <AddToCart offeringId={item.offeringId} variants={item.variants} modifierGroups={modifierGroups} />
        </div>
      </article>
    </StorefrontShell>
  );
}

export async function productMetadata(division: DivisionCode, slug: string) {
  const product = isSlug(slug) ? await getProduct(division, slug) : null;
  if (!product) return { title: DIVISION_LABEL[division] };
  return {
    title: `${product.item.name} | ${DIVISION_LABEL[division]}`,
    description: product.item.description ?? undefined,
  };
}
