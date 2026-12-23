"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Calendar, Check, Clock } from "lucide-react";
import { Input, SegmentedControl } from "@makola/ui";
import { readablePhone, toE164, type CustomerChoice, type OrderType } from "@/lib/pos/cart";
import { findCustomers, type PosFailure } from "@/lib/pos/actions";
import type { PosAddon, PosCustomer } from "@/lib/pos/types";
import { PosPickup } from "./PosPickup";
import styles from "./register.module.css";

/** Who the order is for, when they collect it and how it came in: typed before or while adding items. */
export interface OrderDetails {
  readonly orderType: OrderType;
  readonly name: string;
  readonly phone: string;
  readonly email: string;
  /** The saved customer the name and phone belong to. */
  readonly saved: PosCustomer | null;
  /** An ISO pickup time, or null for as soon as possible. */
  readonly slot: string | null;
  /** ASAP was chosen in the pickup window. An order with no choice also goes out as soon as possible. */
  readonly asap: boolean;
}

export const NO_DETAILS: OrderDetails = {
  orderType: "pos",
  name: "",
  phone: "",
  email: "",
  saved: null,
  slot: null,
  asap: false,
};

/** The customer the order is placed for; null for a walk-in who gave nothing. */
export function customerOf(details: OrderDetails): CustomerChoice | null {
  const name = details.name.trim();
  // The record they belong to, with the name given today when it differs.
  if (details.saved) {
    return { id: details.saved.id, name: name && name !== details.saved.name ? name : undefined };
  }
  const email = details.email.trim();
  if (!name && !details.phone.trim() && !email) return null;
  return { name: name || undefined, phone: toE164(details.phone) ?? undefined, email: email || undefined };
}

export type DetailField = "name" | "phone" | "pickup";

interface Props {
  readonly details: OrderDetails;
  readonly onChange: (next: Partial<OrderDetails>) => void;
  readonly locationId: string;
  readonly canFind: boolean;
  readonly timezone: string;
  /** Times every part of this order can be collected at; null when nothing is collected later. */
  readonly slots: readonly string[] | null;
  /** The outlets take orders right now, so "as soon as possible" can be promised. */
  readonly openNow: boolean;
  /** Fields that stop the order, marked red once checkout is open. */
  readonly wrong: readonly DetailField[];
  readonly addon: PosAddon | null;
  /** The till's own buttons, at the end of the first line. */
  readonly tools: ReactNode;
  /** Online or offline, at the end of the second line. */
  readonly status: ReactNode;
  /** Enter in the last field goes on to the item search. */
  readonly onDone: () => void;
  readonly onFailure: (failure: PosFailure) => void;
}

/**
 * The top of the till (owner request, 2026-12-22, after the owner's OrderDesk), two lines: customer
 * name and phone, equally wide, then pickup date, pickup time and order type under them. The
 * till's buttons and its connection stand at the right. A saved customer is found from the phone
 * number or the name, so a returning customer is never entered twice.
 */
export function PosOrderDetails({
  details,
  onChange,
  locationId,
  canFind,
  timezone,
  slots,
  openNow,
  wrong,
  addon,
  tools,
  status,
  onDone,
  onFailure,
}: Props) {
  const listId = useId();
  const phoneRef = useRef<HTMLInputElement>(null);
  // The field last typed in, which the search is for; the list shows only while the cashier is in it.
  const [asking, setAsking] = useState<"name" | "phone" | null>(null);
  const [listed, setListed] = useState(false);
  const [found, setFound] = useState<{ query: string; list: readonly PosCustomer[] } | null>(null);
  const [active, setActive] = useState(-1);
  const [picking, setPicking] = useState(false);

  // ── A saved customer, from the field being typed in ───────────────────────
  const digits = details.phone.replace(/\D/g, "");
  const query =
    !canFind || addon || details.saved || !asking
      ? ""
      : asking === "phone"
        ? digits.length >= 7
          ? digits
          : ""
        : details.name.trim().length >= 3
          ? details.name.trim()
          : "";
  const latest = useRef({ details, onChange, onFailure });
  useEffect(() => {
    latest.current = { details, onChange, onFailure };
  });
  useEffect(() => {
    if (!query || !locationId) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void findCustomers(locationId, query)
        .then((result) => {
          if (cancelled) return;
          if (!result.ok) {
            if (result.locked || result.till) latest.current.onFailure(result);
            return;
          }
          // A whole number that belongs to one customer: it is them, under the name typed today, if any.
          const typed = toE164(latest.current.details.phone);
          const same = result.customers.filter((c) => typed !== null && c.phone === typed);
          if (same.length === 1 && !same[0]!.blocked) {
            const { details: now, onChange: change } = latest.current;
            change({ saved: same[0], name: now.name.trim() ? now.name : (same[0]!.name ?? "") });
            return;
          }
          setActive(-1);
          setFound({ query, list: result.customers });
        })
        // No connection: the details can still be typed.
        .catch(() => undefined);
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, locationId]);
  const matches = query && found?.query === query ? found.list : [];
  const open = listed && matches.length > 0;

  function pick(customer: PosCustomer) {
    if (customer.blocked) return;
    onChange({
      saved: customer,
      name: customer.name ?? "",
      phone: customer.phone ? readablePhone(customer.phone) : "",
      email: "",
    });
    setListed(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>, next: () => void) {
    if (open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => (current + step + matches.length) % matches.length);
    } else if (open && event.key === "Escape") {
      event.preventDefault();
      setListed(false);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (open && matches[active]) pick(matches[active]);
      else next();
    }
  }

  const combobox = (field: "name" | "phone") => ({
    role: "combobox",
    "aria-expanded": open && asking === field,
    "aria-controls": listId,
    "aria-autocomplete": "list" as const,
    "aria-activedescendant": open && asking === field && active >= 0 ? `${listId}-${active}` : undefined,
    onBlur: () => setListed(false),
  });

  // ── Pickup ────────────────────────────────────────────────────────────────
  const canPick = slots !== null && (slots.length > 0 || openNow);
  const format = (options: Intl.DateTimeFormatOptions) =>
    details.slot
      ? new Intl.DateTimeFormat("en-US", { timeZone: timezone, ...options }).format(new Date(details.slot))
      : null;
  const now = slots === null || openNow;
  const dateText = format({ weekday: "short", month: "short", day: "numeric" }) ?? (now ? "Today" : null);
  const timeText =
    format({ hour: "numeric", minute: "2-digit" }) ??
    (slots === null ? "Now" : openNow && details.asap ? "ASAP" : null);
  return (
    <section className={styles.orderDetails} aria-label="Order details">
      <div className={styles.detailsRow}>
        <div className={styles.line}>
          <div className={styles.nameField}>
            <Input
              {...combobox("name")}
              aria-label="Customer name"
              aria-invalid={wrong.includes("name") || undefined}
              placeholder="Customer name"
              autoComplete="off"
              maxLength={120}
              value={addon ? (addon.customer ?? "") : details.name}
              disabled={addon !== null}
              onChange={(e) => {
                setAsking("name");
                setListed(true);
                // A number that is theirs keeps the record; a customer picked by name alone does not.
                const theirs = details.saved?.phone && details.saved.phone === toE164(details.phone);
                onChange({ name: e.target.value, saved: theirs ? details.saved : null });
              }}
              onKeyDown={(e) => onKeyDown(e, () => phoneRef.current?.focus())}
            />
            {details.saved ? (
              <span className={styles.savedMark} role="img" aria-label="Saved customer" title="Saved customer">
                <Check aria-hidden="true" />
              </span>
            ) : null}
          </div>
          <Input
            {...combobox("phone")}
            ref={phoneRef}
            className={styles.phoneField}
            aria-label="Phone"
            aria-invalid={wrong.includes("phone") || undefined}
            placeholder="Phone"
            inputMode="tel"
            autoComplete="off"
            maxLength={20}
            value={details.phone}
            disabled={addon !== null}
            onChange={(e) => {
              setAsking("phone");
              setListed(true);
              onChange({ phone: e.target.value, saved: null });
            }}
            onBlur={() => {
              setListed(false);
              if (details.phone) onChange({ phone: readablePhone(details.phone) });
            }}
            onKeyDown={(e) => onKeyDown(e, onDone)}
          />
          {tools}
        </div>
        <div className={styles.line}>
          <button
            type="button"
            className={styles.pickupButton}
            aria-label={`Pickup date: ${dateText ?? "not chosen"}`}
            data-empty={dateText ? undefined : ""}
            data-wrong={wrong.includes("pickup") ? "" : undefined}
            disabled={!canPick}
            onClick={() => setPicking(true)}
          >
            <Calendar aria-hidden="true" />
            {dateText ?? "Pickup date"}
          </button>
          <button
            type="button"
            className={styles.pickupButton}
            aria-label={`Pickup time: ${timeText ?? "not chosen"}`}
            data-empty={timeText ? undefined : ""}
            data-wrong={wrong.includes("pickup") ? "" : undefined}
            disabled={!canPick}
            onClick={() => setPicking(true)}
          >
            <Clock aria-hidden="true" />
            {timeText ?? "Time"}
          </button>
          {addon ? null : (
            <SegmentedControl<OrderType>
              label="Order type"
              className={styles.typeField}
              value={details.orderType}
              onChange={(orderType) => onChange({ orderType })}
              options={[
                { value: "pos", label: "Walk-in" },
                { value: "phone", label: "Phone" },
              ]}
            />
          )}
          {status}
        </div>
      </div>

      <ul id={listId} role="listbox" aria-label="Saved customers" className={styles.found} hidden={!open}>
        {matches.map((c, index) => (
          <li
            key={c.id}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === active}
            aria-disabled={c.blocked || undefined}
            // Before the field loses focus, which closes the list.
            onPointerDown={(event) => {
              event.preventDefault();
              pick(c);
            }}
          >
            <span>{c.name ?? "No name"}</span>
            <span>{c.blocked ? "Cannot place orders" : c.phone ? readablePhone(c.phone) : (c.email ?? "")}</span>
          </li>
        ))}
      </ul>

      {picking && slots ? (
        <PosPickup
          slots={slots}
          timezone={timezone}
          slot={details.slot}
          openNow={openNow}
          onUse={(slot) => {
            onChange({ slot, asap: slot === null });
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </section>
  );
}
