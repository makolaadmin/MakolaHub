"use client";

import { ChevronRight, Minus, Plus, Trash2 } from "lucide-react";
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
 * The − n + that replaces the + once the pack is in the cart. As high as the +, and it grows
 * towards the price, so nothing on the card moves. The trash can takes the last one out.
 */
function Stepper({
  name,
  quantity,
  most,
  busy,
  onChange,
}: {
  name: string;
  quantity: number;
  most: number;
  busy: boolean;
  /** `capped`: a typed number was more than `most` and was lowered to it. */
  onChange: (quantity: number, capped?: boolean) => void;
}) {
  return (
    <div className={styles.stepper} role="group" aria-label={`${name} in cart`}>
      <button
        type="button"
        disabled={busy}
        aria-label={quantity > 1 ? `Remove one ${name}` : `Remove ${name} from cart`}
        onClick={() => onChange(quantity - 1)}
      >
        {quantity > 1 ? <Minus aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
      </button>
      {/* The number can be typed in; 0 takes it out. */}
      <QuantityInput
        value={quantity}
        min={0}
        max={most}
        label={`Quantity of ${name} in cart`}
        disabled={busy}
        onCommit={onChange}
        announce={`${quantity} in cart`}
      />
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

/** The card's one action: +, the stepper, or › to choose a pack. Nothing when it cannot be added. */
export function CardAction({ item }: { item: CatalogueItem }) {
  const cart = useStoreCart();
  const available = item.variants.filter((v) => v.isAvailable);
  if (!item.orderableOnline || available.length === 0) return null;
  if (item.variants.length > 1) {
    return (
      <a
        className={`${styles.addButton} ${styles.packButton}`}
        href={productPath("store", item.slug)}
        aria-label={`Choose a pack, ${item.name}`}
        title="Choose a pack"
      >
        <ChevronRight aria-hidden="true" />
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
      aria-label={`Add to cart, ${item.name}`}
      title="Add to cart"
      onClick={() =>
        void cart.add(item.offeringId, pack.variantId, 1, {
          name: item.name,
          detail: variantLabel(item, pack.variantId) ?? undefined,
          imageUrl: item.imageUrl,
        })
      }
    >
      <Plus aria-hidden="true" />
    </button>
  );
}

/**
 * A product on a Store shelf (ADR-101; owner's choice, 2026-12-24): the look of the landing
 * page's Market favorites, a square photo to the card's edges, then the name, the brand and pack
 * only when there is one, and the price with a round + beside it, held to the foot so they line
 * up across a row. What a customer must know first (an offer, low stock) is on the photo.
 */
export function StoreProductCard({ item, eager = false }: { item: CatalogueItem; eager?: boolean }) {
  const href = productPath("store", item.slug);
  const weighed = !item.orderableOnline;
  // Sold by weight, the price already says "/ lb".
  const pack = item.variants.length === 1 && !weighed ? variantLabel(item, item.variants[0]!.variantId) : null;
  const low = item.variants.length === 1 ? item.variants[0]!.left : null;
  const note = weighed ? "In store only" : item.variants.every((v) => !v.isAvailable) ? "Sold out" : null;
  return (
    <article className={styles.card}>
      <span className={styles.cardMedia}>
        {item.imageUrl ? (
          // Storage images are already sized (900px WebP).
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.imageUrl} alt="" loading={eager ? "eager" : "lazy"} width={450} height={450} />
        ) : (
          <span className={styles.cardInitial} aria-hidden="true">
            {item.name.charAt(0)}
          </span>
        )}
        <span className={styles.cardTags}>
          {item.offerLabel || item.fromWasCents !== null ? (
            <span className={styles.offerBadge}>{item.offerLabel ?? "Sale"}</span>
          ) : null}
          {note ? <span className={styles.cardNote}>{note}</span> : null}
          {!note && low !== null && low > 0 ? <span className={styles.cardLow}>Only {low} left</span> : null}
        </span>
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
        {/* Held to the foot of the card, so the prices and the buttons line up across a row. */}
        <div className={styles.cardFoot}>
          <p className={styles.cardPrice}>
            {item.fromWasCents !== null ? (
              <s>
                <span className={styles.srOnly}>Was </span>
                {formatCents(item.fromWasCents)}
              </s>
            ) : null}
            <span>
              {item.variants.length > 1 ? <small>From </small> : null}
              {formatCents(item.fromPriceCents)}
              {weighed && item.variants[0] ? <small> / {item.variants[0].unit}</small> : null}
            </span>
          </p>
          <CardAction item={item} />
        </div>
      </div>
    </article>
  );
}
