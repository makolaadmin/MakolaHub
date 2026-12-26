"use client";

import { Minus, Plus, ShoppingCart, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Reveal, useExiting, useHoldPageScroll } from "@makola/ui";
import type { CartView, CartViewGroup } from "@/lib/cart/cart";
import { CART_MAX_QUANTITY } from "@/lib/cart/codec";
import { formatCents } from "@/lib/catalogue/paths";
import { lineLabel } from "@/lib/checkout/cart-change";
import { CART_EVENT, CART_OPEN_EVENT, cartRequest } from "./cart-client";
import { cappedMessage, QuantityInput } from "./QuantityInput";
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

const NO_GROUPS: readonly CartViewGroup[] = [];
const NO_UNAVAILABLE: CartView["unavailable"] = [];
/** As long as --motion-close in tokens/base.css. */
const CLOSE_MS = 180;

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
  /**
   * Lines with a change on its way (EVERY for Empty cart), and how many each has
   * queued. Only those lines wait; the others stay as they are (owner report,
   * 2026-12-24), and cartRequest sends the changes one after another.
   */
  const [pending, setPending] = useState<ReadonlyMap<string, number>>(new Map());
  const [message, setMessage] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const closing = useRef(0);

  const show = useCallback(() => {
    const panel = dialog.current;
    if (!panel) return;
    // Asked for again while it was still sliding away.
    window.clearTimeout(closing.current);
    delete panel.dataset.leaving;
    if (!panel.open) panel.showModal();
    setOpen(true);
  }, []);
  /** Slides away first, then closes: every browser keeps a window in front only while it is open. */
  const dismiss = () => {
    const panel = dialog.current;
    if (!panel?.open || panel.dataset.leaving !== undefined) return;
    panel.dataset.leaving = "";
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    closing.current = window.setTimeout(
      () => {
        delete panel.dataset.leaving;
        panel.close();
      },
      still ? 0 : CLOSE_MS,
    );
  };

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
    window.addEventListener(CART_EVENT, onChange);
    window.addEventListener(CART_OPEN_EVENT, show);
    window.addEventListener("pageshow", onShow);
    void cartRequest();
    return () => {
      window.removeEventListener(CART_EVENT, onChange);
      window.removeEventListener(CART_OPEN_EVENT, show);
      window.removeEventListener("pageshow", onShow);
    };
  }, [show]);

  // Every way out (×, Escape, the backdrop) ends in the dialog's own close event.
  useHoldPageScroll(open);

  const change = useCallback(async (key: string, body: Record<string, unknown>) => {
    const bump = (by: number) =>
      setPending((now) => {
        const next = new Map(now);
        const left = (next.get(key) ?? 0) + by;
        if (left > 0) next.set(key, left);
        else next.delete(key);
        return next;
      });
    bump(1);
    const result = await cartRequest(body);
    setMessage(result.ok ? null : result.message);
    bump(-1);
    return result.ok;
  }, []);
  /** A change to this line, or to the whole cart, is on its way. */
  const busy = useCallback((key: string) => pending.has(key) || pending.has(EVERY), [pending]);

  const count = cart?.count ?? 0;
  const groups = cart?.groups ?? NO_GROUPS;
  // Absent from a reply by a server one release older (the field came with MAK-066).
  const unavailable = cart?.unavailable ?? NO_UNAVAILABLE;
  // What was taken out folds away before it leaves the page.
  const rows = useExiting(groups, divisionOf);
  const total = groups.reduce((sum, group) => sum + group.subtotalCents, 0);
  // What Checkout takes: every division that sells online. The rest stays in the cart.
  const payable = groups.filter((group) => group.checkoutUrl);
  const checkoutUrl = payable[0]?.checkoutUrl ?? null;
  const subtotal = payable.reduce((sum, group) => sum + group.subtotalCents, 0);
  // The foot keeps what it said while it folds away with the last item.
  const [foot, setFoot] = useState({ checkoutUrl: "", subtotal: 0 });
  if (checkoutUrl && (foot.checkoutUrl !== checkoutUrl || foot.subtotal !== subtotal))
    setFoot({ checkoutUrl, subtotal });
  return (
    <>
      <span className={styles.place}>
        <button
          type="button"
          className={`${rich ? styles.rich : styles.trigger} ${className ?? ""}`}
          onClick={() => {
            void cartRequest();
            show();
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
        {/* Under the circle: where the card that says something was added comes out (AddedFlash). */}
        {rich ? <span className={styles.flash} data-cart-flash /> : null}
      </span>
      <dialog
        ref={dialog}
        className={styles.panel}
        aria-labelledby="cart-title"
        onClose={() => setOpen(false)}
        onCancel={(event) => {
          event.preventDefault();
          dismiss();
        }}
        onClick={(event) => {
          if (event.target === dialog.current) dismiss();
        }}
      >
        <div className={styles.panelInner}>
          <div className={styles.panelHead}>
            <h2 id="cart-title">Your cart</h2>
            <button type="button" className={styles.close} onClick={dismiss} aria-label="Close cart">
              <X aria-hidden="true" />
            </button>
          </div>

          <div className={styles.panelBody} aria-busy={pending.size > 0}>
            {message ? (
              <p className={styles.error} role="alert">
                {message}
              </p>
            ) : null}
            {/* FR-C-13 (MAK-066): each line that cannot be ordered is named, and can be taken out. */}
            {unavailable.length > 0 ? (
              <div className={`${styles.notice} ${styles.unavailable}`} role="status">
                <p>{unavailable.length === 1 ? "This item can't" : "These items can't"} be ordered right now.</p>
                <ul>
                  {unavailable.map((line) => (
                    <li key={line.key}>
                      <span>
                        <strong>{lineLabel(line)}</strong> {line.reason}
                      </span>
                      <button
                        type="button"
                        disabled={busy(line.key)}
                        aria-label={`Remove ${line.name ?? "this item"} from the cart`}
                        onClick={() => void change(line.key, { action: "remove", key: line.key })}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {rows.map(({ key, item: group, gone }) => (
              <div key={key} className={styles.part} data-gone={gone || undefined}>
                <Reveal open={!gone}>
                  <section className={styles.group} aria-label={group.label}>
                    {/* Named only when there is something to tell apart. */}
                    <Reveal open={gone || groups.length > 1 || !group.checkoutUrl}>
                      <h3 className={styles.groupTitle}>
                        {group.division}
                        {group.checkoutUrl ? null : <span>Checkout opens soon</span>}
                      </h3>
                    </Reveal>
                    <Lines lines={group.lines} busy={busy} change={change} notice={setMessage} />
                  </section>
                </Reveal>
              </div>
            ))}
            {rows.length > 0 ? (
              <Reveal open={count > 0}>
                <div className={styles.clearRow}>
                  <button
                    type="button"
                    className={styles.clear}
                    disabled={pending.has(EVERY)}
                    onClick={() => change(EVERY, { action: "clear" })}
                  >
                    Empty cart
                  </button>
                </div>
              </Reveal>
            ) : (
              <div className={styles.empty}>
                <ShoppingCart strokeWidth={1.5} aria-hidden="true" />
                <p>Your cart is empty.</p>
              </div>
            )}
          </div>

          <div className={styles.foot}>
            <Reveal open={Boolean(checkoutUrl)}>
              <div className={styles.panelFoot}>
                {/* Closes the cart and leaves the customer where they were. */}
                <button type="button" className={styles.continue} onClick={dismiss}>
                  Continue shopping
                </button>
                <a
                  className={styles.checkout}
                  href={foot.checkoutUrl}
                  onClick={(event) => {
                    // Already there: the page behind has followed the cart, so just close.
                    if (window.location.href.split(/[?#]/)[0] !== foot.checkoutUrl) return;
                    event.preventDefault();
                    dismiss();
                  }}
                >
                  <span>Checkout</span> <span>{formatCents(foot.subtotal)}</span>
                </a>
              </div>
            </Reveal>
          </div>
        </div>
      </dialog>
    </>
  );
}

const divisionOf = (group: CartViewGroup) => group.division;
const lineKey = (line: CartViewGroup["lines"][number]) => line.key;
/** Stands for the whole cart (Empty cart) where a line's key would go. */
const EVERY = "*";

function Lines({
  lines,
  busy,
  change,
  notice,
}: {
  lines: CartViewGroup["lines"];
  busy: (key: string) => boolean;
  change: (key: string, body: Record<string, unknown>) => Promise<boolean>;
  /** Says why a typed number was lowered. */
  notice: (message: string) => void;
}) {
  return (
    <ul className={styles.lines}>
      {useExiting(lines, lineKey).map(({ key, item: line, gone }) => (
        <li key={key}>
          <Reveal open={!gone}>
            <div className={styles.line}>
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
                    disabled={busy(line.key)}
                    aria-label={`Remove one ${line.name}`}
                    onClick={() =>
                      change(
                        line.key,
                        line.quantity > 1
                          ? { action: "set", key: line.key, quantity: line.quantity - 1 }
                          : { action: "remove", key: line.key },
                      )
                    }
                  >
                    {line.quantity > 1 ? <Minus aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                  </button>
                  {/* Typed in: 0 takes the line out; more than there is becomes what there is. */}
                  <QuantityInput
                    value={line.quantity}
                    min={0}
                    max={Math.min(CART_MAX_QUANTITY, line.left ?? CART_MAX_QUANTITY)}
                    label={`Quantity of ${line.name}`}
                    disabled={busy(line.key)}
                    onCommit={(quantity, capped) =>
                      void change(
                        line.key,
                        quantity > 0 ? { action: "set", key: line.key, quantity } : { action: "remove", key: line.key },
                      ).then((ok) => {
                        if (ok && capped) notice(cappedMessage(line.left));
                      })
                    }
                  />
                  <button
                    type="button"
                    disabled={
                      busy(line.key) || line.quantity >= Math.min(CART_MAX_QUANTITY, line.left ?? CART_MAX_QUANTITY)
                    }
                    aria-label={`Add one ${line.name}`}
                    onClick={() => change(line.key, { action: "set", key: line.key, quantity: line.quantity + 1 })}
                  >
                    <Plus aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </Reveal>
        </li>
      ))}
    </ul>
  );
}
