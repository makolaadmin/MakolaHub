"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState, type RefObject } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useHoldPageScroll, type usePresence } from "@makola/ui";
import styles from "./pickup-picker.module.css";

/** The pickup slots of one local day (the Kitchen's time zone). */
export interface PickupDay {
  /** "2026-12-21". */
  key: string;
  /** "Today", "Tomorrow", then the weekday. */
  label: string;
  slots: string[];
}

/** Slots grouped by the Kitchen's local day. */
export function groupSlots(slots: readonly string[], timeZone: string): PickupDay[] {
  const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  const today = dayKey.format(new Date());
  const tomorrow = dayKey.format(new Date(Date.now() + 86_400_000));
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long" });
  const days = new Map<string, PickupDay>();
  for (const slot of slots) {
    const at = new Date(slot);
    const key = dayKey.format(at);
    const day = days.get(key) ?? {
      key,
      label: key === today ? "Today" : key === tomorrow ? "Tomorrow" : weekday.format(at),
      slots: [],
    };
    day.slots.push(slot);
    days.set(key, day);
  }
  return [...days.values()];
}

const pad = (n: number) => String(n).padStart(2, "0");
/** A "YYYY-MM-DD" key as a UTC date, so calendar arithmetic ignores the browser's time zone. */
export const utc = (key: string) => new Date(`${key}T00:00:00Z`);
export const monthOf = (key: string) => key.slice(0, 7);
export function shiftMonth(month: string, by: number): string {
  const [y = 0, m = 1] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}
/** The month's cells, Sunday first: null for the blanks before the 1st. */
export function monthCells(month: string): (string | null)[] {
  const [y = 0, m = 1] = month.split("-").map(Number);
  const blanks = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [...Array<null>(blanks).fill(null), ...Array.from({ length: count }, (_, i) => `${month}-${pad(i + 1)}`)];
}

export const MONTH = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
export const FULL_DATE = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "long",
  month: "long",
  day: "numeric",
});
const SHORT_DATE = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "short",
  month: "short",
  day: "numeric",
});
// 4 January 2026 was a Sunday.
const WEEKDAYS = Array.from({ length: 7 }, (_, i) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "narrow" }).format(new Date(Date.UTC(2026, 0, 4 + i))),
);

interface Props {
  days: readonly PickupDay[];
  day: string;
  slot: string;
  timeZone: string;
  onDay: (key: string) => void;
  onSlot: (slot: string) => void;
}

/**
 * Pickup date and time (UI_UX §5.8): a small month calendar, where only the days
 * with pickup slots can be chosen, beside the chosen day's times. Side by side
 * when there is room, stacked otherwise.
 */
function PickupPicker({ days, day, slot, timeZone, onDay, onSlot }: Props) {
  const byKey = useMemo(() => new Map(days.map((d) => [d.key, d])), [days]);
  const months = useMemo(() => [...new Set(days.map((d) => monthOf(d.key)))].sort(), [days]);
  const [month, setMonth] = useState(() => monthOf(day || days[0]?.key || ""));
  const today = useMemo(
    () =>
      new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
        new Date(),
      ),
    [timeZone],
  );
  const clock = useMemo(
    () => new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }),
    [timeZone],
  );
  const listRef = useRef<HTMLDivElement>(null);
  const slots = byKey.get(day)?.slots ?? [];

  // Show the chosen time: scroll the list itself, never the page.
  useEffect(() => {
    const list = listRef.current;
    const chosen = list?.querySelector<HTMLElement>("[aria-pressed='true']");
    // The list is positioned, so offsetTop is measured from its top.
    if (list) list.scrollTop = chosen ? chosen.offsetTop - 8 : 0;
  }, [day]);

  const canBack = months.some((m) => m < month);
  const canForward = months.some((m) => m > month);

  return (
    <div className={styles.panel}>
      <div className={styles.calendar}>
        <div className={styles.calHead}>
          <span className={styles.month} aria-live="polite">
            {MONTH.format(utc(`${month}-01`))}
          </span>
          <span className={styles.navs}>
            <button
              type="button"
              className={styles.nav}
              aria-label="Previous month"
              disabled={!canBack}
              onClick={() => setMonth((m) => shiftMonth(m, -1))}
            >
              <ChevronLeft aria-hidden="true" />
            </button>
            <button
              type="button"
              className={styles.nav}
              aria-label="Next month"
              disabled={!canForward}
              onClick={() => setMonth((m) => shiftMonth(m, 1))}
            >
              <ChevronRight aria-hidden="true" />
            </button>
          </span>
        </div>
        <div className={styles.grid} role="group" aria-label="Pickup date">
          {WEEKDAYS.map((w, i) => (
            <span key={i} className={styles.weekday} aria-hidden="true">
              {w}
            </span>
          ))}
          {monthCells(month).map((key, i) =>
            key ? (
              <button
                key={key}
                type="button"
                className={styles.date}
                data-date=""
                data-available={byKey.has(key) ? "" : undefined}
                data-today={key === today ? "" : undefined}
                aria-pressed={key === day}
                aria-label={FULL_DATE.format(utc(key))}
                disabled={!byKey.has(key)}
                onClick={() => onDay(key)}
              >
                {Number(key.slice(8))}
              </button>
            ) : (
              <span key={`blank-${i}`} aria-hidden="true" />
            ),
          )}
        </div>
      </div>

      <div className={styles.times}>
        <p className={styles.timesHead}>{day ? SHORT_DATE.format(utc(day)) : "Choose a day"}</p>
        <div ref={listRef} className={styles.slotList} role="group" aria-label="Pickup time">
          {slots.map((s) => (
            <button key={s} type="button" className={styles.slot} aria-pressed={s === slot} onClick={() => onSlot(s)}>
              {clock.format(new Date(s))}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * The picker shown only when wanted (UI_UX §5.8): a soft popover under the
 * pickup tiles, a bottom sheet over a scrim on phones. It opens on the chosen
 * date; Escape, a click outside or focus leaving it closes it, and choosing a
 * time closes it from the form.
 */
export function PickupPopover({
  anchorRef,
  leaving,
  onClose,
  ...picker
}: Props & {
  /** The Schedule tile: clicks on it toggle the popover, so they are not "outside". */
  anchorRef: RefObject<HTMLElement | null>;
  /** Set while it fades away. */
  leaving: ReturnType<typeof usePresence>["leaving"];
  /** `refocus`: give focus back to the Schedule tile (keyboard closes). */
  onClose: (refocus: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useEffectEvent((refocus: boolean) => onClose(refocus));
  // On phones it is a sheet over the dimmed page; wider, a popover that scrolls with it.
  const closing = leaving !== null;
  useHoldPageScroll(!closing, "(max-width: 760px)");

  useEffect(() => {
    const popover = ref.current;
    if (!popover || closing) return;
    const date =
      popover.querySelector<HTMLElement>("[data-date][aria-pressed='true']") ??
      popover.querySelector<HTMLElement>("[data-date]:not(:disabled)");
    date?.focus({ preventScroll: true });
    if (window.matchMedia("(min-width: 761px)").matches) {
      const smooth = window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
      popover.scrollIntoView({ block: "nearest", behavior: smooth ? "smooth" : "auto" });
    }
    const outside = (node: EventTarget | null) =>
      node instanceof Node && !popover.contains(node) && !anchorRef.current?.contains(node);
    const onPointerDown = (event: PointerEvent) => {
      if (outside(event.target)) close(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      close(true);
    };
    const onFocusOut = (event: FocusEvent) => {
      if (event.relatedTarget && outside(event.relatedTarget)) close(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    popover.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      popover.removeEventListener("focusout", onFocusOut);
    };
  }, [anchorRef, closing]);

  return (
    <>
      <div className={styles.scrim} data-leaving={closing ? "" : undefined} aria-hidden="true" />
      <div {...leaving} ref={ref} className={styles.popover} role="dialog" aria-label="Schedule pickup">
        <div className={styles.sheetHead}>
          <span>Schedule pickup</span>
          <button type="button" className={styles.nav} aria-label="Close" onClick={() => onClose(true)}>
            <X aria-hidden="true" />
          </button>
        </div>
        <PickupPicker {...picker} />
      </div>
    </>
  );
}
