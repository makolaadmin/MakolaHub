"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { CreditCard, Link2, ShieldCheck, TicketPercent, X } from "lucide-react";
import { Button, ConfirmDialog, Field, IconButton, Input, Money, Notice, Switch, Textarea } from "@makola/ui";
import { ActionButton } from "@makola/ui/pos";
import { cartDivisions, itemCount, methodFor, toE164, type CheckoutInput, type PosCartLine } from "@/lib/pos/cart";
import {
  approveCutoff,
  customerPoints,
  placeOrder,
  quoteOrder,
  type PosFailure,
  type PosPoints,
} from "@/lib/pos/actions";
import { normalizeCode } from "@/lib/checkout/codes";
import { ApprovalDialog } from "./PosApproval";
import { customerOf, type DetailField, type OrderDetails } from "./PosOrderDetails";
import type { PosAddon, PosOrder, PosQuote, PosRegisterInfo } from "@/lib/pos/types";
import styles from "./register.module.css";

interface Props {
  readonly info: PosRegisterInfo;
  readonly lines: readonly PosCartLine[];
  /** Customer, pickup and order type: typed in the row above, which stays in reach. */
  readonly details: OrderDetails;
  readonly onDetails: (next: Partial<OrderDetails>) => void;
  /** Which of them stop the order, so the row can mark them. */
  readonly onWrong: (fields: readonly DetailField[]) => void;
  readonly offline: boolean;
  /** Items added to an open order (ADR-080): its own ticket, paid on its own. */
  readonly addon?: PosAddon | null;
  readonly onClose: () => void;
  readonly onPlaced: (order: PosOrder) => void;
  readonly onFailure: (failure: PosFailure) => void;
}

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

/** "Ama Mensah · Wed, Dec 23, 10:30 AM": what the row above says, under the title. */
function summary(details: OrderDetails, timezone: string): string {
  const who = details.name.trim();
  const when = details.slot
    ? new Date(details.slot).toLocaleString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: timezone,
      })
    : "";
  return [details.orderType === "phone" ? "Phone order" : "Walk-in order", who, when].filter(Boolean).join(" · ");
}

/**
 * Checkout (UI_UX §3.4, FR-P-08…10, FR-P-13): what is left once the row above the menu has the
 * customer and the pickup: note, savings and payment. It covers the menu only; the row and the
 * cart stay visible and editable. The total is
 * the server's quote; Place Order sends it as the expected total, and a changed
 * price asks the cashier to confirm the new one. The idempotency key lives until
 * the order is confirmed, so a retry after an unknown outcome cannot send twice.
 */
export function PosCheckout({
  info,
  lines,
  details,
  onDetails,
  onWrong,
  offline,
  addon = null,
  onClose,
  onPlaced,
  onFailure,
}: Props) {
  const timezone = info.location?.timezone ?? "America/Chicago";
  const { orderType, saved, slot } = details;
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
  const customer = addon ? null : customerOf(details);
  const pickupAt = Object.fromEntries(outlets.map((o) => [o.division_id, slot]));

  const problems: string[] = [];
  const wrong: DetailField[] = [];
  if (groups.some((g) => !g.method))
    problems.push("Store items are handed over at the counter: they cannot be part of a phone order.");
  const phone = details.phone.trim();
  if (!addon && phone && !toE164(phone)) {
    problems.push("Enter the phone number with its area code.");
    wrong.push("phone");
  } else if (!addon && phone && !saved && !info.can_create_customers) {
    problems.push("This number is new, and you cannot add customers. Clear it, or ask a manager.");
    wrong.push("phone");
  }
  if (!addon && orderType === "phone") {
    const noName = !details.name.trim();
    if (noName || !phone) problems.push("A phone order needs the customer's name and phone number.");
    if (noName) wrong.push("name");
    if (!phone) wrong.push("phone");
  }
  const cannotServe = groups.filter((g) => slot && g.method === "pickup" && !g.outlet.slots.includes(slot));
  if (cannotServe.length) {
    const names = cannotServe.map((g) => g.outlet.division_name).join(" and ");
    problems.push(`${names} cannot take that pickup time. Choose another.`);
    wrong.push("pickup");
  }
  const lateGroups = groups.filter((g) => g.outlet && !g.outlet.open && !(g.method === "pickup" && slot));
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
    if (lateGroups.some((g) => g.method === "pickup")) wrong.push("pickup");
  }
  const wrongKey = wrong.join(",");
  const reportWrong = useEffectEvent((key: string) => onWrong(key ? (key.split(",") as DetailField[]) : []));
  useEffect(() => reportWrong(wrongKey), [wrongKey]);

  // Points are for a found customer with an account; the order uses the first cart
  // division with rewards on, as the database does.
  const pickedId = !addon && saved ? saved.id : null;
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
            {addon ? "Add-on, paid on its own" : summary(details, timezone)} · {count} {count === 1 ? "item" : "items"}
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
        ) : null}

        <div className={styles.step}>
          {groups.some((g) => g.method === "counter_handover") ? (
            <p className={styles.hint}>
              {groups.length > 1
                ? "Store items are handed over at the counter now."
                : "Handed over at the counter now."}
            </p>
          ) : null}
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
          {/* A new customer's email, kept with their record. */}
          {!addon && !saved && phone && info.can_create_customers ? (
            <Field label="Email" optional>
              <Input
                value={details.email}
                onChange={(e) => onDetails({ email: e.target.value })}
                type="email"
                autoComplete="off"
              />
            </Field>
          ) : null}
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
                  ? `${details.name.trim() || "The customer"} has ${program.balance.toLocaleString("en-US")} points.${code ? " Remove the code to use points." : ""}`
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
