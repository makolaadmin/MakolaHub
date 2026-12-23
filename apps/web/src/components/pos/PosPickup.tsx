"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button, Dialog } from "@makola/ui";
import { FULL_DATE, MONTH, groupSlots, monthCells, monthOf, shiftMonth, utc } from "@/components/checkout/PickupPicker";
import { fiveWeeks } from "@/lib/pos/cart";
import styles from "./pickup.module.css";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

/** As soon as possible: a choice beside the clock times. */
const ASAP = "asap";

interface Props {
  readonly slots: readonly string[];
  readonly timezone: string;
  /** The time already on the order; null for as soon as possible. */
  readonly slot: string | null;
  /** The outlets take orders right now, so "as soon as possible" can be promised. */
  readonly openNow: boolean;
  readonly onUse: (slot: string | null) => void;
  readonly onClose: () => void;
}

/**
 * Pickup date and time for the till (owner request, 2026-12-22, after OrderDesk): the month
 * between its arrows, Today and Tomorrow under it, the day's times beside it, and Use time to
 * confirm. Its size never changes with the month or the day. Mounted while open.
 */
export function PosPickup({ slots, timezone, slot, openNow, onUse, onClose }: Props) {
  const dayKey = useMemo(
    () => new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }),
    [timezone],
  );
  const clock = useMemo(
    () => new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", minute: "2-digit" }),
    [timezone],
  );
  // The window is open for a moment: the days it opened with stay.
  const [[today, tomorrow]] = useState(() => {
    const now = Date.now();
    return [dayKey.format(now), dayKey.format(now + 86_400_000)] as const;
  });
  const byKey = useMemo(() => new Map(groupSlots(slots, timezone).map((d) => [d.key, d.slots])), [slots, timezone]);
  const canChoose = (key: string) => byKey.has(key) || (openNow && key === today);

  const [day, setDay] = useState(() =>
    slot ? dayKey.format(new Date(slot)) : openNow ? today : ([...byKey.keys()][0] ?? ""),
  );
  const [choice, setChoice] = useState<string | null>(slot ?? (openNow ? ASAP : null));
  const [month, setMonth] = useState(() => monthOf(day || today));
  const months = [...byKey.keys(), ...(openNow ? [today] : [])].map(monthOf);
  const times = byKey.get(day) ?? [];

  // Show the chosen time: scroll the list itself.
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const chosen = list?.querySelector<HTMLElement>("[aria-pressed='true']");
    if (list) list.scrollTop = chosen ? chosen.offsetTop - 8 : 0;
  }, [day]);

  function pickDay(key: string) {
    if (key === day) return;
    setDay(key);
    setMonth(monthOf(key));
    // A time belongs to its day: the cashier chooses again.
    setChoice(openNow && key === today ? ASAP : null);
  }

  const time = (value: string, label: string) => (
    <button
      key={value}
      type="button"
      className={styles.time}
      aria-pressed={choice === value}
      onClick={() => setChoice(value)}
    >
      {label}
    </button>
  );

  return (
    <Dialog
      open
      onClose={onClose}
      title="Pickup"
      className={styles.dialog}
      footer={
        <>
          <Button size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={choice === null}
            onClick={() => choice !== null && onUse(choice === ASAP ? null : choice)}
          >
            Use time
          </Button>
        </>
      }
    >
      <div className={styles.panel}>
        <div className={styles.calendar}>
          <div className={styles.monthRow}>
            <button
              type="button"
              className={styles.arrow}
              aria-label="Previous month"
              disabled={!months.some((m) => m < month)}
              onClick={() => setMonth((m) => shiftMonth(m, -1))}
            >
              <ChevronLeft aria-hidden="true" />
            </button>
            <span aria-live="polite">{MONTH.format(utc(`${month}-01`))}</span>
            <button
              type="button"
              className={styles.arrow}
              aria-label="Next month"
              disabled={!months.some((m) => m > month)}
              onClick={() => setMonth((m) => shiftMonth(m, 1))}
            >
              <ChevronRight aria-hidden="true" />
            </button>
          </div>
          <div className={styles.days} role="group" aria-label="Pickup date">
            {WEEKDAYS.map((w) => (
              <span key={w} className={styles.weekday} aria-hidden="true">
                {w}
              </span>
            ))}
            {fiveWeeks(monthCells(month), canChoose).map((key, i) =>
              key ? (
                <button
                  key={key}
                  type="button"
                  className={styles.day}
                  data-today={key === today ? "" : undefined}
                  aria-pressed={key === day}
                  aria-label={FULL_DATE.format(utc(key))}
                  disabled={!canChoose(key)}
                  onClick={() => pickDay(key)}
                >
                  {Number(key.slice(8))}
                </button>
              ) : (
                <span key={`blank-${i}`} aria-hidden="true" />
              ),
            )}
          </div>
          <div className={styles.quick}>
            {(
              [
                ["Today", today],
                ["Tomorrow", tomorrow],
              ] as const
            ).map(([label, key]) => (
              <button
                key={key}
                type="button"
                className={styles.time}
                aria-pressed={key === day}
                disabled={!canChoose(key)}
                onClick={() => pickDay(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.times}>
          <p className={styles.dayName}>{day ? FULL_DATE.format(utc(day)) : "Choose a date"}</p>
          <div ref={listRef} className={styles.list} role="group" aria-label="Pickup time">
            {openNow && day === today ? time(ASAP, "ASAP") : null}
            {times.map((s) => time(s, clock.format(new Date(s))))}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
