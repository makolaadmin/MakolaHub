"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, CircleDollarSign, LayoutList, Plus, User, X } from "lucide-react";
import { Button, Dialog, Field, IconButton, Money, Notice, SegmentedControl, Textarea } from "@makola/ui";
import { SearchField } from "@makola/ui/pos";
import { countedSize, unbracketed } from "@/lib/catalogue/pieces";
import { listOrders, voidOrder, voidWithApproval, type ManagerCredentials, type PosFailure } from "@/lib/pos/actions";
import { ManagerFields, NO_MANAGER } from "./PosApproval";
import { paymentDetails, paymentLabel } from "@/lib/payments";
import { formatWeight, readablePhone } from "@/lib/pos/cart";
import type { DivisionCode, PosAddon, PosOrder, PosOrderGroup, PosRegisterInfo } from "@/lib/pos/types";
import { OrderTender, type TakenPayment } from "./OrderTender";
import { groupState, timeOf } from "./status";
import { useLive, type LiveSource } from "./useLive";
import styles from "./orders.module.css";
import till from "./register.module.css";

export type OrdersView = "mine" | "all" | "unpaid";

interface Props {
  readonly info: PosRegisterInfo;
  readonly live: LiveSource;
  readonly view: OrdersView;
  /** The order to open at once; without one, the table. */
  readonly focusId: string | null;
  /** How many wait for money, as on the Orders button. */
  readonly unpaid: number;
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

const DIVISIONS: ReadonlyArray<{ code: DivisionCode; name: string }> = [
  { code: "kitchen", name: "Kitchen" },
  { code: "store", name: "Store" },
];

/** "Today 9:30 PM" or "Fri, Dec 26, 9:30 AM". */
function dayAndTime(iso: string, timeZone: string): string {
  const day = (date: Date) =>
    date.toLocaleDateString("en-US", { timeZone, weekday: "short", month: "short", day: "numeric" });
  const on = day(new Date(iso));
  return on === day(new Date()) ? `Today ${timeOf(iso, timeZone)}` : `${on}, ${timeOf(iso, timeZone)}`;
}

/** A dot and a word; the dot's colour only repeats the word. */
function GroupState({ group }: { group: PosOrderGroup }) {
  const { word, tone } = groupState(group);
  return (
    <span className={styles.state} data-tone={tone}>
      {word}
    </span>
  );
}

/** Only what still needs money stands out. */
function PaymentState({ order }: { order: PosOrder }) {
  switch (order.payment_status) {
    case "paid":
      return <span className={styles.settled}>Paid</span>;
    case "voided":
      return <span className={styles.settled}>Voided</span>;
    case "refunded":
    case "partially_refunded":
      return <span className={styles.settled}>Refunded</span>;
    case "partially_paid":
      return <span className={styles.owing}>Part paid</span>;
    default:
      return <span className={styles.owing}>Unpaid</span>;
  }
}

/**
 * Today's POS orders (FR-P-12) and the unpaid list (FR-P-21), in the
 * middle of the till, in place of the menu (owner request, 2026-12-22): the sidebar, the customer
 * and the cart stay. A table with one
 * line per order and each division's live status (owner's choice of three, 2026-12-24); an order opens
 * in the table's place, with its payment, add-ons and voiding.
 */
export function PosOrders({
  info,
  live,
  view,
  focusId,
  unpaid,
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
  const [openId, setOpenId] = useState<string | null>(focusId);
  // Kept as last seen: an order that is paid leaves the Unpaid list, but stays open until closed.
  const [lastOpen, setLastOpen] = useState<PosOrder | null>(null);
  const tableRef = useRef<HTMLUListElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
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

  const selected = openId
    ? (orders?.find((o) => o.id === openId) ?? (lastOpen?.id === openId ? lastOpen : null))
    : null;
  const replace = (order: PosOrder) => {
    setLastOpen(order);
    setOrders((current) => current?.map((o) => (o.id === order.id ? order : o)) ?? current);
  };
  const open = (order: PosOrder) => {
    setLastOpen(order);
    setOpenId(order.id);
  };
  const back = () => {
    const id = openId;
    setOpenId(null);
    // Back to the line it came from, once the table shows again.
    requestAnimationFrame(() => tableRef.current?.querySelector<HTMLElement>(`[data-order="${id}"]`)?.focus());
  };
  useEffect(() => {
    if (lastOpen && openId === lastOpen.id) backRef.current?.focus();
    // Only when another order opens, not each time its status changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);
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

  // Staff of one division have one status column, unless an order here holds both.
  const columns = DIVISIONS.filter(
    ({ code }) =>
      info.outlets.some((o) => o.division_code === code) ||
      orders?.some((o) => o.groups.some((g) => g.division_code === code)),
  );
  const pickups = [...new Set(selected?.groups.flatMap((g) => (g.scheduled_for ? [g.scheduled_for] : [])))];

  return (
    <section className={till.menu} aria-labelledby="pos-orders-title">
      <h2 id="pos-orders-title" className={till.visuallyHidden}>
        Orders
      </h2>
      <div className={styles.head}>
        {selected ? (
          <>
            <IconButton ref={backRef} label="Back to orders" icon={<ChevronLeft />} onClick={back} />
            <h3 className={styles.title}>Order {selected.number}</h3>
            <PaymentState order={selected} />
          </>
        ) : (
          <>
            <div className={styles.search}>
              <SearchField
                label="Search orders by number, name or phone"
                placeholder="Number, name or phone"
                value={query}
                onChange={setQuery}
              />
            </div>
            <SegmentedControl
              label="Which orders"
              className={`${till.divisions} ${styles.views}`}
              value={view}
              onChange={onView}
              options={[
                { value: "mine", label: "Mine", icon: <User /> },
                ...(info.can_view_all ? [{ value: "all" as const, label: "All", icon: <LayoutList /> }] : []),
                {
                  value: "unpaid",
                  icon: <CircleDollarSign />,
                  label: <>Unpaid {unpaid > 0 ? <span className={styles.count}>{unpaid}</span> : null}</>,
                },
              ]}
            />
          </>
        )}
        <span className={styles.close}>
          <IconButton label="Close orders" icon={<X />} onClick={onClose} />
        </span>
      </div>
      {error ? (
        <Notice tone="bad" live>
          {error}
        </Notice>
      ) : null}
      {/* Hidden, not taken away, so Back finds it scrolled where it was. */}
      <div className={styles.table} hidden={selected !== null} data-columns={columns.length}>
        <div className={styles.columns} aria-hidden="true">
          <span>Order</span>
          <span>Customer</span>
          <span>Time</span>
          {columns.map((d) => (
            <span key={d.code}>{d.name}</span>
          ))}
          <span className={styles.total}>Total</span>
          <span className={styles.payment}>Payment</span>
        </div>
        <ul ref={tableRef} className={styles.rows} aria-label="Orders">
          {orders === null ? (
            <li className={till.empty}>Loading…</li>
          ) : orders.length === 0 ? (
            <li className={till.empty}>
              {query ? "No order matches." : view === "unpaid" ? "Nothing unpaid." : "No orders yet today."}
            </li>
          ) : (
            orders.map((o) => {
              const about = [o.addon_to ? `Add-on to ${o.addon_to}` : null, o.placed_by_me ? null : o.placed_by].filter(
                Boolean,
              );
              return (
                <li key={o.id}>
                  <button type="button" className={styles.row} data-order={o.id} onClick={() => open(o)}>
                    <span className={styles.number}>{o.number}</span>
                    <span className={styles.customer}>
                      <span>{o.customer ?? "Walk-in"}</span>
                      {about.length ? <small>{about.join(" · ")}</small> : null}
                    </span>
                    <span className={styles.time}>{timeOf(o.placed_at, timezone)}</span>
                    <span className={styles.states}>
                      {columns.map((d) => {
                        const groups = o.groups.filter((g) => g.division_code === d.code);
                        return (
                          <span key={d.code} data-none={groups.length ? undefined : ""}>
                            {groups.length ? <span className={styles.division}>{d.name} </span> : null}
                            {groups.map((g) => (
                              <GroupState key={g.id} group={g} />
                            ))}
                          </span>
                        );
                      })}
                    </span>
                    <span className={styles.total}>
                      <Money cents={o.total_cents} />
                    </span>
                    <span className={styles.payment}>
                      <PaymentState order={o} />
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
      {selected ? (
        <div className={styles.order}>
          <div className={styles.parts}>
            {selected.groups.map((g) => (
              <section key={g.id} className={styles.part} aria-label={g.label}>
                <div className={styles.partHead}>
                  <h4>
                    {g.division_code === "kitchen" ? "Kitchen" : "Store"} <span>{g.label}</span>
                  </h4>
                  <GroupState group={g} />
                </div>
                <ul className={styles.items}>
                  {g.items.map((item, index) => {
                    // Taken out (ADR-090): a whole line is struck through; some units say how many.
                    const removed = Number(item.removed_quantity ?? 0);
                    const gone = removed > 0 && removed >= Number(item.quantity);
                    const counted =
                      item.unit === "each"
                        ? countedSize(gone ? item.quantity : item.quantity - removed, item.variant, item.pieces)
                        : null;
                    const size = counted ? unbracketed(counted) : item.variant === "Regular" ? null : item.variant;
                    const line = (
                      <>
                        {item.unit === "each" ? `${item.quantity}×` : formatWeight(item.quantity, item.unit)}{" "}
                        {item.name}
                        {item.unit === "each" && size ? ` (${size})` : ""}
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
                {g.cancel_reason ? <p className={styles.reason}>{g.cancel_reason}</p> : null}
              </section>
            ))}
          </div>
          <div className={styles.side}>
            <dl className={styles.facts}>
              <dt>Customer</dt>
              <dd>{selected.customer ?? "Walk-in"}</dd>
              {selected.phone ? (
                <>
                  <dt>Phone</dt>
                  <dd>{readablePhone(selected.phone)}</dd>
                </>
              ) : null}
              <dt>Placed</dt>
              <dd>
                {selected.channel === "phone" ? "Call-in" : "Walk-in"}, {timeOf(selected.placed_at, timezone)}
              </dd>
              {pickups.length ? (
                <>
                  <dt>Pickup</dt>
                  <dd>{pickups.map((at) => dayAndTime(at, timezone)).join(" · ")}</dd>
                </>
              ) : null}
              {selected.terminal ? (
                <>
                  <dt>Till</dt>
                  <dd>{selected.terminal}</dd>
                </>
              ) : null}
              <dt>Reference</dt>
              <dd>{selected.order_ref}</dd>
              {selected.addon_to ? (
                <>
                  <dt>Add-on to</dt>
                  <dd>{selected.addon_to}, paid on its own</dd>
                </>
              ) : null}
              {selected.addons.length ? (
                <>
                  <dt>Add-ons</dt>
                  <dd>{selected.addons.join(", ")}, each paid on its own</dd>
                </>
              ) : null}
            </dl>
            <dl className={styles.sums}>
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
              <div className={styles.grand}>
                <dt>Total</dt>
                <dd>
                  <Money cents={selected.total_cents} />
                </dd>
              </div>
              {selected.owed_cents !== selected.total_cents && selected.status !== "cancelled" ? (
                <div className={styles.grand}>
                  <dt>Owed now</dt>
                  <dd>
                    <Money cents={selected.owed_cents} />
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
            {canPay(selected) || canAddTo(selected) || canVoid(selected) ? (
              <div className={styles.actions}>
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
                  <Button variant="ghost" className={styles.void} onClick={() => setVoiding(selected)}>
                    Void order
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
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
        <p className={till.approvalError} role="alert">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}
