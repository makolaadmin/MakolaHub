"use client";

import { useState } from "react";
import { Minus, Plus, ScanBarcode, TicketPercent, Trash2, UserPlus } from "lucide-react";
import { Button, Dialog, Field, Input, Money } from "@makola/ui";
import { formatCents } from "@/lib/catalogue/paths";
import {
  formatWeight,
  lineCents,
  lineFor,
  lineSize,
  MAX_LINE_QUANTITY,
  parseWeight,
  variantNowCents,
  type PosCartLine,
} from "@/lib/pos/cart";
import { onlyWeighed } from "@/lib/pos/checkout";
import type { Sale } from "@/lib/pos/sales";
import type { Tender } from "@/lib/pos/tender";
import type { PosCategory, PosOrder, PosRegisterInfo } from "@/lib/pos/types";
import type { PosFailure } from "@/lib/pos/actions";
import { CategoryIcon } from "@/components/kitchen/CategoryIcon";
import { addsDirectly } from "./catalogue";
import { useCustomerPart } from "./customer-feed";
import { PayPad, type KeypadEntry, type PadMessage } from "./PayPad";
import type { PosTileItem } from "./PosMenuGrid";
import { PosOrderDetails, type DetailField } from "./PosOrderDetails";
import { TenderWindow } from "./TenderWindow";
import { useOrder } from "./useOrder";
import styles from "./checkout.module.css";

/** What the keypad types: a line's number, or the weight of a new piece. */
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
  readonly onQuantity: (key: string, quantity: number) => void;
  readonly onOptions: (item: PosTileItem, line: PosCartLine) => void;
  readonly onDetails: Parameters<typeof useOrder>[0]["onDetails"];
  readonly onNewKey: () => void;
  readonly onSending: (sending: boolean) => void;
  readonly onPaid: (order: PosOrder) => void;
  /** Holds this sale and starts another; null when no more can wait. */
  readonly onHold: (() => void) | null;
  readonly onStopAddon: () => void;
  readonly onFailure: (failure: PosFailure) => void;
}

/**
 * The sale on the screen (ADR-096): its lines, the one touched last at the top, and the payment
 * beside them. Mounted per sale (`key`), so another sale never shows this one's total or money.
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
  onQuantity,
  onOptions,
  onDetails,
  onNewKey,
  onSending,
  onPaid,
  onHold,
  onStopAddon,
  onFailure,
}: Props) {
  const { lines, details, addon } = sale;
  const [wrong, setWrong] = useState<readonly DetailField[]>([]);
  const [customer, setCustomer] = useState(false);
  /** The tender window (ADR-109): what was taken in it, and what EBT SNAP pays of the sale. */
  const [tendering, setTendering] = useState(false);
  const [tenders, setTenders] = useState<readonly Tender[]>([]);
  const [snapCents, setSnapCents] = useState(0);
  const order = useOrder({
    info,
    lines,
    details,
    onDetails,
    onWrong: setWrong,
    locked,
    addon,
    requestKey: sale.key,
    snapCents,
    onReady: () => setTendering(true),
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

  /** Under the name: what is wrong with it, or the pack, the choices and the note. */
  const about = (line: PosCartLine): { text: string; bad: boolean } => {
    const problem = unavailable(line);
    if (problem) return { text: problem, bad: true };
    const item = itemOf(line);
    const only = item?.variants.length === 1 && item.variants[0]!.name !== "Regular" ? item.variants[0]!.name : null;
    return {
      bad: false,
      text: [line.unit ? null : (lineSize(line) ?? only), ...line.modifierNames, line.note ? `“${line.note}”` : null]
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
          unitCents: variantNowCents(entry.item.variants[0]!),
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
            unitCents: entryLine.unitCents,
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

  // ── The one line over the button ─────────────────────────────────────────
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
            ? { tone: "warn", text: "A call-in order is paid when it is collected. Submit it on the Order side." }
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

  const eligible = order.quote?.snap_eligible_cents;
  const ebt = !info.outlets.some((o) => o.ebt_snap)
    ? null
    : eligible === undefined
      ? { why: "The total is not ready yet." }
      : eligible
        ? { cents: eligible }
        : { why: "Nothing in this sale can be paid with EBT." };
  const rows = order.totals.length
    ? order.totals.filter((row) => row.kind !== "total")
    : [
        { label: "Subtotal", cents: lines.reduce((sum, line) => sum + lineCents(line), 0) },
        { label: "Tax", cents: lines.length ? null : 0 },
      ];
  const totalCents = lines.length ? (order.quote?.total_cents ?? null) : 0;
  useCustomerPart("totals", { rows, totalCents });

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
              const item = itemOf(line);
              const { text, bad } = about(line);
              const editing = entry?.kind === "line" && entry.key === line.key;
              const photo = item?.image_url;
              const words = (
                <>
                  <strong>{line.name}</strong>
                  {text ? <small data-bad={bad ? "" : undefined}>{text}</small> : null}
                </>
              );
              return (
                <li key={line.key} data-last={index === 0 ? "" : undefined}>
                  {photo ? (
                    // Storage images are already sized (900px WebP).
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={photo} alt="" width={48} height={48} />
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
                    <div className={styles.stepper} data-weight="">
                      <button type="button" aria-label={`Remove ${line.name}`} onClick={() => onQuantity(line.key, 0)}>
                        <Trash2 aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={styles.count}
                        aria-label={`Weight of ${line.name}, ${formatWeight(line.quantity, line.unit)}`}
                        aria-pressed={editing}
                        onClick={() => onEntry(editing ? null : { kind: "line", key: line.key })}
                      >
                        {formatWeight(line.quantity, line.unit)}
                      </button>
                    </div>
                  ) : (
                    <div className={styles.stepper} role="group" aria-label={`Quantity of ${line.name}`}>
                      {/* The last one goes with a bin, as in the Order side's cart. */}
                      <button
                        type="button"
                        aria-label={line.quantity > 1 ? `One less ${line.name}` : `Remove ${line.name}`}
                        onClick={() => onQuantity(line.key, line.quantity - 1)}
                      >
                        {line.quantity > 1 ? <Minus aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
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
                  <span className={styles.price}>
                    <Money cents={lineCents(line)} />
                    {line.unit || line.quantity > 1 ? (
                      <small>
                        {formatCents(line.unitCents)} {line.unit ? `/ ${line.unit}` : "each"}
                      </small>
                    ) : null}
                  </span>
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
      </section>

      <PayPad
        rows={rows}
        totalCents={totalCents}
        message={message}
        entry={keypad}
        disabled={stopped}
        pending={order.placing}
        settling={order.settling}
        onApproval={lines.length && order.needsApproval && !stopped ? () => order.submit() : null}
        onTender={() => {
          order.clearError();
          order.begin();
        }}
      />
      <TenderWindow
        open={tendering}
        about={[`Sale ${sale.number}`, addon ? addon.customer : named].filter(Boolean).join(" · ")}
        rows={rows}
        totalCents={totalCents}
        settling={order.settling}
        pending={order.placing}
        offline={offline}
        error={
          order.error ??
          order.quoteError ??
          (order.needsApproval ? order.lateText : blocked ? "An item is sold out. Return and take it out." : null)
        }
        tenders={tenders}
        onTenders={setTenders}
        ebt={ebt}
        onSnap={setSnapCents}
        phone={addon ? null : details.phone}
        onTouch={order.clearError}
        onAccept={order.submit}
        onReturn={() => {
          order.clearError();
          setTendering(false);
        }}
        sale={{ onCustomer: addon ? null : () => setCustomer(true), onDiscount: order.openExtras, onHold }}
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
            walkIn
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
