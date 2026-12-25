"use client";

import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { Button, ConfirmDialog, Dialog, Field, Input, Money, Switch } from "@makola/ui";
import type { TotalsRow } from "@makola/ui/pos";
import {
  cartDivisions,
  customerOf,
  methodFor,
  toE164,
  type CheckoutInput,
  type OrderDetails,
  type PosCartLine,
} from "@/lib/pos/cart";
import {
  approveCutoff,
  customerPoints,
  placeOrder,
  quoteOrder,
  sellOrder,
  type PosFailure,
  type PosPoints,
} from "@/lib/pos/actions";
import { normalizeCode } from "@/lib/checkout/codes";
import { formatCents } from "@/lib/catalogue/paths";
import { settle as settleTenders, type Tender } from "@/lib/pos/tender";
import type { PosAddon, PosOrder, PosQuote, PosRegisterInfo } from "@/lib/pos/types";
import { savingLabel } from "./catalogue";
import { ApprovalDialog } from "./PosApproval";
import type { DetailField } from "./PosOrderDetails";
import styles from "./register.module.css";

/** How the customer pays now: everything taken in the tender window (ADR-109). */
export type Payment = readonly Tender[];

export interface OrderInput {
  readonly info: PosRegisterInfo;
  readonly lines: readonly PosCartLine[];
  /** Customer, pickup, order type, note, and the code or points. */
  readonly details: OrderDetails;
  readonly onDetails: (next: Partial<OrderDetails>) => void;
  /** Which of them stop the order, so their fields can be marked. */
  readonly onWrong: (fields: readonly DetailField[]) => void;
  readonly locked: boolean;
  /** Items added to an open order (ADR-080): its own ticket, paid on its own. */
  readonly addon: PosAddon | null;
  /** The sale's idempotency key: kept until the order is confirmed, on either side of the till. */
  readonly requestKey: string;
  /** What EBT SNAP pays in the tender window: it takes tax off the total. */
  readonly snapCents?: number;
  /** The sale may be paid now: `begin` found nothing against it. */
  readonly onReady?: () => void;
  readonly onNewKey: () => void;
  /** While the order is on its way, the cart must not change. */
  readonly onSending: (sending: boolean) => void;
  readonly onPlaced: (order: PosOrder, payment: Payment | null) => void;
  readonly onFailure: (failure: PosFailure) => void;
}

type Approval = NonNullable<CheckoutInput["cutoffApprovals"]>;

/**
 * What the Order and the Checkout side share about the sale on the screen (ADR-096): what stops
 * it, the server's total (ADR-005), its code or points, a late order's approval, and sending it,
 * with or without its payment. The idempotency key lives until the order is confirmed, so a retry
 * after an unknown outcome cannot send twice. `dialogs` must be rendered by the caller.
 */
export function useOrder({
  info,
  lines,
  details,
  onDetails,
  onWrong,
  locked,
  addon,
  requestKey: key,
  snapCents = 0,
  onReady,
  onNewKey,
  onSending,
  onPlaced,
  onFailure,
}: OrderInput) {
  const { orderType, saved, slot, code, useReward } = details;
  const [quoted, setQuoted] = useState<{ key: string; quote: PosQuote } | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  // What is missing is said once the cashier has tried to submit, not while they are still typing.
  const [tried, setTried] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [changedTo, setChangedTo] = useState<number | null>(null);
  // The payment a question was asked about, and one more count when the total must be asked again.
  const [asked, setAsked] = useState<Payment | "begin" | null>(null);
  // The cashier said the kitchen agreed to this late sale, before any money was taken.
  const [agreed, setAgreed] = useState(false);
  const [round, setRound] = useState(0);
  // A manager's cutoff approval belongs to one idempotency key: a new key drops it (ADR-062).
  const [approval, setApproval] = useState<Approval | null>(null);
  const [asking, setAsking] = useState<"confirm" | "approve" | null>(null);
  const [approving, setApproving] = useState(false);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  // One extra per order (ADR-079): a promo code, or a found customer's points.
  const [extras, setExtras] = useState(false);
  const [codeInput, setCodeInput] = useState("");
  const [savingNote, setSavingNote] = useState<{ tone: "info" | "bad"; text: string } | null>(null);
  const [points, setPoints] = useState<{ customerId: string; programs: PosPoints[] } | null>(null);

  const outlets = info.outlets;
  const groups = cartDivisions(lines).map((division) => {
    const outlet = outlets.find((o) => o.division_code === division)!;
    return { outlet, method: outlet ? methodFor(outlet, orderType) : null };
  });

  // ── What stops the order ──────────────────────────────────────────────────
  const problems: string[] = [];
  const wrong: DetailField[] = [];
  const atCounterOnly = groups.filter((g) => !g.method);
  if (atCounterOnly.length) {
    const names = atCounterOnly.map((g) => g.outlet?.division_name).join(" and ");
    problems.push(`${names} does not take call-in orders. Switch to Walk-in, or remove its items.`);
  }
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
    if (noName || !phone) problems.push("A call-in order needs the customer's name and phone number.");
    if (noName) wrong.push("name");
    if (!phone) wrong.push("phone");
  }
  const cannotServe = groups.filter((g) => slot && g.method === "pickup" && !g.outlet.slots.includes(slot));
  if (cannotServe.length) {
    const names = cannotServe.map((g) => g.outlet.division_name).join(" and ");
    problems.push(`${names} cannot take that pickup time. Choose another.`);
    wrong.push("pickup");
  }
  if (tried && !problems.length) setTried(false);
  const shownProblems = tried || quoteError ? problems : [];
  const wrongKey = shownProblems.length ? wrong.join(",") : "";
  const reportWrong = useEffectEvent((fields: string) => onWrong(fields ? (fields.split(",") as DetailField[]) : []));
  useEffect(() => reportWrong(wrongKey), [wrongKey]);

  // Past the last-order time (FR-P-13): whoever may override says so when submitting; anyone else
  // needs a manager's approval first, because the server gives no total without it.
  const late = groups.filter((g) => g.outlet && !g.outlet.open && !(g.method === "pickup" && slot));
  const lateText = `${late.map((g) => g.outlet.division_name).join(" and ")} ${late.length > 1 ? "are past their" : "is past its"} last-order time.`;
  const overridesAlone = late.length > 0 && late.every((g) => g.outlet.can_override_cutoff);
  const approved = approval?.key === key && late.every((g) => approval.byOutlet[g.outlet.id]) ? approval : null;
  const needsApproval = late.length > 0 && !overridesAlone && !approved;

  // Points are for a found customer with an account; the order uses the first cart
  // division with rewards on, as the database does.
  const pickedId = !addon && saved ? saved.id : null;
  const program =
    pickedId && points?.customerId === pickedId
      ? (lines.map((l) => points.programs.find((p) => p.division_id === l.divisionId)).find((p) => p !== undefined) ??
        null)
      : null;
  const enough = program !== null && program.balance >= program.reward_points;
  const rewardOn = useReward && enough && !code;

  const input: CheckoutInput = {
    locationId: info.location?.id ?? "",
    orderType,
    customer: addon ? null : customerOf(details),
    pickupAt: Object.fromEntries(outlets.map((o) => [o.division_id, slot])),
    note: details.note.trim() || null,
    confirmAfterCutoff: late.length > 0 && !needsApproval,
    cutoffApprovals: late.length > 0 && !overridesAlone ? approved : null,
    couponCode: code,
    useReward: rewardOn,
    snapCents,
    relatedOrderId: addon?.orderId ?? null,
  };
  // The customer changes the total only through a code or points; the note never does.
  const quoteInput: CheckoutInput = { ...input, note: null, customer: code || rewardOn ? input.customer : null };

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

  /** The code or the points were refused: drop them and say why; the order goes on without. */
  const dropSaving = (message: string) => {
    onDetails({ code: null, useReward: false });
    setSavingNote({ tone: "bad", text: message });
  };

  // ── The total, always the server's ────────────────────────────────────────
  const quoteKey = JSON.stringify([lines.map((l) => [l.key, l.quantity]), quoteInput, round]);
  const latest = useRef({ lines, outlets, quoteInput });
  useEffect(() => {
    latest.current = { lines, outlets, quoteInput };
  });
  /** Takes in a quote's answer; the quote, or null when there is none. */
  const settle = (at: string, result: Awaited<ReturnType<typeof quoteOrder>>): PosQuote | null => {
    if (result.ok) {
      setQuoted({ key: at, quote: result.quote });
      setQuoteError(null);
      const given = result.quote.code;
      if (given && !given.applied) {
        onDetails({ code: null });
        setSavingNote({
          tone: "info",
          text: `The offers on this order already save more than ${given.code}, so the code was not used.`,
        });
      }
      return result.quote;
    }
    if (result.saving) dropSaving(result.message);
    else if (result.locked || result.till) onFailure(result);
    else {
      setQuoted(null);
      setQuoteError(result.message);
    }
    return null;
  };
  const onQuote = useEffectEvent(settle);
  const onQuoteLost = useEffectEvent(() => setQuoteError("No connection. The total will update when it is back."));
  const empty = lines.length === 0;
  useEffect(() => {
    if (locked || needsApproval || empty) return;
    let cancelled = false;
    let again = 0;
    const timer = window.setTimeout(() => {
      const now = latest.current;
      void quoteOrder([...now.lines], [...now.outlets], now.quoteInput)
        .then((result) => {
          if (!cancelled) onQuote(quoteKey, result);
        })
        .catch(() => {
          if (cancelled) return;
          onQuoteLost();
          again = window.setTimeout(() => setRound((n) => n + 1), 3000);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearTimeout(again);
    };
  }, [quoteKey, locked, needsApproval, empty]);
  const quote = needsApproval || empty ? null : (quoted?.quote ?? null);

  // ── Submit ────────────────────────────────────────────────────────────────
  const send = async (confirmedTotal: number | null, payment: Payment | null) => {
    setPlacing(true);
    onSending(true);
    setPlaceError(null);
    setSavingNote(null);
    let expected = confirmedTotal ?? (quoted?.key === quoteKey ? quoted.quote.total_cents : null);
    try {
      if (expected === null) {
        // An item was tapped a moment ago: its total comes first.
        expected = settle(quoteKey, await quoteOrder([...lines], [...outlets], quoteInput))?.total_cents ?? null;
        if (expected === null) return;
      }
      if (payment && !settleTenders(expected, payment)) {
        setPlaceError(`The total is now ${formatCents(expected)}.`);
        return;
      }
      const result = payment
        ? await sellOrder([...lines], [...outlets], input, expected, key, [...payment])
        : await placeOrder([...lines], [...outlets], input, expected, key);
      if (result.ok) {
        onPlaced(result.order, payment);
      } else if (result.locked || result.till) {
        onFailure(result);
      } else if (result.saving) {
        // Nothing was created: the code or the points went stale; the re-quote shows the new total.
        dropSaving(result.message);
        onNewKey();
      } else if (result.approval) {
        // The approval expired (2 minutes) or was used: ask again; nothing was created.
        setApproval(null);
        setPlaceError(result.message);
      } else if (result.priceChangedTo !== undefined) {
        // Nothing was created; the confirmed resend gets a fresh key.
        onNewKey();
        if (payment) {
          // The new total is on the screen: the cashier says it and takes the payment again.
          setPlaceError(`Prices changed. The total is now ${formatCents(result.priceChangedTo)}.`);
          setRound((n) => n + 1);
        } else {
          setChangedTo(result.priceChangedTo);
        }
      } else {
        setPlaceError(result.message);
        onNewKey();
      }
    } catch {
      // Unknown outcome: keep the key, so tapping again cannot create a second order.
      setPlaceError(
        payment
          ? "We could not confirm the sale was saved. Try again: it is never saved twice."
          : "We could not confirm the order was sent. Tap Submit again: it will not be sent twice.",
      );
    } finally {
      setPlacing(false);
      onSending(false);
    }
  };

  /** Sends the order; with a payment, both are saved together (ADR-096). */
  const submit = (payment: Payment | null = null) => {
    if (problems.length) {
      setTried(true);
    } else if (late.length && !approved && !(agreed && overridesAlone)) {
      setApprovalError(null);
      setAsked(payment);
      setAsking(overridesAlone ? "confirm" : "approve");
    } else {
      void send(null, payment);
    }
  };

  /** Before the tender window opens: what is missing or late is settled before money is taken. */
  const begin = () => {
    if (problems.length) {
      setTried(true);
    } else if (late.length && !approved && !agreed) {
      setAsked("begin");
      setAsking("confirm");
    } else {
      onReady?.();
    }
  };

  const askApproval = async (manager: { username: string; password: string }) => {
    setApproving(true);
    setApprovalError(null);
    const result = await approveCutoff(
      key,
      late.map((g) => g.outlet.id),
      manager,
    ).catch((): PosFailure => ({ ok: false, message: "No connection." }));
    setApproving(false);
    if (result.ok) {
      // The total arrives now; the cashier reads it out, then submits.
      setApproval({ key, byOutlet: result.byOutlet });
      setAsking(null);
    } else if (result.locked || result.till) {
      onFailure(result);
    } else {
      setApprovalError(result.message);
    }
  };

  const applyCode = () => {
    const next = normalizeCode(codeInput);
    if (!next) {
      setSavingNote({ tone: "bad", text: "A code is 4 to 20 letters and numbers." });
      return;
    }
    setSavingNote(null);
    onDetails({ code: next, useReward: false });
  };

  const saving = quote ? quote.discount_cents - quote.offers_cents : 0;
  const totals: TotalsRow[] = quote
    ? [
        // Offers are already in the line prices, so the subtotal is after them (ADR-079).
        { label: "Subtotal", cents: quote.subtotal_cents - quote.offers_cents },
        ...(saving > 0 ? [{ label: savingLabel(quote), cents: saving, kind: "savings" as const }] : []),
        { label: "Tax", cents: quote.tax_cents },
        ...(quote.fee_cents > 0 ? [{ label: "Fees", cents: quote.fee_cents }] : []),
        { label: "Total", cents: quote.total_cents, kind: "total" as const },
      ]
    : [];
  const closeExtras = () => {
    setExtras(false);
    setSavingNote(null);
  };

  const dialogs: ReactNode = (
    <>
      <Dialog
        open={extras}
        onClose={closeExtras}
        title="Extras"
        size="sm"
        footer={
          <Button variant="primary" onClick={closeExtras}>
            Done
          </Button>
        }
      >
        <div className={styles.extrasBody}>
          <div>
            {code && quote?.code?.applied ? (
              <div className={styles.savingApplied}>
                <span>
                  Code <strong>{code}</strong> · −<Money cents={quote.code.amount_cents} />
                </span>
                <Button size="sm" onClick={() => onDetails({ code: null })}>
                  Remove
                </Button>
              </div>
            ) : (
              <form
                className={styles.codeRow}
                onSubmit={(event) => {
                  event.preventDefault();
                  applyCode();
                }}
              >
                <Field label="Promo code">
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
            {/* Its line is always there, so a refused code moves nothing. */}
            <p className={styles.codeNote} data-tone={savingNote?.tone} role="status">
              {extras ? savingNote?.text : null}
            </p>
          </div>
          {program ? (
            <Switch
              label={`Use ${program.reward_points.toLocaleString("en-US")} points for ${formatCents(program.reward_value_cents)} off`}
              hint={
                enough
                  ? `${program.balance.toLocaleString("en-US")} points.${code ? " Remove the code to use them." : ""}`
                  : `${program.balance.toLocaleString("en-US")} of ${program.reward_points.toLocaleString("en-US")} points.`
              }
              checked={rewardOn}
              disabled={!enough || code !== null}
              onChange={(e) => {
                setSavingNote(null);
                onDetails({ useReward: e.target.checked });
              }}
            />
          ) : null}
          {/* A new customer's email, kept with their record. */}
          {!addon && !saved && phone && info.can_create_customers ? (
            <Field label="Customer email">
              <Input
                value={details.email}
                onChange={(e) => onDetails({ email: e.target.value })}
                type="email"
                autoComplete="off"
              />
            </Field>
          ) : null}
        </div>
      </Dialog>

      <ApprovalDialog
        open={asking === "approve"}
        title="Approve a late order"
        description={`${lateText} This approves this order only.`}
        approveLabel="Approve"
        pending={approving}
        error={approvalError}
        onCancel={() => setAsking(null)}
        onApprove={(manager) => void askApproval(manager)}
      />

      <ConfirmDialog
        open={asking === "confirm"}
        title="Past the last-order time"
        body="Has the kitchen agreed to take this order? Your override is recorded."
        confirmLabel={asked ? "Yes, take payment" : "Yes, submit"}
        cancelLabel="Go back"
        tone="primary"
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          if (asked === "begin") {
            setAgreed(true);
            onReady?.();
          } else {
            void send(null, asked);
          }
        }}
      />

      <ConfirmDialog
        open={changedTo !== null}
        title="Prices changed"
        body={
          <>
            Tell the customer the new total before sending: <Money cents={changedTo ?? 0} />.
          </>
        }
        confirmLabel={`Submit at ${formatCents(changedTo ?? 0)}`}
        cancelLabel="Keep editing"
        tone="primary"
        onCancel={() => setChangedTo(null)}
        onConfirm={() => {
          const total = changedTo;
          setChangedTo(null);
          // A new key needs a new approval; the cashier asks for it with the button.
          if (total !== null && !needsApproval) void send(total, null);
        }}
      />
    </>
  );

  return {
    quote,
    /** The total on the screen is not this cart's yet: the server is still working it out. */
    settling: !empty && quoted?.key !== quoteKey,
    totals,
    problems: shownProblems,
    error: placeError,
    clearError: () => setPlaceError(null),
    quoteError: quoteError && !shownProblems.length && !needsApproval ? quoteError : null,
    savingNote: extras ? null : savingNote,
    needsApproval,
    lateText,
    placing,
    submit,
    begin,
    openExtras: () => setExtras(true),
    /** A code or points are used; or the customer has points they could use. */
    extraUsed: code !== null || rewardOn,
    canUsePoints: enough && !rewardOn && !code,
    dialogs,
  };
}
