"use client";

import { useState } from "react";
import { LayoutGrid, Minus, Plus, ScanBarcode, TicketPercent, Trash2, UserPlus } from "lucide-react";
import { Button, Dialog, Field, IconButton, Input, Money } from "@makola/ui";
import { formatCents } from "@/lib/catalogue/paths";
import {
  formatWeight,
  lineCents,
  lineFor,
  MAX_LINE_QUANTITY,
  methodFor,
  parseWeight,
  type PosCartLine,
} from "@/lib/pos/cart";
import { onlyWeighed, quickItems } from "@/lib/pos/checkout";
import type { Sale } from "@/lib/pos/sales";
import type { PosCategory, PosOrder, PosRegisterInfo } from "@/lib/pos/types";
import type { PosFailure } from "@/lib/pos/actions";
import { CategoryIcon } from "@/components/kitchen/CategoryIcon";
import { addsDirectly } from "./catalogue";
import { PayPad, type KeypadEntry, type PadMessage } from "./PayPad";
import type { PosTileItem } from "./PosMenuGrid";
import { PosOrderDetails, type DetailField } from "./PosOrderDetails";
import { useOrder, type Payment } from "./useOrder";
import styles from "./checkout.module.css";

/** What the keypad types when it is not the cash: a line's number, or the weight of a new piece. */
export type Entry =
  { readonly kind: "line"; readonly key: string } | { readonly kind: "new"; readonly item: PosTileItem };

interface Props {
  readonly info: PosRegisterInfo;
  readonly items: readonly PosTileItem[];
  readonly categories: readonly PosCategory[];
  readonly sale: Sale;
  readonly tabs: React.ReactNode;
  readonly entry: Entry | null;
  readonly offline: boolean;
  readonly locked: boolean;
  readonly notice: string | null;
  readonly slots: readonly string[] | null;
  readonly openNow: boolean;
  readonly unavailable: (line: PosCartLine) => string | undefined;
  readonly onEntry: (entry: Entry | null) => void;
  readonly onAdd: (line: PosCartLine) => void;
  readonly onChoose: (item: PosTileItem) => void;
  readonly onQuantity: (key: string, quantity: number) => void;
  readonly onOptions: (item: PosTileItem, line: PosCartLine) => void;
  readonly onMenu: () => void;
  readonly onDetails: Parameters<typeof useOrder>[0]["onDetails"];
  readonly onNewKey: () => void;
  readonly onSending: (sending: boolean) => void;
  readonly onPaid: (order: PosOrder) => void;
  readonly onStopAddon: () => void;
  readonly onFailure: (failure: PosFailure) => void;
}

const QUICK = 6;

/**
 * The sale on the screen (ADR-096, design D): what was scanned last, large, then the other lines,
 * newest first; the quick items; and the payment beside them. Mounted per sale (`key`), so another
 * sale never shows this one's total or cash.
 */
export function CheckoutSale({
  info,
  items,
  categories,
  sale,
  tabs,
  entry,
  offline,
  locked,
  notice,
  slots,
  openNow,
  unavailable,
  onEntry,
  onAdd,
  onChoose,
  onQuantity,
  onOptions,
  onMenu,
  onDetails,
  onNewKey,
  onSending,
  onPaid,
  onStopAddon,
  onFailure,
}: Props) {
  const { lines, details, addon } = sale;
  const [wrong, setWrong] = useState<readonly DetailField[]>([]);
  const [customer, setCustomer] = useState(false);
  const order = useOrder({
    info,
    lines,
    details,
    onDetails,
    onWrong: setWrong,
    locked,
    addon,
    requestKey: sale.key,
    onNewKey,
    onSending,
    onPlaced: onPaid,
    onFailure,
  });

  const itemOf = (line: PosCartLine) => items.find((i) => i.offering_id === line.offeringId);
  const iconOf = (item: PosTileItem | undefined) =>
    categories.find((c) => item?.category_ids.includes(c.id))?.icon ?? null;
  const outletsOf = info.outlets.filter((o) => lines.some((l) => l.divisionId === o.division_id));
  const cannotPay = outletsOf.filter((o) => !o.can_record_payment);
  const blocked = lines.some((l) => unavailable(l));
  const newest = [...lines].reverse();

  /** Under the name: the pack or the choices, and that food is only cooked once it is paid for. */
  const about = (line: PosCartLine, large: boolean): { text: string; bad: boolean } => {
    const problem = unavailable(line);
    if (problem) return { text: problem, bad: true };
    const item = itemOf(line);
    const only = item?.variants.length === 1 && item.variants[0]!.name !== "Regular" ? item.variants[0]!.name : null;
    const outlet = info.outlets.find((o) => o.division_id === line.divisionId);
    const cooked = line.divisionCode === "kitchen" && outlet && methodFor(outlet, "pos") !== "counter_handover";
    return {
      bad: false,
      text: [
        line.unit ? null : (line.variantName ?? only),
        ...line.modifierNames,
        line.note ? `“${line.note}”` : null,
        line.unit ? `${formatCents(line.unitCents)} / ${line.unit}` : large ? formatCents(line.unitCents) : null,
        cooked ? "Goes to the kitchen when paid" : null,
      ]
        .filter(Boolean)
        .join(" · "),
    };
  };

  // ── The keypad's other jobs ───────────────────────────────────────────────
  const entryLine = entry?.kind === "line" ? lines.find((l) => l.key === entry.key) : undefined;
  const weighing = entry?.kind === "new" ? entry.item : entryLine?.unit ? itemOf(entryLine) : undefined;
  const weight = (stock: number | null, unit: string) => (text: string) => {
    const value = parseWeight(text);
    if (value === null) return text === "0" || text.startsWith("0.") ? null : "Enter the weight.";
    return stock !== null && value > stock ? `Only ${formatWeight(stock, unit)} left.` : null;
  };
  const keypad: KeypadEntry | null =
    entry?.kind === "new"
      ? {
          id: `new-${entry.item.offering_id}`,
          label: `Weight · ${entry.item.name}`,
          kind: "weight",
          current: "0.00",
          unit: entry.item.variants[0]!.unit,
          check: weight(entry.item.variants[0]!.stock, entry.item.variants[0]!.unit),
          onCancel: () => onEntry(null),
          onDone: (text) => {
            const quantity = parseWeight(text);
            if (quantity === null) return;
            const { item } = entry;
            onAdd(lineFor({ item, variantId: item.variants[0]!.variant_id, modifierIds: [], note: null, quantity }));
            onEntry(null);
          },
        }
      : entryLine
        ? {
            id: entryLine.key,
            label: `${entryLine.unit ? "Weight" : "Quantity"} · ${entryLine.name}`,
            kind: entryLine.unit ? "weight" : "count",
            current: entryLine.unit ? entryLine.quantity.toFixed(2) : String(entryLine.quantity),
            unit: entryLine.unit,
            check: entryLine.unit
              ? weight(
                  weighing?.variants.find((v) => v.variant_id === entryLine.variantId)?.stock ?? null,
                  entryLine.unit,
                )
              : (text) => (Number(text) >= 1 && Number(text) <= MAX_LINE_QUANTITY ? null : "Enter 1 to 99."),
            onCancel: () => onEntry(null),
            onDone: (text) => {
              const quantity = entryLine.unit ? parseWeight(text) : Number(text);
              if (!quantity) return;
              onQuantity(entryLine.key, quantity);
              onEntry(null);
            },
          }
        : null;

  // ── The one line under the keypad ─────────────────────────────────────────
  const phoneOrder = details.orderType === "phone" && !addon;
  const message: PadMessage | null = offline
    ? { tone: "bad", text: "No connection. Use the paper fallback until it is back." }
    : notice
      ? { tone: "bad", text: notice }
      : order.error
        ? { tone: "bad", text: order.error }
        : !lines.length
          ? null
          : phoneOrder
            ? { tone: "warn", text: "A phone order is paid when it is collected. Submit it on the Order side." }
            : order.problems[0]
              ? { tone: "warn", text: order.problems[0] }
              : cannotPay.length
                ? { tone: "warn", text: `You cannot take payment for ${cannotPay[0]!.division_name}.` }
                : blocked
                  ? { tone: "bad", text: "An item cannot be sold. Change it or take it out." }
                  : order.quoteError
                    ? { tone: "bad", text: order.quoteError }
                    : order.needsApproval
                      ? { tone: "warn", text: order.lateText }
                      : order.savingNote;
  const stopped = offline || !lines.length || phoneOrder || cannotPay.length > 0 || blocked;
  const named = details.name.trim() || details.phone.trim();

  const pay = (payment: Payment) => {
    onEntry(null);
    order.submit(payment);
  };

  return (
    <>
      <section className={styles.sale} aria-label={`Sale ${sale.number}`}>
        <div className={styles.head}>
          {tabs}
          <button type="button" className={styles.headButton} onClick={() => setCustomer(true)} disabled={!!addon}>
            <UserPlus aria-hidden="true" />
            <span>{(addon ? addon.customer : named) || "Customer"}</span>
          </button>
          <button
            type="button"
            className={styles.headButton}
            aria-label={order.canUsePoints ? "Extras: the customer can use points" : "Extras"}
            aria-pressed={order.extraUsed}
            data-points={order.canUsePoints ? "" : undefined}
            onClick={order.openExtras}
          >
            <TicketPercent aria-hidden="true" />
            <span>Extras</span>
          </button>
        </div>

        {addon ? (
          <div className={styles.addon} role="status">
            <span>
              Adding to order <strong>{addon.number}</strong>
            </span>
            <button type="button" onClick={onStopAddon}>
              Stop adding
            </button>
          </div>
        ) : null}

        {newest.length ? (
          <ul className={styles.lines} aria-label="Items">
            {newest.map((line, index) => {
              const large = index === 0;
              const item = itemOf(line);
              const { text, bad } = about(line, large);
              const editing = entry?.kind === "line" && entry.key === line.key;
              const photo = item?.image_url;
              const words = (
                <>
                  <strong>{line.name}</strong>
                  <small data-bad={bad ? "" : undefined}>{text}</small>
                </>
              );
              return (
                <li key={line.key} data-large={large ? "" : undefined}>
                  {photo ? (
                    // Storage images are already sized (900px WebP).
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={photo} alt="" width={84} height={84} />
                  ) : (
                    <span className={styles.noPhoto} aria-hidden="true">
                      <CategoryIcon name={iconOf(item)} />
                    </span>
                  )}
                  {item && !addsDirectly(item) && !onlyWeighed(item) ? (
                    <button
                      type="button"
                      className={styles.words}
                      aria-label={`Change ${line.name}`}
                      onClick={() => onOptions(item, line)}
                    >
                      {words}
                    </button>
                  ) : (
                    <div className={styles.words}>{words}</div>
                  )}
                  {line.unit ? (
                    <button
                      type="button"
                      className={styles.weight}
                      aria-label={`Weight of ${line.name}, ${formatWeight(line.quantity, line.unit)}`}
                      aria-pressed={editing}
                      onClick={() => onEntry(editing ? null : { kind: "line", key: line.key })}
                    >
                      {formatWeight(line.quantity, line.unit)}
                    </button>
                  ) : (
                    <div className={styles.stepper} role="group" aria-label={`Quantity of ${line.name}`}>
                      <button
                        type="button"
                        aria-label={`One less ${line.name}`}
                        disabled={line.quantity <= 1}
                        onClick={() => onQuantity(line.key, line.quantity - 1)}
                      >
                        <Minus aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={styles.count}
                        aria-label={`Type the quantity of ${line.name}, ${line.quantity}`}
                        aria-pressed={editing}
                        onClick={() => onEntry(editing ? null : { kind: "line", key: line.key })}
                      >
                        {line.quantity}
                      </button>
                      <button
                        type="button"
                        aria-label={`One more ${line.name}`}
                        disabled={line.quantity >= MAX_LINE_QUANTITY}
                        onClick={() => onQuantity(line.key, line.quantity + 1)}
                      >
                        <Plus aria-hidden="true" />
                      </button>
                    </div>
                  )}
                  <Money cents={lineCents(line)} className={styles.price} />
                  <IconButton
                    className={styles.remove}
                    label={`Remove ${line.name}`}
                    icon={<Trash2 />}
                    onClick={() => onQuantity(line.key, 0)}
                  />
                </li>
              );
            })}
          </ul>
        ) : (
          <div className={styles.start}>
            <ScanBarcode aria-hidden="true" />
            <p>Scan the first item</p>
          </div>
        )}

        <div className={styles.quick} role="group" aria-label="Quick items">
          {quickItems(items, QUICK).map((item) => (
            <button key={item.offering_id} type="button" onClick={() => onChoose(item)}>
              {item.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.image_url} alt="" width={170} height={108} />
              ) : (
                <span className={styles.noPhoto} aria-hidden="true">
                  <CategoryIcon name={iconOf(item)} />
                </span>
              )}
              <span>{item.name}</span>
            </button>
          ))}
          <button type="button" className={styles.all} onClick={onMenu}>
            <LayoutGrid aria-hidden="true" />
            <span>All</span>
          </button>
        </div>
      </section>

      <PayPad
        rows={
          order.totals.length
            ? order.totals.filter((row) => row.kind !== "total")
            : [
                { label: "Subtotal", cents: lines.reduce((sum, line) => sum + lineCents(line), 0) },
                { label: "Tax", cents: lines.length ? null : 0 },
              ]
        }
        totalCents={lines.length ? (order.quote?.total_cents ?? null) : 0}
        message={message}
        entry={keypad}
        disabled={stopped}
        pending={order.placing}
        settling={order.settling}
        onApproval={lines.length && order.needsApproval && !stopped ? () => order.submit() : null}
        onPay={pay}
        onTouch={order.clearError}
      />
      {order.dialogs}

      <Dialog
        open={customer}
        onClose={() => setCustomer(false)}
        title="Customer"
        size="md"
        footer={
          <Button variant="primary" onClick={() => setCustomer(false)}>
            Done
          </Button>
        }
      >
        <div className={styles.customer}>
          <PosOrderDetails
            details={details}
            onChange={onDetails}
            locationId={info.location?.id ?? ""}
            canFind={info.can_find_customers}
            timezone={info.location?.timezone ?? "America/Chicago"}
            slots={slots}
            openNow={openNow}
            wrong={wrong}
            addon={addon}
            tools={null}
            walkIn
            status={null}
            onDone={() => setCustomer(false)}
            onFailure={onFailure}
          />
          <Field label="Order note">
            <Input
              autoComplete="off"
              maxLength={500}
              value={details.note}
              onChange={(e) => onDetails({ note: e.target.value })}
            />
          </Field>
        </div>
      </Dialog>
    </>
  );
}
