"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge, Button, Field, Input, Select, Textarea, type BadgeTone } from "@makola/ui";
import { formatCents, formatDay, parseDollars } from "@/lib/admin/assets";
import {
  backWords,
  orderWords,
  REFUND_KIND_WORDS,
  REFUND_STATE_LABEL,
  returnLabel,
  returnWays,
  type Refund,
  type RefundState,
} from "@/lib/admin/finance";
import {
  findRefundOrder,
  recordCounterRefund,
  retryRefund,
  settleRefund,
  type CounterRefundOrder,
} from "@/lib/admin/finance-actions";
import { PanelSection, SidePanel } from "../SidePanel";
import styles from "./finance.module.css";

type Problems = Partial<Record<string, string>>;

export const STATE_TONE: Record<RefundState, BadgeTone> = {
  attention: "bad",
  open: "info",
  done: "neutral",
  canceled: "neutral",
};

function CodeField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  return (
    <Field label="Authenticator code" error={error}>
      <Input
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        placeholder="123456"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

/**
 * Record refund (ADR-114): money handed back at the counter. First the order, by its number;
 * then, in the same panel, the payment it comes off, how it went back, the amount, why, and
 * the authenticator code.
 */
export function RecordRefundPanel({
  location,
  onClose,
  onDone,
}: {
  location: { id: string; name: string };
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  const [number, setNumber] = useState("");
  const [order, setOrder] = useState<CounterRefundOrder | null>(null);
  const [paymentId, setPaymentId] = useState("");
  const [method, setMethod] = useState("");
  const [part, setPart] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [code, setCode] = useState("");
  const [problems, setProblems] = useState<Problems>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const payable = order?.payments.filter((p) => p.refundableCents > 0) ?? [];
  const payment = payable.find((p) => p.id === paymentId) ?? null;
  const ways = payment ? returnWays(payment.method) : [];

  const choose = (id: string, found = order) => {
    const next = found?.payments.find((p) => p.id === id);
    setPaymentId(id);
    setMethod(next ? returnWays(next.method)[0]! : "");
  };

  const find = () => {
    if (!number.trim()) return setProblems({ order: "Enter the order number" });
    start(async () => {
      setError(null);
      const result = await findRefundOrder({ locationId: location.id, order: number });
      if (!result.ok || !result.order) {
        if (result.field) setProblems({ [result.field]: result.error });
        else setError(result.error ?? "Something went wrong.");
        return;
      }
      setProblems({});
      setOrder(result.order);
      const first = result.order.payments.find((p) => p.refundableCents > 0);
      choose(first?.id ?? "", result.order);
    });
  };

  const save = () => {
    if (!payment) return;
    const cents = parseDollars(amount);
    const found: Problems = {};
    if (!cents) found.amount = "Enter the amount given back";
    else if (cents > payment.refundableCents) found.amount = `At most ${formatCents(payment.refundableCents)}`;
    if (reason.trim().length < 3) found.reason = "Say why it is given back";
    if (!/^\d{6}$/.test(code.replace(/\s/g, ""))) found.code = "Enter the 6-digit code";
    setProblems(found);
    if (Object.keys(found).length) return;
    start(async () => {
      setError(null);
      const result = await recordCounterRefund({
        paymentId: payment.id,
        method,
        amountCents: cents ?? null,
        reason,
        groupId: part || null,
        code,
      });
      if (!result.ok) {
        if (result.field) setProblems({ [result.field]: result.error });
        else setError(result.error ?? "Something went wrong.");
        return;
      }
      router.refresh();
      onDone(`${formatCents(cents ?? 0)} given back ${backWords(method)} on ${orderWords(order!)}.`);
    });
  };

  const edited = number !== "" || amount !== "" || reason !== "";

  return (
    <SidePanel
      className={styles.quiet}
      title="Record refund"
      description={order ? `${orderWords(order)} · ${formatCents(order.totalCents)}` : location.name}
      onClose={onClose}
      dismissOnBackdrop={!edited}
      error={error}
      footer={
        order && !payment ? (
          <Button onClick={() => setOrder(null)}>Back</Button>
        ) : order ? (
          <>
            <Button onClick={() => setOrder(null)}>Back</Button>
            <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={save}>
              Record refund
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" pending={pending} pendingLabel="Finding…" onClick={find}>
              Find order
            </Button>
          </>
        )
      }
    >
      {order ? (
        <PanelSection title="Refund" quiet>
          <div className={styles.fields}>
            {order.customer ? <p className={styles.line}>{order.customer}</p> : null}
            {payable.length === 0 ? (
              <p className={styles.line} role="status">
                {order.payments.length
                  ? "Everything the counter took on this order is given back."
                  : order.onlineCents > 0
                    ? "Paid online by card: refund it from the order."
                    : "The counter took no payment on this order."}
              </p>
            ) : (
              <>
                {payable.length > 1 ? (
                  <Field label="Payment" error={problems.payment}>
                    <Select value={paymentId} onChange={(e) => choose(e.target.value)}>
                      {payable.map((p) => (
                        <option key={p.id} value={p.id}>
                          {returnLabel(p.method)} · {formatCents(p.amountCents)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}
                {ways.length > 1 ? (
                  <Field label="Given back as" error={problems.method}>
                    <Select value={method} onChange={(e) => setMethod(e.target.value)}>
                      {ways.map((w) => (
                        <option key={w} value={w}>
                          {returnLabel(w)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : (
                  <p className={styles.line}>Given back {backWords(method)}</p>
                )}
                {order.parts.length > 1 ? (
                  <Field label="Part" error={problems.part}>
                    <Select value={part} onChange={(e) => setPart(e.target.value)}>
                      <option value="">Whole order</option>
                      {order.parts.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.division}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}
                <Field
                  label="Amount"
                  hint={payment ? `Up to ${formatCents(payment.refundableCents)}` : undefined}
                  error={problems.amount}
                >
                  <Input
                    inputMode="decimal"
                    autoComplete="off"
                    prefix="$"
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </Field>
                <Field label="Reason" error={problems.reason}>
                  <Textarea rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
                </Field>
                <CodeField value={code} onChange={setCode} error={problems.code} />
              </>
            )}
          </div>
        </PanelSection>
      ) : (
        <PanelSection title="Order" quiet>
          <Field label="Order number" error={problems.order}>
            <Input
              autoComplete="off"
              autoFocus
              maxLength={40}
              placeholder="5217 or MK-261224-5217"
              value={number}
              onChange={(e) => setNumber(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  find();
                }
              }}
            />
          </Field>
        </PanelSection>
      )}
    </SidePanel>
  );
}

const SETTLE_WAYS = ["cash", "direct_pay", "check"];

/**
 * One refund: its facts. A refund Stripe has not answered is tried again; one Stripe refused
 * is given back at the counter instead, which swaps the panel to the way and the code.
 */
export function RefundPanel({
  refund: r,
  onClose,
  onDone,
}: {
  refund: Refund;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  const [settling, setSettling] = useState(false);
  const [method, setMethod] = useState("cash");
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const refused = r.way === "online" && r.status === "failed";
  const unanswered = r.way === "online" && r.state === "attention" && !refused;

  const retry = () =>
    start(async () => {
      const result = await retryRefund({ id: r.id });
      if (!result.ok) return setError(result.error ?? "Something went wrong.");
      router.refresh();
      onDone("Sent to Stripe again.");
    });

  const settle = () => {
    if (!/^\d{6}$/.test(code.replace(/\s/g, ""))) return setProblem("Enter the 6-digit code");
    start(async () => {
      const result = await settleRefund({ id: r.id, method, code });
      if (!result.ok) {
        if (result.field === "code") return setProblem(result.error);
        return setError(result.error ?? "Something went wrong.");
      }
      router.refresh();
      onDone(`${formatCents(r.amountCents)} given back ${backWords(method)}.`);
    });
  };

  return (
    <SidePanel
      className={styles.quiet}
      title={`Refund of ${formatCents(r.amountCents)}`}
      description={`${orderWords(r)} · ${formatDay(r.day)}`}
      onClose={onClose}
      dismissOnBackdrop={!settling || !code}
      error={error}
      footer={
        settling ? (
          <>
            <Button onClick={() => setSettling(false)}>Back</Button>
            <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={settle}>
              Record refund
            </Button>
          </>
        ) : refused ? (
          <>
            <Button onClick={onClose}>Close</Button>
            <Button variant="primary" onClick={() => setSettling(true)}>
              Give back another way
            </Button>
          </>
        ) : unanswered ? (
          <>
            <Button onClick={onClose}>Close</Button>
            <Button variant="primary" pending={pending} pendingLabel="Sending…" onClick={retry}>
              Try again
            </Button>
          </>
        ) : (
          <Button onClick={onClose}>Close</Button>
        )
      }
    >
      {settling ? (
        <PanelSection title="Give back another way" quiet>
          <div className={styles.fields}>
            <Field label="Given back as">
              <Select value={method} onChange={(e) => setMethod(e.target.value)}>
                {SETTLE_WAYS.map((w) => (
                  <option key={w} value={w}>
                    {returnLabel(w)}
                  </option>
                ))}
              </Select>
            </Field>
            <CodeField
              value={code}
              onChange={(v) => {
                setCode(v);
                setProblem(undefined);
              }}
              error={problem}
            />
          </div>
        </PanelSection>
      ) : (
        <PanelSection title="Refund" quiet>
          <dl className={styles.facts}>
            <dt>State</dt>
            <dd>
              <Badge tone={STATE_TONE[r.state]} className={styles.badge}>
                {REFUND_STATE_LABEL[r.state]}
              </Badge>
            </dd>
            <dt>Order</dt>
            <dd>
              {r.groupId ? (
                <Link href={`/orders/${r.groupId}`} className={styles.orderLink}>
                  {orderWords(r)}
                </Link>
              ) : (
                orderWords(r)
              )}
              {r.part ? ` · ${r.part}` : ""}
            </dd>
            <dt>Given back</dt>
            <dd>
              {returnLabel(r.method)}
              {r.method !== r.paidWith ? ` · paid by ${returnLabel(r.paidWith).toLowerCase()}` : ""}
            </dd>
            <dt>Reason</dt>
            <dd>{r.reason ?? REFUND_KIND_WORDS[r.kind] ?? "—"}</dd>
            {r.failure && r.state !== "done" ? (
              <>
                <dt>Stripe</dt>
                <dd className={r.state === "attention" ? styles.short : undefined}>{r.failure}</dd>
              </>
            ) : null}
            {r.by ? (
              <>
                <dt>By</dt>
                <dd>{r.by}</dd>
              </>
            ) : null}
            {r.replaces ? (
              <>
                <dt>Replaces</dt>
                <dd>A refund Stripe refused</dd>
              </>
            ) : null}
          </dl>
        </PanelSection>
      )}
    </SidePanel>
  );
}
