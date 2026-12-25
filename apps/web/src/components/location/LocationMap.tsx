"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Check, Copy, MapPin, Navigation, Phone } from "lucide-react";
import { Button, Dialog } from "@makola/ui";
import { business } from "@/app/landing/content";
import { localNow, openStatus, type Schedule } from "@/lib/shop/hours";
import type { Shop } from "@/lib/shop/shop";
import styles from "./location.module.css";

const ShopMap = createContext<{ readonly shop: Shop; readonly open: () => void } | null>(null);

/**
 * The shop on a map, as a window over the same page (owner request, 2026-12-22;
 * UI_UX §2.7). One per page. Google's map loads only while the window is open, so a page
 * view alone tells Google nothing; `proxy.ts` allows its frame on the customer sites only (ADR-106).
 */
export function LocationMapProvider({
  shop,
  schedule,
  children,
}: {
  shop: Shop;
  /** The hours of the "Open now" line: the site's own division, or both. */
  schedule: Schedule;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <ShopMap.Provider value={{ shop, open: () => setOpen(true) }}>
      {children}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        size="wide"
        title={shop.addressLines[0]}
        description={open ? <Where shop={shop} schedule={schedule} /> : undefined}
        footer={<Actions shop={shop} />}
      >
        <Map shop={shop} />
      </Dialog>
    </ShopMap.Provider>
  );
}

/** An address link that opens the map window. A new tab, or a click before the scripts load, goes to Google Maps. */
export function MapLink({ className, children }: { className?: string; children: ReactNode }) {
  const map = useContext(ShopMap);
  if (!map) throw new Error("MapLink needs a LocationMapProvider above it");
  return (
    <a
      className={className}
      href={map.shop.mapsHref}
      target="_blank"
      rel="noopener"
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        map.open();
      }}
    >
      {children}
    </a>
  );
}

/** Rendered only while the window is open, so the time is the visitor's click, never the server's. */
function Where({ shop, schedule }: { shop: Shop; schedule: Schedule }) {
  const status = openStatus(schedule, localNow(new Date(), schedule.timeZone));
  return (
    <span className={styles.where}>
      {shop.addressLines[1]}
      <span className={styles.status} data-state={status.state}>
        {status.text}
      </span>
    </span>
  );
}

function Map({ shop }: { shop: Shop }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className={styles.map}>
      {/* Under the map: seen while it loads, or if it cannot. */}
      <MapPin className={styles.pin} aria-hidden="true" />
      <iframe
        className={styles.frame}
        data-loaded={loaded || undefined}
        src={shop.mapEmbedHref}
        title={`Map: ${shop.addressLines.join(", ")}`}
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        allowFullScreen
        onLoad={() => setLoaded(true)}
      />
    </div>
  );
}

function Actions({ shop }: { shop: Shop }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={styles.actions}>
      <Button
        icon={copied ? <Check /> : <Copy />}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(`${business.name}, ${shop.addressLines.join(", ")}`);
            setCopied(true);
          } catch {
            // The address is on screen to copy by hand.
          }
        }}
      >
        <span aria-live="polite">{copied ? "Copied" : "Copy address"}</span>
      </Button>
      {shop.phone ? (
        <a className={styles.call} href={shop.phone.href} aria-label={`Call ${shop.phone.display}`}>
          <Phone aria-hidden="true" />
          Call
        </a>
      ) : null}
      <a className={styles.directions} href={shop.directionsHref} target="_blank" rel="noopener">
        <Navigation aria-hidden="true" />
        Directions
      </a>
    </div>
  );
}
