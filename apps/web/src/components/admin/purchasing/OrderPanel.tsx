"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import type { DivisionCode } from "@makola/config";
import { Button, Field, IconButton, Input, Money, SegmentedControl, Select } from "@makola/ui";
import { newId, parseMoney } from "@/lib/admin/deliveries";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { savePurchaseOrder, usualItems } from "@/lib/admin/purchase-order-actions";
import { MAX_ORDER_LINES, orderCents, type PurchaseOrder } from "@/lib/admin/purchase-orders";
import { formatQuantity, parseQuantity, type StockItem, type StockLevels } from "@/lib/admin/stock";
import type { SupplierChoice, SupplierItem } from "@/lib/admin/suppliers";
import { DateField } from "../DateField";
import { PanelSection, SidePanel } from "../SidePanel";
import { ItemFinder } from "../stock/ItemFinder";
import styles from "./orders.module.css";

interface Line {
  readonly key: string;
  readonly variantId: string | null;
  readonly name: string;
  readonly size: string | null;
  readonly unit: string;
  readonly quantity: string;
  readonly cost: string;
  /** Offered because the supplier brought it before; left empty, it is not ordered. */
  readonly offered: boolean;
}

const NEW_SUPPLIER = "new";
type Problem =
  | { field: "supplier" | "expected" | "items"; text: string }
  | { field: "quantity" | "cost"; key: string; text: string };

const money = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2));
const keyOf = (variantId: string | null, name: string) => variantId ?? `name:${name.toLowerCase()}`;

/**
 * A purchase order, new or changed (ADR-115): the supplier, the day, and what to order. What the
 * supplier brought before is listed to begin with, at its last cost: fill in how many, and what is
 * left empty is not ordered. It is saved as a draft; nothing is sent.
 */
export function OrderPanel({
  stock,
  suppliers,
  order,
  today,
  onClose,
  onSaved,
}: {
  /** The divisions the person orders for; only its own when an order is changed. */
  stock: ReadonlyArray<{ division: DivisionCode; levels: StockLevels }>;
  suppliers: readonly SupplierChoice[];
  /** The order being changed. */
  order?: PurchaseOrder;
  /** Today where the business is. */
  today: string;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const router = useRouter();
  const [id] = useState(() => order?.id ?? newId());
  const [division, setDivision] = useState<DivisionCode>(order?.division ?? stock[0]!.division);
  const [supplierId, setSupplierId] = useState(order?.supplier.id ?? "");
  const [supplierName, setSupplierName] = useState("");
  const [expectedOn, setExpectedOn] = useState(order?.expectedOn ?? "");
  const [note, setNote] = useState(order?.note ?? "");
  const [usual, setUsual] = useState<readonly SupplierItem[]>([]);
  const [lines, setLines] = useState<readonly Line[]>(
    () =>
      order?.lines.map((l) => ({
        key: keyOf(l.variantId, l.name),
        variantId: l.variantId,
        name: l.name,
        size: l.size,
        unit: l.unit,
        quantity: String(l.quantity),
        cost: money(l.unitCostCents),
        offered: false,
      })) ?? [],
  );
  const [problem, setProblem] = useState<Problem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, begin] = useTransition();
  const finder = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const focusLine = useRef<string | null>(null);
  /** The supplier chosen last: an answer about another one comes too late. */
  const asked = useRef("");
  const divisionNow = useRef(division);

  const { levels } = stock.find((s) => s.division === division) ?? stock[0]!;
  const isNew = supplierId === NEW_SUPPLIER;
  const onHand = new Map(levels.items.map((i) => [i.variantId, i]));
  const said = (field: "supplier" | "expected" | "items") => (problem?.field === field ? problem.text : undefined);
  const wanted = lines.filter((l) => l.quantity.trim());
  const total = orderCents(
    wanted.map((l) => ({ quantity: parseQuantity(l.quantity) ?? 0, unitCostCents: parseMoney(l.cost) ?? null })),
  );

  useEffect(() => {
    if (!focusLine.current) return;
    list.current?.querySelector<HTMLInputElement>(`[data-line="${CSS.escape(focusLine.current)}"]`)?.focus();
    focusLine.current = null;
  }, [lines]);
  useEffect(() => {
    if (isNew) nameInput.current?.focus();
  }, [isNew]);

  /** What the supplier usually brings to a division, after what was filled in already. */
  const withUsual = (items: readonly SupplierItem[], to: DivisionCode, was: readonly Line[]): readonly Line[] => {
    const kept = was.filter((l) => !l.offered || l.quantity.trim());
    const tracked = new Set(stock.find((s) => s.division === to)?.levels.items.map((i) => i.variantId));
    return [
      ...kept,
      ...items
        .filter((i) => i.division === to && tracked.has(i.variantId) && !kept.some((l) => l.key === i.variantId))
        .slice(0, MAX_ORDER_LINES - kept.length)
        .map((i) => ({
          key: i.variantId,
          variantId: i.variantId,
          name: i.name,
          size: i.size,
          unit: i.unit,
          quantity: "",
          cost: money(i.lastCostCents),
          offered: true,
        })),
    ];
  };
  const chooseSupplier = (next: string) => {
    setSupplierId(next);
    setProblem(null);
    asked.current = next;
    setUsual([]);
    setLines((was) => was.filter((l) => !l.offered || l.quantity.trim()));
    if (!next || next === NEW_SUPPLIER) return;
    void usualItems(next).then((items) => {
      if (asked.current !== next) return;
      setUsual(items);
      setLines((was) => withUsual(items, divisionNow.current, was));
    });
  };
  const add = (item: StockItem | null, name: string, scanned: boolean) => {
    const key = keyOf(item?.variantId ?? null, name);
    const there = lines.find((l) => l.key === key);
    setProblem(null);
    if (!there && lines.length >= MAX_ORDER_LINES) {
      return setProblem({ field: "items", text: `Up to ${MAX_ORDER_LINES} items` });
    }
    if (!scanned) focusLine.current = key;
    const more = (was: string) => (scanned ? String((parseQuantity(was) ?? 0) + 1) : was);
    if (there) {
      setLines(lines.map((l) => (l === there ? { ...l, quantity: more(l.quantity) } : l)));
      return;
    }
    const before = usual.find((u) => u.variantId === item?.variantId && u.division === division);
    setLines([
      ...lines,
      {
        key,
        variantId: item?.variantId ?? null,
        name,
        size: item?.size ?? null,
        unit: item?.unit ?? "each",
        quantity: more(""),
        cost: money(before?.lastCostCents ?? null),
        offered: false,
      },
    ]);
  };
  const change = (line: Line, to: Partial<Line>) => {
    setLines(lines.map((l) => (l === line ? { ...l, ...to } : l)));
    if (problem && "key" in problem && problem.key === line.key) setProblem(null);
    if (problem?.field === "items") setProblem(null);
  };

  const submit = () => {
    setError(null);
    // An item put in the list by hand is wanted; one offered counts once it has a quantity.
    const sent = lines.filter((l) => !l.offered || l.quantity.trim());
    const badQuantity = sent.find((l) => !(parseQuantity(l.quantity)! > 0));
    const badCost = sent.find((l) => parseMoney(l.cost) === undefined);
    const found: Problem | null = !(isNew ? supplierName.trim() : supplierId)
      ? { field: "supplier", text: isNew ? "Enter the supplier's name" : "Choose a supplier" }
      : sent.length === 0
        ? { field: "items", text: lines.length ? "Fill in how many of something" : "Add what to order" }
        : badQuantity
          ? { field: "quantity", key: badQuantity.key, text: "How many?" }
          : badCost
            ? { field: "cost", key: badCost.key, text: "Like 1.25" }
            : null;
    setProblem(found);
    if (found) {
      if ("key" in found) {
        const line = CSS.escape(found.key);
        list.current
          ?.querySelector<HTMLInputElement>(found.field === "cost" ? `[data-cost="${line}"]` : `[data-line="${line}"]`)
          ?.focus();
      }
      return;
    }
    begin(async () => {
      const result = await savePurchaseOrder({
        id,
        outletId: levels.outletId,
        supplierId: isNew ? null : supplierId,
        supplierName,
        expectedOn,
        note,
        version: order?.version ?? null,
        lines: sent.map((l) => ({
          variantId: l.variantId,
          name: l.name,
          quantity: parseQuantity(l.quantity)!,
          unitCostCents: parseMoney(l.cost) ?? null,
        })),
      });
      if (!result.ok) {
        if (result.field && result.field !== "reason") return setProblem({ field: result.field, text: result.error });
        return setError(result.error);
      }
      router.refresh();
      onSaved(result.id);
    });
  };

  return (
    <SidePanel
      className={styles.panel}
      title={order ? `Edit ${order.number}` : "New purchase order"}
      onClose={onClose}
      unsaved={order ? "typed" : Boolean(supplierId || lines.length || note)}
      error={error}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={submit}>
            {order ? "Save" : "Save draft"}
          </Button>
        </>
      }
    >
      <PanelSection title="Supplier" quiet>
        {!order && stock.length > 1 ? (
          <SegmentedControl
            label="Order for"
            value={division}
            options={stock.map((s) => ({ value: s.division, label: DIVISION_WORDS[s.division].name }))}
            onChange={(next) => {
              // Each division tracks its own items; what was typed by name stays.
              setDivision(next);
              divisionNow.current = next;
              setLines(
                withUsual(
                  usual,
                  next,
                  lines.filter((l) => !l.variantId),
                ),
              );
            }}
          />
        ) : null}
        <div className={styles.pair}>
          <div className={styles.supplier}>
            {isNew ? (
              <>
                <Field label="New supplier" required error={said("supplier")}>
                  <Input
                    ref={nameInput}
                    maxLength={120}
                    value={supplierName}
                    onChange={(e) => {
                      setSupplierName(e.target.value);
                      setProblem(null);
                    }}
                  />
                </Field>
                <button type="button" className={styles.swap} onClick={() => chooseSupplier("")}>
                  Choose from the list
                </button>
              </>
            ) : (
              <Field label="Supplier" required error={said("supplier")}>
                <Select
                  value={supplierId}
                  // An order already placed stays with its supplier.
                  disabled={Boolean(order?.orderedAt)}
                  onChange={(e) => chooseSupplier(e.target.value)}
                >
                  <option value="" disabled>
                    Choose…
                  </option>
                  {order && !suppliers.some((s) => s.id === order.supplier.id) ? (
                    <option value={order.supplier.id}>{order.supplier.name}</option>
                  ) : null}
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                  <option value={NEW_SUPPLIER}>New supplier…</option>
                </Select>
              </Field>
            )}
          </div>
          <Field label="Wanted by" error={said("expected")}>
            <DateField
              value={expectedOn}
              onChange={(value) => {
                setExpectedOn(value);
                setProblem(null);
              }}
              min={order?.expectedOn && order.expectedOn < today ? order.expectedOn : today}
              today={today}
              aria-label="Wanted by"
            />
          </Field>
        </div>
      </PanelSection>

      <PanelSection title="Items">
        <ItemFinder input={finder} items={levels.items} problem={said("items")} onAdd={add} />
        {lines.length ? (
          <div className={styles.lines}>
            <p className={styles.heads} aria-hidden="true">
              <span>Item</span>
              <span>Quantity</span>
              <span>Cost</span>
            </p>
            <ul ref={list} aria-label="Items to order">
              {lines.map((line) => {
                const wrong = problem && "key" in problem && problem.key === line.key ? problem : null;
                const stocked = line.variantId ? onHand.get(line.variantId) : undefined;
                const title = [line.name, line.size].filter(Boolean).join(" ");
                const unit = line.unit === "each" ? null : line.unit;
                return (
                  <li key={line.key}>
                    <span className={styles.lineName}>
                      {line.name}
                      <small>
                        {[
                          line.size ?? (unit && `Per ${unit}`),
                          stocked && `${formatQuantity(stocked.onHand, stocked.unit)} in stock`,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Not in stock list"}
                      </small>
                    </span>
                    <span className={styles.box}>
                      <Input
                        data-line={line.key}
                        aria-label={`${unit ? `Weight in ${unit}` : "Quantity"}, ${title}`}
                        aria-invalid={wrong?.field === "quantity" ? true : undefined}
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="0"
                        value={line.quantity}
                        onChange={(e) => change(line, { quantity: e.target.value })}
                      />
                      {wrong?.field === "quantity" ? (
                        <span className={styles.below} role="alert">
                          {wrong.text}
                        </span>
                      ) : null}
                    </span>
                    <span className={styles.box}>
                      <Input
                        data-cost={line.key}
                        aria-label={`${unit ? `Cost per ${unit}` : "Cost each"}, ${title}`}
                        aria-invalid={wrong?.field === "cost" ? true : undefined}
                        prefix="$"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="0.00"
                        value={line.cost}
                        onChange={(e) => change(line, { cost: e.target.value })}
                      />
                      {wrong?.field === "cost" ? (
                        <span className={styles.below} role="alert">
                          {wrong.text}
                        </span>
                      ) : null}
                    </span>
                    <IconButton
                      label={`Remove ${title}`}
                      icon={<X />}
                      onClick={() => setLines(lines.filter((l) => l !== line))}
                    />
                  </li>
                );
              })}
            </ul>
            <p className={styles.sum}>
              <span>Total</span>
              <span>{total === null ? "—" : <Money cents={total} />}</span>
            </p>
          </div>
        ) : null}
        <Field label="Note to the supplier">
          <Input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </PanelSection>
    </SidePanel>
  );
}
