"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, ScanLine, X } from "lucide-react";
import type { DivisionCode } from "@makola/config";
import { Button, Field, IconButton, Input, Reveal, SegmentedControl, Select, Switch } from "@makola/ui";
import { receiveDelivery, uploadInvoicePage } from "@/lib/admin/delivery-actions";
import type { DeliveryActionResult, NewDelivery } from "@/lib/admin/delivery-request";
import { fitPhotos, paperProblem } from "@/lib/admin/shrink-photo";
import { MAX_DELIVERY_LINES, MAX_INVOICE_PAGES, newId } from "@/lib/admin/deliveries";
import { DIVISION_WORDS } from "@/lib/admin/division";
import type { ExpectedOrder } from "@/lib/admin/purchase-orders";
import { formatQuantity, parseQuantity, type StockItem, type StockLevels } from "@/lib/admin/stock";
import type { SupplierChoice } from "@/lib/admin/suppliers";
import { PanelSection, SidePanel } from "../SidePanel";
import { ItemFinder } from "./ItemFinder";
import { useInvoiceScanner, type InvoicePage } from "./InvoiceScanner";
import styles from "./receive.module.css";

/** What arrived: a tracked item, or anything else by its name (no stock moves for it). */
interface Line {
  readonly key: string;
  readonly item: StockItem | null;
  readonly name: string;
  readonly quantity: string;
  /** How much of it the purchase order still waits for: left empty, it did not come. */
  readonly left?: number;
}

const keyOf = (variantId: string | null, name: string) => variantId ?? `name:${name.toLowerCase()}`;

/** An order's items as lines, filled with what is still to come (ADR-115). */
function linesOf(order: ExpectedOrder | undefined, items: readonly StockItem[]): Line[] {
  return (order?.lines ?? []).map((l) => ({
    key: keyOf(l.variantId, l.name),
    item: items.find((i) => i.variantId === l.variantId) ?? null,
    name: l.name,
    quantity: String(l.left),
    left: l.left,
  }));
}

const NEW_SUPPLIER = "new";
type Problem = { field: "supplier" | "invoice" | "items"; text: string } | { field: "line"; key: string; text: string };

/**
 * Receive items (ADR-112), for whoever takes a delivery in: the supplier, a scan of its
 * invoice, and what arrived. No costs or totals: those who pay read them off the scan later.
 * Everything goes in at once with Submit, and a second press records nothing twice. The
 * scanner takes the panel's place while it is open, and the form comes back as it was. A
 * supplier with an open purchase order (ADR-115) fills the list with what is still to come.
 */
export function ReceivePanel({
  send = { page: uploadInvoicePage, delivery: receiveDelivery },
  stock,
  start,
  suppliers,
  orders,
  order: first,
  onClose,
  onSaved,
}: {
  /** What stores a page and records the delivery: Admin's own, or the stock tablet's (ADR-156). */
  send?: {
    readonly page: (form: FormData) => Promise<{ ok: true; path: string } | { ok: false; error: string }>;
    readonly delivery: (input: NewDelivery) => Promise<DeliveryActionResult>;
  };
  /** The divisions whose deliveries the person may take in. */
  stock: ReadonlyArray<{ division: DivisionCode; levels: StockLevels }>;
  /** The division to begin with. */
  start: DivisionCode;
  suppliers: readonly SupplierChoice[];
  /** The purchase orders still waited for. */
  orders: readonly ExpectedOrder[];
  /** The one to begin with, from its own page. */
  order?: ExpectedOrder;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const router = useRouter();
  const [id] = useState(newId);
  const [division, setDivision] = useState(start);
  const [supplierId, setSupplierId] = useState(first?.supplierId ?? "");
  const [orderId, setOrderId] = useState(first?.id ?? "");
  const [supplierName, setSupplierName] = useState("");
  const [pages, setPages] = useState<InvoicePage[]>([]);
  const [noInvoice, setNoInvoice] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [lines, setLines] = useState<Line[]>(() =>
    linesOf(first, (stock.find((s) => s.division === start) ?? stock[0]!).levels.items),
  );
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, begin] = useTransition();
  /** Pages already stored, so trying again does not store them twice. */
  const stored = useRef(new Map<File, string>());
  const finder = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const focusLine = useRef<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const scanTile = useRef<HTMLButtonElement>(null);
  const scanned = useRef(false);
  const scanner = useInvoiceScanner({
    number: pages.length + 1,
    most: MAX_INVOICE_PAGES,
    onPage: (page) => {
      setPages((was) => [...was, page].slice(0, MAX_INVOICE_PAGES));
      setProblem(null);
    },
    onClose: () => setScanning(false),
  });

  const { levels } = stock.find((s) => s.division === division) ?? stock[0]!;
  const isNew = supplierId === NEW_SUPPLIER;
  const supplier = isNew ? supplierName.trim() : (suppliers.find((s) => s.id === supplierId)?.name ?? "");
  const edited = Boolean(supplierId || pages.length || lines.length || note);
  const openOrders = orders.filter((o) => o.division === division && o.supplierId === supplierId);
  const said = (field: "supplier" | "invoice" | "items") => (problem?.field === field ? problem.text : undefined);

  useEffect(() => {
    if (!focusLine.current) return;
    list.current?.querySelector<HTMLInputElement>(`[data-line="${focusLine.current}"]`)?.focus();
    focusLine.current = null;
  }, [lines]);
  // The button pressed is gone: the panel takes the focus, and gives it back to the invoice.
  useEffect(() => {
    if (scanning) {
      scanned.current = true;
      document.querySelector<HTMLElement>(`.${styles.panel}`)?.focus();
    } else if (scanned.current) {
      scanned.current = false;
      (scanTile.current ?? finder.current)?.focus();
    }
  }, [scanning]);
  useEffect(() => {
    if (isNew) nameInput.current?.focus();
  }, [isNew]);

  /** Another order's items take the last one's place; what was added by hand stays. */
  const follow = (order: ExpectedOrder | undefined, items: readonly StockItem[], kept: readonly Line[]) => {
    const asked = linesOf(order, items);
    const byHand = kept.filter((l) => l.left === undefined);
    setOrderId(order?.id ?? "");
    setLines([
      ...asked.map((l) => ({ ...l, quantity: byHand.find((h) => h.key === l.key)?.quantity || l.quantity })),
      ...byHand.filter((h) => !asked.some((l) => l.key === h.key)),
    ]);
  };
  /** A supplier's only open order is what came, most likely; of several, the person says which. */
  const chooseSupplier = (next: string) => {
    const open = orders.filter((o) => o.division === division && o.supplierId === next);
    setSupplierId(next);
    setProblem(null);
    follow(open.length === 1 ? open[0] : undefined, levels.items, lines);
  };

  /** Adds an item, or goes to it when it is listed. A scan counts one more each time. */
  const add = (item: StockItem | null, name: string, scanned: boolean) => {
    const key = keyOf(item?.variantId ?? null, name);
    const there = lines.find((l) => l.key === key);
    setProblem(null);
    if (!there && lines.length >= MAX_DELIVERY_LINES) {
      return setProblem({ field: "items", text: `Up to ${MAX_DELIVERY_LINES} items` });
    }
    if (!scanned) focusLine.current = key;
    if (there) {
      const more = scanned ? String((parseQuantity(there.quantity) ?? 0) + 1) : there.quantity;
      setLines(lines.map((l) => (l === there ? { ...l, quantity: more } : l)));
    } else {
      setLines([...lines, { key, item, name, quantity: scanned ? "1" : "" }]);
    }
  };

  const submit = () => {
    setError(null);
    // Ordered, but it did not come.
    const missing = (l: Line) => l.left !== undefined && (!l.quantity.trim() || parseQuantity(l.quantity) === 0);
    const came = lines.filter((l) => !missing(l));
    const bad = came.find((l) => !(parseQuantity(l.quantity)! > 0));
    const found: Problem | null = !supplier
      ? { field: "supplier", text: isNew ? "Enter the supplier's name" : "Choose a supplier" }
      : pages.length === 0 && !noInvoice
        ? { field: "invoice", text: "Scan the invoice" }
        : came.length === 0
          ? { field: "items", text: "Add what arrived" }
          : bad
            ? { field: "line", key: bad.key, text: "How many?" }
            : null;
    setProblem(found);
    if (found) {
      if (found.field === "line") {
        list.current?.querySelector<HTMLInputElement>(`[data-line="${CSS.escape(found.key)}"]`)?.focus();
      }
      return;
    }
    begin(async () => {
      const files: string[] = [];
      for (const { file } of pages) {
        let path = stored.current.get(file);
        if (!path) {
          const form = new FormData();
          form.set("outletId", levels.outletId);
          form.set("file", file);
          const fitted = await fitPhotos(form, "paper");
          if (!fitted) return setError(paperProblem(file));
          const sent = await send.page(fitted);
          if (!sent.ok) return setError(sent.error);
          path = sent.path;
          stored.current.set(file, path);
        }
        files.push(path);
      }
      const result = await send.delivery({
        id,
        outletId: levels.outletId,
        supplierId: isNew ? null : supplierId,
        supplierName,
        orderId: orderId || null,
        note,
        files,
        lines: came.map((l) => ({
          variantId: l.item?.variantId ?? null,
          name: l.name,
          quantity: parseQuantity(l.quantity)!,
        })),
      });
      if (!result.ok) {
        if (result.field === "supplier") return setProblem({ field: "supplier", text: result.error! });
        return setError(result.error ?? "Something went wrong.");
      }
      router.refresh();
      onSaved(`Delivery from ${supplier} received.`);
    });
  };

  return (
    <SidePanel
      className={styles.panel}
      title={!scanning ? "Receive items" : pages.length ? `Scan page ${pages.length + 1}` : "Scan invoice"}
      // From the scanner, Escape and × go back to the form.
      onClose={scanning ? scanner.close : onClose}
      unsaved={edited && !scanning}
      error={error}
      footer={
        scanning ? (
          scanner.footer
        ) : (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" pending={pending} pendingLabel="Submitting…" onClick={submit}>
              Submit
            </Button>
          </>
        )
      }
    >
      {scanning ? (
        scanner.body
      ) : (
        <>
          <PanelSection title="Supplier" quiet>
            {stock.length > 1 ? (
              <SegmentedControl
                label="Received for"
                value={division}
                options={stock.map((s) => ({ value: s.division, label: DIVISION_WORDS[s.division].name }))}
                onChange={(next) => {
                  // Each division tracks its own items; what was typed by name stays.
                  setDivision(next);
                  const open = orders.filter((o) => o.division === next && o.supplierId === supplierId);
                  follow(
                    open.length === 1 ? open[0] : undefined,
                    stock.find((s) => s.division === next)!.levels.items,
                    lines.filter((l) => !l.item),
                  );
                  stored.current.clear();
                }}
              />
            ) : null}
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
                  <Select value={supplierId} onChange={(e) => chooseSupplier(e.target.value)}>
                    <option value="" disabled>
                      Choose…
                    </option>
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
            <Reveal open={openOrders.length > 0}>
              <Field label="Purchase order">
                <Select
                  value={orderId}
                  onChange={(e) =>
                    follow(
                      openOrders.find((o) => o.id === e.target.value),
                      levels.items,
                      lines,
                    )
                  }
                >
                  <option value="">None</option>
                  {openOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.number}
                    </option>
                  ))}
                </Select>
              </Field>
            </Reveal>
          </PanelSection>

          <PanelSection title="Invoice">
            <div className={styles.pages}>
              {pages.map((page, i) => (
                <div key={page.url ?? page.file.name + i} className={styles.page}>
                  {page.url ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a picture made in this browser
                    <img src={page.url} alt={`Page ${i + 1}`} />
                  ) : (
                    <span className={styles.pdf}>
                      <FileText aria-hidden="true" />
                      PDF
                    </span>
                  )}
                  <button
                    type="button"
                    className={styles.removePage}
                    aria-label={`Remove page ${i + 1}`}
                    onClick={() => {
                      if (page.url) URL.revokeObjectURL(page.url);
                      setPages(pages.filter((p) => p !== page));
                    }}
                  >
                    <X aria-hidden="true" />
                  </button>
                </div>
              ))}
              {pages.length < MAX_INVOICE_PAGES ? (
                <button
                  ref={scanTile}
                  type="button"
                  className={styles.scan}
                  disabled={noInvoice}
                  data-invalid={said("invoice") ? "" : undefined}
                  onClick={() => setScanning(true)}
                >
                  <ScanLine aria-hidden="true" />
                  {pages.length ? "Add page" : "Scan invoice"}
                </button>
              ) : null}
              {pages.length === 0 ? (
                <Switch
                  label="No invoice came"
                  checked={noInvoice}
                  onChange={(e) => {
                    setNoInvoice(e.target.checked);
                    setProblem(null);
                  }}
                />
              ) : null}
              {said("invoice") ? (
                <p className={styles.below} role="alert">
                  {said("invoice")}
                </p>
              ) : null}
            </div>
          </PanelSection>

          <PanelSection title="What arrived">
            <ItemFinder input={finder} items={levels.items} problem={said("items")} onAdd={add} />
            <ul className={styles.lines} ref={list} aria-label="Items received">
              {lines.map((line) => {
                const wrong = problem?.field === "line" && problem.key === line.key ? problem.text : undefined;
                const unit = line.item && line.item.unit !== "each" ? line.item.unit : null;
                return (
                  <li key={line.key}>
                    <span className={styles.lineName}>
                      {line.name}
                      {line.item?.size ? <small>{line.item.size}</small> : null}
                      {line.item || line.left !== undefined ? null : <small>Not in stock list</small>}
                      {line.left === undefined ? null : (
                        <small>{formatQuantity(line.left, line.item?.unit)} ordered</small>
                      )}
                    </span>
                    <span className={styles.quantity}>
                      <Input
                        data-line={line.key}
                        aria-label={`${unit ? `Weight in ${unit}` : "Quantity"}, ${line.name}${line.item?.size ? ` ${line.item.size}` : ""}`}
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
                    <span className={styles.unit}>{unit}</span>
                    <IconButton
                      label={`Remove ${line.name}`}
                      icon={<X />}
                      onClick={() => setLines(lines.filter((l) => l !== line))}
                    />
                  </li>
                );
              })}
            </ul>
            <Field label="Note">
              <Input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </PanelSection>
        </>
      )}
    </SidePanel>
  );
}
