"use client";

import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";
import { Check, Clock, Mail, Phone, Search, StickyNote, User, UserPlus, X } from "lucide-react";
import { Dialog, SegmentedControl } from "@makola/ui";
import { readablePhone, toE164, type OrderDetails, type OrderType } from "@/lib/pos/cart";
import { exactMatch, isEmail, partContact, partEmail, searchFor, typedAs } from "@/lib/pos/customer-lookup";
import { findCustomers, type PosFailure } from "@/lib/pos/actions";
import type { PosCustomer } from "@/lib/pos/types";
import { PosPickup } from "./PosPickup";
import { dayLabel, pickupLabel } from "./pickup-label";
import type { DetailField } from "./PosOrderDetails";
import { DialogLine } from "./DialogLine";
import styles from "./small-dialog.module.css";

/** As many as the database returns: there may be more. */
const MOST = 8;

interface Props {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly details: OrderDetails;
  readonly onChange: (next: Partial<OrderDetails>) => void;
  readonly locationId: string;
  readonly canFind: boolean;
  readonly canCreate: boolean;
  readonly timezone: string;
  /** Times the order can be collected at; null when nothing is collected later. */
  readonly slots: readonly string[] | null;
  readonly openNow: boolean;
  /** Fields that stop the order, marked red once the cashier has tried to pay. */
  readonly wrong: readonly DetailField[];
  readonly onFailure: (failure: PosFailure) => void;
}

/**
 * Who a Checkout sale is for (ADR-151): one box finds a saved customer by name, phone or email as the
 * cashier types; nobody found, the same words start a new one. Under it, the pickup time and the note.
 */
export function CustomerDialog({ open, onClose, ...props }: Props) {
  const { details, onChange, slots, openNow, timezone } = props;
  const first = useRef<HTMLInputElement>(null);
  // The calendar takes this window's place, never on top of it.
  const [picking, setPicking] = useState(false);
  return (
    <>
      <Dialog
        open={open && !picking}
        onClose={onClose}
        title="Customer"
        size="sm"
        className={styles.dialog}
        initialFocus={first}
      >
        <Who {...props} first={first} onPickup={() => setPicking(true)} onDone={onClose} />
      </Dialog>
      {open && picking && slots ? (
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
    </>
  );
}

interface WhoProps extends Omit<Props, "open" | "onClose"> {
  readonly first: RefObject<HTMLInputElement | null>;
  readonly onPickup: () => void;
  readonly onDone: () => void;
}

/** Mounted while the window is open, so each opening starts from what the sale already has. */
function Who({
  details,
  onChange,
  locationId,
  canFind,
  canCreate,
  timezone,
  slots,
  openNow,
  wrong,
  onFailure,
  first,
  onPickup,
  onDone,
}: WhoProps) {
  const listId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const [text, setText] = useState("");
  const [adding, setAdding] = useState(
    () => !canFind || Boolean(details.name.trim() || details.phone.trim() || details.email.trim()),
  );
  const [active, setActive] = useState(-1);
  const [checked, setChecked] = useState(false);
  const [today] = useState(() => dayLabel(new Date(), timezone));
  const { saved } = details;
  const mode = saved ? "saved" : adding ? "new" : "search";

  // ── The search: the box, or a new customer's whole number, which may already be somebody's ──
  const asked = !canFind || saved ? "" : mode === "search" ? text : toE164(details.phone) ? details.phone : "";
  const query = searchFor(asked);
  const [answer, setAnswer] = useState<{ query: string; list: readonly PosCustomer[]; failed: boolean } | null>(null);
  const [round, setRound] = useState(0);
  /** Enter was pressed before the answer came: it counts when it does. */
  const enterWaits = useRef(false);

  const pick = (customer: PosCustomer, name = "") => {
    if (customer.blocked) return;
    onChange({
      saved: customer,
      name: name || (customer.name ?? ""),
      phone: customer.phone ? readablePhone(customer.phone) : "",
      email: "",
    });
    setText("");
    setAdding(!canFind);
    // Enter is Done.
    doneRef.current?.focus();
  };

  /** The words typed become the new customer's name, phone or email; the next empty field is ready. */
  const addNew = () => {
    const typed = text.trim();
    const kind = typedAs(typed);
    flushSync(() => {
      onChange({
        saved: null,
        name: kind === "name" ? typed : "",
        phone: kind === "phone" ? readablePhone(typed) : "",
        email: kind === "email" ? typed : "",
      });
      setText("");
      setAdding(true);
    });
    const next = kind === "name" || (kind === "phone" && !toE164(typed)) ? phoneRef.current : nameRef.current;
    (next ?? doneRef.current)?.focus();
  };

  const answered = useEffectEvent((list: readonly PosCustomer[]) => {
    // A whole number that belongs to one customer: it is them, under the name typed today, if any.
    const same = typedAs(asked) === "phone" ? exactMatch(asked, list) : null;
    if (same) pick(same, details.name.trim());
    else if (enterWaits.current) enter(list);
    enterWaits.current = false;
  });
  const failed = useEffectEvent(onFailure);
  useEffect(() => {
    if (!query || !locationId) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void findCustomers(locationId, query)
        .then((result) => {
          if (cancelled) return;
          if (!result.ok && (result.locked || result.till)) failed(result);
          setAnswer({ query, list: result.ok ? result.customers : [], failed: !result.ok });
          answered(result.ok ? result.customers : []);
        })
        // No connection: the customer can still be typed.
        .catch(() => {
          if (cancelled) return;
          enterWaits.current = false;
          setAnswer({ query, list: [], failed: true });
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, locationId, round]);

  const listing = mode === "search" && query !== "";
  const ready = answer?.query === query ? answer : null;
  // The rows stay while the next answer is on its way, so the list does not blink at every letter.
  const matches = listing ? ((ready ?? answer)?.list ?? []) : [];
  const typed = text.trim();
  const kind = typedAs(typed);
  // Without customers.create only a name for this sale can be given.
  const canAdd = canCreate || kind === "name";
  const options = matches.length + (canAdd ? 1 : 0);
  const sharing = mode === "new" && ready ? ready.list.filter((c) => c.phone === toE164(details.phone)).length : 0;

  useEffect(() => {
    if (active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, listId]);

  /** Enter in the box: the row chosen; else the first match is shown to choose; nobody found, a new customer. */
  function enter(list: readonly PosCustomer[]) {
    const same = exactMatch(typed, list);
    if (same) pick(same);
    else if (list.length) setActive(0);
    else if (canAdd) addNew();
  }

  function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (listing && options && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      const down = event.key === "ArrowDown";
      setActive((now) => (now < 0 ? (down ? 0 : options - 1) : (now + (down ? 1 : -1) + options) % options));
    } else if (event.key === "Escape" && text) {
      // The first Escape empties the box, the next closes the window.
      event.preventDefault();
      setText("");
      setActive(-1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (!typed) onDone();
      else if (listing && active >= 0 && matches[active]) pick(matches[active]);
      else if (listing && active >= 0) addNew();
      else if (listing && !ready) enterWaits.current = true;
      else enter(ready?.list ?? []);
    }
  }

  function done() {
    if (mode === "search" && typed) {
      // A name is enough for a walk-in; a number or an email is looked at first.
      if (kind === "name") {
        onChange({ name: typed });
        onDone();
      } else if (listing && !ready) enterWaits.current = true;
      else enter(ready?.list ?? []);
      return;
    }
    if (mode === "new" && (badPhone || badEmail)) {
      setChecked(true);
      return;
    }
    onDone();
  }

  const badPhone = details.phone.trim() !== "" && !toE164(details.phone);
  const badEmail = details.email.trim() !== "" && !isEmail(details.email);
  const pickup = pickupLabel({ slot: details.slot, asap: details.asap, slots, openNow, timezone, today });
  const nobody =
    kind === "name"
      ? "Nobody saved by this name."
      : kind === "email"
        ? "Nobody saved with this email."
        : query.length < 7
          ? `No number ends in ${query}. Keep typing.`
          : "Nobody saved with this number.";

  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        done();
      }}
    >
      {/* A call-in order brought over from the Order side can be made a walk-in again. */}
      {details.orderType === "phone" ? (
        <SegmentedControl<OrderType>
          label="Order type"
          className={styles.type}
          value={details.orderType}
          onChange={(orderType) => onChange({ orderType })}
          options={[
            { value: "pos", label: "Walk-in" },
            { value: "phone", label: "Call-in" },
          ]}
        />
      ) : null}

      {saved ? (
        <div className={styles.saved} role="group" aria-label="Saved customer">
          <span className={styles.tick} aria-hidden="true">
            <Check />
          </span>
          <span className={styles.person}>
            <strong>{details.name.trim() || saved.name || "No name"}</strong>
            <span>{saved.phone ? readablePhone(saved.phone) : saved.email ? partEmail(saved.email) : ""}</span>
          </span>
          <button
            type="button"
            aria-label="Take this customer off the sale"
            onClick={() => {
              flushSync(() => {
                onChange({ saved: null, name: "", phone: "", email: "" });
                setAdding(!canFind);
              });
              (first.current ?? nameRef.current)?.focus();
            }}
          >
            <X aria-hidden="true" />
          </button>
        </div>
      ) : mode === "search" ? (
        <DialogLine
          ref={first}
          icon={<Search />}
          label="Find a customer"
          placeholder="Name, phone or email"
          maxLength={80}
          role="combobox"
          aria-expanded={listing}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={listing && active >= 0 ? `${listId}-${active}` : undefined}
          aria-invalid={wrong.includes("name") || wrong.includes("phone") || undefined}
          value={text}
          onChange={(event) => {
            enterWaits.current = false;
            setActive(-1);
            setText(event.target.value);
          }}
          onKeyDown={onSearchKey}
        />
      ) : (
        <div className={styles.fields} role="group" aria-label="New customer">
          {canFind ? (
            <p className={styles.newHead}>
              New customer
              <button
                type="button"
                onClick={() => {
                  flushSync(() => {
                    onChange({ name: "", phone: "", email: "" });
                    setAdding(false);
                    setChecked(false);
                  });
                  first.current?.focus();
                }}
              >
                Search again
              </button>
            </p>
          ) : null}
          <DialogLine
            ref={nameRef}
            icon={<User />}
            label="Customer name"
            maxLength={120}
            value={details.name}
            aria-invalid={wrong.includes("name") || undefined}
            onChange={(event) => onChange({ name: event.target.value })}
            onKeyDown={(event) => {
              // On to the number while there is none; else Enter is Done.
              if (event.key !== "Enter" || !phoneRef.current || details.phone) return;
              event.preventDefault();
              phoneRef.current.focus();
            }}
          />
          {canCreate || details.phone ? (
            <DialogLine
              ref={phoneRef}
              icon={<Phone />}
              label="Phone number"
              type="tel"
              inputMode="tel"
              maxLength={20}
              value={details.phone}
              error={checked && badPhone ? "Enter the number with its area code." : null}
              aria-invalid={wrong.includes("phone") || undefined}
              onChange={(event) => onChange({ phone: event.target.value })}
              onBlur={() => details.phone && onChange({ phone: readablePhone(details.phone) })}
            />
          ) : null}
          {sharing > 1 ? (
            <p className={styles.sharing} role="status">
              {sharing} saved customers have this number.
              <button
                type="button"
                onClick={() => {
                  flushSync(() => {
                    setText(details.phone);
                    onChange({ name: "", phone: "", email: "" });
                    setAdding(false);
                  });
                  first.current?.focus();
                }}
              >
                Show them
              </button>
            </p>
          ) : null}
          {canCreate ? (
            <DialogLine
              icon={<Mail />}
              label="Customer email"
              placeholder="Email"
              type="email"
              maxLength={254}
              value={details.email}
              error={checked && badEmail ? "Enter the whole email address." : null}
              onChange={(event) => onChange({ email: event.target.value })}
            />
          ) : null}
        </div>
      )}

      {listing ? (
        <div className={styles.results} aria-busy={!ready}>
          {ready?.failed ? (
            <p className={styles.note} role="alert">
              Saved customers could not be read.
              <button
                type="button"
                onClick={() => {
                  setAnswer(null);
                  setRound((n) => n + 1);
                  first.current?.focus();
                }}
              >
                Try again
              </button>
            </p>
          ) : (
            <p className={styles.note} role="status" data-quiet={matches.length ? "" : undefined}>
              {!ready
                ? "Searching…"
                : matches.length === 0
                  ? canAdd
                    ? nobody
                    : `${nobody} A manager can add them.`
                  : `${matches.length === MOST ? "The first " : ""}${matches.length} saved`}
            </p>
          )}
          <ul id={listId} role="listbox" aria-label="Saved customers" hidden={!options}>
            {matches.map((c, index) => (
              <Option
                key={c.id}
                id={`${listId}-${index}`}
                active={index === active}
                disabled={c.blocked}
                onPick={() => pick(c)}
              >
                <span>{c.name ?? "No name"}</span>
                <span>{c.blocked ? "Cannot place orders" : partContact(c)}</span>
              </Option>
            ))}
            {canAdd ? (
              <Option id={`${listId}-${matches.length}`} active={active === matches.length} add onPick={addNew}>
                <UserPlus aria-hidden="true" />
                <span>{canCreate ? `Add “${typed}”` : `Use “${typed}” for this sale`}</span>
              </Option>
            ) : null}
          </ul>
        </div>
      ) : (
        <div className={styles.order}>
          {slots === null ? null : (
            <button
              type="button"
              className={styles.pickup}
              aria-label={`Pickup time: ${pickup ?? "not chosen"}`}
              data-empty={pickup ? undefined : ""}
              data-wrong={wrong.includes("pickup") ? "" : undefined}
              disabled={slots.length === 0 && !openNow}
              onClick={onPickup}
            >
              <Clock aria-hidden="true" />
              <span>{pickup ?? "Pickup time"}</span>
            </button>
          )}
          <DialogLine
            icon={<StickyNote />}
            label="Order note"
            maxLength={500}
            value={details.note}
            onChange={(event) => onChange({ note: event.target.value })}
          />
        </div>
      )}

      <button ref={doneRef} type="submit" className={styles.done}>
        Done
      </button>
    </form>
  );
}

function Option({
  id,
  active,
  disabled = false,
  add = false,
  onPick,
  children,
}: {
  id: string;
  active: boolean;
  disabled?: boolean;
  add?: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  return (
    <li
      id={id}
      role="option"
      aria-selected={active}
      aria-disabled={disabled || undefined}
      data-add={add ? "" : undefined}
      // The box keeps the keyboard.
      onPointerDown={(event) => event.preventDefault()}
      onClick={onPick}
    >
      {children}
    </li>
  );
}
