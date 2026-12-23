"use client";

import { useEffect, useRef, useState, useTransition, type KeyboardEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Boxes } from "lucide-react";
import type { DivisionCode } from "@makola/config";
import { Badge, Button, Field, Input, Notice, SegmentedControl } from "@makola/ui";
import { DIVISION_WORDS, showOf } from "@/lib/admin/division";
import {
  formatChange,
  formatQuantity,
  parseQuantity,
  REASON_LABEL,
  stockPath,
  STOCK_STATE_LABEL,
  STOCK_STATE_TONE,
  stockState,
  type StockItem,
  type StockLevels,
  type StockMovement,
  type StockState,
} from "@/lib/admin/stock";
import { adjustStock, countStock, receiveStock, setLowStock, stockActivity } from "@/lib/admin/stock-actions";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { DivisionFilter } from "../DivisionFilter";
import { PanelSection, SidePanel } from "../SidePanel";
import styles from "./stock.module.css";

type Filter = "all" | "low" | "out";
type Action = "receive" | "adjust" | "count";

const FILTERS: ReadonlyArray<{ key: Filter; label: string }> = [
  { key: "all", label: "All" },
  { key: "low", label: "Low" },
  { key: "out", label: "None left" },
];

const itemName = (item: Pick<StockItem, "name" | "size">) => (item.size ? `${item.name} (${item.size})` : item.name);

/** An item at one division's outlet: a product both sell has separate stock, so a line for each. */
interface Line {
  readonly key: string;
  readonly division: DivisionCode;
  readonly levels: StockLevels;
  readonly item: StockItem;
  readonly state: StockState;
}

/**
 * Stock levels (M3.7, FR-M-15, ADR-080): the items that track stock, with what is on hand,
 * the Kitchen's and the Store's together or one of them (ADR-093). A row opens its panel: receive, adjust or count, the low-stock line and the
 * latest changes. Sales take stock away on their own.
 */
export function StockView({
  stock,
  timeZone,
}: {
  /** One entry per division the person sees. */
  stock: ReadonlyArray<{ division: DivisionCode; levels: StockLevels }>;
  timeZone: string;
}) {
  const { flash, region } = useAdminFlash();
  const divisions = stock.map((s) => s.division);
  const both = divisions.length > 1;
  // Kept in the address, so a refresh and Back keep it.
  const show = showOf(useSearchParams().get("show"), divisions);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<Line | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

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
  const states = lines.filter((line) => show === "all" || line.division === show);
  const counts: Record<Filter, number> = {
    all: states.length,
    low: states.filter((s) => s.state === "low").length,
    out: states.filter((s) => s.state === "out" || s.state === "none_left" || s.state === "below_zero").length,
  };
  const shown = states.filter(
    (s) =>
      filter === "all" ||
      (filter === "low" && s.state === "low") ||
      (filter === "out" && (s.state === "out" || s.state === "none_left" || s.state === "below_zero")),
  );
  const current = open ? (lines.find((line) => line.key === open.key) ?? open) : null;

  const moveTab = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = FILTERS.findIndex((f) => f.key === filter);
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + FILTERS.length) % FILTERS.length;
    setFilter(FILTERS[next]!.key);
    tabRefs.current[next]?.focus();
  };

  return (
    <>
      <section className={adminStyles.productsCard} aria-label="Stock levels">
        <div className={styles.tabBar}>
          <div role="tablist" aria-label="Which items" className={styles.tabs} onKeyDown={moveTab}>
            {FILTERS.map((f, i) => (
              <button
                key={f.key}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`stock-tab-${f.key}`}
                aria-selected={f.key === filter}
                aria-controls="stock-panel"
                tabIndex={f.key === filter ? 0 : -1}
                className={styles.tab}
                onClick={() => setFilter(f.key)}
              >
                {f.label}
                <span className={styles.tabCount}>{counts[f.key]}</span>
              </button>
            ))}
          </div>
          <DivisionFilter
            divisions={divisions}
            value={show}
            onChange={(value) => window.history.replaceState(null, "", stockPath(value))}
          />
        </div>
        <div id="stock-panel" role="tabpanel" aria-labelledby={`stock-tab-${filter}`}>
          {states.length === 0 ? (
            <div className={adminStyles.empty}>
              <span className={adminStyles.emptyIcon} aria-hidden="true">
                <Boxes />
              </span>
              <h2 className={adminStyles.emptyTitle}>No items track stock yet</h2>
              <p className={styles.emptyBody}>
                Open a product in Catalogue → Products and choose Track stock under Stock.
                {divisions.includes("kitchen") && show !== "store"
                  ? " Dishes made to order don’t need it; bottled drinks and packaged items do."
                  : null}
              </p>
            </div>
          ) : shown.length === 0 ? (
            <div className={adminStyles.empty}>
              <h2 className={adminStyles.emptyTitle}>{filter === "low" ? "Nothing is low" : "Every item has stock"}</h2>
            </div>
          ) : (
            <div className={styles.scroll}>
              <table className={`${adminStyles.table} ${styles.rows}`}>
                {/* Set widths: choosing a tab or a division changes the rows and moves no column. */}
                <colgroup>
                  <col />
                  {both ? <col className={`${styles.colSoldBy} ${styles.wide}`} /> : null}
                  <col className={styles.colOnHand} />
                  <col className={styles.colStatus} />
                  <col className={`${styles.colLowAt} ${styles.wide}`} />
                  <col className={`${styles.colAtZero} ${styles.wide}`} />
                </colgroup>
                <thead>
                  <tr>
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
                  {shown.map((line) => {
                    const { key, division, item, state } = line;
                    return (
                      <tr key={key} onClick={() => setOpen(line)}>
                        <td>
                          <button type="button" className={styles.rowLink} onClick={() => setOpen(line)}>
                            <span className={styles.name}>{item.name}</span>
                          </button>
                          {item.size ? <span className={styles.sub}>{item.size}</span> : null}
                          <span className={`${styles.sub} ${styles.phone}`}>
                            {both ? `${DIVISION_WORDS[division].name} · ` : null}
                            {item.mode === "tracked" ? "Sold out at zero" : "Keeps selling at zero"}
                            {item.lowStockAt === null ? "" : ` · low at ${formatQuantity(item.lowStockAt, item.unit)}`}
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
                          {item.mode === "tracked" ? "Sold out" : "Keeps selling"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {current ? (
        <StockPanel
          key={current.key}
          item={current.item}
          levels={current.levels}
          at={both ? DIVISION_WORDS[current.division].name : null}
          timeZone={timeZone}
          onClose={() => setOpen(null)}
          onDone={(message) => flash(message, "good")}
        />
      ) : null}
      {region}
    </>
  );
}

function StockPanel({
  item,
  levels,
  at,
  timeZone,
  onClose,
  onDone,
}: {
  item: StockItem;
  levels: StockLevels;
  /** Whose stock this is, for someone who sees both divisions. */
  at: string | null;
  timeZone: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  const actions: ReadonlyArray<{ value: Action; label: string }> = [
    ...(levels.canReceive ? [{ value: "receive" as const, label: "Receive" }] : []),
    ...(levels.canAdjust
      ? [
          { value: "adjust" as const, label: "Adjust" },
          { value: "count" as const, label: "Count" },
        ]
      : []),
  ];
  const [action, setAction] = useState<Action | null>(actions[0]?.value ?? null);
  const [quantity, setQuantity] = useState("");
  const [cost, setCost] = useState("");
  const [note, setNote] = useState("");
  const [adjustKind, setAdjustKind] = useState<"waste" | "add" | "remove">("waste");
  const [low, setLow] = useState(item.lowStockAt === null ? "" : String(item.lowStockAt));
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<StockMovement[] | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    void stockActivity({ outletId: levels.outletId, variantId: item.variantId }).then((result) => {
      if (live) setHistory(result.ok ? result.rows : []);
    });
    return () => {
      live = false;
    };
  }, [levels.outletId, item.variantId, item.onHand]);

  const name = itemName(item);
  const weighed = item.unit !== "each";
  const qty = parseQuantity(quantity);
  const counted = action === "count" ? qty : null;
  const difference = counted !== null ? counted - item.onHand : null;
  const when = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  const finish = (result: { ok: boolean; error?: string }, message: string) => {
    if (!result.ok) {
      setError(result.error ?? "Something went wrong.");
      return;
    }
    setQuantity("");
    setCost("");
    setNote("");
    setError(null);
    onDone(message);
    router.refresh();
  };

  const save = () => {
    setError(null);
    if (action === "receive") {
      if (qty === null || qty <= 0)
        return setError(weighed ? "Enter the weight that arrived." : "Enter how many arrived.");
      const costCents = cost.trim() ? Math.round(Number(cost.replace(/[$,\s]/g, "")) * 100) : null;
      if (costCents !== null && (!Number.isFinite(costCents) || costCents < 0)) {
        return setError("Enter the cost of one, in dollars, or leave it empty.");
      }
      start(async () => {
        const result = await receiveStock({
          outletId: levels.outletId,
          variantId: item.variantId,
          quantity: qty,
          unitCostCents: costCents,
          note,
        });
        finish(result, `${formatQuantity(qty, item.unit)} ${name} received.`);
      });
    } else if (action === "adjust") {
      if (qty === null || qty <= 0) return setError(weighed ? "Enter the weight." : "Enter how many.");
      if (!note.trim()) return setError("Give a reason, for example Broken bottle.");
      const change = adjustKind === "add" ? qty : -qty;
      start(async () => {
        const result = await adjustStock({
          outletId: levels.outletId,
          variantId: item.variantId,
          kind: adjustKind === "waste" ? "waste" : "correction",
          quantity: adjustKind === "waste" ? qty : change,
          note,
        });
        finish(result, `${name}: ${formatChange(change)} saved.`);
      });
    } else if (action === "count") {
      if (counted === null)
        return setError(weighed ? "Enter the weight on the shelf." : "Enter how many are on the shelf.");
      start(async () => {
        const result = await countStock({ outletId: levels.outletId, variantId: item.variantId, counted });
        finish(result, `${name} counted: ${formatQuantity(counted, item.unit)}.`);
      });
    }
  };

  const saveLow = () => {
    setError(null);
    const value = low.trim() ? parseQuantity(low) : null;
    if (low.trim() && value === null) return setError("The low-stock line is a number, or empty for none.");
    start(async () => {
      const result = await setLowStock({ outletId: levels.outletId, variantId: item.variantId, lowStockAt: value });
      finish(
        result,
        value === null
          ? `${name} has no low-stock line.`
          : `${name} shows as low at ${formatQuantity(value, item.unit)}.`,
      );
    });
  };

  const actionLabel = action === "receive" ? "Receive" : action === "adjust" ? "Save adjustment" : "Save count";

  return (
    <SidePanel
      title={name}
      description={
        item.mode === "tracked"
          ? "Sold out online and at the till when none are left."
          : "Keeps selling at zero; below zero means the count needs checking."
      }
      onClose={onClose}
      dismissOnBackdrop={false}
      footer={
        action ? (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={save}>
              {actionLabel}
            </Button>
          </>
        ) : (
          <Button onClick={onClose}>Done</Button>
        )
      }
    >
      <div className={styles.onHand}>
        <strong>{formatQuantity(item.onHand, item.unit)}</strong>
        <span>{at ? `on hand in the ${at}` : "on hand"}</span>
        <Badge tone={STOCK_STATE_TONE[stockState(item)]}>{STOCK_STATE_LABEL[stockState(item)]}</Badge>
      </div>
      {error ? (
        <Notice tone="bad" live>
          {error}
        </Notice>
      ) : null}

      {action ? (
        <PanelSection title="Change stock">
          {actions.length > 1 ? (
            <SegmentedControl
              label="What happened"
              value={action}
              onChange={(next) => {
                setAction(next);
                setError(null);
                setQuantity("");
              }}
              options={actions}
            />
          ) : null}
          {action === "receive" ? (
            <>
              <Field label={weighed ? `Weight received (${item.unit})` : "Quantity received"} required>
                <Input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
              </Field>
              <Field
                label={weighed ? `Cost per ${item.unit}` : "Cost of one"}
                optional
                hint="For your records; customers never see it."
              >
                <Input inputMode="decimal" placeholder="$0.00" value={cost} onChange={(e) => setCost(e.target.value)} />
              </Field>
              <Field label="Note" optional>
                <Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </>
          ) : null}
          {action === "adjust" ? (
            <>
              <SegmentedControl
                label="Kind of change"
                value={adjustKind}
                onChange={setAdjustKind}
                options={[
                  { value: "waste" as const, label: "Waste" },
                  { value: "add" as const, label: "Add" },
                  { value: "remove" as const, label: "Take away" },
                ]}
              />
              <Field
                label={`${weighed ? `Weight (${item.unit})` : "How many"} to ${adjustKind === "add" ? "add" : "take away"}`}
                required
              >
                <Input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
              </Field>
              <Field label="Reason" required hint={adjustKind === "waste" ? "For example Broken bottle." : undefined}>
                <Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </>
          ) : null}
          {action === "count" ? (
            <>
              <Field label={weighed ? `Weighed on the shelf (${item.unit})` : "Counted on the shelf"} required>
                <Input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
              </Field>
              <p className={styles.difference} aria-live="polite">
                {difference === null
                  ? "The count replaces what is on hand."
                  : difference === 0
                    ? "Matches what is on hand."
                    : `${formatQuantity(Math.abs(difference), item.unit)} ${difference > 0 ? "more" : weighed ? "less" : "fewer"} than on hand.`}
              </p>
            </>
          ) : null}
        </PanelSection>
      ) : null}

      {levels.canAdjust ? (
        <PanelSection title="Low-stock line">
          <div className={styles.row}>
            <Field label="Show as low at" optional hint="Empty: no low-stock line.">
              <Input inputMode="decimal" value={low} onChange={(e) => setLow(e.target.value)} />
            </Field>
            <Button onClick={saveLow} disabled={pending}>
              Save line
            </Button>
          </div>
        </PanelSection>
      ) : null}

      <PanelSection title="Latest changes">
        {history === null ? (
          <p className={styles.historyEmpty}>Loading…</p>
        ) : history.length === 0 ? (
          <p className={styles.historyEmpty}>No changes yet.</p>
        ) : (
          <ul className={styles.history}>
            {history.slice(0, 20).map((m) => (
              <li key={m.id}>
                <span>
                  {REASON_LABEL[m.reason]}
                  {m.orderNumber ? ` · order ${m.orderNumber}` : ""}
                </span>
                <strong className={m.quantity > 0 ? styles.plus : undefined}>{formatChange(m.quantity, m.unit)}</strong>
                <small>
                  {when.format(new Date(m.at))} · {m.who}
                  {m.note ? ` · ${m.note}` : ""}
                </small>
              </li>
            ))}
          </ul>
        )}
      </PanelSection>
    </SidePanel>
  );
}
