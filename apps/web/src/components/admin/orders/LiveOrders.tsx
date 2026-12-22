"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { subscribeSignals } from "@makola/auth/realtime";
import styles from "./orders.module.css";

export interface LiveConfig {
  readonly url: string;
  readonly publishableKey: string;
  /** Private topics, e.g. `outlet:<id>` (ADR-038). */
  readonly topics: readonly string[];
}

async function realtimeToken(): Promise<string | null> {
  const response = await fetch("/api/session/realtime-token", {
    headers: { "x-makola-client": "web" },
    cache: "no-store",
  });
  if (!response.ok) return null;
  return ((await response.json()) as { access_token?: string }).access_token ?? null;
}

/**
 * Keeps an orders page current (M2.5): a realtime signal on the outlet's private
 * topic refetches the page (signals carry no order data), polling every 15 s
 * covers missed signals, and a tab that becomes visible refetches at once.
 */
export function LiveOrders({ config }: { config: LiveConfig }) {
  const router = useRouter();
  const [connected, setConnected] = useState(false);
  const pending = useRef<number | null>(null);
  // The page passes a new object on every refresh; subscribe again only when the values change.
  const { url, publishableKey } = config;
  const topics = config.topics.join(" ");

  useEffect(() => {
    const refresh = () => {
      // Signals arrive in bursts (one per group); refetch once per burst.
      if (pending.current !== null) return;
      pending.current = window.setTimeout(() => {
        pending.current = null;
        router.refresh();
      }, 250);
    };
    const subscription = subscribeSignals({
      url,
      publishableKey,
      topics: topics.split(" ").filter(Boolean),
      getToken: realtimeToken,
      onSignal: refresh,
      onStatus: setConnected,
    });
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 15_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      subscription.close();
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      if (pending.current !== null) window.clearTimeout(pending.current);
    };
  }, [url, publishableKey, topics, router]);

  return (
    <span className={styles.live} data-connected={connected ? "" : undefined} role="status">
      {connected ? "Live" : "Refreshing every 15 s"}
    </span>
  );
}
