"use client";

import { StickyNote } from "lucide-react";
import type { KdsTicket as Ticket } from "@/lib/kds/types";
import styles from "./kds.module.css";

/**
 * One ticket, kept simple (ADR-059): ticket label and a time badge, the order
 * and customer, the items in one box, and small buttons. The list view shows
 * the same ticket as one row.
 */

export type Move = "accepted" | "preparing" | "ready" | "completed";

export interface TicketProps {
  readonly ticket: Ticket;
  readonly now: number;
  readonly timeZone: string;
  /** Kitchen settings: amber after this many minutes in the kitchen, red after the other. */
  readonly warningMinutes: number;
  readonly lateMinutes: number;
  /** False on a display-only screen: no buttons at all. */
  readonly canAct: boolean;
  readonly canComplete: boolean;
  readonly offline: boolean;
  readonly busy: boolean;
  readonly fresh: boolean;
  readonly message: string | null;
  readonly onMove: (ticket: Ticket, to: Move) => void;
}

const CHANNEL: Record<Ticket["channel"], string> = {
  online: "Online",
  pos: "POS",
  phone: "Phone",
  integration: "Partner",
};
const METHOD: Record<string, string> = {
  pay_at_pickup: "pay at pickup",
  cash: "cash",
  card_present: "card",
  card_online: "online",
  other: "other",
};
const STATUS: Record<Ticket["status"], string> = {
  held: "Scheduled",
  pending: "New",
  accepted: "Accepted",
  preparing: "Preparing",
  ready: "Ready",
  completed: "Served",
  cancelled: "Cancelled",
};
const UNDO_SECONDS = 300;

function clock(iso: string | null, timeZone: string): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

function ago(seconds: number): string {
  const m = Math.floor(Math.max(0, seconds) / 60);
  return m < 1 ? "Just now" : `${m} min ago`;
}

function countdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function collection(t: Ticket, timeZone: string): string {
  if (t.method === "counter_handover") return "Counter";
  if (t.method === "delivery")
    return t.scheduled_for ? `Delivery · due ${clock(t.scheduled_for, timeZone)}` : "Delivery";
  return t.scheduled_for ? `Pickup · ${clock(t.scheduled_for, timeZone)}` : "Pickup · ASAP";
}

function payment(t: Ticket): { text: string; paid: boolean } {
  const { status, methods, due_method } = t.payment;
  if (status === "paid")
    return { text: `Paid${methods[0] ? ` · ${METHOD[methods[0]] ?? methods[0]}` : ""}`, paid: true };
  if (status === "refunded" || status === "voided")
    return { text: status === "refunded" ? "Refunded" : "Voided", paid: false };
  return { text: `Unpaid${due_method ? ` · ${METHOD[due_method] ?? due_method}` : ""}`, paid: false };
}

function quantity(q: number): string {
  return Number.isInteger(Number(q)) ? String(Number(q)) : Number(q).toFixed(2).replace(/0+$/, "");
}

/** Items staff took out of the order (ADR-090), so nobody makes or packs them; "" when none. */
function takenOut(t: Ticket): string {
  return (t.removed ?? [])
    .map((r) => `${quantity(r.quantity)}× ${r.name}${r.variant ? ` ${r.variant}` : ""}`)
    .join(", ");
}

/** Shared state for a ticket card or row. */
function ticketState(props: TicketProps) {
  const { ticket: t, now } = props;
  const elapsed = (now - Date.parse(t.released_at ?? t.placed_at)) / 1000;
  const active = t.status === "pending" || t.status === "accepted" || t.status === "preparing";
  const late = active && elapsed >= props.lateMinutes * 60;
  const warn = active && !late && elapsed >= props.warningMinutes * 60;
  const undoLeft = t.ready_at ? UNDO_SECONDS - (now - Date.parse(t.ready_at)) / 1000 : 0;
  const disabled = props.offline || props.busy;
  const why = props.offline ? "Actions are disabled until the connection returns." : undefined;

  const button = (to: Move, label: string, tone: "main" | "go" | "plain") => (
    <button
      key={`${to}-${label}`}
      type="button"
      className={styles.action}
      data-tone={tone}
      aria-disabled={disabled || undefined}
      title={why}
      onClick={() => {
        if (!disabled) props.onMove(t, to);
      }}
    >
      {label}
    </button>
  );

  const buttons =
    !props.canAct || t.status === "cancelled" || t.status === "held"
      ? []
      : [
          t.status === "pending" ? button("accepted", "Accept", "main") : null,
          t.status === "accepted" ? button("preparing", "Start", "main") : null,
          (t.status === "accepted" && !t.requires_preparation) || t.status === "preparing"
            ? button("ready", "Ready", "go")
            : null,
          t.status === "ready" && props.canComplete ? button("completed", "Serve", "main") : null,
          t.status === "ready" && undoLeft > 0 ? button("preparing", `Undo · ${countdown(undoLeft)}`, "plain") : null,
        ].filter(Boolean);

  return {
    elapsed,
    tone: t.status === "cancelled" ? "cancelled" : late ? "late" : warn ? "warn" : undefined,
    buttons,
  };
}

export function KdsTicket(props: TicketProps) {
  const { ticket: t, timeZone } = props;
  const { elapsed, tone, buttons } = ticketState(props);
  const cancelled = t.status === "cancelled";
  const pay = payment(t);
  const removed = takenOut(t);

  return (
    <article
      className={styles.ticket}
      data-state={tone}
      data-fresh={props.fresh || undefined}
      aria-label={`Order ${t.number}${t.addon_to ? `, add-on to ${t.addon_to}` : ""}${t.customer ? `, ${t.customer}` : ""}`}
    >
      <header className={styles.ticketHead}>
        <span className={styles.label}>{t.label}</span>
        <span className={styles.ago} data-state={tone} aria-label="Time since the order was sent to the kitchen">
          {cancelled ? "Cancelled" : ago(elapsed)}
        </span>
      </header>
      <p className={styles.orderLine}>
        Order {t.number}
        {t.customer ? <span className={styles.customer}> · {t.customer}</span> : null}
      </p>
      {t.addon_to ? <p className={styles.addonBand}>Add-on to {t.addon_to}</p> : null}
      <p className={styles.meta}>
        {t.external_source ?? CHANNEL[t.channel]} · {collection(t, timeZone)} ·{" "}
        <span className={styles.pay} data-paid={pay.paid || undefined}>
          {pay.text}
        </span>
      </p>
      {cancelled ? (
        <p className={styles.cancelBand}>Cancelled{t.cancel_reason ? ` · ${t.cancel_reason}` : ""}. Do not make.</p>
      ) : null}

      <div className={styles.itemsBox} data-struck={cancelled || undefined}>
        {t.order_note ? (
          <p className={styles.note}>
            <StickyNote size={14} aria-hidden="true" /> {t.order_note}
          </p>
        ) : null}
        <ul className={styles.items}>
          {t.items.map((item) => (
            <li key={item.id}>
              <span className={styles.itemLine}>
                {quantity(item.quantity)}× {item.name}
                {item.variant ? ` ${item.variant}` : ""}
              </span>
              {item.modifiers.map((m, i) => (
                <span key={i} className={styles.modifier}>
                  {m}
                </span>
              ))}
              {item.notes ? (
                <span className={styles.note}>
                  <StickyNote size={14} aria-hidden="true" /> {item.notes}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
        {removed ? <p className={styles.removed}>Taken out: {removed}</p> : null}
        {t.other_station_items > 0 ? (
          <p className={styles.meta}>
            +{t.other_station_items} item{t.other_station_items === 1 ? "" : "s"} at other stations
          </p>
        ) : null}
      </div>

      {t.other_groups.length > 0 ? (
        <p className={styles.other}>
          Also in this order: {t.other_groups.map((g) => `${g.division} (${g.items})`).join(", ")}, handled separately
        </p>
      ) : null}
      {props.message ? (
        <p className={styles.ticketMessage} role="alert">
          {props.message}
        </p>
      ) : null}
      {buttons.length > 0 ? <div className={styles.actions}>{buttons}</div> : null}
    </article>
  );
}

/** The same ticket as one row of the list view. */
export function KdsListRow(props: TicketProps) {
  const { ticket: t } = props;
  const { elapsed, tone, buttons } = ticketState(props);
  const summary = t.items
    .map((i) => `${quantity(i.quantity)}× ${i.name}${i.variant ? ` ${i.variant}` : ""}`)
    .join(", ");
  const removed = takenOut(t);

  return (
    <tr
      className={styles.row}
      data-state={tone}
      data-fresh={props.fresh || undefined}
      aria-label={`Order ${t.number}${t.customer ? `, ${t.customer}` : ""}`}
    >
      <td>
        <strong className={styles.label}>{t.label}</strong>
        <span className={styles.meta}>
          Order {t.number}
          {t.customer ? ` · ${t.customer}` : ""}
          {t.addon_to ? ` · Add-on to ${t.addon_to}` : ""}
        </span>
      </td>
      <td className={styles.rowItems} data-struck={t.status === "cancelled" || undefined}>
        {summary}
        {t.order_note ? <span className={styles.note}> {t.order_note}</span> : null}
        {removed ? <span className={styles.removed}> Taken out: {removed}</span> : null}
      </td>
      <td>
        <span className={styles.status} data-status={t.status}>
          {STATUS[t.status]}
        </span>
      </td>
      <td>
        <span className={styles.ago} data-state={tone}>
          {t.status === "held" ? clock(t.release_at, props.timeZone) : ago(elapsed)}
        </span>
      </td>
      <td>
        {props.message ? (
          <span className={styles.ticketMessage} role="alert">
            {props.message}
          </span>
        ) : null}
        {buttons.length > 0 ? <div className={styles.actions}>{buttons}</div> : null}
      </td>
    </tr>
  );
}
