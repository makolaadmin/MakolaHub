"use client";

import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { Boxes, ChevronDown, ClipboardList, History, PackagePlus, Search } from "lucide-react";
import type { DivisionCode } from "@makola/config";
import { Badge, Button } from "@makola/ui";
import { DIVISION_WORDS, showOf, type Show } from "@/lib/admin/division";
import { recordExport } from "@/lib/admin/export-audit-actions";
import { localToday } from "@/lib/admin/order-dates";
import type { ExpectedOrder } from "@/lib/admin/purchase-orders";
import {
  formatQuantity,
  historyTab,
  stockHistoryPath,
  stockPath,
  STOCK_STATE_LABEL,
  STOCK_STATE_TONE,
  stockState,
  type StockItem,
  type StockLevels,
  type StockState,
} from "@/lib/admin/stock";
import { stockCsv } from "@/lib/admin/stock-export";
import { stockCountPath, type StockCounts } from "@/lib/admin/stock-counts";
import type { SupplierChoice } from "@/lib/admin/suppliers";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { DivisionFilter } from "../DivisionFilter";
import { EmptyList } from "../EmptyList";
import { PickBar, PickCell, PickHead, usePicks } from "../Picks";
import { saveCsv } from "../saveCsv";
import { CountsPanel } from "./CountsPanel";
import { historyKey, historyRead, historyReader, HistoryPanel } from "./HistoryPanel";
import { ReceivePanel } from "./ReceivePanel";
import { activityKey, activityRead, readActivity, StockPanel } from "./StockPanel";
import styles from "./stock.module.css";
import { Pager } from "../Pager";
import { usePages } from "../usePages";
import { usePreload } from "../usePreload";

type Filter = "all" | "low" | "out";

const FILTERS: ReadonlyArray<{ key: Filter; label: string }> = [
  { key: "all", label: "All levels" },
  { key: "low", label: "Low" },
  { key: "out", label: "None left" },
];

/** At nothing or below it, whether it still sells or not. */
const isOut = (state: StockState) => state === "out" || state === "none_left" || state === "below_zero";

/** An item at one division's outlet: a product both sell has separate stock, so a line for each. */
interface Line {
  readonly key: string;
  readonly division: DivisionCode;
  readonly levels: StockLevels;
  readonly item: StockItem;
  readonly state: StockState;
}

/**
 * Stock (M3.7, FR-M-15, ADR-080): the items that track stock, with what is on hand, the
 * Kitchen's and the Store's together or one of them (ADR-093). A row opens its panel; History
 * and Receive items open theirs over the list (ADR-112). Sales take stock away on their own.
 */
export function StockView({
  stock,
  suppliers,
  orders,
  counts,
  timeZone,
}: {
  /** One entry per division the person sees. */
  stock: ReadonlyArray<{ division: DivisionCode; levels: StockLevels }>;
  /** The suppliers in use, to choose from when stock comes in (ADR-110). */
  suppliers: readonly SupplierChoice[];
  /** The purchase orders still waited for (ADR-115). */
  orders: readonly ExpectedOrder[];
  /** Counts made on the stock tablet (ADR-156). */
  counts: StockCounts;
  timeZone: string;
}) {
  const { flash, region } = useAdminFlash();
  const divisions = stock.map((s) => s.division);
  const both = divisions.length > 1;
  // Kept in the address, so a refresh keeps them and old links to the history arrive.
  const params = useSearchParams();
  const show = showOf(params.get("show"), divisions);
  const asked = params.get("history");
  // A panel is drawn by the browser only, so one named in the address opens once the page is there.
  const here = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const history = here ? asked : null;
  const count = here ? params.get("count") : null;
  const goCount = (id: string | null) =>
    window.history.replaceState(null, "", id === null ? stockPath(show) : stockCountPath(id));
  const counted = counts.waiting.length + counts.open.length + counts.ended.length > 0;
  const go = (to: Show, kind: string | null) =>
    window.history.replaceState(null, "", kind === null ? stockPath(to) : stockHistoryPath(to, kind));
  const receiving = stock.filter((s) => s.levels.canReceive);
  const [receive, setReceive] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<Line | null>(null);
  const [query, setQuery] = useState("");
  const [exporting, startExport] = useTransition();

  const lines: Line[] = stock.flatMap(({ division, levels }) =>
    levels.items.map((item) => ({
      key: `${division}:${item.variantId}`,
      division,
      levels,
      item,
      state: stockState(item),
    })),
  );
  // Each division's items come by name; together they are sorted again, a product's sizes kept in order.
  if (both) lines.sort((a, b) => a.item.name.localeCompare(b.item.name) || a.division.localeCompare(b.division));
  const inFilter = (line: Line, key: Filter) =>
    key === "all" || (key === "low" ? line.state === "low" : isOut(line.state));
  const term = query.trim().toLowerCase();
  const listed = lines.filter(
    (line) =>
      (show === "all" || line.division === show) &&
      (!term || `${line.item.name} ${line.item.size ?? ""}`.toLowerCase().includes(term)),
  );
  const shown = listed.filter((line) => inFilter(line, filter));
  const filtered = Boolean(term) || filter !== "all" || show !== "all";
  const narrowed = [show, filter, term].join("|");
  const { rows, pager } = usePages(shown, narrowed);
  const picks = usePicks(
    narrowed,
    rows.map((line) => line.key),
    shown.map((line) => line.key),
  );
  const exportPicked = () =>
    startExport(async () => {
      const chosen = shown.filter((line) => picks.ids.has(line.key));
      // Written to the audit log first; the file follows (ADR-126 §3).
      const noted = await recordExport({
        list: "stock",
        rows: chosen.length,
        filters: { show, level: filter, search: term },
      });
      if (!noted.ok) return flash(noted.error, "bad");
      saveCsv(
        stockCsv(chosen, timeZone),
        `stock-${localToday(timeZone)}${show === "all" ? "" : `-${show}`}${filter === "all" ? "" : `-${filter}`}.csv`,
      );
    });
  const current = open ? (lines.find((line) => line.key === open.key) ?? open) : null;

  // An item's changes, and the history's first page, start loading when the pointer rests on
  // the row or the button, so the panel usually opens filled. Read afresh with the page.
  const outlets = useMemo(() => stock.map((s) => ({ id: s.levels.outletId, division: s.division })), [stock]);
  const readHistory = useMemo(() => historyReader(outlets), [outlets]);
  const activity = usePreload(readActivity, activityRead, stock);
  const changes = usePreload(readHistory, historyRead, stock);
  const firstPage = historyKey(show, historyTab("all").slug, 1);

  return (
    <>
      <header className={adminStyles.productsHead}>
        <h1 className={adminStyles.productsTitle}>Stock</h1>
        <div className={adminStyles.headActions}>
          <Button onClick={() => go(show, "all")} {...changes.row(firstPage)} {...changes.focus(firstPage)}>
            <History aria-hidden="true" />
            History
          </Button>
          {counted ? (
            <Button onClick={() => goCount("all")}>
              <ClipboardList aria-hidden="true" />
              Counts
              {counts.waiting.length ? (
                <span className={styles.toCheck}>
                  {counts.waiting.length}
                  <span className="sr-only"> to check</span>
                </span>
              ) : null}
            </Button>
          ) : null}
          {receiving.length ? (
            <Button variant="primary" onClick={() => setReceive(true)}>
              <PackagePlus aria-hidden="true" />
              Receive items
            </Button>
          ) : null}
        </div>
      </header>

      <section className={adminStyles.productsCard} aria-label="Stock">
        <PickBar picks={picks} label="Selected items" pending={exporting} onExport={exportPicked}>
          <div className={adminStyles.toolbar} role="search" aria-label="Filter stock">
            <label className={adminStyles.filterSearch}>
              <Search aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search items…"
                aria-label="Search stock"
              />
            </label>
            <DivisionFilter divisions={divisions} all="All stock" value={show} onChange={(value) => go(value, null)} />
            <span className={adminStyles.filterSelect}>
              <select value={filter} aria-label="Level" onChange={(event) => setFilter(event.target.value as Filter)}>
                {FILTERS.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label} ({listed.filter((line) => inFilter(line, f.key)).length})
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" />
            </span>
            <button
              type="button"
              className={adminStyles.filterButton}
              disabled={!filtered}
              onClick={() => {
                setQuery("");
                setFilter("all");
                go("all", null);
              }}
            >
              Clear
            </button>
          </div>
        </PickBar>
        {shown.length === 0 ? (
          <EmptyList icon={<Boxes />}>
            {lines.length === 0
              ? "No items track stock yet"
              : listed.length === 0
                ? "No matches"
                : filter === "low"
                  ? "Nothing is low"
                  : "Nothing has run out"}
          </EmptyList>
        ) : (
          <div className={styles.scroll}>
            <table className={`${adminStyles.table} ${styles.rows}`} aria-label="Stock">
              {/* Set widths: choosing a filter changes the rows and moves no column. */}
              <colgroup>
                <col className={adminStyles.colCheck} />
                <col />
                {both ? <col className={`${styles.colSoldBy} ${styles.wide}`} /> : null}
                <col className={styles.colOnHand} />
                <col className={styles.colStatus} />
                <col className={`${styles.colLowAt} ${styles.wide}`} />
                <col className={`${styles.colAtZero} ${styles.wide}`} />
              </colgroup>
              <thead>
                <tr>
                  <PickHead picks={picks} />
                  <th scope="col">Item</th>
                  {both ? (
                    <th scope="col" className={styles.wide}>
                      Sold by
                    </th>
                  ) : null}
                  <th scope="col">On hand</th>
                  <th scope="col">Status</th>
                  <th scope="col" className={styles.wide}>
                    Low at
                  </th>
                  <th scope="col" className={styles.wide}>
                    At zero
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((line) => {
                  const { key, division, item, state } = line;
                  return (
                    <tr
                      key={key}
                      data-chosen={picks.ids.has(key) || undefined}
                      onClick={() => setOpen(line)}
                      {...activity.row(activityKey(line.levels.outletId, item.variantId))}
                    >
                      <PickCell picks={picks} id={key} name={[item.name, item.size].filter(Boolean).join(" ")} />
                      <td>
                        <button
                          type="button"
                          className={styles.rowLink}
                          onClick={() => setOpen(line)}
                          {...activity.focus(activityKey(line.levels.outletId, item.variantId))}
                        >
                          <span className={styles.name}>{item.name}</span>
                        </button>
                        {item.size ? <span className={styles.size}>{item.size}</span> : null}
                        <span className={`${styles.sub} ${styles.phone}`}>
                          {[
                            both && DIVISION_WORDS[division].name,
                            item.mode === "tracked_allow_negative" && "Keeps selling",
                            item.lowStockAt !== null && `Low at ${formatQuantity(item.lowStockAt, item.unit)}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </td>
                      {both ? (
                        <td className={`${adminStyles.muted} ${styles.wide}`}>{DIVISION_WORDS[division].name}</td>
                      ) : null}
                      <td className={styles.qty}>{formatQuantity(item.onHand, item.unit)}</td>
                      <td>
                        <Badge tone={STOCK_STATE_TONE[state]}>{STOCK_STATE_LABEL[state]}</Badge>
                      </td>
                      <td className={`${adminStyles.muted} ${styles.wide}`}>
                        {item.lowStockAt === null ? "—" : formatQuantity(item.lowStockAt, item.unit)}
                      </td>
                      <td className={`${adminStyles.muted} ${styles.nowrap} ${styles.wide}`}>
                        {item.mode === "tracked" ? "Stops selling" : "Keeps selling"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pager {...pager} />
      </section>

      {current ? (
        <StockPanel
          key={current.key}
          item={current.item}
          levels={current.levels}
          at={both ? DIVISION_WORDS[current.division].name : null}
          load={activity.load}
          timeZone={timeZone}
          onClose={() => setOpen(null)}
          onSaved={(message) => {
            setOpen(null);
            flash(message, "good");
          }}
        />
      ) : null}
      {history === null ? null : (
        <HistoryPanel
          outlets={outlets}
          show={show}
          kind={historyTab(history).slug}
          load={changes.load}
          timeZone={timeZone}
          onChange={go}
          onClose={() => go(show, null)}
        />
      )}
      {count === null ? null : (
        <CountsPanel
          counts={counts}
          both={both}
          open={count === "all" ? null : count}
          timeZone={timeZone}
          onOpen={(id) => goCount(id ?? "all")}
          onClose={() => goCount(null)}
          onDecided={(message) => {
            goCount(null);
            flash(message, "good");
          }}
        />
      )}
      {receive ? (
        <ReceivePanel
          stock={receiving}
          start={(receiving.find((s) => s.division === show) ?? receiving[0]!).division}
          suppliers={suppliers}
          orders={orders}
          onClose={() => setReceive(false)}
          onSaved={(message) => {
            setReceive(false);
            flash(message, "good");
          }}
        />
      ) : null}
      {region}
    </>
  );
}
