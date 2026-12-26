"use client";

import { useActionState, useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import {
  Bike,
  ChevronDown,
  Gift,
  LogIn,
  MessageSquarePlus,
  Pencil,
  ShoppingBag,
  Store,
  UserRound,
  TicketPercent,
  Wallet,
} from "lucide-react";
import { ConfirmDialog, Field, Input, Notice, Reveal, Textarea, useKept, usePresence } from "@makola/ui";
import { placeOrder, requoteOrder, type CheckoutState } from "@/lib/checkout/actions";
import { listNames } from "@/lib/checkout/cart-change";
import type { CheckoutRewards, JointPickup, PickupLocation, Quote, SavingChoice } from "@/lib/checkout/checkout";
import { SignInLink } from "@/components/customer-auth/SignIn";
import type { DivisionCode } from "@/lib/catalogue/paths";
import { PART_NAME } from "@/lib/catalogue/shop";
import { EditCartButton } from "./CartSync";
import { PickupPopover, groupSlots } from "./PickupPicker";
import styles from "./checkout.module.css";
import { Turnstile } from "@/components/security/Turnstile";

/** Lines shown, of each part, before "Show all" in Your order. */
const LINES_SHOWN = 4;

/** One item in "Your order": the amount from the quote, the option names from the catalogue. */
export interface CheckoutLine {
  readonly division: DivisionCode;
  readonly name: string;
  readonly variant: string | null;
  readonly options: readonly string[];
  readonly quantity: number;
  readonly cents: number;
}

interface Props {
  /** The cart this was priced from: another one resets the prices, the code and the time. */
  cartKey: string;
  idempotencyKey: string;
  quote: Quote;
  lines: readonly CheckoutLine[];
  times: JointPickup;
  initialWhen: string;
  location: PickupLocation | null;
  /** Divisions that take no online orders now: their items stay in the cart. */
  heldBack: readonly DivisionCode[];
  /** Cart lines left out because they are sold out. */
  removed: number;
  /** Their names (FR-C-13); empty names none. */
  leftOut?: readonly string[];
  signedIn: { name: string; email: string } | null;
  /** Pay now (ADR-074): null while card payment is off; unavailable under Stripe's minimum. */
  card: { readonly available: boolean; readonly minutes: number } | null;
  /** Turnstile for guests (ADR-077): null while it is off, and for signed-in customers. */
  turnstileSiteKey: string | null;
  /** The terms and privacy notice on the main site (ADR-077). */
  legal: { readonly terms: string; readonly privacy: string };
  /** The signed-in customer's points (ADR-079); null for guests or with rewards off. */
  rewards: CheckoutRewards | null;
}

const FORM_ID = "checkout-form";
/** Field errors are focused in this order (the order they appear on the page). */
const FIELD_ORDER = ["when", "firstName", "lastName", "phone", "email"] as const;

/** What dropped out of the order since the page was drawn, before the new total (MAK-015). */
function droppedNote(names: readonly string[] | undefined): string {
  if (!names?.length) return "";
  return `${listNames(names)} can't be ordered right now and ${names.length === 1 ? "was" : "were"} taken out of your order. `;
}

const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);

/**
 * The checkout (UI_UX §5.8): three numbered sections (Pickup, Your details,
 * Payment) whose numbers turn into checks as they are completed, and "Your
 * order" beside them with the items by division, a note, the totals and the
 * one red action. The form posts only choices and the total it showed; every
 * price comes from api.quote_cart.
 */
export function CheckoutForm({
  cartKey,
  idempotencyKey,
  quote,
  lines,
  times,
  initialWhen,
  location,
  heldBack,
  removed,
  leftOut = [],
  signedIn,
  card,
  turnstileSiteKey,
  legal,
  rewards,
}: Props) {
  const [state, action, pending] = useActionState<CheckoutState, FormData>(placeOrder, { status: "idle" });
  // Set on the first render only when the form was sent before the page was ready: start from what was entered.
  const entered = state.entered;
  const startWhen = entered?.later
    ? times.slots.includes(entered.when)
      ? entered.when
      : (times.slots[0] ?? initialWhen)
    : initialWhen;
  const [mode, setMode] = useState<"asap" | "later">(startWhen === "asap" ? "asap" : "later");
  const days = useMemo(() => groupSlots(times.slots, times.timezone), [times]);
  const [day, setDay] = useState(() =>
    startWhen === "asap" ? (days[0]?.key ?? "") : (days.find((d) => d.slots.includes(startWhen))?.key ?? ""),
  );
  const [slot, setSlot] = useState(startWhen === "asap" ? (times.slots[0] ?? "") : startWhen);
  // The date and time picker is shown only when wanted: choosing Schedule, or clicking it again.
  const [showAllLines, setShowAllLines] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Both fade and fold away before they leave the page (UI_UX §2.8).
  const picker = usePresence(pickerOpen && mode === "later");
  const pickupAt = usePresence(mode === "later");
  const scheduleRef = useRef<HTMLLabelElement>(null);
  const scheduleInputRef = useRef<HTMLInputElement>(null);
  const closePicker = (refocus: boolean) => {
    setPickerOpen(false);
    if (refocus) scheduleInputRef.current?.focus({ preventScroll: true });
  };
  const [expected, setExpected] = useState(quote.totalCents);
  // The cart this page shows, posted so the server can tell what dropped out since (MAK-015).
  const [postedKey, setPostedKey] = useState(cartKey);
  // A promo code or points (ADR-079): the server prices them; this keeps what it said.
  const [shown, setShown] = useState<Quote>(quote);
  const [saving, setSaving] = useState<SavingChoice | null>(null);
  const [codeOpen, setCodeOpen] = useState(false);
  const [codeInput, setCodeInput] = useState("");
  const [savingNote, setSavingNote] = useState<{ tone: "bad" | "info"; text: string } | null>(null);
  const [savingBusy, setSavingBusy] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);
  // The cart changed in the panel: take the server's new prices and times, keep what was typed.
  const [pricedFor, setPricedFor] = useState(cartKey);
  if (pricedFor !== cartKey) {
    setPricedFor(cartKey);
    setPostedKey(cartKey);
    setShown(quote);
    setExpected(quote.totalCents);
    setSavingNote(saving ? { tone: "info", text: "Your cart changed. Add your saving again." } : null);
    setSaving(null);
    if (mode === "asap" && !times.asap) setMode("later");
    if (!times.slots.includes(slot)) {
      const first = times.slots[0] ?? "";
      setSlot(first);
      setDay(days.find((d) => d.slots.includes(first))?.key ?? "");
    }
  }
  // FR-C-19: a different server total must be confirmed before the order is placed.
  const [dismissed, setDismissed] = useState<CheckoutState | null>(null);
  const confirmTotal =
    state.status === "price_changed" && state !== dismissed && state.totalCents !== undefined ? state.totalCents : null;
  const formRef = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const placeRef = useRef<HTMLButtonElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const [note, setNote] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  // On narrow screens the order button is docked at the bottom until the summary's own button is in view.
  const [placeInView, setPlaceInView] = useState(false);
  // Pay at pickup stays the default (owner decision, ADR-074).
  const [payment, setPayment] = useState<"pay_at_pickup" | "card">(entered?.payNow ? "card" : "pay_at_pickup");
  const payNow = payment === "card" && Boolean(card?.available);

  // Controlled, so a refused submit keeps what was typed (React resets uncontrolled fields after an action).
  const [contact, setContact] = useState(() => {
    if (entered) {
      return { firstName: entered.firstName, lastName: entered.lastName, phone: entered.phone, email: entered.email };
    }
    // A signed-in customer's display name, split at the first space.
    const [first = "", ...rest] = (signedIn?.name ?? "").trim().split(/\s+/);
    return { firstName: first, lastName: rest.join(" "), phone: "", email: signedIn?.email ?? "" };
  });
  // On a slow phone the form can be filled in before the page is live: take what is already there.
  useEffect(() => {
    const early = new FormData(formRef.current ?? undefined);
    setContact((c) => {
      const typed = { ...c };
      for (const key of ["firstName", "lastName", "phone", "email"] as const) {
        const value = early.get(key);
        if (typeof value === "string" && value) typed[key] = value;
      }
      return typed;
    });
    if (early.get("pickupMode") === "later") {
      setMode("later");
      // Pressed, not only remembered by the browser: open the picker, as the press would have.
      if (document.activeElement === scheduleInputRef.current) setPickerOpen(true);
    }
    if (early.get("paymentChoice") === "card") setPayment("card");
  }, []);
  // A field's error clears once it is edited; the next refused submit shows them again.
  const [edited, setEdited] = useState<Readonly<Record<string, CheckoutState>>>({});
  const markEdited = (name: string) => setEdited((e) => ({ ...e, [name]: state }));
  const bind = (key: keyof typeof contact) => ({
    value: contact[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      setContact((c) => ({ ...c, [key]: event.target.value }));
      markEdited(key);
    },
  });

  const clock = useMemo(
    () => new Intl.DateTimeFormat("en-US", { timeZone: times.timezone, hour: "numeric", minute: "2-digit" }),
    [times.timezone],
  );
  const when = mode === "asap" ? "asap" : slot;
  const fieldError = (name: string) =>
    state.status === "error" && edited[name] !== state ? state.fields?.[name] : undefined;
  const noSlot = mode === "later" && !slot;

  // Each section's number turns into a check when it is complete (the server checks again).
  const named = Boolean(contact.firstName.trim() && contact.lastName.trim());
  const phoned = contact.phone.replace(/\D/g, "").length >= 10;
  const emailed = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email.trim());
  const mailed = signedIn ? !contact.email.trim() || emailed : emailed;
  const detailsDone = named && phoned && mailed;

  const slotDay = days.find((d) => d.slots.includes(slot))?.label ?? "";
  const slotTime = slot ? clock.format(new Date(slot)) : "";
  const slotLabel = slot ? `${slotDay}, ${slotTime}` : "";
  // Why it has to be scheduled, when it has to be.
  const waiting = times.asap
    ? "Scheduled"
    : times.paused
      ? "Ordering is paused now"
      : times.closed.length > 1
        ? "We're closed now"
        : `The ${times.closed[0] === "store" ? "Store" : "Kitchen"} is closed now`;
  // One heading per division, only when there is something to tell apart.
  const numbered = lines.map((line, index) => ({ line, index }));
  const parts = [...new Set(lines.map((l) => l.division))].map((division) => {
    const own = numbered.filter(({ line }) => line.division === division);
    return { division, lines: own.slice(0, LINES_SHOWN), rest: own.slice(LINES_SHOWN) };
  });
  /** Prices follow the latest quote: a code can replace the offers. */
  const lineCents = (index: number) => {
    const priced = shown.lines[index];
    return priced ? priced.lineSubtotalCents - priced.lineDiscountCents : (lines[index]?.cents ?? 0);
  };

  /** One line of "Your order": quantity, name and options, price. */
  const renderLine = ({ line, index }: { line: CheckoutLine; index: number }) => {
    const options = [line.variant, ...line.options].filter(Boolean).join(" · ");
    const priced = shown.lines[index];
    const offer = priced && priced.lineDiscountCents > 0 ? priced : null;
    return (
      <li key={index} className={styles.item}>
        <span className={styles.itemQty}>
          {line.quantity}
          <span aria-hidden="true">×</span>
          <span className="sr-only"> of</span>
        </span>
        <span className={styles.itemText}>
          <span className={styles.itemName}>{line.name}</span>
          {options ? <span className={styles.itemOptions}>{options}</span> : null}
          {offer?.offerLabel ? <span className={styles.itemOffer}>{offer.offerLabel}</span> : null}
        </span>
        <span className={styles.itemPrice}>
          {money(lineCents(index))}
          {offer ? <s className={styles.itemWas}>{money(offer.lineSubtotalCents)}</s> : null}
        </span>
      </li>
    );
  };

  /** Asks the server for the total with this code or points (or neither). One at a time. */
  const chooseSaving = async (next: SavingChoice | null) => {
    setSavingBusy(true);
    setSavingNote(null);
    const result = await requoteOrder({ when, ...(next ?? {}) });
    setSavingBusy(false);
    if (!result.ok) {
      setSavingNote({ tone: "bad", text: result.message });
      return;
    }
    const fresh = result.quote;
    if (next?.code && fresh.code && !fresh.code.applied) {
      // The order gets whichever saves more: the offers did.
      setSavingNote({ tone: "info", text: `Your offers already save more than ${fresh.code.code}, so they stay.` });
      setSaving(null);
    } else {
      setSaving(next);
      if (next?.code) {
        setCodeOpen(false);
        setCodeInput("");
      }
    }
    setShown(fresh);
    setExpected(fresh.totalCents);
  };
  const codeApplied = shown.code?.applied ? shown.code : null;
  const extraSavings = shown.discountCents - shown.offersCents;
  const savedAs = codeApplied ? `Code ${codeApplied.code}` : shown.reward ? `${shown.reward.points} points` : "Savings";
  const savedCents = useKept(extraSavings > 0 ? extraSavings : null);
  const savedLabel = useKept(extraSavings > 0 ? savedAs : null);
  const noteOnSaving = useKept(savingNote);
  const canRedeem = Boolean(rewards && rewards.balance >= rewards.rewardPoints);

  // After a refused submit, take the customer to the first thing to fix.
  useEffect(() => {
    if (state.status !== "error") return;
    const smooth = window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
    const first = FIELD_ORDER.find((name) => state.fields?.[name]);
    const target = first
      ? formRef.current?.querySelector<HTMLElement>(first === "when" ? "[data-field='when']" : `[name='${first}']`)
      : alertRef.current;
    if (!target) return;
    target.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" });
    if (first) target.focus({ preventScroll: true });
  }, [state]);

  useEffect(() => {
    const button = placeRef.current;
    if (!button || typeof IntersectionObserver === "undefined") return;
    // The bottom margin covers the docked bar and the phone tab bar.
    const observer = new IntersectionObserver(([entry]) => setPlaceInView(Boolean(entry?.isIntersecting)), {
      rootMargin: "0px 0px -140px 0px",
    });
    observer.observe(button);
    return () => observer.disconnect();
  }, []);

  // The side card keeps only the money and the one red action (UI_UX §5.8).
  const summary = (
    <section className={styles.summary} aria-labelledby="co-summary">
      <h2 id="co-summary" className="sr-only">
        Order summary
      </h2>
      {/* One extra per order (ADR-079): a promo code or points, never both. */}
      <div className={styles.extras}>
        {codeApplied ? (
          <div className={styles.applied}>
            <TicketPercent aria-hidden="true" />
            <span>
              <strong>{codeApplied.code}</strong> applied
            </span>
            <button
              type="button"
              className={styles.removeExtra}
              disabled={savingBusy}
              onClick={() => void chooseSaving(null)}
            >
              Remove
            </button>
          </div>
        ) : codeOpen ? (
          <div className={styles.codeRow}>
            <Input
              ref={codeRef}
              aria-label="Promo code"
              placeholder="Promo code"
              value={codeInput}
              maxLength={20}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setCodeInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (codeInput.trim()) void chooseSaving({ code: codeInput });
              }}
            />
            <button
              type="button"
              className={styles.applyCode}
              disabled={savingBusy || !codeInput.trim()}
              aria-busy={savingBusy || undefined}
              onClick={() => void chooseSaving({ code: codeInput })}
            >
              Apply
            </button>
          </div>
        ) : (
          <button
            type="button"
            className={styles.coupon}
            onClick={() => {
              setCodeOpen(true);
              requestAnimationFrame(() => codeRef.current?.focus());
            }}
          >
            <TicketPercent aria-hidden="true" />
            Add a promo code
          </button>
        )}
        {rewards && canRedeem ? (
          <label className={styles.reward}>
            <input
              type="checkbox"
              checked={Boolean(saving?.useReward)}
              disabled={savingBusy}
              onChange={(event) => void chooseSaving(event.target.checked ? { useReward: true } : null)}
            />
            <Gift aria-hidden="true" />
            <span className={styles.rewardText}>
              Use {rewards.rewardPoints} points for {money(rewards.rewardValueCents)} off
              <small>
                You have {rewards.balance} points{codeApplied ? " · replaces your code" : ""}
              </small>
            </span>
          </label>
        ) : rewards ? (
          <p className={styles.rewardHint}>
            <Gift aria-hidden="true" />
            You have {rewards.balance} points. {rewards.rewardPoints} points take {money(rewards.rewardValueCents)} off.
          </p>
        ) : null}
        {noteOnSaving.shown && noteOnSaving.value ? (
          <p
            {...noteOnSaving.leaving}
            className={styles.extraNote}
            data-tone={noteOnSaving.value.tone}
            role={noteOnSaving.value.tone === "bad" ? "alert" : "status"}
          >
            {noteOnSaving.value.text}
          </p>
        ) : null}
      </div>
      <dl className={styles.totals}>
        <div>
          <dt>Subtotal</dt>
          <dd>{money(shown.subtotalCents - shown.offersCents)}</dd>
        </div>
        {savedCents.shown ? (
          <div {...savedCents.leaving} data-kind="savings">
            <dt>{savedLabel.value}</dt>
            <dd>−{money(savedCents.value ?? 0)}</dd>
          </div>
        ) : null}
        {shown.feeCents ? (
          <div>
            <dt>Fees</dt>
            <dd>{money(shown.feeCents)}</dd>
          </div>
        ) : null}
        <div>
          <dt>Estimated tax</dt>
          <dd>{money(shown.taxCents)}</dd>
        </div>
        <div data-kind="total">
          <dt>Total</dt>
          <dd>{money(expected)}</dd>
        </div>
      </dl>
      <PlaceButton buttonRef={placeRef} totalCents={expected} pending={pending} disabled={noSlot} payNow={payNow} />
      <p className={styles.agree}>
        By placing your order you agree to our <a href={legal.terms}>terms</a> and{" "}
        <a href={legal.privacy}>privacy notice</a>.
      </p>
    </section>
  );

  return (
    <>
      <main className={styles.page}>
        <div className={styles.primary}>
          {/* The page needs no visible title: the sections and "Your order" say where you are. */}
          <h1 className="sr-only">Checkout</h1>

          {state.status === "error" && state.message ? (
            <div ref={alertRef} className={styles.alert}>
              <Notice tone="bad" live>
                {state.message}
              </Notice>
            </div>
          ) : null}

          <form id={FORM_ID} ref={formRef} action={action} className={styles.steps} noValidate>
            <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
            <input type="hidden" name="expectedTotal" value={expected} />
            <input type="hidden" name="cartKey" value={postedKey} />
            <input type="hidden" name="when" value={when} />
            <input type="hidden" name="payment" value={payNow ? "card" : "pay_at_pickup"} />
            <input type="hidden" name="couponCode" value={saving?.code ?? ""} />
            <input type="hidden" name="useReward" value={saving?.useReward ? "1" : ""} />

            <fieldset className={styles.fulfil}>
              <legend className="sr-only">Order type</legend>
              <label className={styles.segment}>
                <input type="radio" name="fulfilment" checked readOnly />
                <ShoppingBag aria-hidden="true" />
                Pickup
              </label>
              {/* Delivery waits on FR-C-15 (Q-03). */}
              <label className={styles.segment}>
                <input type="radio" name="fulfilment" disabled />
                <Bike aria-hidden="true" />
                Delivery
                <span className={styles.soon}>Soon</span>
              </label>
            </fieldset>

            <Step id="co-pickup" icon={<Store />} title="Pickup" done={!noSlot}>
              {/* Where and when, as plain facts; then a slim Order timing choice
                  (owner request, 2026-12-21: no large tiles). */}
              <dl className={styles.facts}>
                {location ? (
                  <div className={styles.fact}>
                    <dt>Pickup from</dt>
                    <dd>{location.address}</dd>
                  </div>
                ) : null}
                <div className={styles.fact}>
                  <dt>Ready in</dt>
                  <dd>
                    About {times.prepMinutesMin}–{times.prepMinutesMax} min
                    <span className={styles.factNote}>{parts.length > 1 ? "Everything together" : "Approximate"}</span>
                  </dd>
                </div>
                {pickupAt.shown ? (
                  <div {...pickupAt.leaving} className={`${styles.fact} ${styles.pickupAt}`}>
                    <dt>Pickup at</dt>
                    <dd>
                      {slotLabel ? `${slotDay}, ${slotTime}` : "Choose a time"}
                      <span className={styles.factNote}>
                        {waiting}
                        {times.slots.length > 0 ? (
                          <>
                            {" · "}
                            <button
                              type="button"
                              className={styles.factLink}
                              onClick={() => setPickerOpen((open) => !open)}
                            >
                              Change
                            </button>
                          </>
                        ) : null}
                      </span>
                    </dd>
                  </div>
                ) : null}
              </dl>
              <div className={styles.when}>
                <div className={styles.timing} role="radiogroup" aria-labelledby="co-timing">
                  <span id="co-timing" className={styles.timingLabel}>
                    Order timing
                  </span>
                  <label className={styles.radio}>
                    <input
                      type="radio"
                      name="pickupMode"
                      value="asap"
                      checked={mode === "asap"}
                      disabled={!times.asap}
                      onChange={() => {
                        setMode("asap");
                        setPickerOpen(false);
                      }}
                    />
                    ASAP
                  </label>
                  <label ref={scheduleRef} className={styles.radio}>
                    <input
                      ref={scheduleInputRef}
                      type="radio"
                      name="pickupMode"
                      value="later"
                      data-field="when"
                      checked={mode === "later"}
                      disabled={times.slots.length === 0}
                      onChange={() => {
                        setMode("later");
                        setPickerOpen(true);
                      }}
                      onClick={mode === "later" ? () => setPickerOpen((open) => !open) : undefined}
                    />
                    Schedule
                  </label>
                </div>
                {picker.shown ? (
                  <PickupPopover
                    leaving={picker.leaving}
                    anchorRef={scheduleRef}
                    onClose={closePicker}
                    days={days}
                    day={day}
                    slot={slot}
                    timeZone={times.timezone}
                    onDay={(key) => {
                      setDay(key);
                      setSlot(days.find((d) => d.key === key)?.slots[0] ?? "");
                      markEdited("when");
                    }}
                    onSlot={(value) => {
                      setSlot(value);
                      markEdited("when");
                      closePicker(true);
                    }}
                  />
                ) : null}
              </div>
              {fieldError("when") ? <p className={styles.whenError}>{fieldError("when")}</p> : null}
            </Step>

            <Step
              id="co-details"
              icon={<UserRound />}
              title={signedIn ? "Your details" : "Guest checkout"}
              done={detailsDone}
              action={
                signedIn ? (
                  <span className={styles.signedAs}>Signed in{signedIn.name ? ` as ${signedIn.name}` : ""}</span>
                ) : (
                  <SignInLink className={styles.signIn} href="/sign-in?next=%2Fcheckout" next="/checkout">
                    <LogIn aria-hidden="true" />
                    Sign in
                  </SignInLink>
                )
              }
            >
              <div className={styles.fields}>
                <Field label="First name" required error={fieldError("firstName")}>
                  <Input name="firstName" autoComplete="given-name" maxLength={60} {...bind("firstName")} />
                </Field>
                <Field label="Last name" required error={fieldError("lastName")}>
                  <Input name="lastName" autoComplete="family-name" maxLength={60} {...bind("lastName")} />
                </Field>
                <Field
                  label="Phone"
                  required
                  hint={fieldError("phone") ? undefined : "Only used if we need to reach you."}
                  error={fieldError("phone")}
                >
                  <Input name="phone" type="tel" autoComplete="tel" inputMode="tel" maxLength={30} {...bind("phone")} />
                </Field>
                <Field
                  label="Email"
                  required={!signedIn}
                  hint={fieldError("email") ? undefined : "Your receipt and pickup updates go here."}
                  error={fieldError("email")}
                >
                  <Input name="email" type="email" autoComplete="email" maxLength={254} {...bind("email")} />
                </Field>
              </div>
            </Step>

            <Step id="co-pay" icon={<Wallet />} title="Payment" done>
              {/* The same slim radio row as Order timing (owner request, 2026-12-21). */}
              <div className={styles.timing} role="radiogroup" aria-labelledby="co-payment">
                <span id="co-payment" className={styles.timingLabel}>
                  Pay with
                </span>
                <label className={styles.radio}>
                  <input
                    type="radio"
                    name="paymentChoice"
                    value="pay_at_pickup"
                    checked={!payNow}
                    onChange={() => setPayment("pay_at_pickup")}
                  />
                  Pay at pickup
                </label>
                {card ? (
                  <label className={styles.radio}>
                    <input
                      type="radio"
                      name="paymentChoice"
                      value="card"
                      checked={payNow}
                      disabled={!card.available}
                      onChange={() => setPayment("card")}
                    />
                    Pay now
                  </label>
                ) : (
                  <label className={styles.radio}>
                    <input type="radio" name="paymentChoice" checked={false} disabled readOnly />
                    Pay online
                    <span className={styles.soon}>Soon</span>
                  </label>
                )}
              </div>
              <p className={styles.payNote}>
                {payNow
                  ? `Card, Apple Pay or Google Pay on the next step, within ${card?.minutes ?? 30} minutes. We start your order once it is paid.`
                  : card && !card.available
                    ? "Cash or card when you collect your order. Paying online starts at $0.50."
                    : "Cash or card when you collect your order."}
              </p>
            </Step>

            <Step
              id="co-order"
              icon={<ShoppingBag />}
              title="Your order"
              done
              action={
                <EditCartButton className={styles.edit}>
                  <Pencil aria-hidden="true" />
                  Edit
                </EditCartButton>
              }
            >
              {/* A plain list: quantity, name and options, price. Long orders show the first
                  four lines and a "Show all" link (owner request, 2026-12-21). */}
              {parts.map((part) => (
                <div key={part.division} className={styles.part}>
                  {parts.length > 1 ? (
                    <h3 className={styles.partHead}>
                      <span>{PART_NAME[part.division]}</span>
                      <span>
                        {money(
                          numbered
                            .filter(({ line }) => line.division === part.division)
                            .reduce((sum, { index }) => sum + lineCents(index), 0),
                        )}
                      </span>
                    </h3>
                  ) : null}
                  <ul className={styles.items}>{part.lines.map(renderLine)}</ul>
                  {part.rest.length > 0 ? (
                    <Reveal open={showAllLines}>
                      <ul className={`${styles.items} ${styles.rest}`}>{part.rest.map(renderLine)}</ul>
                    </Reveal>
                  ) : null}
                </div>
              ))}
              {parts.some((part) => part.rest.length > 0) ? (
                <button
                  type="button"
                  className={styles.showAll}
                  aria-expanded={showAllLines}
                  onClick={() => setShowAllLines((open) => !open)}
                >
                  {showAllLines ? "Show fewer" : `Show all ${lines.length} items`}
                  <ChevronDown aria-hidden="true" />
                </button>
              ) : null}
              <div>
                <Reveal open={!noteOpen}>
                  <button
                    type="button"
                    className={styles.addNote}
                    onClick={() => {
                      setNoteOpen(true);
                      requestAnimationFrame(() => noteRef.current?.focus());
                    }}
                  >
                    <MessageSquarePlus aria-hidden="true" />
                    Add a note
                  </button>
                </Reveal>
                <Reveal open={noteOpen}>
                  <Field label="Note for your order" optional>
                    <Textarea
                      ref={noteRef}
                      name="note"
                      form={FORM_ID}
                      rows={3}
                      maxLength={500}
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      placeholder={
                        parts.some((p) => p.division === "kitchen")
                          ? "Allergies, sauce on the side…"
                          : "Anything we should know…"
                      }
                    />
                  </Field>
                </Reveal>
              </div>
              {heldBack.length > 0 ? (
                <p className={styles.storeNote}>
                  <Store aria-hidden="true" />
                  {heldBack.map((d) => PART_NAME[d]).join(" and ")} can&apos;t be ordered online right now. Those items
                  stay in your cart.
                </p>
              ) : null}
              {removed > 0 ? (
                <p className={styles.storeNote}>
                  <Store aria-hidden="true" />
                  {leftOut.length > 0
                    ? `${listNames(leftOut)} can't be ordered right now and ${leftOut.length === 1 ? "was" : "were"} left out.`
                    : "Sold-out items were left out."}
                </p>
              ) : null}
            </Step>
            <Turnstile siteKey={turnstileSiteKey} action="guest_checkout" resetKey={state} />
          </form>
        </div>

        {summary}
      </main>

      {/* Narrow screens: the order button stays in reach until the summary's own is on screen. */}
      <div className={styles.dock} data-hidden={placeInView ? "" : undefined}>
        <PlaceButton totalCents={expected} pending={pending} disabled={noSlot} payNow={payNow} />
      </div>

      <ConfirmDialog
        open={confirmTotal !== null}
        title={state.removed?.length ? "Your order changed" : "Prices changed"}
        body={
          confirmTotal !== null
            ? `${droppedNote(state.removed)}Your total is now ${money(confirmTotal)} (it was ${money(expected)}). Place the order at the new total?`
            : ""
        }
        confirmLabel="Place Order"
        cancelLabel="Review Order"
        onCancel={() => {
          setDismissed(state);
          window.location.reload();
        }}
        onConfirm={() => {
          if (confirmTotal === null) return;
          setExpected(confirmTotal);
          if (state.cartKey) setPostedKey(state.cartKey);
          setDismissed(state);
          // The hidden total updates on the next render; submit after it.
          requestAnimationFrame(() => formRef.current?.requestSubmit());
        }}
      />
    </>
  );
}

/** A section in one header row; its icon badge turns green once it is complete. */
function Step({
  id,
  icon,
  title,
  done,
  action,
  children,
}: {
  id: string;
  /** The section's icon in the badge: dark while it needs something, green once complete. */
  icon: ReactNode;
  title: string;
  done: boolean;
  /** Shown at the right end of the header row (Sign in). */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={styles.step} aria-labelledby={id}>
      <header className={styles.stepHead}>
        <span className={styles.badge} data-done={done ? "" : undefined} aria-hidden="true">
          {icon}
        </span>
        <h2 id={id}>
          {title}
          {done ? <span className="sr-only"> (complete)</span> : null}
        </h2>
        {action ? <div className={styles.stepAction}>{action}</div> : null}
      </header>
      <div className={styles.stepBody}>{children}</div>
    </section>
  );
}

function PlaceButton({
  totalCents,
  pending,
  disabled,
  buttonRef,
  payNow,
}: {
  totalCents: number;
  pending: boolean;
  disabled: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
  /** Pay now: the order is placed, then paid on the next page. */
  payNow: boolean;
}) {
  return (
    <button
      ref={buttonRef}
      type="submit"
      form={FORM_ID}
      className={styles.place}
      disabled={pending || disabled}
      aria-busy={pending || undefined}
    >
      {pending ? (
        <>
          <span className={styles.spin} aria-hidden="true" />
          Placing your order…
        </>
      ) : (
        <>
          <span>{payNow ? "Continue to payment" : "Place Order"}</span>
          <span className={styles.placeTotal}>{money(totalCents)}</span>
        </>
      )}
    </button>
  );
}
