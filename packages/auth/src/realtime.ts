import { createClient } from "@supabase/supabase-js";

/**
 * Data-free realtime signals in the browser (ADR-028, ADR-038). Private topics
 * such as `outlet:<id>` carry only a group id and version; the page refetches
 * through the read RPCs, which apply the caller's permissions. The access token
 * comes from the caller (staff: GET /api/session/realtime-token) and is renewed
 * before it expires; the refresh token never reaches the page.
 */
export interface SignalOptions {
  readonly url: string;
  readonly publishableKey: string;
  readonly topics: readonly string[];
  readonly getToken: () => Promise<string | null>;
  readonly onSignal: (payload: Record<string, unknown>) => void;
  /** True once every topic is subscribed; false when a channel drops. */
  readonly onStatus?: (connected: boolean) => void;
  readonly renewEveryMs?: number;
}

export interface SignalSubscription {
  close(): void;
}

export function subscribeSignals(options: SignalOptions): SignalSubscription {
  const client = createClient(options.url, options.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  let closed = false;
  const joined = new Set<string>();

  const renew = async () => {
    const token = await options.getToken().catch(() => null);
    if (!closed && token) await client.realtime.setAuth(token);
    return token;
  };

  void renew().then((token) => {
    if (closed || !token) {
      options.onStatus?.(false);
      return;
    }
    for (const topic of options.topics) {
      client
        .channel(topic, { config: { private: true } })
        .on("broadcast", { event: "signal" }, (message) =>
          options.onSignal((message.payload ?? {}) as Record<string, unknown>),
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") joined.add(topic);
          else joined.delete(topic);
          options.onStatus?.(joined.size === options.topics.length);
        });
    }
  });
  const timer = setInterval(() => void renew(), options.renewEveryMs ?? 4 * 60_000);

  return {
    close() {
      closed = true;
      clearInterval(timer);
      void client.removeAllChannels();
    },
  };
}

export interface PublicSignalOptions {
  readonly url: string;
  readonly publishableKey: string;
  /** A device's secret topic, `sig:<signal_topic>` (ADR-038). */
  readonly topic: string;
  readonly onSignal: (payload: Record<string, unknown>) => void;
  readonly onStatus?: (connected: boolean) => void;
}

/**
 * A paired device's wake-up signals (KDS, ADR-038): a public broadcast topic whose
 * name is a 128-bit secret rotated with the device token. The payload is only a
 * kind; the screen refetches its board with its token, so the topic grants nothing.
 */
export function subscribePublicSignals(options: PublicSignalOptions): SignalSubscription {
  const client = createClient(options.url, options.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  client
    .channel(options.topic, { config: { private: false } })
    .on("broadcast", { event: "signal" }, (message) =>
      options.onSignal((message.payload ?? {}) as Record<string, unknown>),
    )
    .subscribe((status) => options.onStatus?.(status === "SUBSCRIBED"));
  return {
    close() {
      void client.removeAllChannels();
    },
  };
}
