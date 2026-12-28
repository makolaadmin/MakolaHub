"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  CircleCheck,
  ClipboardCheck,
  Delete,
  MoreHorizontal,
  PackageSearch,
  Search,
} from "lucide-react";
import { Button, ConfirmDialog, Menu } from "@makola/ui";
import adminStyles from "@/components/admin/admin.module.css";
import { CheckCamera } from "@/components/admin/assets/CheckCamera";
import { EmptyList } from "@/components/admin/EmptyList";
import { PageHeader } from "@/components/admin/PageHeader";
import { ViewTiles } from "@/components/admin/ViewTiles";
import { soundRefused, useScanner } from "@/components/staff/useScanner";
import { itemByCode, matchItems } from "@/lib/admin/deliveries";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { formatQuantity, type StockItem } from "@/lib/admin/stock";
import { countItem, endCount, readCount } from "@/lib/tablet/actions";
import { pressNumber, type CountProgress, type CountState } from "@/lib/tablet/tablet";
import { BackLink } from "./BackLink";
import type { Watch } from "./TabletApp";
import styles from "./tablet.module.css";

const POLL_MS = 5000;
const KEYS = ["7", "8", "9", "4", "5", "6", "1", "2", "3", ".", "0", "back"] as const;

type Part = "left" | "counted";

/**
 * Counting (ADR-156): an item is scanned, or tapped in the list, and its number typed on the pad
 * beside it. Nobody is told how many the system expects. Several people may count at once, on
 * their own tablets; each item is saved as it is counted, so a break loses nothing.
 */
export function CountStock({
  initial,
  items,
  both,
  watch,
  paused,
  onBack,
  onEnded,
}: {
  initial: CountProgress;
  items: readonly StockItem[];
  /** The person counts both divisions, so the title says which this is. */
  both: boolean;
  watch: Watch;
  /** The lock is up. */
  paused: boolean;
  onBack: () => void;
  onEnded: (state: CountState) => void;
}) {
  const [progress, setProgress] = useState(initial);
  const [part, setPart] = useState<Part>("left");
  const [query, setQuery] = useState("");
  const [camera, setCamera] = useState(false);
  const [chosen, setChosen] = useState<StockItem | null>(null);
  const [value, setValue] = useState("");
  const [said, setSaid] = useState<{ text: string; bad?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [ending, setEnding] = useState<"finished" | "given_up" | null>(null);
  const [endPending, setEndPending] = useState(false);
  const pad = useRef<HTMLElement>(null);

  const lines = useMemo(() => new Map(progress.lines.map((l) => [l.variantId, l])), [progress]);
  const left = items.filter((i) => !lines.has(i.variantId));
  const counted = progress.lines.flatMap((l) => items.filter((i) => i.variantId === l.variantId));
  const listed = part === "left" ? left : counted;
  const shown = query.trim() ? matchItems(items, query, 100) : listed;
  const line = chosen ? lines.get(chosen.variantId) : undefined;
  const weighed = chosen !== null && chosen.unit !== "each";
  const nameOf = (item: StockItem) => (item.size ? `${item.name}, ${item.size}` : item.name);

  // Others count with their own tablets; a count that ended elsewhere ends here too.
  const ended = useRef(onEnded);
  useEffect(() => {
    ended.current = onEnded;
  });
  const busy = saving || endPending;
  useEffect(() => {
    if (paused || busy) return;
    let live = true;
    const timer = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const answer = watch(await readCount(initial.id));
        if (!live || !answer.ok) return;
        if (answer.value.state !== "open") ended.current(answer.value.state);
        else setProgress(answer.value);
      } catch {
        // Offline for a moment: the next one reads it.
      }
    }, POLL_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [initial.id, paused, busy, watch]);

  const choose = useCallback((item: StockItem) => {
    setChosen(item);
    setValue("");
    setSaid(null);
    pad.current?.focus({ preventScroll: true });
  }, []);

  const onCode = (code: string) => {
    if (paused || ending) return;
    const item = itemByCode(items, code);
    if (item && item.variantId === chosen?.variantId) return;
    if (chosen && value) {
      soundRefused();
      return setSaid({ text: `Save ${chosen.name} first`, bad: true });
    }
    if (!item) {
      soundRefused();
      return setSaid({ text: "No item here has this barcode", bad: true });
    }
    navigator.vibrate?.(40);
    choose(item);
  };
  useScanner(onCode);

  const save = async (count: number | null) => {
    if (!chosen || saving) return;
    setSaving(true);
    setSaid(null);
    try {
      const answer = watch(await countItem({ countId: progress.id, variantId: chosen.variantId, counted: count }));
      if (!answer.ok) setSaid({ text: answer.error, bad: true });
      else {
        setProgress(answer.value);
        setSaid({
          text:
            count === null ? `${nameOf(chosen)} taken out` : `${nameOf(chosen)}: ${formatQuantity(count, chosen.unit)}`,
        });
        setChosen(null);
        setValue("");
      }
    } catch {
      setSaid({ text: "No connection. Try again.", bad: true });
    }
    setSaving(false);
  };
  const enter = () => {
    if (/^\d+(\.\d*)?$/.test(value)) void save(Number(value));
  };

  const end = async () => {
    if (!ending) return;
    setEndPending(true);
    try {
      const answer = watch(await endCount({ id: progress.id, how: ending }));
      if (answer.ok) return onEnded(answer.value.state);
      setSaid({ text: answer.error, bad: true });
    } catch {
      setSaid({ text: "No connection. Try again.", bad: true });
    }
    setEndPending(false);
    setEnding(null);
  };

  return (
    <>
      <PageHeader
        title={both ? `Count ${DIVISION_WORDS[progress.division].name} stock` : "Count stock"}
        actions={
          <>
            <Menu
              label="More actions for this count"
              iconOnly
              trigger={<MoreHorizontal aria-hidden="true" />}
              items={[{ label: "Give up…", tone: "danger", onSelect: () => setEnding("given_up") }]}
            />
            <Button
              variant="primary"
              disabled={progress.lines.length === 0}
              icon={<ClipboardCheck size={16} aria-hidden="true" />}
              onClick={() => setEnding("finished")}
            >
              Finish count
            </Button>
          </>
        }
      >
        <BackLink onClick={onBack}>Tasks</BackLink>
      </PageHeader>

      <div className={styles.count}>
        <section className={`${adminStyles.productsCard} ${styles.list}`} aria-label="Items">
          <div className={styles.find}>
            <label className={adminStyles.filterSearch}>
              <Search aria-hidden="true" />
              <input
                type="search"
                value={query}
                placeholder="Search items…"
                aria-label="Search items"
                autoComplete="off"
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <Button
              icon={camera ? <CameraOff size={16} aria-hidden="true" /> : <Camera size={16} aria-hidden="true" />}
              onClick={() => setCamera((on) => !on)}
            >
              {camera ? "Stop camera" : "Scan"}
            </Button>
          </div>
          {camera && !paused ? (
            <div className={styles.camera}>
              <CheckCamera reads="barcode" onLabel={onCode} />
            </div>
          ) : null}
          {query.trim() ? null : (
            <div className={styles.parts}>
              <ViewTiles
                label="Show"
                value={part}
                onChange={setPart}
                tiles={[
                  { value: "left", label: "To count", icon: <PackageSearch aria-hidden="true" />, count: left.length },
                  {
                    value: "counted",
                    label: "Counted",
                    icon: <CircleCheck aria-hidden="true" />,
                    count: counted.length,
                  },
                ]}
              />
            </div>
          )}
          {shown.length === 0 ? (
            <EmptyList icon={<PackageSearch />}>
              {query.trim()
                ? "No matches"
                : items.length === 0
                  ? "No items track stock yet"
                  : part === "left"
                    ? "Everything is counted"
                    : "Nothing counted yet"}
            </EmptyList>
          ) : (
            <ul className={styles.items}>
              {shown.map((item) => {
                const has = lines.get(item.variantId);
                return (
                  <li key={item.variantId}>
                    <button
                      type="button"
                      aria-pressed={item.variantId === chosen?.variantId}
                      disabled={saving}
                      onClick={() => choose(item)}
                    >
                      <span>
                        {item.name}
                        {item.size ? <small>{item.size}</small> : null}
                      </span>
                      {has ? <b>{formatQuantity(has.counted, item.unit)}</b> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section
          ref={pad}
          tabIndex={-1}
          className={styles.pad}
          aria-label="How many"
          data-idle={chosen ? undefined : ""}
          onKeyDown={(event) => {
            if (!chosen || event.ctrlKey || event.metaKey || event.altKey) return;
            if (/^[\d.]$/.test(event.key)) setValue((v) => pressNumber(v, event.key, weighed));
            else if (event.key === "Backspace") setValue((v) => pressNumber(v, "back", weighed));
            else if (event.key === "Enter" && event.target === event.currentTarget) enter();
            else return;
            event.preventDefault();
          }}
        >
          <div className={styles.padItem}>
            {chosen ? (
              <>
                <strong>{chosen.name}</strong>
                <small>
                  {[
                    chosen.size,
                    line &&
                      `Counted ${formatQuantity(line.counted, chosen.unit)}${line.countedBy ? ` by ${line.countedBy}` : ""}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </>
            ) : (
              <span className={styles.quiet}>Scan or choose an item</span>
            )}
          </div>
          <output className={styles.number} aria-label="Counted" data-empty={value ? undefined : ""}>
            {value || "0"}
            {weighed ? <small>{chosen.unit}</small> : null}
          </output>
          <div className={styles.keys} role="group" aria-label="Number">
            {KEYS.map((key) => (
              <button
                key={key}
                type="button"
                disabled={!chosen || saving || (key === "." && !weighed)}
                aria-label={key === "back" ? "Delete a digit" : key === "." ? "Point" : key}
                onClick={() => setValue((v) => pressNumber(v, key, weighed))}
              >
                {key === "back" ? <Delete aria-hidden="true" /> : key}
              </button>
            ))}
          </div>
          <Button variant="primary" size="lg" fullWidth disabled={!chosen || !value} pending={saving} onClick={enter}>
            Save
          </Button>
          <p className={styles.said} role="status" aria-label="Last count" data-bad={said?.bad ? "" : undefined}>
            {said?.text}
          </p>
          {chosen && line ? (
            <button type="button" className={styles.forgot} disabled={saving} onClick={() => void save(null)}>
              Take out of the count
            </button>
          ) : null}
        </section>
      </div>

      <ConfirmDialog
        open={ending === "finished"}
        title="Finish this count?"
        body={
          left.length
            ? `${counted.length} counted. ${left.length} not counted: ${left.length === 1 ? "its" : "their"} stock stays as it is.`
            : "Everything is counted."
        }
        confirmLabel="Finish count"
        pending={endPending}
        pendingLabel="Finishing…"
        onConfirm={end}
        onCancel={() => setEnding(null)}
      />
      <ConfirmDialog
        open={ending === "given_up"}
        title="Give up this count?"
        body="What was counted is dropped. The stock stays as it is."
        confirmLabel="Give up"
        tone="danger"
        pending={endPending}
        pendingLabel="Giving up…"
        onConfirm={end}
        onCancel={() => setEnding(null)}
      />
    </>
  );
}
