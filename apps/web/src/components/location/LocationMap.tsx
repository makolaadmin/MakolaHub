"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Check, Copy, MapPin, Navigation, Phone } from "lucide-react";
import { Button, Dialog } from "@makola/ui";
import { business } from "@/app/landing/content";
import { computeOpenStatus, zonedDayAndMinutes } from "@/app/landing/open-status";
import styles from "./location.module.css";

const OpenMap = createContext<(() => void) | null>(null);

/**
 * The shop on a map, as a window over the same page (owner request, 2026-12-22;
 * UI_UX §2.7). One per page. Google's map loads only while the window is open, so a page
 * view alone tells Google nothing; `proxy.ts` allows its frame on the main site only.
 */
export function LocationMapProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <OpenMap.Provider value={() => setOpen(true)}>
      {children}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        size="wide"
        title={business.addressLines[0]}
        description={open ? <Where /> : undefined}
        footer={<Actions />}
      >
        <Map />
      </Dialog>
    </OpenMap.Provider>
  );
}

/** An address link that opens the map window. A new tab, or a click before the scripts load, goes to Google Maps. */
export function MapLink({ className, children }: { className?: string; children: ReactNode }) {
  const openMap = useContext(OpenMap);
  return (
    <a
      className={className}
      href={business.mapsHref}
      target="_blank"
      rel="noopener"
      onClick={(event) => {
        if (!openMap || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        openMap();
      }}
    >
      {children}
    </a>
  );
}

/** Rendered only while the window is open, so the time is the visitor's click, never the server's. */
function Where() {
  const { day, minutes } = zonedDayAndMinutes(new Date(), business.timeZone);
  const status = computeOpenStatus(day, minutes);
  return (
    <span className={styles.where}>
      {business.addressLines[1]}
      <span className={styles.status} data-state={status.state}>
        {status.text}
      </span>
    </span>
  );
}

function Map() {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className={styles.map}>
      {/* Under the map: seen while it loads, or if it cannot. */}
      <MapPin className={styles.pin} aria-hidden="true" />
      <iframe
        className={styles.frame}
        data-loaded={loaded || undefined}
        src={business.mapEmbedHref}
        title={`Map: ${business.addressLines.join(", ")}`}
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        allowFullScreen
        onLoad={() => setLoaded(true)}
      />
    </div>
  );
}

function Actions() {
  const [copied, setCopied] = useState(false);
  return (
    <div className={styles.actions}>
      <Button
        icon={copied ? <Check /> : <Copy />}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(`${business.name}, ${business.addressLines.join(", ")}`);
            setCopied(true);
          } catch {
            // The address is on screen to copy by hand.
          }
        }}
      >
        <span aria-live="polite">{copied ? "Copied" : "Copy address"}</span>
      </Button>
      <a className={styles.call} href={business.phoneHref} aria-label={`Call ${business.phoneDisplay}`}>
        <Phone aria-hidden="true" />
        Call
      </a>
      <a className={styles.directions} href={business.directionsHref} target="_blank" rel="noopener">
        <Navigation aria-hidden="true" />
        Directions
      </a>
    </div>
  );
}
