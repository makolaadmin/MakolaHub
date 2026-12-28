"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Check, Phone, Undo2, UserRound, Wallet, X } from "lucide-react";
import { Badge, Button, Dialog, Field, Input, Money, Notice, Panel, Textarea, usePresence } from "@makola/ui";
import type { OrderDetail, OrderItem, OrderPayments, OrderRequest } from "@/lib/admin/orders";
import { paymentDetails, paymentLabel } from "@/lib/payments";
import { countedSize } from "@/lib/catalogue/pieces";
import {
  changePickup,
  moveGroup,
  recordPayment,
  refundOrder,
  removeItem,
  resolveUnknown,
  startGroupNow,
  type ActionResult,
} from "@/lib/admin/order-actions";
import { canCancel, canUndoReady, CHANNEL, historyLine, nextStep, STATUS, UNKNOWN } from "./order-status";
import { PickupCalendar } from "./PickupCalendar";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { DIVISION_WORDS } from "@/lib/admin/division";
import styles from "./orders.module.css";

const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);

/** "+17135550142" → "(713) 555-0142"; other countries stay in E.164. */
function displayPhone(e164: string): string {
  const us = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return us ? `(${us[1]}) ${us[2]}-${us[3]}` : e164;
}

const ASKED: Record<string, string> = {
  resolve_unknown: "Settle the order",
  remove_item: "Take an item out",
  release_now: "Start now",
  update_pickup: "Change the pickup",
  customer_cancel: "The customer's cancellation",
};
const ASKED_TO: Record<string, string> = {
  accepted: "Accept",
  preparing: "Start preparing",
  ready: "Mark ready",
  completed: "Mark collected",
  cancelled: "Cancel",
};

/** "Cancel, sent to the shop at 2:14 PM. Waiting for its answer." */
function requestLine(request: OrderRequest, time: Intl.DateTimeFormat): string {
  const what = (request.to && ASKED_TO[request.to]) || ASKED[request.kind] || "A change";
  const sent = `${what}, sent to the shop at ${time.format(new Date(request.created_at))}.`;
  if (request.state === "waiting") return `${sent} Waiting for its answer.`;
  return request.state === "refused" ? `${sent} It was not done.` : `${sent} The shop did not answer.`;
}

type Open = null | "cancel" | "payment" | "refund" | "remove";

/** Units of a line still in the order. */
const left = (item: OrderItem) => Number(item.quantity) - Number(item.removed?.quantity ?? 0);

/** One division's group (FR-S-02, FR-S-03, FR-S-07, FR-S-08); its outlet's view only (ADR-036). */
export function OrderDetailView({
  order,
  payments,
  requests,
  pickupSlots,
}: {
  order: OrderDetail;
  /** Null when the database did not return them (shown as before). */
  payments: OrderPayments | null;
  /** Changes asked of the shop's own server that it has not made (ADR-157). */
  requests: readonly OrderRequest[];
  pickupSlots: string[];
}) {
  const router = useRouter();
  const words = DIVISION_WORDS[order.division_code];
  const [open, setOpen] = useState<Open>(null);
  const { flash, region } = useAdminFlash();
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState("");
  const [phone, setPhone] = useState(order.contact_phone ? displayPhone(order.contact_phone) : "");
  const [editingPhone, setEditingPhone] = useState(false);
  const [pickupOpen, setPickupOpen] = useState(false);
  const pickup = usePresence(pickupOpen);
  const [method, setMethod] = useState<"cash" | "card_present">("cash");
  const [received, setReceived] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundCode, setRefundCode] = useState("");
  const [removing, setRemoving] = useState<OrderItem | null>(null);
  const [removeCount, setRemoveCount] = useState(1);
  const [removeReason, setRemoveReason] = useState("Out of stock");
  const card = payments?.payments.findLast((p) => p.method === "card_online") ?? null;
  // Taken at the counter; the card online has its own line.
  const taken = payments?.payments.filter((p) => p.status === "succeeded" && p.method !== "card_online") ?? [];
  const canRefund = Boolean(payments?.can_refund && payments.refundable_cents > 0);
  // Without payments.refund for the whole order, this part alone (ADR-090).
  const partRefund = canRefund ? null : (payments?.refundable_parts.find((p) => p.group_id === order.id) ?? null);
  const refundCents = canRefund ? (payments?.refundable_cents ?? 0) : (partRefund?.refundable_cents ?? 0);
  // Taking a missing item out (M5.4): before handover, and not once paid at the counter.
  const canTakeOut =
    order.can.fulfill &&
    ["held", "pending", "accepted", "preparing", "ready"].includes(order.status) &&
    order.hold_reason !== "awaiting_payment" &&
    !order.paid_at_counter &&
    order.items.reduce((units, item) => units + left(item), 0) > 1;
  const takenOut = order.status === "cancelled" ? 0 : order.total_cents - order.owed_cents;
  const mixed = order.other_items > 0;

  const tz = order.timezone;
  const time = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });
  const dayTime = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  // Not marked collected an hour after pickup (ADR-103): only a manager settles it, with its own two buttons.
  const unknown = order.status === "ready" && Boolean(order.unknown_at);
  const step = unknown ? null : nextStep(order.status, order.method);
  const status = unknown ? UNKNOWN : STATUS[order.status];
  const changeable = ["held", "pending", "accepted", "preparing"].includes(order.status) && order.can.fulfill;
  const unpaid = order.payment_status !== "paid";
  const handoverBlocked = order.status === "ready" && order.require_payment_before_handover && unpaid;

  const run = (action: () => Promise<ActionResult>, after?: () => void) =>
    startTransition(async () => {
      const outcome = await action();
      if (!outcome.ok) flash(outcome.error ?? "That did not work. Try again.", outcome.waiting ? "good" : "bad");
      if (outcome.ok) {
        setOpen(null);
        after?.();
      }
      router.refresh();
    });

  const primary = () => {
    if (!step) return;
    run(() =>
      step.kind === "release" ? startGroupNow(order.id, order.version) : moveGroup(order.id, step.to, order.version),
    );
  };

  const readyBy = order.scheduled_for
    ? `Pickup ${dayTime.format(new Date(order.scheduled_for))}`
    : order.ready_at
      ? `Ready since ${time.format(new Date(order.ready_at))}`
      : order.prep_estimate_minutes
        ? `ASAP · about ${time.format(new Date(new Date(order.released_at ?? order.placed_at).getTime() + order.prep_estimate_minutes * 60_000))}`
        : "ASAP";

  return (
    <div className={styles.detail}>
      {region}

      <div className={styles.detailMain}>
        {/* Only the latest matters: a later change replaces what was asked before. */}
        {requests[0] ? (
          <Notice tone={requests[0].state === "waiting" ? "info" : "warn"}>{requestLine(requests[0], time)}</Notice>
        ) : null}
        <Panel className={adminStyles.card} title="Items" headingLevel={2}>
          <ul className={styles.items}>
            {order.items.map((item, index) => (
              <li key={index} data-removed={left(item) <= 0 || undefined}>
                <span className={styles.qty}>{left(item) > 0 ? left(item) : Number(item.quantity)}×</span>
                <span className={styles.itemText}>
                  <span className={styles.itemName}>{item.kitchen_name || item.name}</span>
                  {[
                    countedSize(left(item) > 0 ? left(item) : item.quantity, item.variant_name, item.pieces) ??
                      (item.variant_name !== "Regular" ? item.variant_name : null),
                    ...item.modifiers.map((m) => m.kitchen_name || m.option),
                  ]
                    .filter(Boolean)
                    .map((option) => (
                      <span key={option} className={styles.option}>
                        {option}
                      </span>
                    ))}
                  {item.notes ? <em className={styles.itemNote}>“{item.notes}”</em> : null}
                  {item.removed?.quantity ? (
                    <span className={styles.takenOut}>
                      {left(item) <= 0 ? "Taken out" : `${Number(item.removed.quantity)} taken out`}
                      {item.removed.reason ? ` · ${item.removed.reason}` : ""} · −{money(item.removed.total_cents)}
                    </span>
                  ) : null}
                </span>
                <span className={styles.itemEnd}>
                  <Money cents={item.line_subtotal_cents} />
                  {canTakeOut && item.id && left(item) > 0 ? (
                    <button
                      type="button"
                      className={styles.takeOut}
                      onClick={() => {
                        setRemoving(item);
                        setRemoveCount(1);
                        setRemoveReason("Out of stock");
                        setOpen("remove");
                      }}
                    >
                      Take out
                    </button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
          {order.customer_note ? (
            <p className={styles.customerNote}>
              <span className={styles.noteLabel}>Customer note</span>
              {order.customer_note}
            </p>
          ) : null}
          {order.addon_to ? (
            <p className={styles.mixedNote}>
              Add-on to order {order.addon_to}, added at the till. Make it with that order; it is paid on its own.
            </p>
          ) : null}
          {order.other_items ? (
            <p className={styles.mixedNote}>
              Also in this order: {order.other_items} {order.other_items === 1 ? "item" : "items"} from another
              division. The customer collects everything together.
            </p>
          ) : null}
          <dl className={styles.totals}>
            <dt>Subtotal</dt>
            <dd>{money(order.subtotal_cents)}</dd>
            {order.discount_cents ? (
              <>
                <dt>Savings</dt>
                <dd>−{money(order.discount_cents)}</dd>
              </>
            ) : null}
            <dt>Tax</dt>
            <dd>{money(order.tax_cents)}</dd>
            {takenOut > 0 ? (
              <>
                <dt>Taken out</dt>
                <dd>−{money(takenOut)}</dd>
              </>
            ) : null}
            <dt className={styles.total}>{mixed ? `${words.name} total` : "Total"}</dt>
            <dd className={styles.total}>{money(order.total_cents - takenOut)}</dd>
          </dl>
        </Panel>

        <Panel className={adminStyles.card} title="History" headingLevel={2}>
          <ol className={styles.timeline}>
            {order.events.map((event, index) => {
              const line = historyLine(event, words.name);
              return (
                <li key={index}>
                  <time dateTime={event.at}>{time.format(new Date(event.at))}</time>
                  <span>
                    {line.text}
                    <small>{line.detail}</small>
                  </span>
                </li>
              );
            })}
          </ol>
        </Panel>
      </div>

      <aside className={styles.detailSide}>
        <Panel className={adminStyles.card}>
          <div className={styles.statusBlock}>
            <Badge tone={status.tone}>{status.label}</Badge>
            <span className={styles.statusMeta}>
              {CHANNEL[order.channel] ?? order.channel} · placed {time.format(new Date(order.placed_at))}
            </span>
          </div>
          {order.status === "cancelled" && order.cancel_reason ? (
            <p className={styles.cancelReason}>
              {order.cancel_reason.startsWith("Voided: ") ? "" : "Reason: "}
              {order.cancel_reason}
            </p>
          ) : null}
          {unknown ? (
            <p className={styles.blocked}>
              Nobody marked this order collected an hour after pickup.{" "}
              {order.can.cancel_after_accept
                ? "Did the customer collect it?"
                : "A manager decides whether the customer collected it."}
            </p>
          ) : null}
          {handoverBlocked && !unknown ? (
            <p className={styles.blocked}>
              {order.can_take_payment
                ? "Take the payment before handing this order over."
                : "Unpaid. The payment must be recorded at the POS before handover."}
            </p>
          ) : null}
          <div className={styles.actions}>
            {step && order.can.fulfill ? (
              <Button variant="action" fullWidth pending={pending} disabled={handoverBlocked} onClick={primary}>
                {step.label}
              </Button>
            ) : null}
            {unknown && order.can.cancel_after_accept ? (
              <>
                <Button
                  variant="action"
                  fullWidth
                  icon={<Check aria-hidden="true" />}
                  pending={pending}
                  onClick={() => run(() => resolveUnknown(order.id, "collected", order.version))}
                >
                  Collected
                </Button>
                <Button
                  fullWidth
                  variant="danger"
                  icon={<X aria-hidden="true" />}
                  disabled={pending}
                  onClick={() => run(() => resolveUnknown(order.id, "no_show", order.version))}
                >
                  Did not come
                </Button>
              </>
            ) : null}
            {!unknown && canUndoReady(order.status, order.ready_at) && order.can.fulfill ? (
              <Button
                fullWidth
                icon={<Undo2 aria-hidden="true" />}
                disabled={pending}
                onClick={() => run(() => moveGroup(order.id, "preparing", order.version))}
              >
                Undo ready
              </Button>
            ) : null}
            {!unknown && canCancel(order.status, order.can) ? (
              <Button fullWidth variant="danger" disabled={pending} onClick={() => setOpen("cancel")}>
                {mixed ? `Cancel the ${words.name} part` : "Cancel order"}
              </Button>
            ) : null}
          </div>
        </Panel>

        <Panel className={adminStyles.card} title="Customer" headingLevel={2}>
          <p className={styles.fact}>
            <UserRound aria-hidden="true" />
            <span>{order.contact_name ?? "Walk-in customer"}</span>
          </p>
          {/* The phone is edited right here: the icon opens the field (owner request, 2026-12-21). */}
          {editingPhone ? (
            <form
              className={styles.phoneEdit}
              onSubmit={(event) => {
                event.preventDefault();
                const original = order.contact_phone ? displayPhone(order.contact_phone) : "";
                if (!phone.trim() || phone === original) return setEditingPhone(false);
                run(
                  () => changePickup(order.id, order.version, null, phone),
                  () => setEditingPhone(false),
                );
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setPhone(order.contact_phone ? displayPhone(order.contact_phone) : "");
                  setEditingPhone(false);
                }
              }}
            >
              <Phone aria-hidden="true" />
              <input
                type="tel"
                autoFocus
                className={styles.phoneInput}
                value={phone}
                placeholder="(713) 555-0199"
                aria-label="Contact phone"
                onChange={(event) => setPhone(event.target.value)}
              />
              <button type="submit" className={styles.phoneAction} aria-label="Save phone" disabled={pending}>
                <Check aria-hidden="true" />
              </button>
              <button
                type="button"
                className={styles.phoneAction}
                aria-label="Cancel"
                onClick={() => {
                  setPhone(order.contact_phone ? displayPhone(order.contact_phone) : "");
                  setEditingPhone(false);
                }}
              >
                <X aria-hidden="true" />
              </button>
            </form>
          ) : (
            <p className={styles.fact}>
              {changeable ? (
                <button
                  type="button"
                  className={styles.phoneIcon}
                  aria-label={order.contact_phone ? "Edit phone" : "Add a phone number"}
                  title={order.contact_phone ? "Edit phone" : "Add a phone number"}
                  onClick={() => setEditingPhone(true)}
                >
                  <Phone aria-hidden="true" />
                </button>
              ) : (
                <Phone aria-hidden="true" />
              )}
              {order.contact_phone ? (
                <a href={`tel:${order.contact_phone}`}>{displayPhone(order.contact_phone)}</a>
              ) : (
                <span className={styles.muted}>No phone number</span>
              )}
            </p>
          )}
        </Panel>

        <Panel
          className={adminStyles.card}
          title="Pickup"
          headingLevel={2}
          actions={
            changeable ? (
              <span className={styles.pickupAnchor}>
                <Button
                  size="sm"
                  data-pickup-toggle=""
                  aria-expanded={pickupOpen}
                  onClick={() => setPickupOpen((o) => !o)}
                >
                  Change
                </Button>
                {pickup.shown ? (
                  <PickupCalendar
                    leaving={pickup.leaving}
                    slots={pickupSlots}
                    timeZone={order.timezone}
                    current={order.scheduled_for}
                    pending={pending}
                    onClose={() => setPickupOpen(false)}
                    onSave={(iso) =>
                      run(
                        () => changePickup(order.id, order.version, iso, null),
                        () => setPickupOpen(false),
                      )
                    }
                  />
                ) : null}
              </span>
            ) : null
          }
        >
          <p className={styles.fact}>
            <CalendarClock aria-hidden="true" />
            <span>{readyBy}</span>
          </p>
          {order.auto_progress && order.status === "ready" && !unknown ? (
            <p className={styles.collectBy}>
              Paying at the till marks it collected. If nobody does, a manager decides an hour after pickup.
            </p>
          ) : null}
          {order.collect_by ? (
            <p className={styles.collectBy}>
              Collect by {time.format(new Date(order.collect_by))}. After that it is cancelled as not collected.
            </p>
          ) : null}
        </Panel>

        <Panel
          className={adminStyles.card}
          title="Payment"
          headingLevel={2}
          actions={
            order.can_take_payment ? (
              <Button size="sm" variant="primary" onClick={() => setOpen("payment")}>
                Take payment
              </Button>
            ) : canRefund || (partRefund && partRefund.refundable_cents > 0) ? (
              <Button size="sm" onClick={() => setOpen("refund")}>
                {canRefund ? "Refund" : `Refund the ${words.name} part`}
              </Button>
            ) : null
          }
        >
          <p className={styles.fact}>
            <Wallet aria-hidden="true" />
            <span>
              {payments?.pay_online && card
                ? onlineText(payments.payment_status, card)
                : order.payment_status === "paid"
                  ? "Paid"
                  : order.status === "cancelled"
                    ? "Nothing to pay"
                    : order.amount_due_cents !== null
                      ? `Unpaid · ${money(order.amount_due_cents)} due at pickup`
                      : order.other_items
                        ? "Unpaid · this order includes items from another division, so the POS takes the payment"
                        : "Unpaid · pay at pickup"}
            </span>
            {card?.livemode === false ? <Badge tone="info">Test</Badge> : null}
          </p>
          {taken.length ? (
            <ul className={styles.refunds} aria-label="Payments">
              {taken.map((p) => (
                <li key={p.id}>
                  <span className={styles.refundLine}>
                    <span>{paymentLabel(p.method)}</span>
                    <span>{money(p.amount_cents)}</span>
                  </span>
                  {paymentDetails(p, p.method).length ? <small>{paymentDetails(p, p.method).join(" · ")}</small> : null}
                </li>
              ))}
            </ul>
          ) : null}
          {payments?.refunds.length ? (
            <ul className={styles.refunds} aria-label="Refunds">
              {payments.refunds.map((r) => (
                <li key={r.id} data-stuck={r.stuck || undefined}>
                  <span className={styles.refundLine}>
                    <span>
                      Refund {money(r.amount_cents)} · {REFUND_KIND[r.kind]}
                      {r.part ? ` · ${r.part}` : ""}
                    </span>
                    <Badge tone={REFUND_STATUS[r.status].tone}>{REFUND_STATUS[r.status].label}</Badge>
                  </span>
                  <small>
                    {[
                      r.requested_by,
                      r.kind === "staff" || r.kind === "order_change" ? r.reason : null,
                      dayTime.format(new Date(r.created_at)),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                  {r.stuck ? (
                    <small className={styles.refundProblem}>
                      {r.status === "failed"
                        ? `Stripe refused it: ${r.failure_message ?? "no reason given"}. Refund the customer another way.`
                        : `Not sent yet after ${r.attempts ?? 0} tries (${r.last_error ?? "no answer"}). It keeps retrying.`}
                    </small>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {payments?.disputes.length ? (
            <ul className={styles.refunds} aria-label="Chargebacks">
              {payments.disputes.map((d) => (
                <li key={d.id} data-stuck={!CLOSED_DISPUTES.has(d.status) || undefined}>
                  <span className={styles.refundLine}>
                    <span>Chargeback {money(d.amount_cents)}</span>
                    <Badge tone={CLOSED_DISPUTES.has(d.status) ? "neutral" : "bad"}>
                      {d.status.replace(/_/g, " ")}
                    </Badge>
                  </span>
                  <small>
                    {[d.reason?.replace(/_/g, " "), dayTime.format(new Date(d.opened_at))].filter(Boolean).join(" · ")}
                    {CLOSED_DISPUTES.has(d.status) ? "" : " · Answer it in the Stripe Dashboard."}
                  </small>
                </li>
              ))}
            </ul>
          ) : null}
        </Panel>
      </aside>

      <Dialog
        size="sm"
        open={open === "cancel"}
        onClose={() => setOpen(null)}
        title={mixed ? `Cancel the ${words.name} part of ${order.label}?` : `Cancel order ${order.label}?`}
        description={
          mixed
            ? "The rest of the order carries on. The customer gets an email, and this part's card payment back."
            : "The customer gets an email, and any card payment back."
        }
        dismissOnBackdrop={!reason}
        footer={
          <>
            <Button onClick={() => setOpen(null)}>{mixed ? "Keep it" : "Keep order"}</Button>
            <Button
              variant="danger"
              pending={pending}
              disabled={!reason.trim()}
              onClick={() =>
                run(
                  () => moveGroup(order.id, "cancelled", order.version, reason),
                  () => setReason(""),
                )
              }
            >
              {mixed ? "Cancel this part" : "Cancel order"}
            </Button>
          </>
        }
      >
        <Field label="Reason" required hint="Shown to the customer">
          <Textarea value={reason} maxLength={300} rows={3} onChange={(event) => setReason(event.target.value)} />
        </Field>
      </Dialog>

      <Dialog
        size="sm"
        open={open === "refund"}
        onClose={() => setOpen(null)}
        title={`Refund ${money(refundCents)}?`}
        description={
          canRefund
            ? "It goes back to the customer's card. This cannot be undone."
            : `The ${words.name} part goes back to the customer's card. This cannot be undone.`
        }
        dismissOnBackdrop={!refundReason && !refundCode}
        footer={
          <>
            <Button onClick={() => setOpen(null)}>Keep payment</Button>
            <Button
              variant="danger"
              pending={pending}
              disabled={refundReason.trim().length < 3 || !/^\d{6}$/.test(refundCode)}
              onClick={() =>
                run(
                  () => refundOrder(order.order_id, refundReason, refundCode, canRefund ? undefined : order.id),
                  () => {
                    setRefundReason("");
                    setRefundCode("");
                  },
                )
              }
            >
              Refund
            </Button>
          </>
        }
      >
        <div className={styles.dialogFields}>
          <Field label="Reason" required>
            <Textarea
              value={refundReason}
              maxLength={300}
              rows={3}
              onChange={(event) => setRefundReason(event.target.value)}
            />
          </Field>
          <Field label="Authenticator code" required>
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={refundCode}
              onChange={(event) => setRefundCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            />
          </Field>
        </div>
      </Dialog>

      <Dialog
        size="sm"
        open={open === "remove" && removing !== null}
        onClose={() => setOpen(null)}
        title={removing ? `Take out ${removing.kitchen_name || removing.name}?` : "Take out"}
        description={
          payments?.pay_online && card?.status === "succeeded"
            ? "The customer gets an email, and the money back on their card."
            : "The customer gets an email and pays less at pickup."
        }
        footer={
          <>
            <Button onClick={() => setOpen(null)}>Keep it</Button>
            <Button
              variant="danger"
              pending={pending}
              disabled={removeReason.trim().length < 3}
              onClick={() =>
                removing?.id && run(() => removeItem(order.id, removing.id!, removeCount, removeReason, order.version))
              }
            >
              Take out
            </Button>
          </>
        }
      >
        {removing ? (
          <div className={styles.dialogFields}>
            {removing.unit_of_measure === "each" && left(removing) > 1 ? (
              <Field label="How many" hint={`${left(removing)} in the order`}>
                <Input
                  inputMode="numeric"
                  value={String(removeCount)}
                  onChange={(event) => {
                    const n = Number(event.target.value.replace(/\D/g, ""));
                    setRemoveCount(Math.max(1, Math.min(left(removing), n || 1)));
                  }}
                />
              </Field>
            ) : null}
            <Field label="Reason" required hint="Shown to the customer">
              <Input value={removeReason} maxLength={300} onChange={(event) => setRemoveReason(event.target.value)} />
            </Field>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        size="sm"
        open={open === "payment"}
        onClose={() => setOpen(null)}
        title={`Take payment · ${money(order.amount_due_cents ?? 0)}`}
        footer={
          <>
            <Button onClick={() => setOpen(null)}>Close</Button>
            <Button
              variant="action"
              pending={pending}
              onClick={() =>
                run(() =>
                  recordPayment(
                    order.order_id,
                    method,
                    order.amount_due_cents ?? 0,
                    method === "cash" ? Math.round(Number(received || "0") * 100) : undefined,
                  ),
                )
              }
            >
              Record payment
            </Button>
          </>
        }
      >
        <div className={styles.dialogFields}>
          <div className={styles.methods} role="radiogroup" aria-label="Payment method">
            {(["cash", "card_present"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={method === m}
                className={styles.method}
                onClick={() => setMethod(m)}
              >
                {m === "cash" ? "Cash" : "Card at the counter"}
              </button>
            ))}
          </div>
          {/* Always there, with its line for the change, so the window never changes size. */}
          <Field
            label="Cash received"
            hint={
              method === "cash" && Number(received) * 100 >= (order.amount_due_cents ?? 0)
                ? `Change: ${money(Math.round(Number(received) * 100) - (order.amount_due_cents ?? 0))}`
                : "\u00a0"
            }
          >
            <Input
              inputMode="decimal"
              prefix="$"
              value={method === "cash" ? received : ""}
              disabled={method !== "cash"}
              onChange={(event) => setReceived(event.target.value.replace(/[^0-9.]/g, ""))}
            />
          </Field>
        </div>
      </Dialog>
    </div>
  );
}

const REFUND_KIND: Record<OrderPayments["refunds"][number]["kind"], string> = {
  late_payment: "paid after the order closed",
  staff: "by staff",
  provider: "from Stripe",
  order_change: "for a change",
};

const REFUND_STATUS: Record<
  OrderPayments["refunds"][number]["status"],
  { label: string; tone: "neutral" | "good" | "warn" | "bad" | "info" }
> = {
  requested: { label: "Queued", tone: "info" },
  sent: { label: "Sent", tone: "info" },
  succeeded: { label: "Refunded", tone: "good" },
  failed: { label: "Failed", tone: "bad" },
  canceled: { label: "Cancelled", tone: "neutral" },
};

const CLOSED_DISPUTES = new Set(["won", "lost", "warning_closed", "prevented"]);

const BRANDS: Record<string, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  discover: "Discover",
  diners: "Diners Club",
  jcb: "JCB",
  unionpay: "UnionPay",
};
const WALLETS: Record<string, string> = { apple_pay: "Apple Pay", google_pay: "Google Pay", link: "Link" };

/** "Paid online · Apple Pay · Visa •••• 4242", or where an online payment stands. */
function onlineText(status: string, card: OrderPayments["payments"][number]): string {
  const how = [
    card.wallet ? (WALLETS[card.wallet] ?? card.wallet) : null,
    card.card_brand
      ? `${BRANDS[card.card_brand] ?? card.card_brand}${card.card_last4 ? ` •••• ${card.card_last4}` : ""}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const amount = money(card.amount_cents);
  if (card.status === "succeeded") {
    const head =
      status === "refunded" ? "Refunded" : status === "partially_refunded" ? "Partly refunded" : "Paid online";
    return [`${head} · ${amount}`, how].filter(Boolean).join(" · ");
  }
  if (card.status === "pending") {
    return card.provider_state === "processing" ? `Payment processing · ${amount}` : `Waiting for payment · ${amount}`;
  }
  return "Online payment not completed";
}
