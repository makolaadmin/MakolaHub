"use client";

import { useEffect, useRef, useState } from "react";
import { Clock, CreditCard, Link2, Search, ShieldCheck, TicketPercent, UserRound, X } from "lucide-react";
import {
  Button,
  ConfirmDialog,
  Field,
  IconButton,
  Input,
  Money,
  Notice,
  SegmentedControl,
  Select,
  Switch,
  Textarea,
} from "@makola/ui";
import { ActionButton } from "@makola/ui/pos";
import {
  cartDivisions,
  itemCount,
  methodFor,
  toE164,
  type CheckoutInput,
  type CustomerChoice,
  type OrderType,
  type PosCartLine,
} from "@/lib/pos/cart";
import {
  approveCutoff,
  customerPoints,
  findCustomers,
  placeOrder,
  quoteOrder,
  type PosFailure,
  type PosPoints,
} from "@/lib/pos/actions";
import { normalizeCode } from "@/lib/checkout/codes";
import { ApprovalDialog } from "./PosApproval";
import type { PosAddon, PosCustomer, PosOrder, PosQuote, PosRegisterInfo } from "@/lib/pos/types";
import styles from "./register.module.css";

interface Props {
  readonly info: PosRegisterInfo;
  readonly lines: readonly PosCartLine[];
  readonly offline: boolean;
  /** Items added to an open order (ADR-080): its own ticket, paid on its own. */
  readonly addon?: PosAddon | null;
  readonly onClose: () => void;
  readonly onPlaced: (order: PosOrder) => void;
  readonly onFailure: (failure: PosFailure) => void;
}

type CustomerMode = "none" | "find" | "new";

/**
 * A version-4 UUID for the idempotency key. crypto.randomUUID needs a secure
 * context, which the http dev hosts are not; getRandomValues works everywhere.
 */
function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function slotLabel(iso: string, timezone: string): string {
  const date = new Date(iso);
  const day = date.toLocaleDateString("en-US", { weekday: "short", timeZone: timezone });
  const today = new Date().toLocaleDateString("en-US", { weekday: "short", timeZone: timezone });
  const time = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: timezone });
  return day === today ? `Today ${time}` : `${day} ${time}`;
}

/**
 * Checkout (UI_UX §3.4, FR-P-07…10, FR-P-13): customer, fulfillment per division
 * and payment, beside the cart, which stays visible and editable. The total is
 * the server's quote; Place Order sends it as the expected total, and a changed
 * price asks the cashier to confirm the new one. The idempotency key lives until
 * the order is confirmed, so a retry after an unknown outcome cannot send twice.
 */
export function PosCheckout({ info, lines, offline, addon = null, onClose, onPlaced, onFailure }: Props) {
  const timezone = info.location?.timezone ?? "America/Chicago";
  const [orderType, setOrderType] = useState<OrderType>("pos");
  const [mode, setMode] = useState<CustomerMode>("none");
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<PosCustomer[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState<PosCustomer | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  // An add-on keeps the original's pickup time when that time is still offered.
  const [pickupAt, setPickupAt] = useState<Record<string, string | null>>(() =>
    Object.fromEntries(
      Object.entries(addon?.pickupAt ?? {}).filter(([division, at]) =>
        info.outlets.some((o) => o.division_id === division && o.slots.includes(at)),
      ),
    ),
  );
  const [note, setNote] = useState("");
  const [confirmCutoff, setConfirmCutoff] = useState(false);
  const [quote, setQuote] = useState<PosQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [changedTo, setChangedTo] = useState<number | null>(null);
  const [key, setKey] = useState(newKey);
  // A manager's cutoff approval belongs to one idempotency key: a new key drops it (ADR-062).
  const [approval, setApproval] = useState<{
    key: string;
    byOutlet: Record<string, string>;
    approver: string;
  } | null>(null);
  const [asking, setAsking] = useState(false);
  const [approving, setApproving] = useState(false);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  // One extra per order (ADR-079): a promo code, or a found customer's points.
  const [code, setCode] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState("");
  const [useReward, setUseReward] = useState(false);
  const [savingNote, setSavingNote] = useState<{ tone: "info" | "bad"; text: string } | null>(null);
  const [points, setPoints] = useState<{ customerId: string; programs: PosPoints[] } | null>(null);

  const divisions = cartDivisions(lines);
  const outlets = info.outlets;
  const groups = divisions.map((code) => {
    const outlet = outlets.find((o) => o.division_code === code)!;
    const method = outlet ? methodFor(outlet, orderType) : null;
    return { code, outlet, method, count: itemCount(lines.filter((l) => l.divisionCode === code)) };
  });
  const phoneE164 = toE164(phone);
  const customer: CustomerChoice | null = addon
    ? null
    : mode === "find" && picked
      ? { id: picked.id }
      : mode === "new" && (name.trim() || phone.trim() || email.trim())
        ? { name: name.trim() || undefined, phone: phoneE164 ?? undefined, email: email.trim() || undefined }
        : null;

  const problems: string[] = [];
  if (groups.some((g) => !g.method))
    problems.push("Store items are handed over at the counter: they cannot be part of a phone order.");
  if (orderType === "phone" && !customer) problems.push("A phone order needs the customer's name and phone number.");
  if (mode === "new" && phone.trim() && !phoneE164) problems.push("Enter the phone number with its area code.");
  if (mode === "new" && orderType === "phone" && !(name.trim() && phoneE164)) {
    if (!problems.includes("A phone order needs the customer's name and phone number.")) {
      problems.push("A phone order needs the customer's name and phone number.");
    }
  }
  const lateGroups = groups.filter(
    (g) => g.outlet && !g.outlet.open && !(g.method === "pickup" && pickupAt[g.outlet.division_id]),
  );
  const overridesAlone = lateGroups.length > 0 && lateGroups.every((g) => g.outlet.can_override_cutoff);
  const approved =
    !overridesAlone &&
    approval !== null &&
    approval.key === key &&
    lateGroups.length > 0 &&
    lateGroups.every((g) => approval.byOutlet[g.outlet.id]);
  const canOverride = overridesAlone || approved;
  if (lateGroups.length > 0 && !(canOverride && confirmCutoff)) {
    problems.push(
      canOverride
        ? "Past the last-order time: confirm the kitchen agreed, or choose a later pickup time."
        : "Past the last-order time: choose a later pickup time, or ask a manager to approve.",
    );
  }

  // Points are for a found customer with an account; the order uses the first cart
  // division with rewards on, as the database does.
  const pickedId = mode === "find" && picked ? picked.id : null;
  const program =
    pickedId && points?.customerId === pickedId
      ? (lines.map((l) => points.programs.find((p) => p.division_id === l.divisionId)).find((p) => p !== undefined) ??
        null)
      : null;
  const rewardOn = useReward && program !== null && program.balance >= program.reward_points;

  const input: CheckoutInput = {
    locationId: info.location?.id ?? "",
    orderType,
    customer,
    pickupAt,
    note: note.trim() || null,
    confirmAfterCutoff: canOverride && confirmCutoff,
    cutoffApprovals: approved && approval ? { key: approval.key, byOutlet: approval.byOutlet } : null,
    couponCode: code,
    useReward: !code && rewardOn,
    relatedOrderId: addon?.orderId ?? null,
  };

  useEffect(() => {
    if (!pickedId) return;
    let cancelled = false;
    void customerPoints(pickedId)
      .then((result) => {
        if (!cancelled && result.ok) setPoints({ customerId: pickedId, programs: result.points });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [pickedId]);

  const applyCode = () => {
    const next = normalizeCode(codeInput);
    if (!next) {
      setSavingNote({ tone: "bad", text: "A code is 4 to 20 letters and numbers." });
      return;
    }
    setSavingNote(null);
    setUseReward(false);
    setCode(next);
  };

  /** The code or the points were refused: drop them and say why; the order goes on without. */
  const dropSaving = (message: string) => {
    setCode(null);
    setUseReward(false);
    setSavingNote({ tone: "bad", text: message });
  };

  const askApproval = async (manager: { username: string; password: string }) => {
    setApproving(true);
    setApprovalError(null);
    const result = await approveCutoff(
      key,
      lateGroups.map((g) => g.outlet.id),
      manager,
    ).catch((): PosFailure => ({ ok: false, message: "No connection." }));
    setApproving(false);
    if (result.ok) {
      setApproval({ key, byOutlet: result.byOutlet, approver: result.approver });
      setConfirmCutoff(true);
      setAsking(false);
    } else if (result.locked || result.till) {
      onFailure(result);
    } else {
      setApprovalError(result.message);
    }
  };

  // The total is always the server's (ADR-005); re-quoted when the cart or choices change.
  const latest = useRef({ lines, outlets, input, onFailure });
  useEffect(() => {
    latest.current = { lines, outlets, input, onFailure };
  });
  const quoteKey = JSON.stringify([lines.map((l) => [l.key, l.quantity]), input]);
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const { lines, outlets, input, onFailure } = latest.current;
      void quoteOrder([...lines], [...outlets], input)
        .then((result) => {
          if (cancelled) return;
          if (result.ok) {
            setQuote(result.quote);
            setQuoteError(null);
            const given = result.quote.code;
            if (given && !given.applied) {
              setCode(null);
              setSavingNote({
                tone: "info",
                text: `The offers on this order already save more than ${given.code}, so the code was not used.`,
              });
            }
          } else if (result.saving) {
            dropSaving(result.message);
          } else if (result.locked || result.till) {
            onFailure(result);
          } else {
            setQuote(null);
            setQuoteError(result.message);
          }
        })
        .catch(() => {
          if (!cancelled) setQuoteError("No connection. The total will update when it is back.");
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [quoteKey]);

  const search = async () => {
    if (!info.location || query.trim().length < 2) return;
    setSearching(true);
    const result = await findCustomers(info.location.id, query).catch((): PosFailure => ({
      ok: false,
      message: "No connection.",
    }));
    setSearching(false);
    if (result.ok) setFound(result.customers);
    else if (result.locked || result.till) onFailure(result);
    else setFound([]);
  };

  const send = async (expected: number) => {
    setPlacing(true);
    setPlaceError(null);
    try {
      const result = await placeOrder([...lines], [...outlets], input, expected, key);
      if (result.ok) {
        onPlaced(result.order);
        return;
      }
      if (result.locked || result.till) {
        onFailure(result);
      } else if (result.saving) {
        // Nothing was created: the code or the points went stale; the re-quote shows the new total.
        dropSaving(result.message);
        setKey(newKey());
      } else if (result.approval) {
        // The approval expired (2 minutes) or was used: ask again; nothing was created.
        setApproval(null);
        setConfirmCutoff(false);
        setPlaceError(result.message);
      } else if (result.priceChangedTo !== undefined) {
        // Nothing was created; the confirmed resend gets a fresh key.
        setChangedTo(result.priceChangedTo);
        setKey(newKey());
      } else {
        setPlaceError(result.message);
        setKey(newKey());
      }
    } catch {
      // Unknown outcome: keep the key, so tapping again cannot create a second order.
      setPlaceError("We could not confirm the order was sent. Tap Place Order again: it will not be sent twice.");
    } finally {
      setPlacing(false);
    }
  };

  const count = itemCount(lines);
  const blocked = problems.length > 0 || !quote || offline || lines.length === 0;

  return (
    <section className={styles.checkout} aria-labelledby="pos-checkout-title">
      <header className={styles.checkoutHead}>
        <div>
          <h2 id="pos-checkout-title">{addon ? `Add to order ${addon.number}` : "Checkout"}</h2>
          <p className={styles.subline}>
            {addon ? "Add-on, paid on its own" : orderType === "phone" ? "Phone order" : "Walk-in order"} · {count}{" "}
            {count === 1 ? "item" : "items"}
          </p>
        </div>
        <div className={styles.amount}>
          <span>Total</span>
          <strong>{quote ? <Money cents={quote.total_cents} /> : "—"}</strong>
        </div>
        <IconButton label="Close checkout" icon={<X />} onClick={onClose} />
      </header>

      <div className={styles.checkoutBody}>
        {addon ? (
          <div className={styles.step}>
            <h3>
              <Link2 aria-hidden="true" />
              Add-on
            </h3>
            <p className={styles.hint}>
              A new ticket, “Add-on to {addon.number}”, for {addon.customer ?? "the same customer"}. The kitchen sees it
              beside the order; it is paid on its own.
            </p>
          </div>
        ) : (
          <div className={styles.step}>
            <h3>
              <UserRound aria-hidden="true" />
              Customer
            </h3>
            <SegmentedControl
              label="Order type"
              value={orderType}
              onChange={setOrderType}
              options={[
                { value: "pos", label: "Walk-in" },
                { value: "phone", label: "Phone order" },
              ]}
            />
            <SegmentedControl
              label="Customer"
              value={mode}
              onChange={(next) => {
                setMode(next);
                setPicked(null);
                setUseReward(false);
              }}
              options={[
                { value: "none", label: "No customer" },
                ...(info.can_find_customers ? [{ value: "find" as const, label: "Find customer" }] : []),
                ...(info.can_create_customers ? [{ value: "new" as const, label: "New customer" }] : []),
              ]}
            />
            {mode === "find" ? (
              <>
                <form
                  className={styles.row}
                  onSubmit={(event) => {
                    event.preventDefault();
                    void search();
                  }}
                >
                  <Field label="Phone or name">
                    <Input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      leadingIcon={<Search />}
                      autoComplete="off"
                    />
                  </Field>
                  <Button type="submit" pending={searching} disabled={query.trim().length < 2}>
                    Find Customer
                  </Button>
                </form>
                {found ? (
                  found.length === 0 ? (
                    <p className={styles.hint}>No customer found. Use New customer to add one.</p>
                  ) : (
                    <div className={styles.matches}>
                      {found.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className={styles.match}
                          aria-pressed={picked?.id === c.id}
                          disabled={c.blocked}
                          onClick={() => {
                            setPicked(c);
                            setUseReward(false);
                          }}
                        >
                          {c.name ?? "No name"}
                          <span>{c.blocked ? "Cannot place orders" : (c.phone ?? c.email ?? "")}</span>
                        </button>
                      ))}
                    </div>
                  )
                ) : null}
              </>
            ) : null}
            {mode === "new" ? (
              <div className={styles.row}>
                <Field label="Name" required={orderType === "phone"} optional={orderType !== "phone"}>
                  <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" maxLength={120} />
                </Field>
                <Field label="Phone" required={orderType === "phone"} optional={orderType !== "phone"}>
                  <Input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    inputMode="tel"
                    autoComplete="off"
                    maxLength={20}
                  />
                </Field>
                <Field label="Email" optional>
                  <Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="off" />
                </Field>
              </div>
            ) : null}
          </div>
        )}

        <div className={styles.step}>
          <h3>
            <Clock aria-hidden="true" />
            Fulfillment
          </h3>
          {groups.map(({ code, outlet, method, count: n }) => (
            <div key={code} className={styles.groupLine}>
              <strong>
                {outlet.division_name} · {n} {n === 1 ? "item" : "items"}
              </strong>
              {method === "counter_handover" ? (
                <p className={styles.hint}>Handed over at the counter now.</p>
              ) : method === "pickup" ? (
                <Field label="Pickup time">
                  <Select
                    value={pickupAt[outlet.division_id] ?? ""}
                    onChange={(e) =>
                      setPickupAt((current) => ({ ...current, [outlet.division_id]: e.target.value || null }))
                    }
                  >
                    <option value="">
                      As soon as possible ({outlet.prep_minutes_min}–{outlet.prep_minutes_max} min)
                    </option>
                    {outlet.slots.map((slot) => (
                      <option key={slot} value={slot}>
                        {slotLabel(slot, timezone)}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : (
                <Notice tone="bad">Store items cannot be part of a phone order.</Notice>
              )}
            </div>
          ))}
          {lateGroups.length > 0 ? (
            canOverride ? (
              <>
                <Switch
                  label="The kitchen confirmed it can take this order"
                  hint={
                    approved
                      ? "Past the last-order time. The approval is valid for 2 minutes."
                      : "Past the last-order time. Your override is recorded."
                  }
                  checked={confirmCutoff}
                  onChange={(e) => setConfirmCutoff(e.target.checked)}
                />
                {approved && approval ? (
                  <span className={styles.approvedBy}>
                    <ShieldCheck aria-hidden="true" />
                    Approved by {approval.approver}
                  </span>
                ) : null}
              </>
            ) : (
              <div className={styles.row}>
                <Notice tone="warn">
                  {lateGroups.map((g) => g.outlet.division_name).join(" and ")} is past its last-order time.
                </Notice>
                <Button
                  onClick={() => {
                    setApprovalError(null);
                    setAsking(true);
                  }}
                  disabled={offline}
                >
                  Manager approval
                </Button>
              </div>
            )
          ) : null}
          <Field label="Order note" optional>
            <Textarea value={note} maxLength={500} rows={2} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>

        <div className={styles.step}>
          <h3>
            <TicketPercent aria-hidden="true" />
            Savings
          </h3>
          {code && quote?.code?.applied ? (
            <div className={styles.savingApplied}>
              <span>
                Code <strong>{code}</strong> · −<Money cents={quote.code.amount_cents} />
              </span>
              <Button size="sm" onClick={() => setCode(null)}>
                Remove
              </Button>
            </div>
          ) : (
            <form
              className={styles.row}
              onSubmit={(event) => {
                event.preventDefault();
                applyCode();
              }}
            >
              <Field label="Promo code" optional>
                <Input
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={20}
                />
              </Field>
              <Button type="submit" disabled={!codeInput.trim() || code !== null}>
                Apply
              </Button>
            </form>
          )}
          {program ? (
            <Switch
              label={`Use ${program.reward_points.toLocaleString("en-US")} points for $${(program.reward_value_cents / 100).toFixed(2)} off`}
              hint={
                program.balance >= program.reward_points
                  ? `${picked?.name ?? "The customer"} has ${program.balance.toLocaleString("en-US")} points.${code ? " Remove the code to use points." : ""}`
                  : `${program.balance.toLocaleString("en-US")} of ${program.reward_points.toLocaleString("en-US")} points: not enough yet.`
              }
              checked={rewardOn && !code}
              disabled={program.balance < program.reward_points || code !== null}
              onChange={(e) => {
                setSavingNote(null);
                setUseReward(e.target.checked);
              }}
            />
          ) : null}
          {savingNote ? (
            <Notice tone={savingNote.tone} live>
              {savingNote.text}
            </Notice>
          ) : null}
        </div>

        <div className={styles.step}>
          <h3>
            <CreditCard aria-hidden="true" />
            Payment
          </h3>
          <p className={styles.hint}>
            Pay at the counter: the order is sent first, then you take cash or card on the next screen.
          </p>
        </div>

        {quoteError || placeError || problems.length > 0 ? (
          <div className={styles.step}>
            {placeError ? (
              <Notice tone="bad" live>
                {placeError}
              </Notice>
            ) : null}
            {problems.map((p) => (
              <Notice key={p} tone="warn">
                {p}
              </Notice>
            ))}
            {quoteError && problems.length === 0 ? <Notice tone="bad">{quoteError}</Notice> : null}
          </div>
        ) : null}
      </div>

      <footer className={styles.checkoutFoot}>
        <Button onClick={onClose}>Back to cart</Button>
        <ActionButton
          label={offline ? "No connection" : "Place Order"}
          totalCents={quote?.total_cents}
          pending={placing}
          pendingLabel="Sending…"
          disabled={blocked}
          onClick={() => quote && void send(quote.total_cents)}
        />
      </footer>

      {asking ? (
        <ApprovalDialog
          open
          title="Approve an order past the cutoff"
          description={`${lateGroups.map((g) => g.outlet.division_name).join(" and ")} is past its last-order time. A manager at the till approves this order only.`}
          approveLabel="Approve"
          pending={approving}
          error={approvalError}
          onCancel={() => setAsking(false)}
          onApprove={(manager) => void askApproval(manager)}
        />
      ) : null}

      <ConfirmDialog
        open={changedTo !== null}
        title="Prices changed"
        body={
          <>
            Tell the customer the new total before sending: <Money cents={changedTo ?? 0} />.
          </>
        }
        confirmLabel={`Send at $${((changedTo ?? 0) / 100).toFixed(2)}`}
        cancelLabel="Keep editing"
        tone="primary"
        onCancel={() => setChangedTo(null)}
        onConfirm={() => {
          const total = changedTo;
          setChangedTo(null);
          if (total !== null) void send(total);
        }}
      />
    </section>
  );
}
