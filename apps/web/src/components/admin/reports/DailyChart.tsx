"use client";

import { useMemo } from "react";
import { dayBars } from "@/lib/admin/report-periods";
import type { ReportDay } from "@/lib/admin/reports";
import { SalesChart } from "./SalesChart";

/** One column per day with its own words, as Finance's Overview (ADR-117) plots net takings. */
export function DailyChart({
  days,
  currency,
  label,
  count,
  empty,
  where,
}: {
  days: readonly Pick<ReportDay, "date" | "net_cents" | "orders">[];
  currency: string;
  /** What is plotted, for screen readers. */
  label: string;
  /** The tip's count: one, many. */
  count: readonly [string, string];
  empty: string;
  /** Where every value is listed. */
  where: string;
}) {
  const bars = useMemo(() => dayBars(days), [days]);
  return (
    <SalesChart
      bars={bars}
      currency={currency}
      label={label}
      hint={`Arrow keys move between days. ${where}`}
      count={count}
      empty={empty}
    />
  );
}
