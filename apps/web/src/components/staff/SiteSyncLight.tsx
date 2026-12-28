"use client";

import { useEffect, useState } from "react";
import { readSiteSync, type SiteSync } from "@/lib/site/sync-actions";
import styles from "./site-sync-light.module.css";

const EVERY_MS = 30_000;

/** Short, calm words: staff keep working whatever the light says. */
function words(sync: SiteSync): { label: string; detail: string } {
  if (sync.restricted)
    return {
      label: "Limited, no internet for 3 days",
      detail: "Refunds, settings and other manager actions are off until this server reaches the online system.",
    };
  if (sync.state === "offline")
    return {
      label: "No internet",
      detail: "The online system can't be reached. Sales are kept on the shop server and sent when it is back.",
    };
  if (sync.state === "catching_up")
    return {
      label: sync.failures > 0 ? "Sync needs a look" : "Catching up",
      detail:
        sync.failures > 0
          ? `${sync.failures} change${sync.failures === 1 ? "" : "s"} the online system refused. A manager can see them.`
          : `${sync.waiting} change${sync.waiting === 1 ? "" : "s"} waiting to be sent.`,
    };
  return { label: "Synced", detail: "The online system is up to date." };
}

/**
 * The shop server's sync light (ADR-133), in the Admin and till top bars. Only on a shop
 * server: elsewhere the first read answers null and nothing is drawn. Read on mount and
 * every 30 seconds while the page is in view.
 */
export function SiteSyncLight() {
  const [sync, setSync] = useState<SiteSync | null>(null);
  useEffect(() => {
    let stopped = false;
    const read = () => {
      if (document.visibilityState !== "visible") return;
      readSiteSync()
        .then((next) => {
          if (!stopped) setSync(next);
        })
        .catch(() => undefined);
    };
    read();
    const timer = window.setInterval(read, EVERY_MS);
    document.addEventListener("visibilitychange", read);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, []);
  if (!sync) return null;
  const { label, detail } = words(sync);
  return (
    <span className={styles.light} data-state={sync.state} role="status" title={detail}>
      <span className={styles.dot} aria-hidden="true" />
      <span className={styles.label}>{label}</span>
      <span className="sr-only">. {detail}</span>
    </span>
  );
}
