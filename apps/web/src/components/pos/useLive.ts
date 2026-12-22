"use client";

import { useEffect, useRef } from "react";
import { subscribeSignals } from "@makola/auth/realtime";

export interface LiveSource {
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
 * Calls `refresh` when an order of the cashier's outlets changes (a data-free
 * signal, ADR-038), every `pollMs` as a safety net, and when the tab becomes
 * visible. Bursts of signals are folded into one call. Off while `enabled` is false.
 */
export function useLive(source: LiveSource, refresh: () => void, enabled: boolean, pollMs = 10_000) {
  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  });
  const { url, publishableKey } = source;
  const topics = source.topics.join(" ");

  useEffect(() => {
    if (!enabled) return;
    let pending: number | null = null;
    const fire = () => {
      if (pending !== null) return;
      pending = window.setTimeout(() => {
        pending = null;
        refreshRef.current();
      }, 300);
    };
    const subscription = subscribeSignals({
      url,
      publishableKey,
      topics: topics.split(" ").filter(Boolean),
      getToken: realtimeToken,
      onSignal: fire,
    });
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") fire();
    }, pollMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") fire();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      subscription.close();
      window.clearInterval(poll);
      if (pending !== null) window.clearTimeout(pending);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [url, publishableKey, topics, enabled, pollMs]);
}
