"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { X } from "lucide-react";
import { Button, Field, IconButton, Input, SegmentedControl } from "@makola/ui";
import { newId } from "@/lib/admin/deliveries";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { formatQuantity, parseQuantity, type StockItem, type StockLevels } from "@/lib/admin/stock";
import { transferStock } from "@/lib/admin/transfer-actions";
import { MAX_TRANSFER_LINES, routeLabel, type TransferRoute } from "@/lib/admin/transfers";
import { PanelSection, SidePanel } from "../SidePanel";
import { ItemFinder } from "../stock/ItemFinder";
import styles from "./transfers.module.css";

interface Line {
  readonly item: StockItem;
  readonly quantity: string;
}
type Problem = { field: "items"; text: string } | { field: "quantity"; id: string; text: string };

/** A new transfer (ADR-119): which way, which items and how many. The stock moves when it is saved. */
export function TransferForm({
  routes,
  stock,
  onClose,
  onSaved,
}: {
  routes: readonly TransferRoute[];
  stock: readonly StockLevels[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const itemsAt = (route: TransferRoute) => stock.find((s) => s.outletId === route.fromOutletId)?.items ?? [];
  const [id] = useState(newId);
  // The way that has something to move, to begin with.
  const [way, setWay] = useState(() =>
    Math.max(
      0,
      routes.findIndex((r) => itemsAt(r).length > 0),
    ),
  );
  const [lines, setLines] = useState<readonly Line[]>([]);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, begin] = useTransition();
  const finder = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const focusLine = useRef<string | null>(null);
  const route = routes[way]!;
  const items = itemsAt(route);

  useEffect(() => {
    if (!focusLine.current) return;
    list.current?.querySelector<HTMLInputElement>(`[data-line="${CSS.escape(focusLine.current)}"]`)?.focus();
    focusLine.current = null;
  }, [lines, problem]);

  const add = (item: StockItem | null, _name: string, scanned: boolean) => {
    if (!item) return;
    setProblem(null);
    const there = lines.find((l) => l.item.variantId === item.variantId);
    if (!there && lines.length >= MAX_TRANSFER_LINES) {
      return setProblem({ field: "items", text: `Up to ${MAX_TRANSFER_LINES} items` });
    }
    if (!scanned) focusLine.current = item.variantId;
    const more = (was: string) => (scanned ? String((parseQuantity(was) ?? 0) + 1) : was);
    setLines(
      there
        ? lines.map((l) => (l === there ? { ...l, quantity: more(l.quantity) } : l))
        : [...lines, { item, quantity: more("") }],
    );
  };

  const submit = () => {
    setError(null);
    if (!lines.length) {
      setProblem({ field: "items", text: "Add what moves" });
      finder.current?.focus();
      return;
    }
    const moved: { variantId: string; quantity: number }[] = [];
    for (const { item, quantity } of lines) {
      const count = parseQuantity(quantity);
      const text =
        count === null || count <= 0
          ? "Enter a number"
          : item.unit === "each" && !Number.isInteger(count)
            ? "Whole numbers"
            : item.mode === "tracked" && count > item.onHand
              ? `Only ${formatQuantity(Math.max(0, item.onHand), item.unit)}`
              : null;
      if (text) {
        focusLine.current = item.variantId;
        return setProblem({ field: "quantity", id: item.variantId, text });
      }
      moved.push({ variantId: item.variantId, quantity: count! });
    }
    setProblem(null);
    begin(async () => {
      const result = await transferStock({
        id,
        fromOutletId: route.fromOutletId,
        toOutletId: route.toOutletId,
        note,
        lines: moved,
      });
      if (result.ok) onSaved(`Moved to the ${DIVISION_WORDS[route.to].name}.`);
      else setError(result.error);
    });
  };

  return (
    <SidePanel
      className={styles.panel}
      title="New transfer"
      description={routes.length > 1 ? undefined : routeLabel(route)}
      onClose={onClose}
      unsaved={lines.length > 0 || Boolean(note)}
      error={error}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" pending={pending} pendingLabel="Moving…" onClick={submit}>
            Move stock
          </Button>
        </>
      }
    >
      {routes.length > 1 ? (
        <PanelSection title="Direction" quiet>
          <SegmentedControl
            label="Direction"
            value={String(way)}
            options={routes.map((r, i) => ({ value: String(i), label: routeLabel(r) }))}
            onChange={(next) => {
              // Each side counts its own items.
              setWay(Number(next));
              setLines([]);
              setProblem(null);
              setError(null);
            }}
          />
        </PanelSection>
      ) : null}
      {items.length ? (
        <PanelSection title="Items">
          <ItemFinder
            key={route.fromOutletId}
            stockOnly
            input={finder}
            items={items}
            problem={problem?.field === "items" ? problem.text : undefined}
            onAdd={add}
          />
          {lines.length ? (
            <ul className={styles.lines} ref={list} aria-label="Items to move">
              {lines.map((line) => {
                const { item } = line;
                const wrong = problem?.field === "quantity" && problem.id === item.variantId ? problem.text : undefined;
                const title = [item.name, item.size].filter(Boolean).join(" ");
                return (
                  <li key={item.variantId}>
                    <span className={styles.name}>
                      {item.name}
                      <small>
                        {[item.size, `${formatQuantity(item.onHand, item.unit)} in stock`].filter(Boolean).join(" · ")}
                      </small>
                    </span>
                    <span className={styles.box}>
                      <Input
                        data-line={item.variantId}
                        aria-label={`${item.unit === "each" ? "Quantity" : `Weight in ${item.unit}`}, ${title}`}
                        aria-invalid={wrong ? true : undefined}
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="0"
                        value={line.quantity}
                        onChange={(e) => {
                          setLines(lines.map((l) => (l === line ? { ...l, quantity: e.target.value } : l)));
                          if (wrong) setProblem(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key !== "Enter") return;
                          e.preventDefault();
                          finder.current?.focus();
                        }}
                      />
                      {wrong ? (
                        <span className={styles.below} role="alert">
                          {wrong}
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
          ) : null}
          <Field label="Note">
            <Input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </PanelSection>
      ) : (
        <p className={styles.quiet}>The {DIVISION_WORDS[route.from].name} does not track any stock yet.</p>
      )}
    </SidePanel>
  );
}
