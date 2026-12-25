"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button, Dialog, Field, IconButton, Money, Notice, SegmentedControl, Textarea } from "@makola/ui";
import { SearchField } from "@makola/ui/pos";
import { listOrders, voidOrder, voidWithApproval, type ManagerCredentials, type PosFailure } from "@/lib/pos/actions";
import { ManagerFields, NO_MANAGER } from "./PosApproval";
import { paymentDetails, paymentLabel } from "@/lib/payments";
import { formatWeight, readablePhone } from "@/lib/pos/cart";
import type { PosAddon, PosOrder, PosRegisterInfo } from "@/lib/pos/types";
import { OrderTender, type TakenPayment } from "./OrderTender";
import { GroupChip, PaymentPill, timeOf } from "./status";
import { useLive, type LiveSource } from "./useLive";
import styles from "./register.module.css";

export type OrdersView = "mine" | "all" | "unpaid";

interface Props {
  readonly info: PosRegisterInfo;
  readonly live: LiveSource;
  readonly view: OrdersView;
  readonly focusId: string | null;
  readonly onView: (view: OrdersView) => void;
  readonly onClose: () => void;
  readonly onFailure: (failure: PosFailure) => void;
  /** Start adding items to an open order (ADR-080). */
  readonly onAddItems: (addon: PosAddon) => void;
  readonly offline: boolean;
  readonly onSending: (sending: boolean) => void;
  /** Checkout shows the change of an order paid here on its own screen. */
  readonly onPaid?: (order: PosOrder, payments: readonly TakenPayment[]) => void;
}

/** Fulfillment statuses the kitchen has not finished: an order with one takes add-ons. */
const OPEN_GROUP = new Set(["held", "pending", "accepted", "preparing"]);

/**
 * Today's POS orders (FR-P-12) and the unpaid list (FR-P-21), in the
 * middle of the till, in place of the menu (owner request, 2026-12-22): the sidebar, the customer
 * and the cart stay. Each order shows
 * the whole transaction with every group's live status; payment and, for
 * supervisors, voiding an unpaid order happen from its detail.
 */
export function PosOrders({
  info,
  live,
  view,
  focusId,
  onView,
  onClose,
  onFailure,
  onAddItems,
  offline,
  onSending,
  onPaid,
}: Props) {
  const timezone = info.location?.timezone ?? "America/Chicago";
  const [query, setQuery] = useState("");
  const [orders, setOrders] = useState<PosOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(focusId);
  const [paying, setPaying] = useState<PosOrder | null>(null);
  const [voiding, setVoiding] = useState<PosOrder | null>(null);

  const load = useCallback(async () => {
    if (!info.location) return;
    const result = await listOrders({
      locationId: info.location.id,
      scope: view === "all" || (view === "unpaid" && info.can_view_all) ? "all" : "mine",
      unpaid: view === "unpaid",
      q: query,
    }).catch((): PosFailure => ({ ok: false, message: "No connection. Showing the last list." }));
    if (result.ok) {
      setOrders(result.orders);
      setError(null);
    } else if (result.locked || result.till) {
      onFailure(result);
    } else {
      setError(result.message);
    }
  }, [info.location, info.can_view_all, view, query, onFailure]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), query ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [load, query]);

  useLive(live, () => void load(), true);

  // The first order is open until one is chosen, so the right side is never empty.
  const selected = orders?.find((o) => o.id === selectedId) ?? orders?.[0] ?? null;
  const replace = (order: PosOrder) =>
    setOrders((current) => current?.map((o) => (o.id === order.id ? order : o)) ?? current);
  const outletOf = (id: string) => info.outlets.find((o) => o.id === id);
  const canPay = (o: PosOrder) =>
    o.due_cents > 0 &&
    o.status !== "cancelled" &&
    o.payment_status !== "voided" &&
    o.groups.every((g) => outletOf(g.division_location_id)?.can_record_payment);
  const canVoid = (o: PosOrder) => o.paid_cents === 0 && o.status !== "cancelled" && o.payment_status !== "voided";
  const canAddTo = (o: PosOrder) =>
    o.status !== "cancelled" && o.payment_status !== "voided" && o.groups.some((g) => OPEN_GROUP.has(g.status));
  const addTo = (o: PosOrder) =>
    onAddItems({
      orderId: o.id,
      number: o.number,
      customer: o.customer,
      pickupAt: Object.fromEntries(
        o.groups.flatMap((g) => {
          const division = outletOf(g.division_location_id)?.division_id;
          return division && g.scheduled_for && OPEN_GROUP.has(g.status) ? [[division, g.scheduled_for]] : [];
        }),
      ),
    });
  /** Without pos.order.void_unpaid at every outlet of the order, a manager approves (ADR-062). */
  const voidsAlone = (o: PosOrder) => o.groups.every((g) => outletOf(g.division_location_id)?.can_void);

  return (
    <section className={styles.menu} aria-labelledby="pos-orders-title">
      <div className={styles.chips}>
        <h2 id="pos-orders-title" className={styles.visuallyHidden}>
          Orders
        </h2>
        <div className={styles.find}>
          <SearchField
            label="Search orders by number, name or phone"
            placeholder="Number, name or phone"
            value={query}
            onChange={setQuery}
          />
        </div>
        <SegmentedControl
          label="Which orders"
          className={styles.divisions}
          value={view}
          onChange={onView}
          options={[
            { value: "mine", label: "Mine" },
            ...(info.can_view_all ? [{ value: "all" as const, label: "All" }] : []),
            { value: "unpaid", label: "Unpaid" },
          ]}
        />
        <IconButton label="Close orders" icon={<X />} onClick={onClose} />
      </div>
      {error ? (
        <Notice tone="bad" live>
          {error}
        </Notice>
      ) : null}
      <div className={styles.ordersBody}>
        <ul className={styles.list} aria-label="Orders">
          {orders === null ? (
            <li className={styles.empty}>Loading…</li>
          ) : orders.length === 0 ? (
            <li className={styles.empty}>{view === "unpaid" ? "Nothing unpaid." : "No orders yet today."}</li>
          ) : (
            orders.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  className={styles.orderRow}
                  aria-current={o.id === selected?.id || undefined}
                  onClick={() => setSelectedId(o.id)}
                >
                  <span className={styles.orderNumber}>{o.number}</span>
                  <span>
                    {o.customer ?? "Walk-in"}
                    <span className={styles.orderMeta}>
                      {" · "}
                      {timeOf(o.placed_at, timezone)}
                      {o.placed_by_me ? "" : ` · ${o.placed_by ?? ""}`}
                    </span>
                    {o.addon_to ? <span className={styles.addonTag}>Add-on to {o.addon_to}</span> : null}
                  </span>
                  <Money cents={o.total_cents} />
                  <span className={styles.orderChips}>
                    {o.groups.map((g) => (
                      <GroupChip key={g.id} group={g} />
                    ))}
                    <PaymentPill status={o.payment_status} />
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
        <div className={styles.detail}>
          {selected ? (
            <>
              <div className={styles.groupHead}>
                <h3>
                  Order {selected.number} · {selected.customer ?? "Walk-in"}
                </h3>
                <PaymentPill status={selected.payment_status} />
              </div>
              <p className={styles.hint}>
                {selected.order_ref} · {timeOf(selected.placed_at, timezone)} ·{" "}
                {selected.channel === "phone" ? "Call-in" : "Walk-in"}
                {selected.terminal ? ` · ${selected.terminal}` : ""}
                {selected.phone ? ` · ${readablePhone(selected.phone)}` : ""}
              </p>
              {selected.addon_to || selected.addons.length ? (
                <p className={styles.addonLine}>
                  {selected.addon_to ? `Add-on to order ${selected.addon_to}. ` : ""}
                  {selected.addons.length
                    ? `Add-ons: ${selected.addons.join(", ")}, each paid on its own.`
                    : "Paid on its own."}
                </p>
              ) : null}
              {selected.groups.map((g) => (
                <div key={g.id} className={styles.groupLine}>
                  <div className={styles.groupHead}>
                    <strong>{g.label}</strong>
                    <GroupChip group={g} />
                  </div>
                  <ul className={styles.items}>
                    {g.items.map((item, index) => {
                      // Taken out (ADR-090): a whole line is struck through; some units say how many.
                      const removed = Number(item.removed_quantity ?? 0);
                      const gone = removed > 0 && removed >= Number(item.quantity);
                      const line = (
                        <>
                          {item.unit === "each" ? `${item.quantity}×` : formatWeight(item.quantity, item.unit)}{" "}
                          {item.name}
                          {item.unit === "each" && item.variant && item.variant !== "Regular"
                            ? ` (${item.variant})`
                            : ""}
                        </>
                      );
                      return (
                        <li key={index}>
                          <span>
                            {gone ? <s>{line}</s> : line}
                            {item.modifiers.length ? <small>{item.modifiers.join(", ")}</small> : null}
                            {item.note ? <small>“{item.note}”</small> : null}
                            {gone ? <small>Taken out</small> : removed > 0 ? <small>−{removed} taken out</small> : null}
                          </span>
                          {gone ? (
                            <s>
                              <Money cents={item.line_total_cents} />
                            </s>
                          ) : (
                            <Money cents={item.line_total_cents} />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {g.cancel_reason ? <p className={styles.hint}>{g.cancel_reason}</p> : null}
                </div>
              ))}
              <dl className={styles.details}>
                <div>
                  <dt>Subtotal</dt>
                  <dd>
                    <Money cents={selected.subtotal_cents} />
                  </dd>
                </div>
                <div>
                  <dt>Tax</dt>
                  <dd>
                    <Money cents={selected.tax_cents} />
                  </dd>
                </div>
                <div>
                  <dt>Total</dt>
                  <dd>
                    <strong>
                      <Money cents={selected.total_cents} />
                    </strong>
                  </dd>
                </div>
                {selected.owed_cents !== selected.total_cents && selected.status !== "cancelled" ? (
                  <div>
                    <dt>Owed now</dt>
                    <dd>
                      <strong>
                        <Money cents={selected.owed_cents} />
                      </strong>
                    </dd>
                  </div>
                ) : null}
                {selected.payments.map((p, index) => (
                  <div key={index}>
                    <dt>
                      {paymentLabel(p.method)}
                      {paymentDetails(p, p.method).map((text) => (
                        <small key={text}>{text}</small>
                      ))}
                    </dt>
                    <dd>
                      <Money cents={p.amount_cents} />
                    </dd>
                  </div>
                ))}
              </dl>
              <div className={styles.quick}>
                {canPay(selected) ? (
                  <Button variant="primary" onClick={() => setPaying(selected)}>
                    Take payment · <Money cents={selected.due_cents} />
                  </Button>
                ) : null}
                {canAddTo(selected) ? (
                  <Button icon={<Plus />} onClick={() => addTo(selected)}>
                    Add items
                  </Button>
                ) : null}
                {canVoid(selected) ? (
                  <Button variant="danger" onClick={() => setVoiding(selected)}>
                    Void order
                  </Button>
                ) : null}
              </div>
            </>
          ) : null}
        </div>
      </div>
      <OrderTender
        takesEbt={info.outlets.some((o) => o.ebt_snap)}
        order={paying}
        offline={offline}
        onSending={onSending}
        onClose={() => setPaying(null)}
        onFailure={(failure) => {
          setPaying(null);
          onFailure(failure);
        }}
        onPaid={(order, payments) => {
          setPaying(null);
          replace(order);
          void load();
          onPaid?.(order, payments);
        }}
      />
      <VoidDialog
        order={voiding}
        needsApproval={voiding !== null && !voidsAlone(voiding)}
        onClose={() => setVoiding(null)}
        onFailure={onFailure}
        onVoided={(order) => {
          setVoiding(null);
          replace(order);
          void load();
        }}
      />
    </section>
  );
}

function VoidDialog({
  order,
  needsApproval,
  onClose,
  onVoided,
  onFailure,
}: {
  order: PosOrder | null;
  needsApproval: boolean;
  onClose: () => void;
  onVoided: (order: PosOrder) => void;
  onFailure: (failure: PosFailure) => void;
}) {
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manager, setManager] = useState<ManagerCredentials>(NO_MANAGER);
  const [approvalFailed, setApprovalFailed] = useState(false);
  const close = () => {
    setManager(NO_MANAGER);
    setError(null);
    onClose();
  };
  const submit = async () => {
    if (!order) return;
    setPending(true);
    const outletId = order.groups[0]?.division_location_id ?? "";
    const result = await (
      needsApproval ? voidWithApproval(order.id, reason, outletId, manager) : voidOrder(order.id, reason)
    ).catch((): PosFailure => ({
      ok: false,
      message: "No connection.",
    }));
    setPending(false);
    setManager((m) => ({ ...m, password: "" }));
    if (result.ok) {
      setReason("");
      setError(null);
      setManager(NO_MANAGER);
      onVoided(result.order);
    } else if (result.locked || result.till) {
      onFailure(result);
    } else {
      setError(result.message);
      setApprovalFailed(Boolean(result.approval));
    }
  };
  return (
    <Dialog
      open={order !== null}
      onClose={close}
      title={`Void order ${order?.number ?? ""}?`}
      description="The open parts of the order are cancelled and their stock goes back. Items already handed over stay recorded. This cannot be undone."
      size="sm"
      warning
      footer={
        <>
          <Button onClick={close}>Keep Order</Button>
          <Button
            variant="danger"
            pending={pending}
            disabled={!reason.trim() || (needsApproval && (!manager.username.trim() || !manager.password))}
            onClick={() => void submit()}
          >
            {needsApproval ? "Approve and void" : "Void order"}
          </Button>
        </>
      }
    >
      <Field label="Reason" required error={(!approvalFailed && error) || undefined}>
        <Textarea value={reason} maxLength={300} rows={2} onChange={(e) => setReason(e.target.value)} />
      </Field>
      {needsApproval ? <ManagerFields value={manager} onChange={setManager} disabled={pending} /> : null}
      {approvalFailed && error ? (
        <p className={styles.approvalError} role="alert">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}
