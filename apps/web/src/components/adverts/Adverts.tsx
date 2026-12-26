"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { advertHref, type LiveAdvert } from "@/lib/adverts/adverts";
import styles from "./adverts.module.css";

/** Pop-ups this browser has already shown: a plain list of advert ids, never anything about the person. */
const SEEN_KEY = "mk-adverts-seen";

function seen(): string[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function markSeen(id: string) {
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify([id, ...seen().filter((s) => s !== id)].slice(0, 20)));
  } catch {
    // Private browsing without storage: the pop-up may show again, which is harmless.
  }
}

/** The picture, whole: the phone one on narrow screens when there is one. */
function Picture({ advert, className }: { advert: LiveAdvert; className?: string }) {
  return (
    <picture>
      {advert.phone ? (
        <source
          media="(max-width: 640px)"
          srcSet={advert.phone.url}
          width={advert.phone.width}
          height={advert.phone.height}
        />
      ) : null}
      {/* Advert pictures are processed on upload (WebP, kept whole); <picture> picks the phone one. */}
      <img
        className={className}
        src={advert.wide.url}
        alt={advert.altText}
        width={advert.wide.width}
        height={advert.wide.height}
        decoding="async"
      />
    </picture>
  );
}

/** The picture as a link when a tap opens something; a web address opens in a new tab. */
function Linked({ advert, children, onOpen }: { advert: LiveAdvert; children: ReactNode; onOpen?: () => void }) {
  const href = advertHref(advert.link);
  if (!href) return <>{children}</>;
  const away = advert.link?.kind === "url";
  return (
    <a
      className={styles.link}
      href={href}
      onClick={onOpen}
      {...(away ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {children}
    </a>
  );
}

/**
 * A pop-up advert (ADR-136): opens over the page shortly after it loads, once for each
 * browser, and closes with the ✕, Escape or a tap beside it. A native modal dialog, so focus
 * stays inside while it is open and returns after. Pages put it only where nothing else is
 * open (never at checkout, never over a dish opened from a link).
 */
export function AdvertPopup({ advert }: { advert: LiveAdvert | null }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!advert || seen().includes(advert.id)) return;
    const timer = window.setTimeout(() => {
      markSeen(advert.id);
      setOpen(true);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [advert]);

  useEffect(() => {
    const dialog = ref.current;
    if (open && dialog && !dialog.open) dialog.showModal();
  }, [open]);

  if (!advert || !open) return null;
  const close = () => {
    ref.current?.close();
    setOpen(false);
  };

  return (
    <dialog
      ref={ref}
      className={styles.popup}
      aria-label={advert.altText}
      onClose={() => setOpen(false)}
      onClick={(event) => {
        // A tap on the backdrop lands on the dialog itself.
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className={styles.popupBody}>
        <Linked advert={advert} onOpen={close}>
          <Picture advert={advert} className={styles.popupPicture} />
        </Linked>
        <button type="button" className={styles.close} aria-label="Close" onClick={close} autoFocus>
          <X aria-hidden="true" />
        </button>
      </div>
    </dialog>
  );
}

/**
 * Flyers (ADR-136): up to three adverts in the page, each shown whole at its own shape,
 * centred, never taller than the screen allows.
 */
export function AdvertFlyers({ flyers, className }: { flyers: readonly LiveAdvert[]; className?: string }) {
  if (flyers.length === 0) return null;
  return (
    <section className={`${styles.flyers} ${className ?? ""}`} aria-label="From Makola">
      {flyers.map((flyer) => (
        <figure key={flyer.id} className={styles.flyer}>
          <Linked advert={flyer}>
            <Picture advert={flyer} className={styles.flyerPicture} />
          </Linked>
        </figure>
      ))}
    </section>
  );
}
