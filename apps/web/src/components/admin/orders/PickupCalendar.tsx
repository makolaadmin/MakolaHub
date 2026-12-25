"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { usePresence } from "@makola/ui";
import styles from "./orders.module.css";

/**
 * Change pickup (owner request, 2026-12-21): a small calendar that drops under the
 * Change button, as the Orders date filter does. Only days with pickup times are
 * active (the Kitchen's opening hours, 14 days ahead); the chosen day's times sit
 * under the calendar; Set pickup saves. Escape or a click away closes it.
 */

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

const utc = (key: string) => new Date(`${key}T00:00:00Z`);
const keyOf = (d: Date) => d.toISOString().slice(0, 10);

function shiftMonth(month: string, by: number): string {
  const d = utc(`${month}-01`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return keyOf(d).slice(0, 7);
}

function monthCells(month: string): (string | null)[] {
  const first = utc(`${month}-01`);
  const cells: (string | null)[] = Array.from({ length: first.getUTCDay() }, () => null);
  for (const d = new Date(first); d.getUTCMonth() === first.getUTCMonth(); d.setUTCDate(d.getUTCDate() + 1)) {
    cells.push(keyOf(d));
  }
  return cells;
}

export function PickupCalendar({
  slots,
  timeZone,
  current,
  pending,
  leaving,
  onSave,
  onClose,
}: {
  /** ISO instants the Kitchen offers. */
  slots: readonly string[];
  timeZone: string;
  /** The order's pickup time, or null for as soon as possible. */
  current: string | null;
  pending: boolean;
  /** Set while it fades away. */
  leaving: ReturnType<typeof usePresence>["leaving"];
  onSave: (iso: string) => void;
  onClose: () => void;
}) {
  const dayOf = useMemo(
    () => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }),
    [timeZone],
  );
  const timeOf = useMemo(
    () => new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }),
    [timeZone],
  );
  const byDay = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const s of slots) {
      const key = dayOf.format(new Date(s));
      map.set(key, [...(map.get(key) ?? []), s]);
    }
    return map;
  }, [slots, dayOf]);
  const days = [...byDay.keys()];
  const firstDay =
    (current && byDay.has(dayOf.format(new Date(current))) ? dayOf.format(new Date(current)) : null) ?? days[0] ?? null;
  const [day, setDay] = useState<string | null>(firstDay);
  const [chosen, setChosen] = useState<string | null>(
    current && slots.includes(new Date(current).toISOString()) ? new Date(current).toISOString() : null,
  );
  const [month, setMonth] = useState((firstDay ?? keyOf(new Date())).slice(0, 7));
  const ref = useRef<HTMLDivElement>(null);
  // Fixed to the window, under its button where it fits, else moved up just enough to
  // stay whole below the 64px top bar.
  const [place, setPlace] = useState<{ top: number; right: number } | null>(null);
  useLayoutEffect(() => {
    const pop = ref.current;
    const button = pop?.parentElement?.querySelector<HTMLElement>("[data-pickup-toggle]");
    if (!pop || !button) return;
    const b = button.getBoundingClientRect();
    const height = pop.offsetHeight;
    const top = Math.max(72, Math.min(b.bottom + 6, window.innerHeight - height - 12));
    setPlace({ top, right: Math.max(12, window.innerWidth - b.right) });
  }, []);

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[aria-pressed='true'], [data-day]:not(:disabled)")?.focus();
    const away = (event: PointerEvent) => {
      const target = event.target as HTMLElement;
      if (!ref.current?.contains(target) && !target.closest("[data-pickup-toggle]")) onClose();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [onClose]);

  const first = days[0]?.slice(0, 7) ?? month;
  const last = days[days.length - 1]?.slice(0, 7) ?? month;
  const times = day ? (byDay.get(day) ?? []) : [];
  const monthName = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    utc(`${month}-01`),
  );
  const full = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" });
  const dayName = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

  return (
    <div
      {...leaving}
      ref={ref}
      className={`${styles.datePop} ${styles.pickupPop}`}
      style={place ? { position: "fixed", top: place.top, right: place.right } : { visibility: "hidden" }}
      role="dialog"
      aria-label="Change pickup"
    >
      <div className={styles.pickupDays}>
        <div className={styles.dateHead}>
          <span className={styles.dateMonth} aria-live="polite">
            {monthName}
          </span>
          <button
            type="button"
            className={styles.dateNav}
            aria-label="Previous month"
            disabled={month <= first}
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.dateNav}
            aria-label="Next month"
            disabled={month >= last}
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
        <div className={styles.dateGrid} role="group" aria-label="Day">
          {WEEKDAYS.map((w, i) => (
            <span key={i} className={styles.dateWeekday} aria-hidden="true">
              {w}
            </span>
          ))}
          {monthCells(month).map((key, i) =>
            key ? (
              <button
                key={key}
                type="button"
                data-day=""
                className={styles.dateDay}
                aria-pressed={key === day}
                aria-label={full.format(utc(key))}
                disabled={!byDay.has(key)}
                onClick={() => {
                  setDay(key);
                  setChosen(null);
                }}
              >
                {Number(key.slice(8))}
              </button>
            ) : (
              <span key={`blank-${i}`} aria-hidden="true" />
            ),
          )}
        </div>
      </div>
      <div className={styles.pickupTimes}>
        <p className={styles.pickupDay}>{day ? dayName.format(utc(day)) : "Pickup time"}</p>
        {day ? (
          <div className={styles.timeGrid} role="group" aria-label="Time">
            {times.map((s) => (
              <button
                key={s}
                type="button"
                className={styles.timeChip}
                aria-pressed={s === chosen}
                onClick={() => setChosen(s)}
              >
                {timeOf.format(new Date(s))}
              </button>
            ))}
          </div>
        ) : (
          <p className={styles.pickupNone}>No pickup times in the next 14 days.</p>
        )}
      </div>
      <div className={styles.dateFoot}>
        <button type="button" className={styles.dateToday} onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className={styles.pickupSave}
          disabled={!chosen || pending}
          onClick={() => chosen && onSave(chosen)}
        >
          {pending ? "Saving…" : "Set pickup"}
        </button>
      </div>
    </div>
  );
}
