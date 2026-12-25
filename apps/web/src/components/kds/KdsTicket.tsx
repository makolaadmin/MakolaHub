"use client";

import { useState } from "react";
import { StickyNote } from "lucide-react";
import { otherPartCount, otherPartLine, pickOrder, pickedCount, type DisplayWords } from "@/lib/kds/packing";
import { amount, dueAt, dueText, lineText, type DueText } from "@/lib/kds/ticket";
import type { KdsItem, KdsTicket as Ticket } from "@/lib/kds/types";
import styles from "./kds.module.css";

/**
 * One ticket, kept simple (ADR-059, ADR-102): the pickup time, the customer and order
 * number and a time badge on one line, the items in one box ("Jollof Rice · 2 Large"),
 * and one wide button, always the next step, with Undo as a small link under it. Where orders move by themselves (ADR-103) the card says Paid. On a Store screen (a packing display, ADR-095) each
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
  /** Say "Paid" on the card: where orders move by themselves, paying at the till counts as collecting (ADR-103). */
  readonly showPaid: boolean;
  readonly offline: boolean;
  readonly busy: boolean;
  readonly fresh: boolean;
  readonly message: string | null;
  readonly onMove: (ticket: Ticket, to: Move) => void;
  readonly onPick: (ticket: Ticket, item: KdsItem, picked: boolean) => void;
}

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

/** Items staff took out of the order (ADR-090), so nobody makes or packs them; "" when none. */
function takenOut(t: Ticket): string {
  return (t.removed ?? []).map((r) => lineText(r)).join("; ");
}

/** Who the order is for; a counter order may have no name. */
function who(t: Ticket): string {
  return t.customer ?? (t.channel === "pos" ? "Counter" : "Order");
}

/** Only what changes the work: a partner's order, or one that is delivered. */
function kind(t: Ticket): string {
  return [t.external_source, t.method === "delivery" ? "Delivery" : null].filter(Boolean).join(" · ");
}

function Due({ due, tone }: { readonly due: DueText; readonly tone: string | undefined }) {
  return (
    <span className={styles.due} data-state={tone}>
      <span className={styles.srOnly}>Due </span>
      {due.day ? <span className={styles.half}>{due.day} </span> : null}
      {due.time}
      <span className={styles.half}> {due.half}</span>
    </span>
  );
}

/**
 * Shared state for a ticket card or row. On a packing display, Packed with lines not
 * ticked asks first ("2 lines not ticked"), on the ticket itself.
 */
function useTicketState(props: TicketProps) {
  const { ticket: t, now, words } = props;
  const [asked, setConfirming] = useState(false);
  const elapsed = (now - Date.parse(t.released_at ?? t.placed_at)) / 1000;
  const active = t.status === "pending" || t.status === "accepted" || t.status === "preparing";
  const late = active && elapsed >= props.lateMinutes * 60;
  const warn = active && !late && elapsed >= props.warningMinutes * 60;
  const undoLeft = t.ready_at ? UNDO_SECONDS - (now - Date.parse(t.ready_at)) / 1000 : 0;
  const disabled = props.offline || props.busy;
  const why = props.offline ? "Actions are disabled until the connection returns." : undefined;
  const unticked = t.items.length - pickedCount(t.items);
  // Asking only while a line is unticked: a tick that lands after "Packed" closes the question.
  const confirming = asked && unticked > 0;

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

  // One button per card: always the next step (owner decision, 2026-12-23). An order with
  // nothing to cook skips Start. Undo is a small link under it while its 5 minutes last.
  const next: [Move, string, "main" | "go"] | null =
    !props.canAct || t.status === "cancelled" || t.status === "held"
      ? null
      : confirming && t.status === "preparing"
        ? ["ready", "Packed anyway", "go"]
        : t.status === "ready"
          ? props.canComplete
            ? ["completed", words.complete, "main"]
            : null
          : words.packing
            ? t.status === "preparing"
              ? ["ready", "Packed", "go"]
              : ["start", "Start packing", "main"]
            : t.status === "pending"
              ? ["accepted", "Accept", "main"]
              : t.status === "accepted" && t.requires_preparation
                ? ["preparing", "Start", "main"]
                : ["ready", "Ready", "go"];
  const action = next ? button(...next) : null;
  const undo =
    props.canAct && t.status === "ready" && undoLeft > 0 ? (
      <button
        type="button"
        className={styles.undoLink}
        aria-disabled={disabled || undefined}
        title={why}
        onClick={() => request("preparing")}
      >
        Undo · {countdown(undoLeft)}
      </button>
    ) : null;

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
    due: dueText(dueAt(t), now, props.timeZone),
    tone: t.status === "cancelled" ? "cancelled" : late ? "late" : warn ? "warn" : undefined,
    action,
    undo,
    confirm,
    // Ticks while the part is being packed, on a screen that acts (the database checks again).
    tickable: words.packing && props.canAct && !disabled && (t.status === "accepted" || t.status === "preparing"),
  };
}

function ItemLine({ item }: { readonly item: KdsItem }) {
  return (
    <span className={styles.itemLine}>
      <span>{item.name}</span> <span className={styles.amount}>{amount(item.quantity, item.variant)}</span>
    </span>
  );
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
                  <ItemLine item={item} />
                </label>
                {item.notes ? (
                  <span className={styles.note}>
                    <StickyNote size={15} aria-hidden="true" /> {item.notes}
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
  const { elapsed, due, tone, action, undo, confirm, tickable } = useTicketState(props);
  const cancelled = t.status === "cancelled";
  const removed = takenOut(t);
  const paid = props.showPaid && t.payment.status === "paid";
  const meta = kind(t);

  return (
    <article
      className={styles.ticket}
      data-state={tone}
      data-fresh={props.fresh || undefined}
      aria-label={`Order ${t.number}${t.addon_to ? `, add-on to ${t.addon_to}` : ""}${t.customer ? `, ${t.customer}` : ""}`}
    >
      <header className={styles.ticketHead}>
        <Due due={due} tone={tone ?? (t.status === "ready" ? "ready" : undefined)} />
        <span className={styles.who}>
          <span className={styles.customer}>{who(t)}</span>
          <span className={styles.number}>{t.number}</span>
        </span>
        <span className={styles.ago} data-state={tone} title={words.elapsed}>
          {cancelled ? "Cancelled" : t.status === "held" ? "Scheduled" : ago(elapsed)}
        </span>
      </header>
      {meta || paid ? (
        <p className={styles.meta}>
          {paid ? <span className={styles.paid}>Paid</span> : null}
          {meta}
        </p>
      ) : null}
      {t.addon_to ? <p className={styles.addonBand}>Add-on to {t.addon_to}</p> : null}
      {cancelled ? (
        <p className={styles.cancelBand}>
          Cancelled{t.cancel_reason ? ` · ${t.cancel_reason}` : ""}. {words.doNot}
        </p>
      ) : null}

      <div className={styles.itemsBox} data-struck={cancelled || undefined}>
        {t.order_note ? (
          <p className={styles.note}>
            <StickyNote size={15} aria-hidden="true" /> {t.order_note}
          </p>
        ) : null}
        {words.packing ? (
          <PickList {...props} tickable={tickable} />
        ) : (
          <ul className={styles.items}>
            {t.items.map((item) => (
              <li key={item.id}>
                <ItemLine item={item} />
                {item.modifiers.length > 0 ? (
                  <span className={styles.modifier}>{item.modifiers.join(", ")}</span>
                ) : null}
                {item.notes ? (
                  <span className={styles.note}>
                    <StickyNote size={15} aria-hidden="true" /> {item.notes}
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

      {t.other_groups.map((g) => (
        <p key={g.division_code} className={styles.other}>
          {words.packing ? otherPartLine(g, (iso) => clock(iso, timeZone)) : otherPartCount(g)}
        </p>
      ))}
      {props.message ? (
        <p className={styles.ticketMessage} role="alert">
          {props.message}
        </p>
      ) : null}
      {confirm}
      {action || undo ? (
        <div className={styles.actions}>
          {action}
          {undo}
        </div>
      ) : null}
    </article>
  );
}
