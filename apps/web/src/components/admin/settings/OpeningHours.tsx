"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, MoreVertical, Plus, X } from "lucide-react";
import type { DivisionCode } from "@makola/config";
import { Button, Dialog, IconButton, Input, Menu, Notice, SegmentedControl, Switch } from "@makola/ui";
import { useAdminFlash } from "@/components/admin/AdminFlash";
import { TimeField } from "@/components/admin/DateField";
import { DivisionSelect } from "@/components/admin/DivisionSelect";
import adminStyles from "@/components/admin/admin.module.css";
import {
  dateLabel,
  fieldTime,
  hoursPayload,
  rangesLabel,
  rangesProblem,
  weekRows,
  type DayHours,
  type OutletSettings,
  type SpecialDay,
  type TimeRange,
} from "@/lib/admin/outlet-settings";
import { deleteSpecialDay, saveHours, saveSpecialDay } from "@/lib/admin/outlet-settings-actions";
import styles from "./settings.module.css";

/**
 * Admin → Opening hours (M3.1, ADR-066): a division's week, with its special days (holidays,
 * early closings) beside it. Saving needs settings.edit at the outlet. The phone, the
 * address, the time zone and sales tax are both divisions' and live in Settings (ADR-107).
 */

const DEFAULT_RANGE: TimeRange = { opens_at: "09:00", closes_at: "21:00" };

export function OpeningHours({
  divisions,
  settings,
}: {
  /** The divisions whose hours the person sees; with two, a Kitchen or Store dropdown (ADR-093). */
  divisions: readonly DivisionCode[];
  settings: OutletSettings;
}) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const [pending, start] = useTransition();
  const [baseline, setBaseline] = useState(() => weekRows(settings.hours));
  const [rows, setRows] = useState<DayHours[]>(baseline);
  const [editing, setEditing] = useState<SpecialDay | "new" | null>(null);
  const edit = settings.can_edit;

  const problems = rows.map((d) => rangesProblem(d.ranges));
  const dirty = JSON.stringify(rows) !== JSON.stringify(baseline);
  const blockedBy = problems.find(Boolean) ?? null;
  const page = useRef<HTMLDivElement>(null);

  const setDay = (weekday: number, ranges: TimeRange[]) =>
    setRows((prev) => prev.map((d) => (d.weekday === weekday ? { ...d, ranges } : d)));
  const copy = (from: DayHours, to: (weekday: number) => boolean) =>
    setRows((prev) => prev.map((d) => (to(d.weekday) ? { ...d, ranges: from.ranges.map((r) => ({ ...r })) } : d)));

  const save = () => {
    if (blockedBy) {
      // The reason also stands beside what it is about: bring that into view.
      flash(blockedBy, "bad");
      page.current?.querySelector(`.${styles.error}`)?.scrollIntoView({ block: "center" });
      return;
    }
    start(async () => {
      const result = await saveHours(settings.division_location_id, hoursPayload(rows));
      if (!result.ok) return flash(result.error ?? "Something went wrong.", "bad");
      setBaseline(rows);
      flash("Opening hours saved.");
      router.refresh();
    });
  };

  const today = todayHours(settings);
  return (
    <div ref={page} className={`${styles.page} ${styles.wide}`}>
      <header className={adminStyles.productsHead}>
        <div>
          <h1 className={adminStyles.productsTitle}>Opening hours</h1>
          <p className={styles.status}>
            <span className={styles.dot} data-tone={settings.open_now ? "good" : undefined} aria-hidden="true" />
            {settings.open_now ? "Open now" : "Closed now"} · Today {today}
          </p>
        </div>
        <div className={adminStyles.headActions}>
          <DivisionSelect divisions={divisions} page="hours" unsaved={dirty} />
          {edit ? (
            <Button variant="primary" disabled={!dirty} pending={pending} onClick={save}>
              Save changes
            </Button>
          ) : null}
        </div>
      </header>

      {!edit ? <Notice tone="info">View only.</Notice> : null}

      <div className={styles.layout}>
        <div className={styles.main}>
          <section className={styles.card} aria-labelledby="week-title">
            <div className={styles.cardHead}>
              <h2 id="week-title">Weekly hours</h2>
            </div>
            <ul className={styles.days}>
              {rows.map((d, i) => {
                const open = d.ranges.length > 0;
                return (
                  <li key={d.weekday} className={styles.day}>
                    <span className={styles.dayName}>{d.label}</span>
                    <Switch
                      className={styles.dayToggle}
                      label=""
                      aria-label={`${d.label} open`}
                      checked={open}
                      disabled={!edit}
                      onChange={(e) => setDay(d.weekday, e.target.checked ? [lastOpen(rows, i)] : [])}
                    />
                    {open ? (
                      <RangesEditor
                        day={d.label}
                        ranges={d.ranges}
                        disabled={!edit}
                        problem={problems[i] ?? null}
                        onChange={(ranges) => setDay(d.weekday, ranges)}
                      />
                    ) : (
                      <span className={styles.closed}>Closed</span>
                    )}
                    {edit && open ? (
                      <Menu
                        label={`Copy ${d.label}'s hours`}
                        iconOnly
                        trigger={<MoreVertical size={16} aria-hidden="true" />}
                        items={[
                          { label: "Copy to every day", onSelect: () => copy(d, () => true) },
                          { label: "Copy to weekdays", onSelect: () => copy(d, (w) => w >= 1 && w <= 5) },
                        ]}
                      />
                    ) : (
                      <span />
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        <aside className={styles.aside} aria-label="Special days">
          <section className={styles.card} aria-labelledby="special-title">
            <div className={styles.cardHead}>
              <h2 id="special-title">Special days</h2>
              {edit ? (
                <Button size="sm" onClick={() => setEditing("new")}>
                  <Plus size={14} aria-hidden="true" /> Add special day
                </Button>
              ) : null}
            </div>
            {settings.special_days.length === 0 ? (
              <p className={styles.empty}>None</p>
            ) : (
              <ul className={styles.specials}>
                {settings.special_days.map((s) => (
                  <li key={s.date} className={styles.special}>
                    <b>{dateLabel(s.date)}</b>
                    <span>
                      {s.is_closed ? "Closed" : rangesLabel(s.hours)}
                      {s.note ? <small>{s.note}</small> : null}
                    </span>
                    {edit ? (
                      <Menu
                        label={`Actions for ${dateLabel(s.date)}`}
                        iconOnly
                        trigger={<MoreVertical size={16} aria-hidden="true" />}
                        items={[
                          { label: "Edit", onSelect: () => setEditing(s) },
                          {
                            label: "Remove",
                            tone: "danger",
                            onSelect: () =>
                              start(async () => {
                                const r = await deleteSpecialDay(settings.division_location_id, s.date);
                                if (!r.ok) return flash(r.error ?? "Something went wrong.", "bad");
                                flash(`${dateLabel(s.date)} removed.`);
                                router.refresh();
                              }),
                          },
                        ]}
                      />
                    ) : (
                      <span />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      {editing ? (
        <SpecialDayDialog
          day={editing === "new" ? null : editing}
          today={settings.today}
          taken={settings.special_days.map((s) => s.date)}
          pending={pending}
          onCancel={() => setEditing(null)}
          onSave={(day) =>
            start(async () => {
              const r = await saveSpecialDay(settings.division_location_id, day);
              if (!r.ok) return flash(r.error ?? "Something went wrong.", "bad");
              setEditing(null);
              flash(`${dateLabel(day.date)} saved.`);
              router.refresh();
            })
          }
        />
      ) : null}
      {region}
    </div>
  );
}

/** Today's hours as a line: a special day first, else the week. */
function todayHours(s: OutletSettings): string {
  const special = s.special_days.find((d) => d.date === s.today);
  if (special)
    return special.is_closed ? `closed${special.note ? ` (${special.note})` : ""}` : rangesLabel(special.hours);
  const [y, m, d] = s.today.split("-").map(Number);
  const weekday = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
  const label = rangesLabel(s.hours.filter((h) => h.weekday === weekday));
  return label === "Closed" ? "closed" : label;
}

/** A day turned on starts with the hours of the nearest open day above it, else 09:00 to 21:00. */
function lastOpen(rows: readonly DayHours[], index: number): TimeRange {
  for (let i = index - 1; i >= 0; i--) if (rows[i]!.ranges[0]) return { ...rows[i]!.ranges[0]! };
  const any = rows.find((d) => d.ranges[0]);
  return any ? { ...any.ranges[0]! } : DEFAULT_RANGE;
}

function RangesEditor(props: {
  day: string;
  ranges: readonly TimeRange[];
  disabled: boolean;
  problem: string | null;
  onChange: (ranges: TimeRange[]) => void;
}) {
  const set = (i: number, key: keyof TimeRange, value: string) =>
    props.onChange(props.ranges.map((r, j) => (j === i ? { ...r, [key]: value } : r)));
  return (
    <div className={styles.ranges}>
      {props.ranges.map((r, i) => (
        <div key={i} className={styles.range}>
          <TimeField
            className={styles.time}
            aria-label={`${props.day} opens`}
            value={fieldTime(r.opens_at)}
            required
            disabled={props.disabled}
            onChange={(value) => set(i, "opens_at", value)}
          />
          <span>to</span>
          <TimeField
            className={styles.time}
            aria-label={`${props.day} closes`}
            value={fieldTime(r.closes_at)}
            required
            disabled={props.disabled}
            onChange={(value) => set(i, "closes_at", value)}
          />
          {!props.disabled && props.ranges.length > 1 ? (
            <IconButton
              label={`Remove ${props.day} ${rangesLabel([r])}`}
              icon={<X size={16} aria-hidden="true" />}
              onClick={() => props.onChange(props.ranges.filter((_, j) => j !== i))}
            />
          ) : null}
          {!props.disabled && i === props.ranges.length - 1 && props.ranges.length < 3 ? (
            <IconButton
              label={`Add hours to ${props.day}`}
              icon={<Plus size={16} aria-hidden="true" />}
              onClick={() => {
                const last = props.ranges[props.ranges.length - 1];
                const from = last && last.closes_at !== "00:00" ? last.closes_at : "17:00";
                props.onChange([...props.ranges, { opens_at: from, closes_at: from < "22:00" ? "22:00" : "00:00" }]);
              }}
            />
          ) : null}
        </div>
      ))}
      {props.problem ? (
        <p className={styles.error} role="alert">
          {props.problem}
        </p>
      ) : null}
    </div>
  );
}

function SpecialDayDialog(props: {
  day: SpecialDay | null;
  today: string;
  taken: readonly string[];
  pending: boolean;
  onCancel: () => void;
  onSave: (day: { date: string; closed: boolean; hours: TimeRange[]; note: string }) => void;
}) {
  const [date, setDate] = useState(props.day?.date ?? "");
  const [state, setState] = useState<"closed" | "open">(props.day && !props.day.is_closed ? "open" : "closed");
  const [ranges, setRanges] = useState<TimeRange[]>(
    props.day?.hours.length
      ? props.day.hours.map((r) => ({ ...r, closes_at: fieldTime(r.closes_at) }))
      : [DEFAULT_RANGE],
  );
  const [note, setNote] = useState(props.day?.note ?? "");
  const problem = state === "open" ? rangesProblem(ranges) : null;
  const replaces = !props.day && date !== "" && props.taken.includes(date);
  const ready = date !== "" && date >= props.today && !problem;

  return (
    <Dialog
      open
      onClose={props.onCancel}
      dismissOnBackdrop={false}
      className={styles.specialDialog}
      title={props.day ? `Edit ${dateLabel(props.day.date)}` : "Add special day"}
      footer={
        <>
          {/* The hours problem sits in the footer, so the dialog never changes size. */}
          <p className={styles.specialProblem} role="alert">
            {problem}
          </p>
          <Button onClick={props.onCancel}>Cancel</Button>
          <Button variant="primary" type="submit" form="special-day" disabled={!ready} pending={props.pending}>
            Save day
          </Button>
        </>
      }
    >
      <form
        id="special-day"
        className={styles.specialForm}
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) props.onSave({ date, closed: state === "closed", hours: ranges, note });
        }}
      >
        <MonthCalendar
          today={props.today}
          value={date}
          taken={props.taken}
          locked={props.day !== null}
          onChange={setDate}
        />
        <div className={styles.specialSide}>
          <p className={styles.specialDate} aria-live="polite">
            <span>{date ? longDate(date) : "Pick a date"}</span>
            {replaces ? <small>Replaces its hours</small> : null}
          </p>
          <SegmentedControl
            className={styles.specialState}
            label="That day"
            value={state}
            onChange={setState}
            options={[
              { value: "closed", label: "Closed" },
              { value: "open", label: "Different hours" },
            ]}
          />
          <div className={styles.specialHours}>
            {state === "open" ? (
              <RangesEditor day="That day" ranges={ranges} disabled={false} problem={null} onChange={setRanges} />
            ) : null}
          </div>
          <Input
            aria-label="Note"
            value={note}
            maxLength={120}
            placeholder="Note (optional)"
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </form>
    </Dialog>
  );
}

/* Dates are plain YYYY-MM-DD strings in the location's zone; the math runs in UTC so no
   browser time zone can shift a day. */
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function utc(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}
function longDate(date: string): string {
  return new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }).format(
    utc(date),
  );
}

/** A month to pick one day from: past days off, special days dotted, today ringed. */
function MonthCalendar(props: {
  today: string;
  value: string;
  taken: readonly string[];
  locked: boolean;
  onChange: (date: string) => void;
}) {
  const start = (props.value || props.today).slice(0, 7);
  const [month, setMonth] = useState(start);
  const first = utc(`${month}-01`);
  const firstMonth = props.today.slice(0, 7);
  const shift = (n: number) => {
    const d = new Date(first);
    d.setUTCMonth(d.getUTCMonth() + n);
    setMonth(ymd(d).slice(0, 7));
  };
  const days: (string | null)[] = Array.from({ length: first.getUTCDay() }, () => null);
  for (let d = new Date(first); ymd(d).startsWith(month); d.setUTCDate(d.getUTCDate() + 1)) days.push(ymd(d));
  // Always six weeks, so every month is the same height and the dialog never moves.
  while (days.length < 42) days.push(null);
  const title = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(first);
  const full = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <div className={styles.cal}>
      <div className={styles.calHead}>
        <b>{title}</b>
        <IconButton
          label="Previous month"
          icon={<ChevronLeft size={16} aria-hidden="true" />}
          disabled={props.locked || month <= firstMonth}
          onClick={() => shift(-1)}
        />
        <IconButton
          label="Next month"
          icon={<ChevronRight size={16} aria-hidden="true" />}
          disabled={props.locked}
          onClick={() => shift(1)}
        />
      </div>
      <div className={styles.calGrid} role="group" aria-label={title}>
        {WEEKDAYS.map((w, i) => (
          <span key={i} className={styles.calWeekday} aria-hidden="true">
            {w}
          </span>
        ))}
        {days.map((d, i) =>
          d ? (
            <button
              key={d}
              type="button"
              className={styles.calDay}
              aria-label={full.format(utc(d))}
              aria-pressed={d === props.value}
              data-today={d === props.today ? "" : undefined}
              data-taken={props.taken.includes(d) ? "" : undefined}
              disabled={d < props.today || (props.locked && d !== props.value)}
              onClick={() => props.onChange(d)}
            >
              {Number(d.slice(8))}
            </button>
          ) : (
            <span key={`gap-${i}`} />
          ),
        )}
      </div>
    </div>
  );
}
