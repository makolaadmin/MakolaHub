"use client";

import { Check, Minus, Plus, ZoomIn } from "lucide-react";
import { useId, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import type { CatalogueItem } from "@/lib/catalogue/catalogue";
import { formatCents, productPath } from "@/lib/catalogue/paths";
import { variantLabel } from "@/lib/catalogue/shop";
import { QuantityInput } from "@/components/storefront/QuantityInput";
import { nowCents, wasCents } from "@/lib/catalogue/pricing";
import { CART_OPEN_EVENT } from "@/components/storefront/cart-client";
import { useStoreCart } from "./StoreCart";
import { CardAction, mostOf } from "./StoreProductCard";
import styles from "./store.module.css";

/** The photos to show for a pack: its own photo first, then the product's. */
function photosFor(item: CatalogueItem, variantId: string) {
  const own = item.variants.find((v) => v.variantId === variantId)?.imageUrl;
  const product =
    item.gallery.length > 0 ? item.gallery : item.imageUrl ? [{ url: item.imageUrl, alt: item.imageAlt }] : [];
  return own ? [{ url: own, alt: item.imageAlt }, ...product] : product;
}

/** How much the round magnifier enlarges. */
const LOUPE_ZOOM = 2.5;
/** How far an arrow key moves the magnifier, in pixels. */
const LOUPE_STEP = 24;

/**
 * Click to zoom with a round magnifier (UI_UX §5.10, Z2 + Z3): a click, tap or Enter puts a
 * round magnifier where it was pressed (the middle for Enter); it follows the pointer, a finger
 * drags it, arrow keys move it, and a second click, leaving the photo or Escape takes it away.
 * The photo never moves. The page gives it a key per photo, so another photo starts without it.
 */
function ZoomPhoto({ url, alt, name }: { url: string; alt: string; name: string }) {
  const [zoomed, setZoomed] = useState(false);
  const loupe = useRef<HTMLSpanElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  const at = useRef({ x: 0, y: 0 });

  /** Puts the magnifier's middle at (x, y) in the photo and shows what is under it, enlarged. */
  const aim = (box: HTMLElement, x: number, y: number) => {
    const lens = loupe.current;
    const img = picture.current;
    if (!lens || !img) return;
    const width = box.clientWidth;
    const height = box.clientHeight;
    const px = Math.max(0, Math.min(width, x));
    const py = Math.max(0, Math.min(height, y));
    at.current = { x: px, y: py };
    // The photo covers its square (object-fit: cover): where it is drawn, and how big.
    const scale = Math.max(width / (img.naturalWidth || width), height / (img.naturalHeight || height));
    const drawnW = (img.naturalWidth || width) * scale;
    const drawnH = (img.naturalHeight || height) * scale;
    const offsetX = (width - drawnW) / 2;
    const offsetY = (height - drawnH) / 2;
    const r = lens.offsetWidth / 2;
    lens.style.transform = `translate(${px - r}px, ${py - r}px)`;
    lens.style.backgroundSize = `${drawnW * LOUPE_ZOOM}px ${drawnH * LOUPE_ZOOM}px`;
    lens.style.backgroundPosition = `${r - (px - offsetX) * LOUPE_ZOOM}px ${r - (py - offsetY) * LOUPE_ZOOM}px`;
  };
  const aimAt = (event: PointerEvent<HTMLButtonElement> | MouseEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    aim(event.currentTarget, event.clientX - box.left, event.clientY - box.top);
  };

  return (
    <button
      type="button"
      className={styles.zoom}
      aria-pressed={zoomed}
      aria-label={`Zoom in on the photo of ${name}`}
      onClick={(event) => {
        if (!zoomed) {
          // A key press has no pointer: the magnifier starts in the middle.
          if (event.detail === 0)
            aim(event.currentTarget, event.currentTarget.clientWidth / 2, event.currentTarget.clientHeight / 2);
          else aimAt(event);
        }
        setZoomed((z) => !z);
      }}
      onPointerMove={(event) => {
        if (zoomed) aimAt(event);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setZoomed(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setZoomed(false);
          return;
        }
        const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (!zoomed || !move) return;
        event.preventDefault();
        aim(event.currentTarget, at.current.x + move[0]! * LOUPE_STEP, at.current.y + move[1]! * LOUPE_STEP);
      }}
    >
      {/* Storage images are already sized (900px WebP). */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={picture} src={url} alt={alt} width={600} height={600} />
      <span ref={loupe} className={styles.loupe} style={{ backgroundImage: `url("${url}")` }} aria-hidden="true" />
      {/* A small magnifier, no words: shown on hover with a mouse, always on a touch screen. */}
      <span className={styles.zoomHint} aria-hidden="true">
        <ZoomIn />
      </span>
    </button>
  );
}

/** A step's small tick: light until the customer has done it, then black. */
function StepTitle({ done, children }: { done: boolean; children: ReactNode }) {
  return (
    <>
      {/* No numbers (owner, 2026-12-24): a light tick until it is chosen, then black. */}
      <span className={styles.stepNumber} data-done={done ? "" : undefined} aria-hidden="true">
        <Check />
      </span>
      {children}
    </>
  );
}

/**
 * Goes well with (owner's pick of four designs, 2026-12-27): a few products under the buy card,
 * each added in one tap, so the side beside the photo is not left empty when there is no pack to choose.
 */
function GoesWell({ items }: { items: readonly CatalogueItem[] }) {
  const id = useId();
  if (items.length === 0) return null;
  return (
    <section className={styles.pairs} aria-labelledby={id}>
      <h2 id={id}>Goes well with</h2>
      <ul>
        {items.map((item) => {
          const pack = item.variants.length === 1 ? variantLabel(item, item.variants[0]!.variantId) : null;
          return (
            <li key={item.offeringId}>
              <span className={styles.pairPhoto}>
                {item.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.imageUrl} alt="" width={52} height={52} loading="lazy" />
                ) : (
                  <span aria-hidden="true">{item.name.charAt(0)}</span>
                )}
              </span>
              <p className={styles.pairName}>
                {/* Stretched over the row, as on a card: the photo and name open the product. */}
                <a href={productPath("store", item.slug)}>{item.name}</a>
                {pack ? <small>{pack}</small> : null}
              </p>
              <p className={styles.pairPrice}>
                {item.variants.length > 1 ? <small>From </small> : null}
                {formatCents(item.fromPriceCents)}
              </p>
              <CardAction item={item} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

interface ProductViewProps {
  item: CatalogueItem;
  /** Its brand's page (ADR-150); null when the brand is hidden or there is none. */
  brandHref: string | null;
  /** Goes well with: what to offer under the buy card; empty for a product with several packs. */
  pairs: readonly CatalogueItem[];
}

/**
 * The buying half of a Store product's page (ADR-101): the photos, then one card in
 * segments (UI_UX §5.10, P1): Pack when there are several, how many with the total,
 * and one red Add to cart. Kept clean (owner, 2026-12-24): no text the header already
 * gives (pickup place and hours) and no stock line unless it is running low.
 * The server prices the cart; the price here is the catalogue's, the same one the cart shows.
 */
export function ProductView({ item, brandHref, pairs }: ProductViewProps) {
  const cart = useStoreCart();
  const first = item.variants.find((v) => v.isAvailable && v.isDefault) ?? item.variants.find((v) => v.isAvailable);
  const [variantId, setVariantId] = useState((first ?? item.variants[0])!.variantId);
  const [photo, setPhoto] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [counted, setCounted] = useState(false);
  const id = useId();

  const variant = item.variants.find((v) => v.variantId === variantId)!;
  const photos = photosFor(item, variantId);
  const main = photos[Math.min(photo, photos.length - 1)];
  const most = mostOf(variant.left);
  const inCart = cart.quantity(item.offeringId, variantId);
  const room = Math.max(0, most - inCart);
  const was = wasCents(variant);
  const canBuy = item.orderableOnline && variant.isAvailable && room > 0;
  const count = canBuy ? Math.min(quantity, room) : 0;
  const several = item.variants.length > 1;

  // Only when it matters: sold out is on the button already.
  const low = variant.isAvailable && variant.left !== null ? `Only ${variant.left} left` : null;

  return (
    <div className={styles.product}>
      <div className={styles.gallery}>
        <div className={styles.galleryMain}>
          {main ? (
            <ZoomPhoto key={`${main.url}-${photo}`} url={main.url} alt={main.alt} name={item.name} />
          ) : (
            <span className={styles.cardInitial} aria-hidden="true">
              {item.name.charAt(0)}
            </span>
          )}
          {variant.offerLabel || was !== null ? (
            <span className={styles.offerBadge}>{variant.offerLabel ?? "Sale"}</span>
          ) : null}
        </div>
        {photos.length > 1 ? (
          <ul className={styles.thumbs} aria-label="Photos">
            {photos.map((p, i) => (
              <li key={`${p.url}-${i}`}>
                <button
                  type="button"
                  aria-pressed={i === photo}
                  aria-label={`Photo ${i + 1} of ${photos.length}`}
                  onClick={() => setPhoto(i)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt="" width={80} height={80} loading="lazy" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className={styles.buy}>
        {item.brand ? (
          <p className={styles.productBrand}>{brandHref ? <a href={brandHref}>{item.brand}</a> : item.brand}</p>
        ) : null}
        <h1 className={styles.productName}>{item.name}</h1>
        <p className={styles.productPrice}>
          <span>{formatCents(nowCents(variant))}</span>
          {!item.orderableOnline ? <small> / {variant.unit}</small> : null}
          {was !== null ? (
            <s>
              <span className={styles.srOnly}>Was </span>
              {formatCents(was)}
            </s>
          ) : null}
          {variant.offerLabel ? <span className={styles.offerNote}>{variant.offerLabel}</span> : null}
        </p>
        {/* By weight, the price already says "/ lb". */}
        {item.orderableOnline && !several && variant.name !== "Regular" ? (
          <p className={styles.packOne}>{variant.name}</p>
        ) : null}
        {item.description ? <p className={styles.productAbout}>{item.description}</p> : null}

        <div className={styles.buyCard}>
          {item.orderableOnline ? (
            <>
              {several ? (
                <fieldset className={styles.buyStep}>
                  <legend className={styles.stepTitle}>
                    {/* A pack is always chosen, so this step starts done. */}
                    <StepTitle done>Pack</StepTitle>
                  </legend>
                  <div className={styles.packList}>
                    {item.variants.map((v) => (
                      <label key={v.variantId} className={styles.pack} data-out={v.isAvailable ? undefined : ""}>
                        <input
                          type="radio"
                          name={`${id}-pack`}
                          value={v.variantId}
                          checked={v.variantId === variantId}
                          disabled={!v.isAvailable}
                          onChange={() => {
                            setVariantId(v.variantId);
                            setPhoto(0);
                            setQuantity(1);
                            setCounted(false);
                          }}
                        />
                        <span>{v.name}</span>
                        <small>{v.isAvailable ? formatCents(nowCents(v)) : "Sold out"}</small>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : null}

              <div className={styles.buyStep}>
                {/* Numbered only when there is more than one step to take. */}
                {several ? (
                  <p className={styles.stepTitle}>
                    <StepTitle done={counted}>Quantity</StepTitle>
                  </p>
                ) : null}
                <div className={styles.howMany}>
                  <div className={styles.quantity} role="group" aria-label="Quantity">
                    <button
                      type="button"
                      aria-label="One fewer"
                      disabled={!canBuy || quantity <= 1}
                      onClick={() => {
                        setQuantity((q) => q - 1);
                        setCounted(true);
                      }}
                    >
                      <Minus aria-hidden="true" />
                    </button>
                    <QuantityInput
                      value={count}
                      min={1}
                      max={Math.max(1, room)}
                      label={`Quantity of ${item.name}`}
                      disabled={!canBuy}
                      className={styles.quantityCount}
                      announce={String(count)}
                      onCommit={(next) => {
                        setQuantity(next);
                        setCounted(true);
                      }}
                    />
                    <button
                      type="button"
                      aria-label="One more"
                      disabled={!canBuy || quantity >= room}
                      onClick={() => {
                        setQuantity((q) => q + 1);
                        setCounted(true);
                      }}
                    >
                      <Plus aria-hidden="true" />
                    </button>
                  </div>
                  {/* At most two short lines beside the 42px box: adding moves nothing. */}
                  <p className={styles.stockNote} aria-live="polite">
                    {low ? <span>{low}</span> : null}
                    {inCart > 0 ? (
                      <span>
                        {inCart} in your cart ·{" "}
                        <button type="button" onClick={() => window.dispatchEvent(new Event(CART_OPEN_EVENT))}>
                          View cart
                        </button>
                      </span>
                    ) : null}
                  </p>
                  <p className={styles.total}>
                    Total <strong>{formatCents(nowCents(variant) * count)}</strong>
                  </p>
                </div>
              </div>

              <div className={styles.buyStep}>
                <button
                  type="button"
                  className={styles.addToCart}
                  disabled={!canBuy || cart.busy(item.offeringId, variantId)}
                  onClick={async () => {
                    // The same card as the shop's cards: what was added, and a way to the cart.
                    const added = await cart.add(item.offeringId, variantId, count, {
                      name: item.name,
                      detail: variantLabel(item, variantId) ?? undefined,
                      imageUrl: variant.imageUrl ?? item.imageUrl,
                    });
                    if (added) {
                      setQuantity(1);
                      setCounted(false);
                    }
                  }}
                >
                  {variant.isAvailable ? (room > 0 ? "Add to cart" : "All we have is in your cart") : "Sold out"}
                </button>
              </div>
            </>
          ) : (
            <div className={styles.buyStep}>
              <p className={styles.counterNote}>Sold by weight at the counter. Visit the store to buy it.</p>
            </div>
          )}
        </div>
        <GoesWell items={pairs} />
      </div>
    </div>
  );
}
