"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BellRing,
  ChevronDown,
  ClipboardList,
  EyeOff,
  MoreVertical,
  Search,
  StickyNote,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { DivisionCode } from "@makola/config";
import { Badge, Menu, Money } from "@makola/ui";
import type { OrderRow } from "@/lib/admin/orders";
import { DIVISION_WORDS, showOf, type Show } from "@/lib/admin/division";
import { hideTicket, restoreTicket } from "@/lib/admin/device-actions";
import { recordExport } from "@/lib/admin/export-audit-actions";
import { moveGroup, startGroupNow } from "@/lib/admin/order-actions";
import { useAdminFlash } from "../AdminFlash";
import { EmptyList } from "../EmptyList";
import { PickBar, PickCell, PickHead, usePicks } from "../Picks";
import { saveCsv } from "../saveCsv";
import { ordersCsv } from "./order-export";
import { DateFilter } from "./DateFilter";
import { CHANNEL, STATUS, TABS, UNKNOWN, itemSummary, nextStep, type Tab } from "./order-status";
import adminStyles from "../admin.module.css";
import { DivisionFilter } from "../DivisionFilter";
import { ordersPath } from "./orders-view";
import styles from "./orders.module.css";
import { Pager } from "../Pager";
import { usePages } from "../usePages";

interface Props {
  rows: OrderRow[];
  /** The divisions whose orders the person sees; with two, a filter and a "Sold by" column. */
  divisions: readonly DivisionCode[];
  timeZone: string;
  date: string;
  today: string;
  /** Kitchen-screen state of open tickets, only for staff who may hide them (ADR-063). */
  screens: Record<string, { hideable: boolean; hidden: boolean }>;
  /** The live status, in the header. */
  live?: ReactNode;
  /** What sits between the header and the list (payments that need someone). */
  above?: ReactNode;
  /** False when the day has more parts than one read can hold: the list says it is cut (ADR-139). */
  complete?: boolean;
}

const SOUND_KEY = "makola.orders.sound";

// The sound preference is a UI setting only, kept in this browser.
const soundListeners = new Set<() => void>();
const soundStore = {
  subscribe(listener: () => void) {
    soundListeners.add(listener);
    return () => soundListeners.delete(listener);
  },
  get: () => window.localStorage.getItem(SOUND_KEY) === "on",
  set(on: boolean) {
    window.localStorage.setItem(SOUND_KEY, on ? "on" : "off");
    soundListeners.forEach((l) => l());
  },
};

/** A short two-note chime from Web Audio: no file to load, nothing to block. */
function chime() {
  try {
    const audio = new AudioContext();
    [660, 880].forEach((frequency, index) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, audio.currentTime + index * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.25, audio.currentTime + index * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + index * 0.18 + 0.3);
      osc.connect(gain).connect(audio.destination);
      osc.start(audio.currentTime + index * 0.18);
      osc.stop(audio.currentTime + index * 0.18 + 0.32);
    });
  } catch {
    // No audio (autoplay policy, no device): the banner still shows.
  }
}

/** The order list (FR-S-01, ADR-093): both divisions, every channel, by status, date, channel and search; new-order alert. */
export function OrdersBoard({ rows, divisions, timeZone, date, today, screens, live, above, complete = true }: Props) {
  const router = useRouter();
  // Kept in the address, so a refresh, Back and the day picker keep it.
  const search = useSearchParams();
  const show = showOf(search.get("show"), divisions);
  const both = divisions.length > 1;
  // A tab asked for in the address (the Dashboard links to one, ADR-125), else New when there are new orders.
  const [tab, setTab] = useState<Tab>(() => {
    const asked = search.get("tab");
    if (TABS.some((t) => t.key === asked)) return asked as Tab;
    return rows.some((r) => r.status === "pending") ? "new" : "active";
  });
  const [channel, setChannel] = useState("all");
  const [query, setQuery] = useState("");
  const { flash, region } = useAdminFlash();
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [exporting, startExport] = useTransition();
  const sound = useSyncExternalStore(soundStore.subscribe, soundStore.get, () => false);
  // New-order alert: pending groups that were not there when the page opened (or since "Show").
  const pendingNow = rows.filter((r) => r.status === "pending");
  const [baseline, setBaseline] = useState(() => new Set(pendingNow.map((r) => r.id)));
  // A different day was opened: what it lists is not new, so the alert starts again
  // from that day's list (adjusting state during render, as React recommends).
  const [baselineDate, setBaselineDate] = useState(date);
  if (baselineDate !== date) {
    setBaselineDate(date);
    setBaseline(new Set(pendingNow.map((r) => r.id)));
  }
  const freshRows = baselineDate === date ? pendingNow.filter((r) => !baseline.has(r.id)) : [];
  const freshKey = freshRows.map((r) => r.id).join(",");
  const chimed = useRef("");
  useEffect(() => {
    if (freshKey && freshKey !== chimed.current && sound) chime();
    chimed.current = freshKey;
  }, [freshKey, sound]);

  useEffect(() => {
    const open = rows.filter((r) => r.status === "pending").length;
    document.title = open ? `(${open}) Orders · Makola Admin` : "Orders · Makola Admin";
  }, [rows]);

  const day = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "numeric", minute: "2-digit" });
  const inTab = (r: OrderRow, t: Tab) => {
    if (t === "unknown") return r.status === "ready" && Boolean(r.unknown_at);
    const statuses = TABS.find((x) => x.key === t)?.statuses;
    return !statuses || statuses.includes(r.status);
  };
  const term = query.trim().toLowerCase();
  const matches = (r: OrderRow) =>
    (show === "all" || r.division_code === show) &&
    (channel === "all" || r.channel === channel) &&
    (!term ||
      r.display_number.toLowerCase().includes(term) ||
      r.label.toLowerCase().includes(term) ||
      r.order_ref.toLowerCase().includes(term) ||
      (r.contact_name ?? "").toLowerCase().includes(term));
  const visible = rows.filter((r) => inTab(r, tab) && matches(r));
  const filtered = Boolean(term) || channel !== "all" || tab !== "all" || show !== "all" || date !== today;
  const narrowed = [show, tab, channel, term, date].join("|");
  const { rows: onPage, pager, toFirst } = usePages(visible, narrowed);
  const picks = usePicks(
    narrowed,
    onPage.map((r) => r.id),
    visible.map((r) => r.id),
  );
  const exportPicked = () =>
    startExport(async () => {
      const chosen = visible.filter((r) => picks.ids.has(r.id));
      // Written to the audit log first; the file follows (ADR-126 §3).
      const noted = await recordExport({
        list: "orders",
        rows: chosen.length,
        filters: { day: date, show, status: tab, channel, search: term },
      });
      if (!noted.ok) return flash(noted.error, "bad");
      saveCsv(ordersCsv(chosen, timeZone), `orders-${date}${show === "all" ? "" : `-${show}`}.csv`);
    });
  const choose = (value: Show) => {
    window.history.replaceState(null, "", ordersPath(value, date === today ? null : date));
  };
  /** Clear: both divisions, every status, every channel, no search, today. */
  const clear = () => {
    setQuery("");
    setChannel("all");
    setTab("all");
    if (date !== today) router.push(ordersPath("all"));
    else if (show !== "all") choose("all");
  };

  /** Takes a ticket off the kitchen screens, or puts it back; the order is unchanged. */
  const toggleScreens = (row: OrderRow, hide: boolean) => {
    setBusy(row.id);
    startTransition(async () => {
      const result = hide ? await hideTicket(row.id) : await restoreTicket(row.id);
      if (!result.ok) flash(result.error ?? "That did not work. Try again.", "bad");
      setBusy(null);
      router.refresh();
    });
  };

  const advance = (row: OrderRow) => {
    const step = nextStep(row.status, row.method);
    if (!step) return;
    setBusy(row.id);
    startTransition(async () => {
      const result =
        step.kind === "release"
          ? await startGroupNow(row.id, row.version)
          : await moveGroup(row.id, step.to, row.version);
      if (!result.ok) flash(result.error ?? "That did not work. Try again.", "bad");
      setBusy(null);
      router.refresh();
    });
  };

  return (
    <>
      <header className={adminStyles.productsHead}>
        <h1 className={adminStyles.productsTitle}>Orders</h1>
        <div className={adminStyles.headActions}>{live}</div>
      </header>
      {above}
      <div>
        {freshRows.length ? (
          <div className={styles.alert} role="alert">
            <BellRing aria-hidden="true" />
            <span>
              {freshRows.length === 1
                ? `New order ${freshRows[0]!.label}`
                : `${freshRows.length} new orders: ${freshRows.map((r) => r.label).join(", ")}`}
            </span>
            <button
              type="button"
              onClick={() => {
                setBaseline(new Set(pendingNow.map((r) => r.id)));
                setTab("new");
                toFirst();
                // A new order of the division filtered out must show too.
                if (show !== "all" && freshRows.some((r) => r.division_code !== show)) choose("all");
              }}
            >
              Show
            </button>
          </div>
        ) : null}
        {region}
        {/* The products table's card, filter bar and table (owner request, 2026-12-21):
          one fact per column, as little text as possible. */}
        <section className={`${adminStyles.productsCard} ${styles.ordersCard}`} aria-label="Order list">
          <PickBar picks={picks} label="Selected orders" pending={exporting} onExport={exportPicked}>
            <div className={`${adminStyles.toolbar} ${styles.ordersToolbar}`} role="search" aria-label="Filter orders">
              <label className={adminStyles.filterSearch}>
                <Search aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search number or name…"
                  aria-label="Search orders"
                />
              </label>
              <DivisionFilter divisions={divisions} all="All orders" value={show} onChange={choose} />
              <span className={adminStyles.filterSelect}>
                <select value={tab} aria-label="Status" onChange={(event) => setTab(event.target.value as Tab)}>
                  {TABS.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.key === "all" ? "All statuses" : t.label} (
                      {rows.filter((r) => inTab(r, t.key) && matches(r)).length})
                    </option>
                  ))}
                </select>
                <ChevronDown aria-hidden="true" />
              </span>
              <DateFilter
                value={date}
                today={today}
                onChange={(value) => router.push(ordersPath(show, value === today ? null : value))}
              />
              <span className={adminStyles.filterSelect}>
                <select value={channel} onChange={(event) => setChannel(event.target.value)} aria-label="Channel">
                  <option value="all">All channels</option>
                  <option value="online">Online</option>
                  <option value="pos">POS</option>
                  <option value="phone">Phone</option>
                </select>
                <ChevronDown aria-hidden="true" />
              </span>
              <button type="button" className={adminStyles.filterButton} onClick={clear} disabled={!filtered}>
                Clear
              </button>
              <button
                type="button"
                className={styles.soundButton}
                aria-pressed={sound}
                aria-label="New-order sound"
                title={sound ? "Sound on" : "Sound off"}
                onClick={() => {
                  soundStore.set(!sound);
                  if (!sound) chime();
                }}
              >
                {sound ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
              </button>
            </div>
          </PickBar>

          {complete ? null : (
            <p className={styles.listCut} role="status">
              This day has more orders than the list can show: the first {rows.length} are listed.
            </p>
          )}
          {visible.length === 0 ? (
            <EmptyList icon={<ClipboardList />}>
              {rows.length ? "No orders here" : date === today ? "No orders yet today" : "No orders that day"}
            </EmptyList>
          ) : (
            <div className={styles.tableScroll}>
              <table className={`${adminStyles.table} ${styles.ordersTable}`} aria-label="Orders">
                {/* Set widths: choosing a filter changes the rows and moves no column. */}
                <colgroup>
                  <col className={adminStyles.colCheck} />
                  <col className={styles.colOrder} />
                  {both ? <col className={`${styles.colSoldBy} ${styles.narrow}`} /> : null}
                  <col className={`${styles.colCustomer} ${styles.narrow}`} />
                  <col className={styles.narrow} />
                  <col className={`${styles.colPickup} ${styles.narrow}`} />
                  <col className={`${styles.colChannel} ${styles.narrow}`} />
                  <col className={styles.colTotal} />
                  <col className={`${styles.colPayment} ${styles.narrow}`} />
                  <col className={styles.colStatus} />
                  <col className={`${styles.colActions} ${styles.narrow}`} />
                </colgroup>
                <thead>
                  <tr>
                    <PickHead picks={picks} />
                    <th scope="col">Order</th>
                    {both ? (
                      <th scope="col" className={styles.narrow}>
                        Sold by
                      </th>
                    ) : null}
                    <th scope="col" className={styles.narrow}>
                      Customer
                    </th>
                    <th scope="col" className={styles.narrow}>
                      Items
                    </th>
                    <th scope="col" className={styles.narrow}>
                      Pickup
                    </th>
                    <th scope="col" className={styles.narrow}>
                      Channel
                    </th>
                    <th scope="col" className={styles.num}>
                      Total
                    </th>
                    <th scope="col" className={styles.narrow}>
                      Payment
                    </th>
                    <th scope="col">Status</th>
                    <th scope="col" className={`${styles.actionHead} ${styles.narrow}`}>
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {onPage.map((row) => {
                    // Not marked collected: a manager settles it on the order page (ADR-103).
                    const step = row.unknown_at ? null : nextStep(row.status, row.method);
                    const href = `/orders/${row.id}`;
                    const items = itemSummary(row.items);
                    return (
                      <tr
                        key={row.id}
                        data-status={row.status}
                        data-chosen={picks.ids.has(row.id) || undefined}
                        data-fresh={row.status === "pending" && !baseline.has(row.id) ? "" : undefined}
                        onClick={(event) => {
                          if ((event.target as HTMLElement).closest("a, button")) return;
                          router.push(href);
                        }}
                      >
                        <PickCell picks={picks} id={row.id} name={row.label} />
                        <td className={styles.nowrap}>
                          <Link className={styles.orderNumber} href={href}>
                            {row.label}
                          </Link>
                          {row.other_groups ? (
                            <span className={styles.mixed} title="Also has items from another division">
                              Mixed
                            </span>
                          ) : null}
                          <span className={`${styles.sub} ${styles.phoneName}`}>{row.contact_name ?? "Walk-in"}</span>
                        </td>
                        {both ? (
                          <td className={`${styles.muted} ${styles.narrow}`}>
                            {DIVISION_WORDS[row.division_code].name}
                          </td>
                        ) : null}
                        <td className={styles.narrow}>
                          <span className={styles.customer}>
                            <span className={styles.customerName} title={row.contact_name ?? undefined}>
                              {row.contact_name ?? "Walk-in"}
                            </span>
                            {row.customer_note ? (
                              <span className={styles.noteMark} title={`Note: ${row.customer_note}`}>
                                <StickyNote aria-hidden="true" />
                                <span className="sr-only">Note: {row.customer_note}</span>
                              </span>
                            ) : null}
                          </span>
                        </td>
                        <td className={styles.narrow}>
                          <span className={styles.itemsCell} title={items}>
                            {items}
                          </span>
                        </td>
                        <td className={`${styles.nowrap} ${styles.narrow}`}>
                          {row.scheduled_for ? day.format(new Date(row.scheduled_for)) : "ASAP"}
                        </td>
                        <td className={`${styles.muted} ${styles.narrow}`}>{CHANNEL[row.channel] ?? row.channel}</td>
                        <td className={styles.num}>
                          <Money cents={row.total_cents} />
                        </td>
                        <td className={styles.narrow}>
                          {row.status === "cancelled" ? (
                            <span className={styles.muted}>—</span>
                          ) : (
                            <Badge tone={row.payment_status === "paid" ? "good" : "warn"}>
                              {row.payment_status === "paid" ? "Paid" : "Unpaid"}
                            </Badge>
                          )}
                        </td>
                        <td>
                          <span className={styles.statusCell}>
                            {row.status === "ready" && row.unknown_at ? (
                              <Badge tone={UNKNOWN.tone}>{UNKNOWN.label}</Badge>
                            ) : (
                              <Badge tone={STATUS[row.status].tone}>{STATUS[row.status].label}</Badge>
                            )}
                            {screens[row.id]?.hidden ? (
                              <span className={styles.hiddenMark} title="Hidden from kitchen screens">
                                <EyeOff aria-hidden="true" />
                                <span className="sr-only">Hidden from kitchen screens</span>
                              </span>
                            ) : null}
                          </span>
                        </td>
                        <td
                          className={`${styles.actionCell} ${styles.narrow}`}
                          onClick={(event) => event.stopPropagation()}
                        >
                          <Menu
                            label={`Actions for order ${row.label}`}
                            iconOnly
                            trigger={<MoreVertical size={16} />}
                            items={[
                              ...(step
                                ? [
                                    {
                                      label: busy === row.id ? `${step.label}…` : step.label,
                                      disabled: busy === row.id,
                                      onSelect: () => advance(row),
                                    },
                                  ]
                                : []),
                              ...(screens[row.id]?.hidden
                                ? [{ label: "Show on kitchen screens", onSelect: () => toggleScreens(row, false) }]
                                : screens[row.id]?.hideable
                                  ? [{ label: "Hide from kitchen screens", onSelect: () => toggleScreens(row, true) }]
                                  : []),
                              { label: "Open order", onSelect: () => router.push(href) },
                            ]}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Pager {...pager} />
        </section>
      </div>
    </>
  );
}
