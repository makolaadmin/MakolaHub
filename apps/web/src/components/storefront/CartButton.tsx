"use client";

import { ShoppingCart } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CartView } from "@/lib/cart/cart";
import { formatCents } from "@/lib/catalogue/paths";
import { CART_EVENT, cartRequest } from "./cart-client";
import styles from "./cart.module.css";

function BagIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 7h12l-1 13H7L6 7Z" />
      <path d="M9 7a3 3 0 0 1 6 0" />
    </svg>
  );
}

/**
 * The global cart (ADR-049): the same cart on the landing page, Makola Kitchen and
 * Makola Store. Opens a panel listing each division's items; checkout happens on
 * each division's own site. `rich` (the landing header, UI_UX §2.7) is a red circle
 * with a shopping cart and a count badge.
 */
export function CartButton({ className, rich = false }: { className?: string; rich?: boolean }) {
  const [cart, setCart] = useState<CartView | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const onChange = (event: Event) => setCart((event as CustomEvent<CartView>).detail);
    window.addEventListener(CART_EVENT, onChange);
    void cartRequest();
    return () => window.removeEventListener(CART_EVENT, onChange);
  }, []);

  const change = useCallback(async (body: Record<string, unknown>) => {
    setBusy(true);
    const result = await cartRequest(body);
    setMessage(result.ok ? null : result.message);
    setBusy(false);
  }, []);

  const count = cart?.count ?? 0;
  return (
    <>
      <button
        type="button"
        className={`${rich ? styles.rich : styles.trigger} ${className ?? ""}`}
        onClick={() => {
          void cartRequest();
          dialog.current?.showModal();
        }}
        aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}
        data-testid="cart-button"
      >
        {rich ? (
          <>
            <ShoppingCart className={styles.richIcon} strokeWidth={2.2} aria-hidden="true" />
            {/* Keyed by the count, so the badge pops each time it changes. */}
            <span key={count} className={styles.badge} aria-hidden="true">
              {count}
            </span>
          </>
        ) : (
          <>
            <BagIcon />
            <span>Cart</span>
            <span className={styles.count} aria-hidden="true">
              {count}
            </span>
          </>
        )}
      </button>
      <dialog
        ref={dialog}
        className={styles.panel}
        aria-labelledby="cart-title"
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current?.close();
        }}
      >
        <div className={styles.panelInner}>
          <div className={styles.panelHead}>
            <h2 id="cart-title">Your cart</h2>
            <button
              type="button"
              className={styles.close}
              onClick={() => dialog.current?.close()}
              aria-label="Close cart"
            >
              ×
            </button>
          </div>
          <p className={styles.shared}>One cart across Makola Marketplace, Makola Kitchen and Makola Store.</p>
          {message && (
            <p className={styles.error} role="alert">
              {message}
            </p>
          )}
          {cart && cart.removed > 0 && (
            <p className={styles.notice}>Some items are no longer available online and were left out.</p>
          )}
          {count === 0 ? (
            <div className={styles.empty}>
              <p>Your cart is empty.</p>
              <p>Browse the menu or the store, then add items from any product page.</p>
            </div>
          ) : (
            <div className={styles.groups} aria-busy={busy}>
              {cart?.groups.map((group) => (
                <section key={group.division} className={styles.group} aria-label={group.label}>
                  <h3 className={styles.groupTitle} data-division={group.division}>
                    {group.label}
                  </h3>
                  <ul className={styles.lines}>
                    {group.lines.map((line) => (
                      <li key={line.key} className={styles.line}>
                        <a href={line.href} className={styles.thumb} tabIndex={-1} aria-hidden="true">
                          {line.imageUrl && (
                            // Storage images are already sized (900px WebP).
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={line.imageUrl} alt="" width={56} height={56} loading="lazy" />
                          )}
                        </a>
                        <div className={styles.lineBody}>
                          <a href={line.href} className={styles.lineName}>
                            {line.name}
                          </a>
                          {(line.variantName || line.modifiers.length > 0) && (
                            <span className={styles.lineMeta}>
                              {[line.variantName, ...line.modifiers].filter(Boolean).join(" · ")}
                            </span>
                          )}
                          <div className={styles.stepper}>
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`Remove one ${line.name}`}
                              onClick={() =>
                                change(
                                  line.quantity > 1
                                    ? { action: "set", key: line.key, quantity: line.quantity - 1 }
                                    : { action: "remove", key: line.key },
                                )
                              }
                            >
                              −
                            </button>
                            <span aria-label="Quantity">{line.quantity}</span>
                            <button
                              type="button"
                              disabled={busy || line.quantity >= 99}
                              aria-label={`Add one ${line.name}`}
                              onClick={() => change({ action: "set", key: line.key, quantity: line.quantity + 1 })}
                            >
                              +
                            </button>
                          </div>
                        </div>
                        <span className={styles.linePrice}>{formatCents(line.lineCents)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className={styles.groupFoot}>
                    <span>Subtotal</span>
                    <strong>{formatCents(group.subtotalCents)}</strong>
                  </div>
                  <p className={styles.checkoutNote}>
                    Online checkout for {group.label} opens soon. Tax and fees are added at checkout.
                  </p>
                  <a className={styles.continue} href={group.siteUrl}>
                    Continue shopping at {group.label}
                  </a>
                </section>
              ))}
              <button
                type="button"
                className={styles.clear}
                disabled={busy}
                onClick={() => change({ action: "clear" })}
              >
                Empty cart
              </button>
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}
