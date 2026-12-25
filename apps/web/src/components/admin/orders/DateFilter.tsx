"use client";

import { usePresence } from "@makola/ui";
import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import styles from "./orders.module.css";

/** "YYYY-MM-DD" as a UTC date, so calendar arithmetic ignores the browser's time zone. */
const utc = (key: string) => new Date(`${key}T00:00:00Z`);
const keyOf = (d: Date) => d.toISOString().slice(0, 10);
const MONTH = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const SHORT = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const FULL = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" });
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

function shiftMonth(month: string, by: number): string {
  const d = utc(`${month}-01`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return keyOf(d).slice(0, 7);
}

/** The month's days in weeks, Sunday first, with blanks before the 1st. */
function monthCells(month: string): (string | null)[] {
  const first = utc(`${month}-01`);
  const cells: (string | null)[] = Array.from({ length: first.getUTCDay() }, () => null);
  for (const d = new Date(first); d.getUTCMonth() === first.getUTCMonth(); d.setUTCDate(d.getUTCDate() + 1)) {
    cells.push(keyOf(d));
  }
  return cells;
}

/**
 * The Orders date filter (owner request, 2026-12-21): the same 38px box as the other
 * filters, showing "Today" or "Mon, Dec 21"; it opens a small month calendar with no
 * future days, and Today at the bottom.
 */
export function DateFilter({
  value,
  today,
  onChange,
}: {
  value: string;
  today: string;
  onChange: (d: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const { shown, leaving } = usePresence(open);
  const [month, setMonth] = useState(value.slice(0, 7));
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const labelId = useId();

  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>("[aria-pressed='true'], [data-today]")?.focus();
    const away = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const choose = (key: string) => {
    setOpen(false);
    button.current?.focus();
    if (key !== value) onChange(key);
  };

  return (
    <div
      ref={wrap}
      className={styles.dateFilter}
      data-set={value !== today ? "" : undefined}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          setOpen(false);
          button.current?.focus();
        }
      }}
    >
      <button
        ref={button}
        type="button"
        className={styles.dateButton}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Date: ${value === today ? "Today" : FULL.format(utc(value))}`}
        onClick={() => {
          setMonth(value.slice(0, 7));
          setOpen((o) => !o);
        }}
      >
        <CalendarDays aria-hidden="true" />
        <span>{value === today ? "Today" : SHORT.format(utc(value))}</span>
        {value === today ? <ChevronDown aria-hidden="true" className={styles.dateChevron} /> : null}
      </button>
      {value !== today ? (
        <button type="button" className={styles.dateClear} aria-label="Back to today" onClick={() => choose(today)}>
          <X aria-hidden="true" />
        </button>
      ) : null}
      {shown ? (
        <div {...leaving} className={styles.datePop} role="dialog" aria-labelledby={labelId}>
          <div className={styles.dateHead}>
            <span id={labelId} className={styles.dateMonth} aria-live="polite">
              {MONTH.format(utc(`${month}-01`))}
            </span>
            <button
              type="button"
              className={styles.dateNav}
              aria-label="Previous month"
              onClick={() => setMonth((m) => shiftMonth(m, -1))}
            >
              <ChevronLeft aria-hidden="true" />
            </button>
            <button
              type="button"
              className={styles.dateNav}
              aria-label="Next month"
              disabled={month >= today.slice(0, 7)}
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
                  className={styles.dateDay}
                  aria-pressed={key === value}
                  aria-label={FULL.format(utc(key))}
                  data-today={key === today ? "" : undefined}
                  disabled={key > today}
                  onClick={() => choose(key)}
                >
                  {Number(key.slice(8))}
                </button>
              ) : (
                <span key={`blank-${i}`} aria-hidden="true" />
              ),
            )}
          </div>
          <div className={styles.dateFoot}>
            <button type="button" className={styles.dateToday} onClick={() => choose(today)}>
              Today
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
