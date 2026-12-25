"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, ChevronRight, CircleCheck } from "lucide-react";
import { subscribeSignals } from "@makola/auth/realtime";
import { IconButton } from "@makola/ui";
import type { Notifications } from "@/lib/admin/dashboard-server";
import { readNotifications } from "@/lib/admin/notification-actions";
import styles from "./admin.module.css";

/** Checked again this often while the tab is in view; a new order comes sooner, by signal. */
const POLL_MS = 60_000;

async function realtimeToken(): Promise<string | null> {
  const response = await fetch("/api/session/realtime-token", {
    headers: { "x-makola-client": "web" },
    cache: "no-store",
  });
  if (!response.ok) return null;
  return ((await response.json()) as { access_token?: string }).access_token ?? null;
}

/**
 * Notifications, between the app switcher and the account (UI_UX §4.2, ADR-131): the
 * Dashboard's Needs attention in a small drop-down, each line opening the page that deals with
 * it. Nothing is stored or marked read: a line goes when its cause is dealt with. The number on
 * the bell counts the lines that need someone (red and amber), not the blue ones. The browser's
 * own popover closes it on Escape or a click elsewhere and hands the focus back.
 */
export function NotificationsBell({ realtime }: { realtime: { url: string; publishableKey: string } }) {
  const [data, setData] = useState<Notifications | null>(null);
  const panel = useRef<HTMLElement>(null);
  const busy = useRef(false);
  const again = useRef(false);
  const pathname = usePathname();

  const refresh = useCallback(async () => {
    // One read at a time; a call meanwhile reads once more after it.
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      do {
        again.current = false;
        setData(await readNotifications());
      } while (again.current);
    } catch {
      // Keep the last list; the next check tries again.
    } finally {
      busy.current = false;
    }
  }, []);

  // On every page change (things get dealt with there), then every minute while in view.
  useEffect(() => {
    const soon = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(soon);
  }, [refresh, pathname]);
  useEffect(() => {
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  // A signal on an outlet's topic (data-free, ADR-038) reads the list again, once per burst.
  const topics = data?.topics.join(" ") ?? "";
  const { url, publishableKey } = realtime;
  useEffect(() => {
    if (!topics) return;
    let pending: number | null = null;
    const subscription = subscribeSignals({
      url,
      publishableKey,
      topics: topics.split(" "),
      getToken: realtimeToken,
      onSignal: () => {
        if (pending !== null) return;
        pending = window.setTimeout(() => {
          pending = null;
          void refresh();
        }, 500);
      },
      onStatus: () => {},
    });
    return () => {
      subscription.close();
      if (pending !== null) window.clearTimeout(pending);
    };
  }, [url, publishableKey, topics, refresh]);

  const items = data?.items ?? [];
  const pressing = items.filter((i) => i.tone !== "info").length;
  const close = () => panel.current?.hidePopover();

  return (
    <span className={styles.bell}>
      <IconButton
        label={pressing ? `Notifications: ${pressing}` : "Notifications"}
        icon={<Bell aria-hidden="true" />}
        popoverTarget="admin-notifications"
      />
      {pressing ? (
        <span className={styles.bellCount} aria-hidden="true">
          {pressing > 9 ? "9+" : pressing}
        </span>
      ) : null}
      <section
        ref={panel}
        id="admin-notifications"
        popover="auto"
        className={styles.bellPanel}
        aria-label="Notifications"
        onToggle={(event) => {
          if ((event as unknown as ToggleEvent).newState === "open") void refresh();
        }}
      >
        <h2>Notifications</h2>
        {data === null ? (
          <p className={styles.bellQuiet}>Checking…</p>
        ) : !data.watching ? (
          <p className={styles.bellQuiet}>Nothing to show for your access.</p>
        ) : items.length === 0 ? (
          <p className={styles.bellClear}>
            <CircleCheck aria-hidden="true" />
            All clear
          </p>
        ) : (
          <ul className={styles.bellList}>
            {items.map((item) => (
              <li key={item.key}>
                <Link href={item.href} className={styles.bellRow} onClick={close}>
                  <span className={styles.bellDot} data-tone={item.tone} aria-hidden="true" />
                  <span className={styles.bellLabel}>
                    {item.label}
                    {item.note ? <span className={styles.bellNote}>{item.note}</span> : null}
                  </span>
                  <span className={styles.bellNumber}>{item.count}</span>
                  <ChevronRight className={styles.bellChevron} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </span>
  );
}
