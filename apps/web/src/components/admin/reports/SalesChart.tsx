"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Money } from "@makola/ui";
import type { Bar } from "@/lib/admin/report-periods";
import styles from "./reports.module.css";

const HEIGHT = 240;
const PAD = { top: 28, right: 8, bottom: 28, left: 56 };
const BAR_MAX = 24;
const RADIUS = 4;
/** The tip: 184px wide (one line of words), about 50px tall, 10px above its column. */
const TIP_W = 184;
const TIP_H = 50;
/** Half a finger: a tap this close to the bar already shown means that bar. */
const FINGER = 22;
const OPEN_MS = 440;
const CLOSE_MS = 340;
const GLIDE = "cubic-bezier(0.22, 1, 0.36, 1)";

/** A round step (1, 2, 2.5 or 5 × 10ⁿ cents) that splits the top into about four bands. */
function niceTicks(maxCents: number): number[] {
  if (maxCents <= 0) return [0, 10_000];
  const raw = maxCents / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? 10 * power;
  const ticks: number[] = [];
  for (let t = 0; t < maxCents + step; t += step) ticks.push(Math.round(t));
  return ticks;
}

function axisLabel(cents: number, top: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    notation: top >= 1_000_000 ? "compact" : "standard",
    maximumFractionDigits: top >= 1_000_000 ? 1 : 0,
  }).format(cents / 100);
}

/** A column with a 4px rounded top and a square foot on the baseline. */
function columnPath({ x, y, w, h }: Box, radius = RADIUS): string {
  const r = Math.min(radius, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where everything stands at this width: pure, so the last chart's columns can be found again. */
function layout(bars: readonly Bar[], width: number) {
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const max = Math.max(0, ...bars.map((b) => b.net_cents));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1]!;
  const band = plotW / Math.max(bars.length, 1);
  // Capped at 24px; the band's leftover is air, and at least a 2px gap between columns.
  const barW = Math.max(1, Math.min(BAR_MAX, band - 2, band * 0.7));
  const y = (cents: number) => PAD.top + plotH - (cents / top) * plotH;
  const boxes: Box[] = bars.map((b, i) => ({
    x: PAD.left + band * i + (band - barW) / 2,
    y: y(b.net_cents),
    w: barW,
    h: Math.max(0, PAD.top + plotH - y(b.net_cents)),
  }));
  return { plotW, plotH, max, ticks, top, band, barW, y, boxes };
}

/** The k-th of n equal slices of a column, as the transform that puts `box` in its place. */
function asSlice(box: Box, column: Box, k: number, n: number): string {
  const w = column.w / n;
  return `translateX(${column.x + k * w - box.x}px) scale(${w / box.w}, ${column.h / box.h})`;
}

interface Drawn {
  view: string | null;
  bars: readonly Bar[];
  /** The chart before this one, when one is a bar of the other: `at` is that bar. */
  from: { bars: readonly Bar[]; at: number; way: "in" | "out" } | null;
}

function next(last: Drawn, view: string | null, bars: readonly Bar[]): Drawn {
  if (last.view === view) return { view, bars, from: null };
  const into = view === null ? -1 : last.bars.findIndex((b) => b.key === view);
  if (into >= 0) return { view, bars, from: { bars: last.bars, at: into, way: "in" } };
  const outOf = last.view === null ? -1 : bars.findIndex((b) => b.key === last.view);
  return { view, bars, from: outOf >= 0 ? { bars: last.bars, at: outOf, way: "out" } : null };
}

/**
 * Net sales as columns (M3.4, ADR-078): one series, so no legend; the card's title says what is
 * plotted. Hover or arrow keys show a bar; the page's table holds every value.
 *
 * The hover glides (owner request, 2026-12-24): the pointer picks the bar under it anywhere
 * across the plot, a soft band slides to it, the other columns step back, and the tip floats
 * above the column and slides with it rather than jumping.
 *
 * With `onOpen`, a bar opens into its parts (ADR-120): a click, a tap, or Enter. The page answers
 * with the bars inside it and `view` naming it, and the column then divides into them; going back,
 * they gather into it again. The size never changes. Reduced motion shows the result at once.
 */
export function SalesChart({
  bars,
  currency,
  label,
  hint,
  count = ["order", "orders"],
  empty,
  view = null,
  opening = null,
  onOpen,
  onBack,
  ref,
}: {
  bars: readonly Bar[];
  currency: string;
  /** What is plotted, for screen readers. */
  label: string;
  /** How to use it and where every value is listed, for screen readers. */
  hint: string;
  /** The tip's count: one, many. */
  count?: readonly [string, string];
  empty: string;
  /** The key of the bar whose parts these are, or null for the outermost bars. */
  view?: string | null;
  /** The bar being opened, kept lit until its parts are here. */
  opening?: string | null;
  onOpen?: (bar: Bar) => void;
  /** Escape, with no bar shown. */
  onBack?: () => void;
  ref?: React.Ref<HTMLDivElement>;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const touch = useRef(false);
  const [width, setWidth] = useState(720);
  const [active, setActive] = useState<number | null>(null);
  // The last bar shown, kept while the tip fades out so it does not jump on its way out.
  const [shownAt, setShownAt] = useState<number | null>(null);
  // Where the arrow keys start: the bar one has just come back out of.
  const [start, setStart] = useState<number | null>(null);
  const [drawn, setDrawn] = useState<Drawn>({ view, bars, from: null });
  const descId = useId();

  let now = drawn;
  if (drawn.view !== view || drawn.bars !== bars) {
    now = next(drawn, view, bars);
    setDrawn(now);
    if (drawn.view !== view || drawn.bars.length !== bars.length) {
      setActive(null);
      setShownAt(null);
      setStart(now.from?.way === "out" ? now.from.at : null);
    }
  }
  const from = now.from;

  const pick = (i: number | null) => {
    setActive(i);
    if (i !== null) setShownAt(i);
  };

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(280, Math.round(entry.contentRect.width)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { plotW, plotH, max, ticks, top, band, barW, y, boxes } = layout(bars, width);
  const ghosts = from ? layout(from.bars, width).boxes : [];

  // The column opens into its parts, or takes them back. Only transforms and opacity move.
  useLayoutEffect(() => {
    const root = svg.current;
    if (!root || !from || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const parts = [...root.querySelectorAll<SVGPathElement>("[data-part]")];
    const olds = [...root.querySelectorAll<SVGPathElement>("[data-ghost]")];
    const words = [...root.querySelectorAll<SVGGElement>("[data-words]")];
    const boxOf = (list: readonly Box[], el: SVGPathElement, name: "part" | "ghost") => list[Number(el.dataset[name])]!;
    const running: Animation[] = [];
    const run = (el: Element, frames: Keyframe[], options: KeyframeAnimationOptions) =>
      running.push(el.animate(frames, { fill: "backwards", ...options }));

    if (from.way === "in") {
      const column = ghosts[from.at]!;
      if (column.h > 0) {
        parts.forEach((el, k) => {
          const slice = asSlice(boxOf(boxes, el, "part"), column, k, parts.length);
          run(el, [{ transform: slice }, { transform: "none" }], { duration: OPEN_MS, easing: GLIDE });
        });
      }
      for (const el of olds) {
        if (Number(el.dataset.ghost) !== from.at) {
          run(el, [{ opacity: 0.45 }, { opacity: 0 }], { duration: 200, easing: "ease-out" });
        }
      }
    } else {
      const column = boxes[from.at]!;
      if (column.h > 0) {
        olds.forEach((el, k) => {
          const slice = asSlice(boxOf(ghosts, el, "ghost"), column, k, olds.length);
          run(
            el,
            [
              { transform: "none", opacity: 1 },
              { transform: slice, opacity: 1 },
            ],
            { duration: CLOSE_MS, easing: GLIDE },
          );
        });
      }
      for (const el of parts) {
        // The column itself appears the moment its parts have come together.
        if (Number(el.dataset.part) === from.at) run(el, [{ opacity: 0 }, { opacity: 0 }], { duration: CLOSE_MS });
        else run(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 120, easing: "ease-out" });
      }
    }
    for (const el of words)
      run(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 120, easing: "ease-out" });
    return () => running.forEach((a) => a.cancel());
    // Once per opening or closing: a resize or a new figure while it runs just ends it in place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from]);

  const n = bars.length;
  const peak = max > 0 ? bars.findIndex((b) => b.net_cents === max) : -1;
  // As many labels as fit: about 64px for "Dec 15", less for "Dec".
  const pitch = 22 + 7 * Math.max(0, ...bars.map((b) => b.label.length));
  const every = Math.max(1, Math.ceil(pitch / band));
  const at = shownAt !== null && shownAt < n ? shownAt : null;
  const shown = at !== null ? bars[at] : undefined;
  const lit = opening === null ? active : bars.findIndex((b) => b.key === opening);
  // Above its column; a column too tall for that has the tip beside it, never over it.
  const centreOf = (i: number) => PAD.left + band * i + band / 2;
  const centre = at === null ? 0 : centreOf(at);
  const columnTop = shown ? y(Math.max(0, shown.net_cents)) : 0;
  let tipX = centre - TIP_W / 2;
  let tipY = columnTop - TIP_H - 10;
  if (tipY < 0) {
    tipY = columnTop;
    tipX = centre + barW / 2 + 10 + TIP_W <= width ? centre + barW / 2 + 10 : centre - barW / 2 - 10 - TIP_W;
  }
  tipX = Math.min(width - TIP_W, Math.max(0, tipX));

  /** The bar at a point, wherever it is across the plot: no dead gaps between columns. */
  const barAt = (event: React.MouseEvent<SVGSVGElement>): number | null => {
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    if (x < PAD.left || x >= PAD.left + plotW || n === 0) return null;
    if (touch.current && active !== null && Math.abs(x - centreOf(active)) <= FINGER) return active;
    return Math.min(n - 1, Math.floor((x - PAD.left) / band));
  };
  const open = (i: number | null) => {
    const bar = i === null ? undefined : bars[i];
    if (bar && onOpen && opening === null) onOpen(bar);
  };

  const press = (event: React.KeyboardEvent) => {
    // The bars' own buttons, for screen readers, answer for themselves.
    if (event.target !== event.currentTarget) return;
    const last = n - 1;
    let to: number | null = null;
    if (event.key === "ArrowRight") to = active === null ? (start ?? 0) : Math.min(last, active + 1);
    else if (event.key === "ArrowLeft") to = active === null ? (start ?? last) : Math.max(0, active - 1);
    else if (event.key === "Home") to = 0;
    else if (event.key === "End") to = last;
    else if ((event.key === "Enter" || event.key === " ") && active !== null && onOpen) {
      event.preventDefault();
      if (!event.repeat) open(active);
    } else if (event.key === "Escape") {
      if (active !== null) pick(null);
      else onBack?.();
    }
    if (to === null || last < 0) return;
    event.preventDefault();
    pick(to);
  };

  return (
    <div
      ref={(el) => {
        wrap.current = el;
        if (typeof ref === "function") ref(el);
        else if (ref) ref.current = el;
      }}
      className={styles.chart}
      tabIndex={0}
      role="group"
      aria-roledescription="chart"
      aria-label={label}
      aria-describedby={descId}
      onKeyDown={press}
      onBlur={() => pick(null)}
      // A finger always "leaves" when it lifts; what it chose stays until a tap elsewhere.
      onPointerLeave={(event) => event.pointerType !== "touch" && pick(null)}
    >
      <p id={descId} className="sr-only">
        {hint}
      </p>
      <svg
        ref={svg}
        width={width}
        height={HEIGHT}
        aria-hidden="true"
        className={styles.chartSvg}
        data-hovering={lit !== null ? "" : undefined}
        data-opens={onOpen ? "" : undefined}
        onPointerDown={(event) => {
          touch.current = event.pointerType === "touch";
        }}
        onPointerMove={(event) => {
          // A finger that slides reads the bars as it goes; one that taps opens.
          touch.current = false;
          const i = barAt(event);
          touch.current = event.pointerType === "touch";
          if (i !== active) pick(i);
        }}
        onClick={(event) => open(barAt(event))}
      >
        {/* The soft band behind the bar shown: one shape that slides from bar to bar. */}
        <rect
          x={PAD.left + 2}
          y={PAD.top - 6}
          width={Math.max(0, band - 4)}
          height={plotH + 6}
          rx={8}
          className={styles.band}
          data-on={active !== null ? "" : undefined}
          style={{ transform: `translateX(${band * (at ?? 0)}px)` }}
        />
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className={styles.grid} />
            <text
              x={PAD.left - 8}
              y={y(t)}
              className={styles.axis}
              textAnchor="end"
              dominantBaseline="middle"
              data-words=""
            >
              {axisLabel(t, top, currency)}
            </text>
          </g>
        ))}
        {/* The chart before this one, seen only while one turns into the other. Square tops: a low
            column stretched to a tall one's height would pull its round corners out of shape. */}
        {ghosts.map((box, i) =>
          box.h > 0 ? <path key={i} d={columnPath(box, 0)} className={styles.ghost} data-ghost={i} /> : null,
        )}
        {bars.map((b, i) => (
          <g key={b.key}>
            {boxes[i]!.h > 0 ? (
              <path
                d={columnPath(boxes[i]!)}
                className={styles.column}
                data-active={lit === i ? "" : undefined}
                data-part={i}
              />
            ) : null}
            {i % every === 0 ? (
              <text x={centreOf(i)} y={HEIGHT - 8} className={styles.axis} textAnchor="middle" data-words="">
                {b.label}
              </text>
            ) : null}
          </g>
        ))}
        {peak >= 0 ? (
          <g data-words="">
            <text
              data-hidden={active === peak ? "" : undefined}
              x={centreOf(peak)}
              y={y(max) - 8}
              className={styles.peak}
              textAnchor={peak === 0 ? "start" : peak === n - 1 ? "end" : "middle"}
            >
              {new Intl.NumberFormat("en-US", { style: "currency", currency }).format(max / 100)}
            </text>
          </g>
        ) : null}
        {max === 0 ? (
          <text
            x={PAD.left + plotW / 2}
            y={PAD.top + plotH / 2}
            className={styles.axis}
            textAnchor="middle"
            data-words=""
          >
            {empty}
          </text>
        ) : null}
      </svg>
      {shown ? (
        <div
          className={styles.tip}
          data-on={active !== null ? "" : undefined}
          data-opens={onOpen ? "" : undefined}
          style={{ transform: `translate3d(${tipX}px, ${tipY}px, 0)` }}
          role="status"
        >
          <strong>
            <Money cents={shown.net_cents} currency={currency} />
          </strong>
          <span>
            {shown.title} · {shown.orders} {shown.orders === 1 ? count[0] : count[1]}
          </span>
          {onOpen ? <ChevronRight aria-hidden="true" /> : null}
        </div>
      ) : null}
      {/* A screen reader that reads the page, rather than sending it keys, finds each bar here. */}
      {onOpen ? (
        <ul className="sr-only" aria-label={label}>
          {bars.map((b) => (
            <li key={b.key}>
              <button type="button" tabIndex={-1} onClick={() => opening === null && onOpen(b)}>
                Open {b.title}, <Money cents={b.net_cents} currency={currency} />, {b.orders}{" "}
                {b.orders === 1 ? count[0] : count[1]}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
