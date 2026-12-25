"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { CART_OPEN_EVENT } from "./cart-client";
import styles from "./added-flash.module.css";

/** What the card shows: something just added to the cart, or a short problem message. */
export type Flash =
  | { kind: "added"; name: string; detail?: string; quantity: number; imageUrl: string | null }
  | { kind: "problem"; message: string };

/** `swap`: it takes another one's place, or gives its own up, so it does not pop. */
type Shown = Flash & { id: number; swap?: boolean };

/** Long enough to choose View cart without hurry (owner request, 2026-12-23). */
const VISIBLE_MS = { added: 15_000, problem: 6_000 } as const;

/** The place under the header's cart that CartButton keeps for the card. */
const slot = () => document.querySelector("[data-cart-flash]");
const noSlot = () => null;
const never = () => () => {};

/**
 * One confirmation card at a time (owner request). It pops out of the header's cart
 * and goes back into it (owner request, 2026-12-24); a new one takes the old one's
 * place, and the old one fades out underneath instead of stacking.
 * The live region stays in the page so screen readers announce each one. The Kitchen
 * and the Store share it; `title` is the site's own words.
 */
export function useFlash(title: string) {
  const [current, setCurrent] = useState<Shown | null>(null);
  const [leaving, setLeaving] = useState<Shown | null>(null);
  const nextId = useRef(1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismiss = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setCurrent((shown) => {
      if (shown) setLeaving({ ...shown, swap: false });
      return null;
    });
  }, []);

  const flash = useCallback(
    (next: Flash) => {
      if (timer.current) clearTimeout(timer.current);
      setCurrent((shown) => {
        if (shown) setLeaving({ ...shown, swap: true });
        return { ...next, id: nextId.current++, swap: shown !== null };
      });
      timer.current = setTimeout(dismiss, VISIBLE_MS[next.kind]);
    },
    [dismiss],
  );

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  // A window opened over the page, such as the cart itself: the card has done its work.
  const showing = current !== null;
  useEffect(() => {
    if (!showing) return;
    const onToggle = (event: Event) => {
      if (event.target instanceof HTMLDialogElement && event.target.open) dismiss();
    };
    document.addEventListener("toggle", onToggle, true);
    return () => document.removeEventListener("toggle", onToggle, true);
  }, [showing, dismiss]);

  // Drawn inside the header, so it moves with the cart as the header narrows.
  const place = useSyncExternalStore(never, slot, noSlot);
  const card = (
    <div className={styles.region} role="status" aria-live="polite">
      {leaving ? (
        <FlashCard key={leaving.id} title={title} flash={leaving} leaving onGone={() => setLeaving(null)} />
      ) : null}
      {current ? <FlashCard key={current.id} title={title} flash={current} onClose={dismiss} /> : null}
    </div>
  );
  const region = place ? createPortal(card, place) : null;

  return { flash, dismiss, region };
}

function FlashCard({
  title,
  flash,
  leaving = false,
  onClose,
  onGone,
}: {
  title: string;
  flash: Shown;
  leaving?: boolean;
  onClose?: () => void;
  onGone?: () => void;
}) {
  return (
    <div
      className={styles.card}
      data-leaving={leaving || undefined}
      data-swap={flash.swap || undefined}
      data-kind={flash.kind}
      aria-hidden={leaving || undefined}
      onAnimationEnd={leaving ? onGone : undefined}
    >
      {flash.kind === "added" ? (
        <>
          <span className={styles.thumb} aria-hidden="true">
            {flash.imageUrl ? (
              // Storage images are already sized (900px WebP).
              // eslint-disable-next-line @next/next/no-img-element
              <img src={flash.imageUrl} alt="" width={48} height={48} />
            ) : (
              <CircleCheck />
            )}
          </span>
          <span className={styles.text}>
            <span className={styles.title}>
              <CircleCheck aria-hidden="true" />
              {title}
            </span>
            <span className={styles.name}>
              {flash.quantity > 1 ? `${flash.quantity} × ` : ""}
              {flash.name}
            </span>
            {flash.detail ? <span className={styles.detail}>{flash.detail}</span> : null}
          </span>
          {onClose ? (
            <button
              type="button"
              className={styles.cart}
              onClick={() => {
                window.dispatchEvent(new Event(CART_OPEN_EVENT));
                onClose();
              }}
            >
              View cart
            </button>
          ) : null}
        </>
      ) : (
        <>
          <CircleAlert className={styles.alert} aria-hidden="true" />
          <span className={styles.text}>
            <span className={styles.name}>{flash.message}</span>
          </span>
        </>
      )}
      {onClose ? (
        <button type="button" className={styles.close} aria-label="Dismiss" onClick={onClose}>
          <X aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
