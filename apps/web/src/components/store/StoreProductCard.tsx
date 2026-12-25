"use client";

import { Minus, Plus, Trash2 } from "lucide-react";
import type { CatalogueItem } from "@/lib/catalogue/catalogue";
import { formatCents, productPath } from "@/lib/catalogue/paths";
import { variantLabel } from "@/lib/catalogue/shop";
import { cappedMessage, QuantityInput } from "@/components/storefront/QuantityInput";
import { MOST_IN_CART, useStoreCart } from "./StoreCart";
import styles from "./store.module.css";

/** The most a customer may have of a pack: the cart's limit, or what is left when it runs low. */
export function mostOf(left: number | null): number {
  return Math.min(MOST_IN_CART, left ?? MOST_IN_CART);
}

/**
 * The − n + that replaces Add once the pack is in the cart. Same size as Add, so
 * nothing on the card moves. The trash can takes the last one out.
 */
export function Stepper({
  name,
  quantity,
  most,
  busy,
  onChange,
  className,
}: {
  name: string;
  quantity: number;
  most: number;
  busy: boolean;
  /** `capped`: a typed number was more than `most` and was lowered to it. */
  onChange: (quantity: number, capped?: boolean) => void;
  className?: string;
}) {
  return (
    <div className={`${styles.stepper} ${className ?? ""}`} role="group" aria-label={`${name} in cart`}>
      <button
        type="button"
        disabled={busy}
        aria-label={quantity > 1 ? `Remove one ${name}` : `Remove ${name} from cart`}
        onClick={() => onChange(quantity - 1)}
      >
        {quantity > 1 ? <Minus aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
      </button>
      {/* The number can be typed in (0 takes it out); the words beside it focus it. */}
      <label className={styles.stepperCount}>
        <QuantityInput
          value={quantity}
          min={0}
          max={most}
          label={`Quantity of ${name} in cart`}
          disabled={busy}
          onCommit={onChange}
          announce={`${quantity} in cart`}
        />
        <span aria-hidden="true">in cart</span>
      </label>
      <button
        type="button"
        disabled={busy || quantity >= most}
        aria-label={`Add one ${name}`}
        onClick={() => onChange(quantity + 1)}
      >
        <Plus aria-hidden="true" />
      </button>
    </div>
  );
}

/** The card's one action: Add, the stepper, Choose a pack, or why it cannot be added. */
function CardAction({ item }: { item: CatalogueItem }) {
  const cart = useStoreCart();
  const available = item.variants.filter((v) => v.isAvailable);
  if (!item.orderableOnline) return <span className={styles.cardNote}>In store only</span>;
  if (available.length === 0) return <span className={styles.cardNote}>Sold out</span>;
  if (item.variants.length > 1) {
    return (
      <a className={`${styles.addButton} ${styles.packButton}`} href={productPath("store", item.slug)}>
        Choose a pack
      </a>
    );
  }
  const pack = available[0]!;
  const quantity = cart.quantity(item.offeringId, pack.variantId);
  if (quantity > 0) {
    return (
      <Stepper
        name={item.name}
        quantity={quantity}
        most={mostOf(pack.left)}
        busy={cart.busy(item.offeringId, pack.variantId)}
        onChange={(next, capped) =>
          void cart.set(item.offeringId, pack.variantId, next, capped ? cappedMessage(pack.left) : undefined)
        }
      />
    );
  }
  return (
    <button
      type="button"
      className={styles.addButton}
      disabled={cart.busy(item.offeringId, pack.variantId)}
      // WCAG 2.5.3: the name starts with the words on the button.
      aria-label={`Add to cart, ${item.name}`}
      onClick={() =>
        void cart.add(item.offeringId, pack.variantId, 1, {
          name: item.name,
          detail: variantLabel(item, pack.variantId) ?? undefined,
          imageUrl: item.imageUrl,
        })
      }
    >
      Add to cart
    </button>
  );
}

/**
 * A product on a Store shelf (ADR-101; design I1, 2026-12-24): a tall photo, the
 * brand and pack only when there is one, the name, then the price (with low stock
 * beside it) and a full-width Add to cart held to the foot, so they line up across a row.
 */
export function StoreProductCard({ item, eager = false }: { item: CatalogueItem; eager?: boolean }) {
  const href = productPath("store", item.slug);
  const weighed = !item.orderableOnline;
  // Sold by weight, the price already says "/ lb".
  const pack = item.variants.length === 1 && !weighed ? variantLabel(item, item.variants[0]!.variantId) : null;
  const low = item.variants.length === 1 ? item.variants[0]!.left : null;
  return (
    <article className={styles.card}>
      <span className={styles.cardMedia}>
        {item.imageUrl ? (
          // Storage images are already sized (900px WebP).
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.imageUrl} alt="" loading={eager ? "eager" : "lazy"} width={300} height={375} />
        ) : (
          <span className={styles.cardInitial} aria-hidden="true">
            {item.name.charAt(0)}
          </span>
        )}
        {item.offerLabel || item.fromWasCents !== null ? (
          <span className={styles.offerBadge}>{item.offerLabel ?? "Sale"}</span>
        ) : null}
      </span>
      <div className={styles.cardBody}>
        {item.brand ? <p className={styles.cardBrand}>{item.brand}</p> : null}
        <h3 className={styles.cardName}>
          {/* Stretched over the card: the photo and name open the product. */}
          <a href={href}>{item.name}</a>
        </h3>
        {pack || item.variants.length > 1 ? (
          <p className={styles.cardPack}>{pack ?? `${item.variants.length} packs`}</p>
        ) : null}
        {/* Held to the foot of the card with the button, so both line up across a row. */}
        <p className={styles.cardPrice}>
          <span>
            {item.variants.length > 1 ? <small>From </small> : null}
            {formatCents(item.fromPriceCents)}
            {weighed && item.variants[0] ? <small> / {item.variants[0].unit}</small> : null}
          </span>
          {item.fromWasCents !== null ? (
            <s>
              <span className={styles.srOnly}>Was </span>
              {formatCents(item.fromWasCents)}
            </s>
          ) : null}
          {/* On the price's line, at the right, rather than a line of its own. */}
          {low !== null && low > 0 ? <em className={styles.cardLow}>Only {low} left</em> : null}
        </p>
      </div>
      <div className={styles.cardAction}>
        <CardAction item={item} />
      </div>
    </article>
  );
}
