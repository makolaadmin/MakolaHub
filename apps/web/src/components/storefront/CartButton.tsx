"use client";

import { Minus, Plus, ShoppingCart, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useHoldPageScroll } from "@makola/ui";
import type { CartView } from "@/lib/cart/cart";
import { formatCents } from "@/lib/catalogue/paths";
import { CART_EVENT, CART_OPEN_EVENT, cartRequest } from "./cart-client";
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

/** The count last shown on this site, so coming back with more in the cart pops the badge too. */
const SEEN = "makola:cart-count";

function countChanged(count: number): boolean {
  try {
    const seen = window.sessionStorage.getItem(SEEN);
    window.sessionStorage.setItem(SEEN, String(count));
    return seen !== null && seen !== String(count);
  } catch {
    return false;
  }
}

/**
 * The global cart (ADR-049): the same cart on the landing page, Makola Kitchen and
 * Makola Store. Opens a side panel in the style of Admin's (UI_UX §2.10) with the items
 * and one red Checkout, which takes everything to the one checkout (ADR-057). `rich` (the landing header, UI_UX §2.7) matches the account
 * button beside it: a cart in a quiet circle, "Cart" and what is in it so far, with a
 * red count only when there is something in the cart.
 */
export function CartButton({ className, rich = false }: { className?: string; rich?: boolean }) {
  const [cart, setCart] = useState<CartView | null>(null);
  const [pop, setPop] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const onChange = (event: Event) => {
      const next = (event as CustomEvent<CartView>).detail;
      // A refresh with the same count must not cut a running pop short.
      if (countChanged(next.count)) setPop(true);
      setCart(next);
    };
    // Back from another site restores the page as it was left: ask for the cart again.
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) void cartRequest();
    };
    const onOpen = () => {
      if (dialog.current?.open) return;
      dialog.current?.showModal();
      setOpen(true);
    };
    window.addEventListener(CART_EVENT, onChange);
    window.addEventListener(CART_OPEN_EVENT, onOpen);
    window.addEventListener("pageshow", onShow);
    void cartRequest();
    return () => {
      window.removeEventListener(CART_EVENT, onChange);
      window.removeEventListener(CART_OPEN_EVENT, onOpen);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);

  // Every way out (×, Escape, the backdrop) ends in the dialog's own close event.
  useHoldPageScroll(open);

  const change = useCallback(async (body: Record<string, unknown>) => {
    setBusy(true);
    const result = await cartRequest(body);
    setMessage(result.ok ? null : result.message);
    setBusy(false);
  }, []);

  const count = cart?.count ?? 0;
  const groups = cart?.groups ?? [];
  const total = groups.reduce((sum, group) => sum + group.subtotalCents, 0);
  // What Checkout takes: every division that sells online. The rest stays in the cart.
  const payable = groups.filter((group) => group.checkoutUrl);
  const checkoutUrl = payable[0]?.checkoutUrl ?? null;
  return (
    <>
      <button
        type="button"
        className={`${rich ? styles.rich : styles.trigger} ${className ?? ""}`}
        onClick={() => {
          void cartRequest();
          dialog.current?.showModal();
          setOpen(true);
        }}
        // WCAG 2.5.3: the name starts with the words on the button.
        aria-label={`Cart${rich ? ` ${formatCents(total)}` : ""}, ${count} ${count === 1 ? "item" : "items"}`}
        data-testid="cart-button"
      >
        {rich ? (
          <>
            <span className={styles.richIcon} aria-hidden="true">
              <ShoppingCart strokeWidth={2} />
              {/* Keyed by the count, so it pops each time that changes (not on arrival). */}
              {count > 0 ? (
                // Drawn by the style sheet: the button's name says the count after the amount.
                <span
                  key={count}
                  className={styles.badge}
                  data-count={count > 99 ? "99+" : count}
                  data-pop={pop ? "" : undefined}
                />
              ) : null}
            </span>
            <span className={styles.richText} aria-hidden="true">
              <small>Cart</small>
              {formatCents(total)}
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
        onClose={() => setOpen(false)}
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
              <X aria-hidden="true" />
            </button>
          </div>

          <div className={styles.panelBody} aria-busy={busy}>
            {message ? (
              <p className={styles.error} role="alert">
                {message}
              </p>
            ) : null}
            {cart && cart.removed > 0 ? (
              <p className={styles.notice}>Some items can&apos;t be ordered right now.</p>
            ) : null}
            {count === 0 ? (
              <div className={styles.empty}>
                <ShoppingCart strokeWidth={1.5} aria-hidden="true" />
                <p>Your cart is empty.</p>
              </div>
            ) : (
              <>
                {groups.map((group) => (
                  <section key={group.division} className={styles.group} aria-label={group.label}>
                    {/* Named only when there is something to tell apart. */}
                    {groups.length > 1 || !group.checkoutUrl ? (
                      <h3 className={styles.groupTitle}>
                        {group.division}
                        {group.checkoutUrl ? null : <span>Checkout opens soon</span>}
                      </h3>
                    ) : null}
                    <ul className={styles.lines}>
                      {group.lines.map((line) => (
                        <li key={line.key} className={styles.line}>
                          <a href={line.href} className={styles.thumb} tabIndex={-1} aria-hidden="true">
                            {line.imageUrl ? (
                              // Storage images are already sized (900px WebP).
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={line.imageUrl} alt="" width={64} height={64} loading="lazy" />
                            ) : (
                              line.name.charAt(0)
                            )}
                          </a>
                          <div className={styles.lineBody}>
                            <a href={line.href} className={styles.lineName}>
                              {line.name}
                            </a>
                            {line.variantName || line.modifiers.length > 0 ? (
                              <span className={styles.lineMeta}>
                                {[line.variantName, ...line.modifiers].filter(Boolean).join(" · ")}
                              </span>
                            ) : null}
                          </div>
                          <div className={styles.lineEnd}>
                            <span>{formatCents(line.lineCents)}</span>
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
                                {line.quantity > 1 ? <Minus aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                              </button>
                              <span>{line.quantity}</span>
                              <button
                                type="button"
                                disabled={busy || line.quantity >= 99}
                                aria-label={`Add one ${line.name}`}
                                onClick={() => change({ action: "set", key: line.key, quantity: line.quantity + 1 })}
                              >
                                <Plus aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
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
              </>
            )}
          </div>

          {checkoutUrl ? (
            <div className={styles.panelFoot}>
              <p>
                <span>Subtotal</span>
                <span>{formatCents(payable.reduce((sum, group) => sum + group.subtotalCents, 0))}</span>
              </p>
              <a
                className={styles.checkout}
                href={checkoutUrl}
                onClick={(event) => {
                  // Already there: the page behind has followed the cart, so just close.
                  if (window.location.href.split(/[?#]/)[0] !== checkoutUrl) return;
                  event.preventDefault();
                  dialog.current?.close();
                }}
              >
                Checkout
              </a>
            </div>
          ) : null}
        </div>
      </dialog>
    </>
  );
}
