"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, Clock, Phone, User } from "lucide-react";
import { Input, SegmentedControl } from "@makola/ui";
import { readablePhone, toE164, type OrderDetails, type OrderType } from "@/lib/pos/cart";
import { findCustomers, type PosFailure } from "@/lib/pos/actions";
import type { PosAddon, PosCustomer } from "@/lib/pos/types";
import { PosPickup } from "./PosPickup";
import styles from "./register.module.css";

const DAY = { weekday: "short", month: "short", day: "numeric" } as const;
const dayLabel = (date: Date, timeZone: string) => new Intl.DateTimeFormat("en-US", { timeZone, ...DAY }).format(date);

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
  /** Fields that stop the order, marked red once the cashier has tried to submit. */
  readonly wrong: readonly DetailField[];
  readonly addon: PosAddon | null;
  /** In Checkout the sale is always a walk-in: no order type to choose. */
  readonly walkIn?: boolean;
  /** Enter in the last field goes on to the item search. */
  readonly onDone: () => void;
  readonly onFailure: (failure: PosFailure) => void;
}

/**
 * The top of the till (owner request, 2026-12-23), one line: how the customer orders, because it
 * decides what else is needed, then their name and number, then when they collect. A saved customer
 * is found from the number or the name, so a returning customer is never entered twice.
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
  walkIn = false,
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
  // Read again with each choice: a till can stay open past midnight.
  const [today, setToday] = useState(() => dayLabel(new Date(), timezone));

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
  const day = format(DAY);
  const pickupText = day
    ? `${day === today ? "Today" : day}, ${format({ hour: "numeric", minute: "2-digit" })}`
    : slots === null
      ? "Now"
      : openNow && details.asap
        ? "ASAP"
        : null;
  return (
    <section className={styles.orderDetails} aria-label="Order details">
      <div className={styles.detailsRow}>
        {addon || (walkIn && details.orderType === "pos") ? null : (
          <SegmentedControl<OrderType>
            label="Order type"
            className={styles.typeField}
            value={details.orderType}
            onChange={(orderType) => onChange({ orderType })}
            options={[
              { value: "pos", label: "Walk-in" },
              { value: "phone", label: "Call-in" },
            ]}
          />
        )}
        <div className={styles.who}>
          <div className={styles.nameField}>
            <Input
              leadingIcon={<User />}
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
            leadingIcon={<Phone />}
            className={styles.phoneField}
            aria-label="Phone number"
            aria-invalid={wrong.includes("phone") || undefined}
            placeholder="Phone number"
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
        </div>
        {walkIn && slots === null ? null : (
          <button
            type="button"
            className={styles.pickupButton}
            aria-label={`Pickup time: ${pickupText ?? "not chosen"}`}
            data-empty={pickupText ? undefined : ""}
            data-wrong={wrong.includes("pickup") ? "" : undefined}
            disabled={!canPick}
            onClick={() => setPicking(true)}
          >
            <Clock aria-hidden="true" />
            <span>{pickupText ?? "Pickup time"}</span>
          </button>
        )}
      </div>

      {picking && slots ? (
        <PosPickup
          slots={slots}
          timezone={timezone}
          slot={details.slot}
          openNow={openNow}
          onUse={(slot) => {
            setToday(dayLabel(new Date(), timezone));
            onChange({ slot, asap: slot === null });
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </section>
  );
}
