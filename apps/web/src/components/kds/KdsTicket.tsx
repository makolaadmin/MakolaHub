"use client";

import { useState } from "react";
import { StickyNote } from "lucide-react";
import { otherPartLine, pickOrder, pickedCount, type DisplayWords } from "@/lib/kds/packing";
import type { KdsItem, KdsTicket as Ticket } from "@/lib/kds/types";
import styles from "./kds.module.css";

/**
 * One ticket, kept simple (ADR-059): ticket label and a time badge, the order
 * and customer, the items in one box, and small buttons. The list view shows
 * the same ticket as one row. On a Store screen (a packing display, ADR-095) each
 * line has a tick, the lines follow the shop's categories, "Start packing" and
 * "Packed" move the order, and a mixed order says how far the Kitchen part is.
 */

/** "start" is Start packing: accepted and started in one step (ADR-095). */
export type Move = "start" | "accepted" | "preparing" | "ready" | "completed";

export interface TicketProps {
  readonly ticket: Ticket;
  readonly now: number;
  readonly timeZone: string;
  readonly words: DisplayWords;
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
  readonly onPick: (ticket: Ticket, item: KdsItem, picked: boolean) => void;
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

const lineText = (item: KdsItem) => `${quantity(item.quantity)}× ${item.name}${item.variant ? ` ${item.variant}` : ""}`;

/** Items staff took out of the order (ADR-090), so nobody makes or packs them; "" when none. */
function takenOut(t: Ticket): string {
  return (t.removed ?? [])
    .map((r) => `${quantity(r.quantity)}× ${r.name}${r.variant ? ` ${r.variant}` : ""}`)
    .join(", ");
}

/**
 * Shared state for a ticket card or row. On a packing display, Packed with lines not
 * ticked asks first ("2 lines not ticked"), on the ticket itself.
 */
function useTicketState(props: TicketProps) {
  const { ticket: t, now, words } = props;
  const [confirming, setConfirming] = useState(false);
  const elapsed = (now - Date.parse(t.released_at ?? t.placed_at)) / 1000;
  const active = t.status === "pending" || t.status === "accepted" || t.status === "preparing";
  const late = active && elapsed >= props.lateMinutes * 60;
  const warn = active && !late && elapsed >= props.warningMinutes * 60;
  const undoLeft = t.ready_at ? UNDO_SECONDS - (now - Date.parse(t.ready_at)) / 1000 : 0;
  const disabled = props.offline || props.busy;
  const why = props.offline ? "Actions are disabled until the connection returns." : undefined;
  const unticked = t.items.length - pickedCount(t.items);

  const request = (to: Move) => {
    if (disabled) return;
    if (words.packing && to === "ready" && unticked > 0 && !confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    props.onMove(t, to);
  };

  const button = (to: Move, label: string, tone: "main" | "go" | "plain") => (
    <button
      key={`${to}-${label}`}
      type="button"
      className={styles.action}
      data-tone={tone}
      aria-disabled={disabled || undefined}
      title={why}
      onClick={() => request(to)}
    >
      {label}
    </button>
  );

  const undo =
    t.status === "ready" && undoLeft > 0 ? button("preparing", `Undo · ${countdown(undoLeft)}`, "plain") : null;
  const complete = t.status === "ready" && props.canComplete ? button("completed", words.complete, "main") : null;
  const buttons =
    !props.canAct || t.status === "cancelled" || t.status === "held"
      ? []
      : confirming && t.status === "preparing"
        ? [button("ready", "Packed anyway", "go")]
        : words.packing
          ? [
              t.status === "pending" || t.status === "accepted" ? button("start", "Start packing", "main") : null,
              t.status === "preparing" ? button("ready", "Packed", "go") : null,
              complete,
              undo,
            ].filter(Boolean)
          : [
              t.status === "pending" ? button("accepted", "Accept", "main") : null,
              t.status === "accepted" ? button("preparing", "Start", "main") : null,
              (t.status === "accepted" && !t.requires_preparation) || t.status === "preparing"
                ? button("ready", "Ready", "go")
                : null,
              complete,
              undo,
            ].filter(Boolean);

  const confirm =
    confirming && t.status === "preparing" ? (
      <div className={styles.confirm} role="alert">
        <span>
          {unticked} line{unticked === 1 ? "" : "s"} not ticked.
        </span>
        <button type="button" className={styles.action} data-tone="plain" onClick={() => setConfirming(false)}>
          Back
        </button>
      </div>
    ) : null;

  return {
    elapsed,
    tone: t.status === "cancelled" ? "cancelled" : late ? "late" : warn ? "warn" : undefined,
    buttons,
    confirm,
    // Ticks while the part is being packed, on a screen that acts (the database checks again).
    tickable: words.packing && props.canAct && !disabled && (t.status === "accepted" || t.status === "preparing"),
  };
}

function PickList(props: TicketProps & { readonly tickable: boolean }) {
  const { ticket: t } = props;
  const aisles = pickOrder(t.items);
  const named = aisles.some((a) => a.category !== "Other");
  return (
    <>
      <p className={styles.pickCount}>
        {pickedCount(t.items)} of {t.items.length} picked
      </p>
      {aisles.map((aisle) => (
        <div key={aisle.category} className={styles.aisle}>
          {named ? <p className={styles.aisleName}>{aisle.category}</p> : null}
          <ul className={styles.items}>
            {aisle.items.map((item) => (
              <li key={item.id} data-picked={item.picked || undefined}>
                <label className={styles.pick}>
                  <input
                    type="checkbox"
                    checked={item.picked}
                    disabled={!props.tickable}
                    onChange={(event) => props.onPick(t, item, event.target.checked)}
                  />
                  <span className={styles.itemLine}>{lineText(item)}</span>
                </label>
                {item.notes ? (
                  <span className={styles.note}>
                    <StickyNote size={14} aria-hidden="true" /> {item.notes}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

export function KdsTicket(props: TicketProps) {
  const { ticket: t, timeZone, words } = props;
  const { elapsed, tone, buttons, confirm, tickable } = useTicketState(props);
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
        <span className={styles.ago} data-state={tone} aria-label={words.elapsed}>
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
        <p className={styles.cancelBand}>
          Cancelled{t.cancel_reason ? ` · ${t.cancel_reason}` : ""}. {words.doNot}
        </p>
      ) : null}

      <div className={styles.itemsBox} data-struck={cancelled || undefined}>
        {t.order_note ? (
          <p className={styles.note}>
            <StickyNote size={14} aria-hidden="true" /> {t.order_note}
          </p>
        ) : null}
        {words.packing ? (
          <PickList {...props} tickable={tickable} />
        ) : (
          <ul className={styles.items}>
            {t.items.map((item) => (
              <li key={item.id}>
                <span className={styles.itemLine}>{lineText(item)}</span>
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
        )}
        {removed ? <p className={styles.removed}>Taken out: {removed}</p> : null}
        {t.other_station_items > 0 ? (
          <p className={styles.meta}>
            +{t.other_station_items} item{t.other_station_items === 1 ? "" : "s"} at other stations
          </p>
        ) : null}
      </div>

      {t.other_groups.length > 0 ? (
        words.packing ? (
          t.other_groups.map((g) => (
            <p key={g.division_code} className={styles.other}>
              {otherPartLine(g, (iso) => clock(iso, timeZone))}
            </p>
          ))
        ) : (
          <p className={styles.other}>
            Also in this order: {t.other_groups.map((g) => `${g.division} (${g.items})`).join(", ")}, handled separately
          </p>
        )
      ) : null}
      {props.message ? (
        <p className={styles.ticketMessage} role="alert">
          {props.message}
        </p>
      ) : null}
      {confirm}
      {buttons.length > 0 ? <div className={styles.actions}>{buttons}</div> : null}
    </article>
  );
}

/** The same ticket as one row of the list view. */
export function KdsListRow(props: TicketProps) {
  const { ticket: t, words } = props;
  const { elapsed, tone, buttons, confirm } = useTicketState(props);
  const summary = t.items.map(lineText).join(", ");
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
        {words.packing ? (
          <span className={styles.meta}>
            {" "}
            · {pickedCount(t.items)} of {t.items.length} picked
          </span>
        ) : null}
        {t.order_note ? <span className={styles.note}> {t.order_note}</span> : null}
        {removed ? <span className={styles.removed}> Taken out: {removed}</span> : null}
      </td>
      <td>
        <span className={styles.status} data-status={t.status}>
          {words.status[t.status]}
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
        {confirm}
        {buttons.length > 0 ? <div className={styles.actions}>{buttons}</div> : null}
      </td>
    </tr>
  );
}
