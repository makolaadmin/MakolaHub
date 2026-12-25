"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, History } from "lucide-react";
import { Money } from "@makola/ui";
import { DIVISION_WORDS, type Show } from "@/lib/admin/division";
import {
  CHANGES_PER_PAGE,
  formatChange,
  HISTORY_TABS,
  historyTab,
  REASON_LABEL,
  type MovementPage,
  type StockOutlet,
} from "@/lib/admin/stock";
import { stockHistory } from "@/lib/admin/stock-actions";
import adminStyles from "../admin.module.css";
import { DivisionFilter } from "../DivisionFilter";
import { EmptyList } from "../EmptyList";
import { Pager } from "../Pager";
import { SidePanel } from "../SidePanel";
import { GhostChanges } from "./Ghost";
import styles from "./stock.module.css";

/** The key a page of the history is read by: whose stock, the kind's slug and the page. */
export const historyKey = (show: Show, kind: string, page: number) => `${show}|${kind}|${page}`;

/** Reads a page of the history by `historyKey`, for these outlets (usePreload). */
export function historyReader(outlets: readonly StockOutlet[]) {
  return (key: string) => {
    const [show = "all", kind = "", page = "1"] = key.split("|");
    return stockHistory({
      outlets: outlets.filter((o) => show === "all" || o.division === show),
      kind: historyTab(kind).kind ?? undefined,
      page: Number(page) || 1,
    });
  };
}

/** A read worth keeping (usePreload): one that answered. */
export const historyRead = (result: Awaited<ReturnType<typeof stockHistory>>) => result.ok;

/**
 * The stock history over the Stock list (ADR-112): every change, or one kind of it, newest
 * first, 50 at a time, for the Kitchen and the Store together or one of them.
 */
export function HistoryPanel({
  outlets,
  show,
  kind,
  load,
  timeZone,
  onChange,
  onClose,
}: {
  outlets: readonly StockOutlet[];
  show: Show;
  /** The kind of change's `?history=` value. */
  kind: string;
  /** Reads a page by `historyKey`; the Stock page passes one that may have started on hover. */
  load?: ReturnType<typeof historyReader>;
  timeZone: string;
  onChange: (show: Show, kind: string) => void;
  onClose: () => void;
}) {
  const filters = `${show}|${kind}`;
  const [at, setAt] = useState({ filters, page: 1 });
  const page = at.filters === filters ? at.page : 1;
  const [loaded, setLoaded] = useState<(MovementPage & { of: string }) | { error: string; of: string } | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const of = `${filters}|${page}`;
  const chosen = historyTab(kind);
  const both = outlets.length > 1;

  // The outlets are the page's own; only the choices ask again.
  const [own] = useState(() => historyReader(outlets));
  const read = load ?? own;
  useEffect(() => {
    let live = true;
    read(historyKey(show, kind, page)).then(
      (result) => {
        if (!live) return;
        setLoaded(result.ok ? { rows: result.rows, total: result.total, of } : { error: result.error, of });
        top.current?.parentElement?.scrollTo({ top: 0 });
      },
      () => {
        if (live) setLoaded({ error: "The history could not be loaded.", of });
      },
    );
    return () => {
      live = false;
    };
  }, [show, kind, page, of, read]);

  const when = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  return (
    <SidePanel wide title="Stock history" onClose={onClose}>
      <div className={styles.historyFilters} ref={top}>
        <span className={adminStyles.filterSelect}>
          <select value={kind} aria-label="Kind of change" onChange={(e) => onChange(show, e.target.value)}>
            {HISTORY_TABS.map((t) => (
              <option key={t.slug} value={t.slug}>
                {t.label}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden="true" />
        </span>
        <DivisionFilter
          divisions={outlets.map((o) => o.division)}
          all="All stock"
          value={show}
          onChange={(value) => onChange(value, kind)}
        />
      </div>
      {loaded === null ? (
        <GhostChanges count={8} />
      ) : "error" in loaded ? (
        <p className={styles.historyEmpty} role="alert">
          {loaded.error}
        </p>
      ) : loaded.rows.length === 0 ? (
        <EmptyList icon={<History />}>{chosen.empty}</EmptyList>
      ) : (
        <section aria-label="Changes" aria-busy={loaded.of !== of || undefined}>
          <table className={`${adminStyles.table} ${styles.changes}`} aria-label="Stock history">
            {/* Set widths: choosing a kind or a division changes the rows and moves no column. */}
            <colgroup>
              <col />
              <col className={styles.colKind} />
              <col className={styles.colChange} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Item</th>
                <th scope="col">Kind</th>
                <th scope="col">Change</th>
              </tr>
            </thead>
            <tbody>
              {loaded.rows.map((m) => (
                <tr key={m.id}>
                  <td>
                    <span className={styles.name}>{m.name}</span>
                    {m.size ? <span className={styles.size}>{m.size}</span> : null}
                    <span className={styles.sub}>
                      {[
                        when.format(new Date(m.at)),
                        both && DIVISION_WORDS[m.division].name,
                        m.who,
                        m.supplier,
                        m.orderNumber && `Order ${m.orderNumber}`,
                        m.note,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                      {m.unitCostCents !== null ? (
                        <>
                          {" · "}
                          <Money cents={m.unitCostCents} /> each
                        </>
                      ) : null}
                    </span>
                  </td>
                  <td className={adminStyles.muted}>{REASON_LABEL[m.reason]}</td>
                  <td className={`${styles.qty} ${m.quantity > 0 ? styles.plus : ""}`}>
                    {formatChange(m.quantity, m.unit)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager
            page={page}
            size={CHANGES_PER_PAGE}
            total={loaded.total}
            onPage={(to) => setAt({ filters, page: to })}
          />
        </section>
      )}
    </SidePanel>
  );
}
