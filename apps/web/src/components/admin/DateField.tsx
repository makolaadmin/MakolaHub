"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Input, usePresence } from "@makola/ui";
import {
  dateText,
  DAY_TIMES,
  localToday,
  monthCells,
  MONTHS,
  parseDate,
  parseTime,
  shiftDay,
  shiftMonth,
  timeText,
  utc,
  WEEKDAYS,
} from "@/lib/admin/dates";
import styles from "./date-field.module.css";

/**
 * Admin's date and time fields, in place of the browser's own (owner request, 2026-12-23):
 * the look of every other field, with a small month calendar or a list of times under it.
 * Both can be typed too ("1/5/2026", "9:30 pm"); what cannot be read goes back to the last
 * value. The values are those of the native inputs: "2026-01-05" and "21:00", "" for none.
 */

interface CommonProps {
  id?: string;
  "aria-label"?: string;
  className?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  readOnly?: boolean;
  /** Cannot be emptied. */
  required?: boolean;
  /** The 38px box of the list filters. */
  filter?: boolean;
}

/** The text of a field while someone types in it; a complete value counts at once, the rest when they leave. */
function useTyped(
  p: CommonProps,
  show: (value: string) => string,
  read: (text: string) => string | null,
  whole: RegExp,
) {
  const [draft, setDraft] = useState<string | null>(null);
  const change = (value: string) => {
    if (value !== p.value) p.onChange(value);
  };
  return {
    text: draft ?? show(p.value),
    type: (text: string) => {
      setDraft(text);
      if (text.trim() === "") {
        if (!p.required) change("");
        return;
      }
      const value = whole.test(text.trim()) ? read(text) : null;
      if (value) change(value);
    },
    settle: () => {
      if (draft === null) return;
      const value = read(draft);
      if (value) change(value);
      setDraft(null);
    },
    pick: (value: string) => {
      setDraft(null);
      change(value);
    },
  };
}

/** Puts the open box under its field, or above it where there is more room, over everything else. */
function useBox<Box extends HTMLElement>(open: boolean, close: () => void) {
  const wrap = useRef<HTMLSpanElement>(null);
  const box = useRef<Box>(null);
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useLayoutEffect(() => {
    const pop = box.current;
    const field = wrap.current;
    if (!open || !pop || !field) return;
    pop.showPopover();
    const place = () => {
      const at = field.getBoundingClientRect();
      const { offsetHeight: height, offsetWidth: width } = pop;
      const room = document.documentElement.clientWidth;
      let top = at.bottom + 6;
      if (top + height > window.innerHeight - 8) {
        top = at.top - 6 - height >= 8 ? at.top - 6 - height : Math.max(8, window.innerHeight - height - 8);
      }
      pop.style.top = `${top}px`;
      pop.style.left = `${Math.max(8, Math.min(at.left, room - width - 8))}px`;
    };
    place();
    const moved = (event: Event) => {
      if (!pop.contains(event.target as Node)) place();
    };
    const away = (event: PointerEvent) => {
      if (!field.contains(event.target as Node)) closeRef.current();
    };
    window.addEventListener("resize", place);
    document.addEventListener("scroll", moved, true);
    document.addEventListener("pointerdown", away);
    return () => {
      window.removeEventListener("resize", place);
      document.removeEventListener("scroll", moved, true);
      document.removeEventListener("pointerdown", away);
    };
  }, [open]);
  return { wrap, box };
}

/** Escape closes the box only, not the panel or the dialog the field is in. */
function escape(event: KeyboardEvent, open: boolean, close: () => void) {
  if (event.key !== "Escape" || !open) return;
  event.preventDefault();
  event.stopPropagation();
  close();
}

const FULL = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" });

export interface DateFieldProps extends CommonProps {
  min?: string;
  max?: string;
  /** Today where the business is; this device's day otherwise. */
  today?: string;
  /** The month and the year are chosen from lists: for dates years away, such as a birthday. */
  years?: { readonly from: number; readonly to: number };
}

export function DateField(props: DateFieldProps) {
  const { min, max, value, years } = props;
  const [open, setOpen] = useState(false);
  const [today, setToday] = useState(props.today ?? "");
  const [month, setMonth] = useState("");
  /** The day the arrow keys are on; focus follows it once its month is drawn. */
  const [cursor, setCursor] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const calendarId = useId();
  const allowed = (key: string) => (!min || key >= min) && (!max || key <= max);
  const typed = useTyped(
    props,
    dateText,
    (text) => {
      const key = parseDate(text);
      return key && allowed(key) ? key : null;
    },
    /\b\d{4}$|^\d{4}-\d{2}-\d{2}$/,
  );
  const close = () => setOpen(false);
  const { wrap, box } = useBox<HTMLDivElement>(open, close);
  const { shown, leaving } = usePresence(open);

  useEffect(() => {
    if (cursor) box.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus();
  }, [cursor, month, box]);

  const show = (enter: boolean) => {
    if (props.disabled || props.readOnly) return;
    const now = props.today ?? localToday();
    const start = value || (min && now < min ? min : max && now > max ? max : now);
    setToday(now);
    setMonth(start.slice(0, 7));
    setCursor(enter ? start : null);
    setOpen(true);
  };
  const pick = (key: string) => {
    typed.pick(key);
    close();
    input.current?.focus();
  };
  const walk = (event: KeyboardEvent) => {
    const from = (event.target as HTMLElement).dataset.day;
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!from || !by) return;
    event.preventDefault();
    const to = shiftDay(from, by);
    if (!allowed(to)) return;
    setMonth(to.slice(0, 7));
    setCursor(to);
  };

  const cells: (string | null)[] = shown ? monthCells(month) : [];
  // Always six weeks, so the box keeps its height from month to month.
  while (cells.length < 42) cells.push(null);
  const clearable = value !== "" && !props.required && !props.disabled && !props.readOnly;

  return (
    <span
      ref={wrap}
      className={`${styles.wrap} ${props.className ?? ""}`}
      data-filter={props.filter ? "" : undefined}
      onKeyDown={(event) =>
        escape(event, open, () => {
          close();
          input.current?.focus();
        })
      }
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
      }}
    >
      <Input
        ref={input}
        id={props.id}
        aria-label={props["aria-label"]}
        // A combobox may say it opens a calendar; a plain text box may not (axe aria-allowed-attr).
        role="combobox"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={shown ? calendarId : undefined}
        autoComplete="off"
        // A touch opens the calendar, not the phone's keyboard.
        inputMode="none"
        placeholder={props.filter ? "Any date" : "Pick a date"}
        value={typed.text}
        disabled={props.disabled}
        readOnly={props.readOnly}
        onClick={() => {
          if (!open) show(false);
        }}
        onChange={(event) => typed.type(event.target.value)}
        onBlur={typed.settle}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            show(true);
          } else if (event.key === "Enter" && open) {
            event.preventDefault();
            typed.settle();
            close();
          }
        }}
      />
      {clearable ? (
        <button
          type="button"
          className={styles.clear}
          aria-label="Clear the date"
          onClick={() => {
            pick("");
          }}
        >
          <X aria-hidden="true" />
        </button>
      ) : (
        <CalendarDays className={styles.icon} aria-hidden="true" data-field-icon="" />
      )}
      {shown ? (
        <div
          {...leaving}
          ref={box}
          id={calendarId}
          popover="manual"
          className={styles.calendar}
          role="dialog"
          aria-labelledby={titleId}
        >
          <div className={styles.head}>
            {years ? (
              <span className={styles.lists} id={titleId}>
                <span>
                  <select
                    aria-label="Month"
                    value={month.slice(5)}
                    onChange={(event) => setMonth(`${month.slice(0, 4)}-${event.target.value}`)}
                  >
                    {MONTHS.map((name, i) => (
                      <option key={name} value={String(i + 1).padStart(2, "0")}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown aria-hidden="true" />
                </span>
                <span>
                  <select
                    aria-label="Year"
                    value={month.slice(0, 4)}
                    onChange={(event) => setMonth(`${event.target.value}-${month.slice(5)}`)}
                  >
                    {Array.from({ length: years.to - years.from + 1 }, (_, i) => years.to - i).map((y) => (
                      <option key={y}>{y}</option>
                    ))}
                  </select>
                  <ChevronDown aria-hidden="true" />
                </span>
              </span>
            ) : (
              <span id={titleId} className={styles.month} aria-live="polite">
                {MONTHS[Number(month.slice(5)) - 1]} {month.slice(0, 4)}
              </span>
            )}
            <button
              type="button"
              className={styles.nav}
              aria-label="Previous month"
              disabled={Boolean(min && month <= min.slice(0, 7)) || (years && month <= `${years.from}-01`)}
              onClick={() => setMonth(shiftMonth(month, -1))}
            >
              <ChevronLeft aria-hidden="true" />
            </button>
            <button
              type="button"
              className={styles.nav}
              aria-label="Next month"
              disabled={Boolean(max && month >= max.slice(0, 7)) || (years && month >= `${years.to}-12`)}
              onClick={() => setMonth(shiftMonth(month, 1))}
            >
              <ChevronRight aria-hidden="true" />
            </button>
          </div>
          <div className={styles.grid} role="group" aria-label="Day" onKeyDown={walk}>
            {WEEKDAYS.map((w, i) => (
              <span key={i} className={styles.weekday} aria-hidden="true">
                {w}
              </span>
            ))}
            {cells.map((key, i) =>
              key ? (
                <button
                  key={key}
                  type="button"
                  className={styles.day}
                  data-day={key}
                  data-today={key === today ? "" : undefined}
                  aria-pressed={key === value}
                  aria-label={FULL.format(utc(key))}
                  disabled={!allowed(key)}
                  onClick={() => pick(key)}
                >
                  {Number(key.slice(8))}
                </button>
              ) : (
                <span key={`blank-${i}`} className={styles.blank} aria-hidden="true" />
              ),
            )}
          </div>
        </div>
      ) : null}
    </span>
  );
}

export function TimeField(props: CommonProps) {
  const { value } = props;
  const ownId = useId();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const typed = useTyped(props, timeText, parseTime, /^\d{1,2}:\d{2}(\s*[ap]\.?m\.?)?$|^\d{1,2}\s*[ap]\.?m\.?$/i);
  const close = () => setOpen(false);
  const { wrap, box } = useBox<HTMLUListElement>(open, close);
  const { shown, leaving } = usePresence(open);

  useLayoutEffect(() => {
    if (open) box.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active, box]);

  const show = () => {
    if (props.disabled || props.readOnly) return;
    // The quarter at or before the time set; nine in the morning for none.
    const at = DAY_TIMES.findLastIndex((t) => t <= (value || "09:00"));
    setActive(Math.max(0, at));
    setOpen(true);
  };
  const pick = (time: string) => {
    typed.pick(time);
    close();
  };

  return (
    <span
      ref={wrap}
      className={`${styles.wrap} ${props.className ?? ""}`}
      data-filter={props.filter ? "" : undefined}
      onKeyDown={(event) => escape(event, open, close)}
    >
      <Input
        id={props.id ?? ownId}
        role="combobox"
        aria-label={props["aria-label"]}
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        aria-autocomplete="none"
        autoComplete="off"
        inputMode="none"
        placeholder="Time"
        value={typed.text}
        disabled={props.disabled}
        readOnly={props.readOnly}
        onClick={() => {
          if (!open) show();
        }}
        onChange={(event) => {
          typed.type(event.target.value);
          close();
        }}
        onBlur={() => {
          typed.settle();
          close();
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!open) show();
            else
              setActive((i) => Math.min(DAY_TIMES.length - 1, Math.max(0, i + (event.key === "ArrowDown" ? 1 : -1))));
          } else if (event.key === "Enter" && open) {
            event.preventDefault();
            pick(DAY_TIMES[active]!);
          }
        }}
      />
      <ChevronDown className={styles.icon} aria-hidden="true" data-field-icon="" />
      {shown ? (
        <ul
          {...leaving}
          ref={box}
          id={listId}
          popover="manual"
          className={styles.times}
          role="listbox"
          aria-label="Time"
        >
          {DAY_TIMES.map((time, i) => (
            <li
              key={time}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={time === value}
              data-active={i === active ? "" : undefined}
              // The field keeps the focus.
              onPointerDown={(event) => event.preventDefault()}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(time)}
            >
              {timeText(time)}
            </li>
          ))}
        </ul>
      ) : null}
    </span>
  );
}
