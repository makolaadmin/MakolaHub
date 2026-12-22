"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Money } from "@makola/ui";
import type { ReportDay } from "@/lib/admin/reports";
import styles from "./reports.module.css";

const HEIGHT = 240;
const PAD = { top: 28, right: 8, bottom: 28, left: 56 };
const BAR_MAX = 24;
const RADIUS = 4;

const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const DAY_LONG = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const dayOf = (key: string) => new Date(`${key}T00:00:00Z`);

/** A round step (1, 2, 2.5 or 5 × 10ⁿ cents) that splits the top into about four bands. */
export function niceTicks(maxCents: number): number[] {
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
function columnPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(RADIUS, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/**
 * Net sales by day (M3.4, ADR-078): one series, so no legend; the card's title says what
 * is plotted. Hover or arrow keys show a day; the By day table holds every value.
 */
export function DailyChart({ days, currency }: { days: ReportDay[]; currency: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [active, setActive] = useState<number | null>(null);
  const descId = useId();

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(280, Math.round(entry.contentRect.width)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const n = Math.max(days.length, 1);
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const max = Math.max(0, ...days.map((d) => d.net_cents));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1]!;
  const band = plotW / n;
  // Capped at 24px; the band's leftover is air, and at least a 2px gap between columns.
  const barW = Math.max(1, Math.min(BAR_MAX, band - 2, band * 0.7));
  const y = (cents: number) => PAD.top + plotH - (cents / top) * plotH;
  const peak = max > 0 ? days.findIndex((d) => d.net_cents === max) : -1;
  // About one date label per 64px.
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plotW / 64))));
  const shown = active !== null ? days[active] : undefined;

  const move = (event: React.KeyboardEvent) => {
    const last = days.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = active === null ? 0 : Math.min(last, active + 1);
    else if (event.key === "ArrowLeft") next = active === null ? last : Math.max(0, active - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    else if (event.key === "Escape") setActive(null);
    if (next === null) return;
    event.preventDefault();
    setActive(next);
  };

  return (
    <div
      ref={wrap}
      className={styles.chart}
      tabIndex={0}
      role="group"
      aria-roledescription="chart"
      aria-label="Net sales by day"
      aria-describedby={descId}
      onKeyDown={move}
      onBlur={() => setActive(null)}
      onPointerLeave={() => setActive(null)}
    >
      <p id={descId} className="sr-only">
        Arrow keys move between days. The By day table below lists every value.
      </p>
      <svg width={width} height={HEIGHT} aria-hidden="true" className={styles.chartSvg}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className={styles.grid} />
            <text x={PAD.left - 8} y={y(t)} className={styles.axis} textAnchor="end" dominantBaseline="middle">
              {axisLabel(t, top, currency)}
            </text>
          </g>
        ))}
        {days.map((d, i) => {
          const x = PAD.left + band * i + (band - barW) / 2;
          const h = Math.max(0, PAD.top + plotH - y(d.net_cents));
          return (
            <g key={d.date}>
              {h > 0 ? (
                <path
                  d={columnPath(x, y(d.net_cents), barW, h)}
                  className={styles.column}
                  data-active={active === i ? "" : undefined}
                />
              ) : null}
              {i % every === 0 ? (
                <text x={PAD.left + band * i + band / 2} y={HEIGHT - 8} className={styles.axis} textAnchor="middle">
                  {DAY.format(dayOf(d.date))}
                </text>
              ) : null}
              {/* The hit target is the whole band, not the painted column. */}
              <rect
                x={PAD.left + band * i}
                y={PAD.top}
                width={band}
                height={plotH}
                fill="transparent"
                onPointerEnter={() => setActive(i)}
              />
            </g>
          );
        })}
        {peak >= 0 ? (
          <text
            x={PAD.left + band * peak + band / 2}
            y={y(max) - 8}
            className={styles.peak}
            textAnchor={peak === 0 ? "start" : peak === days.length - 1 ? "end" : "middle"}
          >
            {new Intl.NumberFormat("en-US", { style: "currency", currency }).format(max / 100)}
          </text>
        ) : null}
        {max === 0 ? (
          <text x={PAD.left + plotW / 2} y={PAD.top + plotH / 2} className={styles.axis} textAnchor="middle">
            No sales in this range
          </text>
        ) : null}
      </svg>
      {shown ? (
        <div
          className={styles.tip}
          style={{
            left: Math.min(width - 160, Math.max(0, PAD.left + band * active! + band / 2 - 80)),
          }}
          role="status"
        >
          <strong>
            <Money cents={shown.net_cents} currency={currency} />
          </strong>
          <span>
            {DAY_LONG.format(dayOf(shown.date))} · {shown.orders} {shown.orders === 1 ? "order" : "orders"}
          </span>
        </div>
      ) : null}
    </div>
  );
}
