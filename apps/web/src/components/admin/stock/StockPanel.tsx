"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, SegmentedControl } from "@makola/ui";
import {
  formatChange,
  formatQuantity,
  parseQuantity,
  REASON_LABEL,
  type StockItem,
  type StockLevels,
  type StockMovement,
} from "@/lib/admin/stock";
import { countStock, setLowStock, stockActivity, wasteStock } from "@/lib/admin/stock-actions";
import { PanelSection, SidePanel } from "../SidePanel";
import { GhostChanges } from "./Ghost";
import styles from "./stock.module.css";

type Action = "waste" | "count";
type Problem = { field: "quantity" | "note" | "low"; text: string };

/** The key a stock item's changes are read by: its outlet and variant. */
export const activityKey = (outletId: string, variantId: string) => `${outletId}|${variantId}`;

/** Reads an item's latest changes by `activityKey` (usePreload). */
export function readActivity(key: string) {
  const [outletId = "", variantId = ""] = key.split("|");
  return stockActivity({ outletId, variantId });
}

/** A read worth keeping (usePreload): one that answered. */
export const activityRead = (result: Awaited<ReturnType<typeof stockActivity>>) => result.ok;

/**
 * One item's stock (ADR-080), like the coupon panel: Waste or Count over the same two rows of
 * fields, so choosing another moves nothing; the total it leaves; the low-stock line; and the
 * latest changes. One Save for all of it. A wrong number is put right with a count; what a
 * supplier brings comes in with Receive items (ADR-112).
 */
export function StockPanel({
  item,
  levels,
  at,
  load = readActivity,
  timeZone,
  onClose,
  onSaved,
}: {
  item: StockItem;
  levels: StockLevels;
  /** Whose stock this is, for someone who sees both divisions. */
  at: string | null;
  /** Reads the latest changes by `activityKey`; the list passes one that may have started on hover. */
  load?: typeof readActivity;
  timeZone: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const router = useRouter();
  const actions: ReadonlyArray<{ value: Action; label: string }> = [
    ...(levels.canAdjust
      ? [
          { value: "waste" as const, label: "Waste" },
          { value: "count" as const, label: "Count" },
        ]
      : []),
  ];
  const [action, setAction] = useState<Action | null>(actions[0]?.value ?? null);
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const savedLow = item.lowStockAt === null ? "" : String(item.lowStockAt);
  const [low, setLow] = useState(savedLow);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<StockMovement[] | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    load(activityKey(levels.outletId, item.variantId)).then(
      (result) => {
        if (live) setHistory(result.ok ? result.rows : []);
      },
      () => {
        if (live) setHistory([]);
      },
    );
    return () => {
      live = false;
    };
  }, [levels.outletId, item.variantId, load]);

  const name = item.size ? `${item.name} (${item.size})` : item.name;
  const weighed = item.unit !== "each";
  const qty = parseQuantity(quantity);
  const total =
    qty === null
      ? item.onHand
      : action === "count"
        ? qty
        : // Kept to the three decimals a quantity has.
          Math.round((item.onHand - qty) * 1000) / 1000;
  const when = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const shown = (field: Problem["field"]) => (problem?.field === field ? problem.text : undefined);
  const edit = (field: Problem["field"], set: (value: string) => void) => (value: string) => {
    set(value);
    if (problem?.field === field) setProblem(null);
  };

  const save = () => {
    setError(null);
    const lowChanged = levels.canAdjust && low.trim() !== savedLow;
    const lowAt = low.trim() ? parseQuantity(low) : null;
    // The low-stock line alone may change; anything typed above it needs a quantity.
    const moves = !lowChanged || Boolean(quantity.trim() || note.trim());
    const found: Problem | null =
      moves && (qty === null || (qty <= 0 && action !== "count"))
        ? { field: "quantity", text: "Enter a number" }
        : moves && action === "waste" && item.mode === "tracked" && qty! > item.onHand
          ? { field: "quantity", text: `Only ${formatQuantity(item.onHand, item.unit)}` }
          : moves && action === "waste" && !note.trim()
            ? { field: "note", text: "Say what happened" }
            : lowChanged && low.trim() && lowAt === null
              ? { field: "low", text: "Enter a number" }
              : null;
    setProblem(found);
    if (found) return;

    const target = { outletId: levels.outletId, variantId: item.variantId };
    start(async () => {
      let message = `${name} was saved.`;
      if (lowChanged) {
        const result = await setLowStock({ ...target, lowStockAt: lowAt });
        if (!result.ok) return setError(result.error ?? "Something went wrong.");
      }
      if (moves) {
        const result =
          action === "waste"
            ? await wasteStock({ ...target, quantity: qty!, note })
            : await countStock({ ...target, counted: qty! });
        if (!result.ok) return setError(result.error ?? "Something went wrong.");
        const amount = formatQuantity(qty!, item.unit);
        message = action === "waste" ? `${amount} ${name} wasted.` : `${name} counted: ${amount}.`;
      }
      router.refresh();
      onSaved(message);
    });
  };

  return (
    <SidePanel
      title={name}
      description={`${at ? `${at} · ` : ""}${formatQuantity(item.onHand, item.unit)} on hand`}
      onClose={onClose}
      unsaved={Boolean(quantity || note) || low !== savedLow}
      footer={
        action ? (
          <>
            <p className={styles.footError} role="alert">
              {error}
            </p>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={save}>
              Save
            </Button>
          </>
        ) : (
          <Button onClick={onClose}>Done</Button>
        )
      }
    >
      {action ? (
        <PanelSection title="Change stock" quiet>
          <div className={styles.change}>
            <SegmentedControl
              label="What happened"
              value={action}
              onChange={(next) => {
                setAction(next);
                setProblem(null);
                setError(null);
              }}
              options={actions}
            />
            <div className={`${styles.fields} ${styles.twoRows}`}>
              <Field
                label={action === "count" ? "On the shelf" : weighed ? `Weight (${item.unit})` : "Quantity"}
                required
                error={shown("quantity")}
              >
                <Input
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  value={quantity}
                  onChange={(e) => edit("quantity", setQuantity)(e.target.value)}
                />
              </Field>
              {action === "waste" ? (
                <Field className={styles.reason} label="Reason" required error={shown("note")}>
                  <Input
                    maxLength={500}
                    placeholder="Broken bottle"
                    value={note}
                    onChange={(e) => edit("note", setNote)(e.target.value)}
                  />
                </Field>
              ) : null}
            </div>
            <p className={styles.total} aria-live="polite">
              New total <span>{formatQuantity(total, item.unit)}</span>
            </p>
          </div>
        </PanelSection>
      ) : null}

      {levels.canAdjust ? (
        <PanelSection title="Low stock">
          <div className={styles.fields}>
            <Field label="Show as low at" error={shown("low")}>
              <Input
                inputMode="decimal"
                autoComplete="off"
                placeholder="None"
                value={low}
                onChange={(e) => edit("low", setLow)(e.target.value)}
              />
            </Field>
          </div>
        </PanelSection>
      ) : null}

      <PanelSection title="Latest changes">
        {history === null ? (
          <GhostChanges count={3} />
        ) : history.length === 0 ? (
          <p className={styles.historyEmpty}>No changes yet</p>
        ) : (
          <ul className={styles.history}>
            {history.slice(0, 5).map((m) => (
              <li key={m.id}>
                <span>{REASON_LABEL[m.reason]}</span>
                <span className={m.quantity > 0 ? styles.plus : undefined}>{formatChange(m.quantity, m.unit)}</span>
                <small>
                  {[when.format(new Date(m.at)), m.supplier, m.who, m.orderNumber && `Order ${m.orderNumber}`, m.note]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </li>
            ))}
          </ul>
        )}
      </PanelSection>
    </SidePanel>
  );
}
