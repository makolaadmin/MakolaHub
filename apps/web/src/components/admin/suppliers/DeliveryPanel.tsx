"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, FileText, ScanLine, X } from "lucide-react";
import { formatCents, toCents } from "@makola/domain";
import { Badge, Button, Field, IconButton, Input, Money, Select } from "@makola/ui";
import {
  DELIVERY_STATUS_LABEL,
  DELIVERY_STATUS_TONE,
  newId,
  parseMoney,
  PAYMENT_METHOD_LABEL,
  PAYMENT_METHODS,
  type Delivery,
  type DeliveryLine,
  type DeliveryPayment,
  type PaymentMethod,
} from "@/lib/admin/deliveries";
import {
  cancelDelivery,
  checkDelivery,
  openDelivery,
  payDelivery,
  removeDeliveryPayment,
} from "@/lib/admin/delivery-actions";
import type { DeliveryActionResult } from "@/lib/admin/delivery-request";
import { costDiffers, costText } from "@/lib/admin/purchase-orders";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { formatQuantity } from "@/lib/admin/stock";
import { DateField } from "../DateField";
import { PanelSection, SidePanel } from "../SidePanel";
import { AddInvoicePanel } from "./AddInvoicePanel";
import styles from "./delivery.module.css";

type Doing = "look" | "details" | "pay" | "take_back" | "invoice" | { remove: DeliveryPayment };
type Problems = Partial<Record<string, string>>;
type Opened = { delivery: Delivery; links: Record<string, string> };

const money = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2));

/** A read worth keeping for the panel (usePreload): one that opened. */
export const deliveryOpened = (result: Awaited<ReturnType<typeof openDelivery>>) => result.ok;

/**
 * One delivery (ADR-112): the scan of its invoice, what arrived and what was paid. Those who pay
 * read the number, the total and the costs off the scan, which stays in view, and record what
 * they paid; a delivery recorded wrongly is taken back. A payment here is a record: no money moves.
 */
export function DeliveryPanel({
  id,
  supplier,
  load = openDelivery,
  timeZone,
  onClose,
  onSaved,
}: {
  id: string;
  /** The supplier's name, known to the page: the panel's title while the delivery loads. */
  supplier: string;
  /** The first read; the list passes one that may have started on hover. Saves read afresh. */
  load?: typeof openDelivery;
  timeZone: string;
  onClose: () => void;
  /** Something changed: the list behind it is read again. */
  onSaved: (message: string) => void;
}) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [doing, setDoing] = useState<Doing>("look");
  const [round, setRound] = useState(0);

  useEffect(() => {
    let live = true;
    (round === 0 ? load : openDelivery)(id).then(
      (result) => {
        if (!live) return;
        if (result.ok) setOpened({ delivery: result.delivery, links: result.links });
        else setFailed(result.error);
      },
      () => {
        if (live) setFailed("The delivery could not be opened.");
      },
    );
    return () => {
      live = false;
    };
  }, [id, round, load]);

  const saved = (message: string) => {
    setDoing("look");
    setRound((n) => n + 1);
    onSaved(message);
  };
  if (!opened) {
    return (
      <SidePanel
        wide
        className={styles.panel}
        title={<span className={styles.title}>{supplier}</span>}
        onClose={onClose}
      >
        {failed ? (
          <p className={styles.quiet} role="alert">
            {failed}
          </p>
        ) : (
          <PanelSection title="What arrived">
            <ul className={`${styles.lines} ${styles.ghost}`} aria-busy="true" aria-label="Loading the delivery">
              {[0, 1, 2].map((n) => (
                <li key={n}>
                  <span />
                  <span />
                  <span />
                </li>
              ))}
            </ul>
          </PanelSection>
        )}
      </SidePanel>
    );
  }
  const shared = { ...opened, timeZone, onClose, onSaved: saved, onBack: () => setDoing("look") };
  // Each has its own fields, started afresh from what was saved.
  if (doing === "details") return <Details {...shared} />;
  if (doing === "pay") return <Pay {...shared} />;
  if (doing === "invoice") {
    return (
      <AddInvoicePanel
        deliveryId={id}
        outletId={opened.delivery.outletId}
        supplier={opened.delivery.supplier}
        pagesThere={opened.delivery.files.length}
        onBack={() => setDoing("look")}
        onClose={onClose}
        onSaved={saved}
      />
    );
  }
  if (doing === "take_back") {
    return (
      <Reason
        {...shared}
        title="Take back this delivery?"
        body="Its items come off the stock again, and nothing is owed for it."
        action="Take back"
        done="The delivery was taken back."
        save={(reason) => cancelDelivery({ id, reason })}
      />
    );
  }
  if (typeof doing === "object") {
    const { remove } = doing;
    return (
      <Reason
        {...shared}
        title="Remove this payment?"
        body={`${formatCents(toCents(remove.amountCents))} is owed again.`}
        action="Remove"
        done="The payment was removed."
        save={(reason) => removeDeliveryPayment({ id: remove.id, reason })}
      />
    );
  }
  return <Look {...shared} onDo={setDoing} />;
}

interface Shared extends Opened {
  timeZone: string;
  onClose: () => void;
  onBack: () => void;
  onSaved: (message: string) => void;
}

/** The panel's frame: the same title, line and scan whatever is being done. */
function Frame({
  delivery,
  links,
  timeZone,
  onClose,
  footer,
  error,
  busy,
  children,
}: Shared & { footer: ReactNode; error?: string | null; busy?: boolean; children: ReactNode }) {
  const when = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <SidePanel
      wide
      className={styles.panel}
      title={
        <span className={styles.title}>
          {delivery.supplier}
          {delivery.status ? (
            <Badge tone={DELIVERY_STATUS_TONE[delivery.status]}>{DELIVERY_STATUS_LABEL[delivery.status]}</Badge>
          ) : null}
        </span>
      }
      description={
        <>
          {[DIVISION_WORDS[delivery.division].name, when.format(new Date(delivery.receivedAt)), delivery.who]
            .filter(Boolean)
            .join(" · ")}
          {delivery.order ? (
            <>
              {" · "}
              <Link href={`/purchase-orders/${delivery.order.id}`} className={styles.order} onClick={onClose}>
                {delivery.order.number}
              </Link>
            </>
          ) : null}
        </>
      }
      onClose={onClose}
      busy={busy}
      error={error}
      footer={footer}
    >
      <Scan delivery={delivery} links={links} />
      {children}
    </SidePanel>
  );
}

/** The invoice as it was scanned, one page at a time, wide enough to read. */
function Scan({ delivery, links }: Opened) {
  const [at, setAt] = useState(0);
  const { files } = delivery;
  if (!files.length) return null;
  const path = files[at] ?? files[0]!;
  const link = links[path];
  return (
    <section className={styles.scan} aria-label="Invoice">
      <div className={styles.scanBar}>
        {files.length > 1 ? (
          <span className={styles.scanPages}>
            {files.map((file, i) => (
              <button
                key={file}
                type="button"
                aria-label={`Page ${i + 1}`}
                aria-pressed={i === at}
                onClick={() => setAt(i)}
              >
                {i + 1}
              </button>
            ))}
          </span>
        ) : null}
        {link ? (
          <a href={link} target="_blank" rel="noreferrer">
            Open
            <ExternalLink aria-hidden="true" />
          </a>
        ) : null}
      </div>
      <div className={styles.paper} key={path} tabIndex={0} role="group" aria-label={`Invoice page ${at + 1}`}>
        {!link ? (
          <p className={styles.quiet}>This page could not be loaded.</p>
        ) : path.endsWith(".pdf") ? (
          <a href={link} target="_blank" rel="noreferrer" className={styles.pdf}>
            <FileText aria-hidden="true" />
            Open the PDF
          </a>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- a short-lived private link
          <img src={link} alt={`Invoice, page ${at + 1}`} />
        )}
      </div>
    </section>
  );
}

function Look({ onDo, ...shared }: Shared & { onDo: (doing: Doing) => void }) {
  const { delivery, onClose } = shared;
  const { totalCents, paidCents, canPay, canCancel, status } = delivery;
  const active = status !== "cancelled";
  const left = totalCents === null ? null : totalCents - paidCents;
  const day = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
  return (
    <Frame
      {...shared}
      footer={
        <>
          {canCancel && active && !delivery.payments.length ? (
            <Button className={styles.first} onClick={() => onDo("take_back")}>
              Take back
            </Button>
          ) : null}
          {canPay && active ? <Button onClick={() => onDo("details")}>Invoice details</Button> : null}
          {canPay && active && left !== 0 ? (
            <Button variant="primary" onClick={() => onDo("pay")}>
              Record payment
            </Button>
          ) : (
            <Button onClick={onClose}>Done</Button>
          )}
        </>
      }
    >
      {delivery.cancelledReason ? <p className={styles.quiet}>Taken back: {delivery.cancelledReason}</p> : null}
      {active && delivery.files.length === 0 ? (
        <div className={styles.noInvoice}>
          <span>
            Invoice missing
            <small>No invoice was scanned when it came in.</small>
          </span>
          {delivery.canAddInvoice ? (
            <Button onClick={() => onDo("invoice")}>
              <ScanLine size={16} aria-hidden="true" />
              Add invoice
            </Button>
          ) : null}
        </div>
      ) : null}
      {canPay || delivery.invoiceNumber ? (
        <dl className={styles.sums}>
          <div>
            <dt>Invoice number</dt>
            <dd>{delivery.invoiceNumber ?? "—"}</dd>
          </div>
          {canPay ? (
            <>
              <div>
                <dt>Total</dt>
                <dd>{totalCents === null ? "—" : <Money cents={totalCents} />}</dd>
              </div>
              <div>
                <dt>Paid</dt>
                <dd>
                  <Money cents={paidCents} />
                </dd>
              </div>
              <div>
                <dt>Left to pay</dt>
                <dd>{left === null || !active ? "—" : <Money cents={left} />}</dd>
              </div>
            </>
          ) : null}
        </dl>
      ) : null}

      <PanelSection title="What arrived">
        <ul className={styles.lines}>
          {delivery.lines.map((line) => (
            <li key={line.id}>
              <span>
                {line.name}
                <small>{[line.size, !line.inStock && "Not in stock list"].filter(Boolean).join(" · ")}</small>
                <Expected line={line} cents={line.unitCostCents} />
              </span>
              <span>{formatQuantity(line.quantity, line.unit)}</span>
              <span className={styles.cost}>
                {line.unitCostCents === null ? null : (
                  <>
                    <Money cents={line.unitCostCents} /> {line.unit === "each" ? "each" : `per ${line.unit}`}
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      </PanelSection>

      {delivery.note ? (
        <PanelSection title="Note">
          <p className={styles.note}>{delivery.note}</p>
        </PanelSection>
      ) : null}

      {delivery.payments.length ? (
        <PanelSection title="Payments">
          <ul className={styles.payments}>
            {delivery.payments.map((payment) => (
              <li key={payment.id}>
                <span>
                  <Money cents={payment.amountCents} /> {PAYMENT_METHOD_LABEL[payment.method]}
                  <small>
                    {[
                      day.format(new Date(`${payment.paidOn}T00:00:00Z`)),
                      payment.reference,
                      payment.who,
                      payment.invoices > 1 && `one payment for ${payment.invoices} invoices`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                  <Pickup payment={payment} timeZone={shared.timeZone} />
                </span>
                {canPay && active ? (
                  <IconButton
                    label={`Remove the payment of ${formatCents(toCents(payment.amountCents))}`}
                    icon={<X />}
                    onClick={() => onDo({ remove: payment })}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </PanelSection>
      ) : null}
    </Frame>
  );
}

/** Where a check stands (ADR-134): kept at the shop, or collected and by whom. */
function Pickup({ payment, timeZone }: { payment: DeliveryPayment; timeZone: string }) {
  if (payment.waitingPickup) return <small className={styles.waiting}>Waiting for pickup</small>;
  if (!payment.pickedUpAt) return null;
  const day = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric" });
  return (
    <small>
      Picked up{payment.pickedUpName ? ` by ${payment.pickedUpName}` : ""} on {day.format(new Date(payment.pickedUpAt))}
    </small>
  );
}

/** What the purchase order expected it to cost (ADR-115), standing out when the invoice says something else. */
function Expected({ line, cents, always }: { line: DeliveryLine; cents: number | null; always?: boolean }) {
  const differs = costDiffers(line.orderedCostCents, cents);
  if (line.orderedCostCents === null || (!differs && !always)) return null;
  return (
    <small className={styles.expected} data-differs={differs ? "" : undefined}>
      Ordered at {costText(line.orderedCostCents, line.unit)}
    </small>
  );
}

/** Saves, puts a refusal at its field, or else beside the buttons. */
function useSave(onSaved: (message: string) => void) {
  const router = useRouter();
  const [problems, setProblems] = useState<Problems>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return {
    problems,
    error,
    pending,
    clear: (field: string) => setProblems((now) => ({ ...now, [field]: undefined })),
    save: (found: Problems, send: () => Promise<DeliveryActionResult>, message: string) => {
      setError(null);
      setProblems(found);
      if (Object.keys(found).length) return;
      start(async () => {
        const result = await send();
        if (!result.ok) {
          if (result.field) setProblems({ [result.field]: result.error });
          else setError(result.error ?? "Something went wrong.");
          return;
        }
        router.refresh();
        onSaved(message);
      });
    },
  };
}

function Buttons({
  onBack,
  pending,
  label,
  danger,
  onSave,
}: {
  onBack: () => void;
  pending: boolean;
  label: string;
  danger?: boolean;
  onSave: () => void;
}) {
  return (
    <>
      <Button onClick={onBack} disabled={pending}>
        Back
      </Button>
      <Button variant={danger ? "danger-solid" : "primary"} pending={pending} pendingLabel="Saving…" onClick={onSave}>
        {label}
      </Button>
    </>
  );
}

/** The number, the total and each cost, read off the scan above. */
function Details(shared: Shared) {
  const { delivery, onBack, onSaved } = shared;
  const { problems, error, pending, clear, save } = useSave(onSaved);
  const [number, setNumber] = useState(delivery.invoiceNumber ?? "");
  const [total, setTotal] = useState(money(delivery.totalCents));
  const [costs, setCosts] = useState<Record<string, string>>(() =>
    Object.fromEntries(delivery.lines.map((l) => [l.id, money(l.unitCostCents)])),
  );
  const lines = delivery.lines.map((l) => ({ line: l, cents: parseMoney(costs[l.id] ?? "") }));
  const sum = lines.reduce((all, { line, cents }) => all + Math.round((cents ?? 0) * line.quantity), 0);
  const totalCents = parseMoney(total);

  return (
    <Frame
      {...shared}
      busy
      error={error}
      footer={
        <Buttons
          onBack={onBack}
          pending={pending}
          label="Save"
          onSave={() => {
            const found: Problems = {};
            if (totalCents === undefined) found.total = "Like 125.50";
            for (const { line, cents } of lines) if (cents === undefined) found[line.id] = "Like 1.25";
            save(
              found,
              () =>
                checkDelivery({
                  id: delivery.id,
                  invoiceNumber: number,
                  totalCents: totalCents ?? null,
                  costs: lines.map(({ line, cents }) => ({ id: line.id, cents: cents ?? null })),
                }),
              "The invoice details were saved.",
            );
          }}
        />
      }
    >
      <PanelSection title="Invoice details">
        <div className={styles.pair}>
          <Field label="Invoice number" error={problems.invoice}>
            <Input
              maxLength={60}
              autoComplete="off"
              value={number}
              onChange={(e) => {
                setNumber(e.target.value);
                clear("invoice");
              }}
            />
          </Field>
          <Field label="Invoice total" error={problems.total}>
            <Input
              prefix="$"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={total}
              onChange={(e) => {
                setTotal(e.target.value);
                clear("total");
              }}
            />
          </Field>
        </div>
      </PanelSection>
      <PanelSection title="Costs">
        <ul className={styles.costs}>
          {delivery.lines.map((line) => (
            <li key={line.id}>
              <span>
                {line.name}
                <small>{[line.size, formatQuantity(line.quantity, line.unit)].filter(Boolean).join(" · ")}</small>
                <Expected line={line} cents={parseMoney(costs[line.id] ?? "") ?? null} always />
              </span>
              <Field label={line.unit === "each" ? "Cost each" : `Cost per ${line.unit}`} error={problems[line.id]}>
                <Input
                  aria-label={`${line.unit === "each" ? "Cost each" : `Cost per ${line.unit}`}, ${line.name}`}
                  prefix="$"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  value={costs[line.id] ?? ""}
                  onChange={(e) => {
                    setCosts({ ...costs, [line.id]: e.target.value });
                    clear(line.id);
                  }}
                />
              </Field>
            </li>
          ))}
        </ul>
        {/* Tax and delivery charges make the two differ, so it is shown and never refused. */}
        <p className={styles.sum}>
          Items add up to <Money cents={sum} />
        </p>
      </PanelSection>
    </Frame>
  );
}

function Pay(shared: Shared) {
  const { delivery, timeZone, onBack, onSaved } = shared;
  const { problems, error, pending, clear, save } = useSave(onSaved);
  const [id] = useState(newId);
  const [today] = useState(() => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date()));
  const known = delivery.totalCents;
  const [total, setTotal] = useState(money(known));
  const [amount, setAmount] = useState(known === null ? "" : money(known - delivery.paidCents));
  const [method, setMethod] = useState<PaymentMethod | "">("");
  const [paidOn, setPaidOn] = useState(today);
  const [reference, setReference] = useState("");
  const totalCents = parseMoney(total);
  const amountCents = parseMoney(amount);

  return (
    <Frame
      {...shared}
      busy
      error={error}
      footer={
        <Buttons
          onBack={onBack}
          pending={pending}
          label="Save payment"
          onSave={() => {
            const found: Problems = {};
            if (!totalCents) found.total = "Enter the invoice total";
            if (!amountCents) found.amount = "Enter what was paid";
            else if (totalCents && amountCents > totalCents - delivery.paidCents) {
              found.amount = "This is more than is owed";
            }
            if (!method) found.method = "Say how it was paid";
            save(
              found,
              () =>
                payDelivery({
                  id,
                  deliveryId: delivery.id,
                  totalCents: totalCents!,
                  amountCents: amountCents!,
                  method: method as PaymentMethod,
                  paidOn,
                  reference,
                }),
              `${formatCents(toCents(amountCents ?? 0))} paid to ${delivery.supplier}.`,
            );
          }}
        />
      }
    >
      <PanelSection title="Payment">
        <div className={styles.pair}>
          <Field label="Invoice total" required error={problems.total}>
            <Input
              prefix="$"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              readOnly={known !== null}
              value={total}
              onChange={(e) => {
                setTotal(e.target.value);
                clear("total");
              }}
            />
          </Field>
          <Field label="Amount paid" required error={problems.amount}>
            <Input
              prefix="$"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                clear("amount");
              }}
            />
          </Field>
          <Field label="Paid by" required error={problems.method}>
            <Select
              value={method}
              onChange={(e) => {
                setMethod(e.target.value as PaymentMethod);
                clear("method");
              }}
            >
              <option value="" disabled>
                Choose…
              </option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABEL[m]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Paid on" required error={problems.paid_on}>
            <DateField value={paidOn} onChange={setPaidOn} max={today} today={today} required aria-label="Paid on" />
          </Field>
          <Field label="Reference" className={styles.whole}>
            <Input
              maxLength={80}
              placeholder="Check number"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </Field>
        </div>
      </PanelSection>
    </Frame>
  );
}

function Reason({
  title,
  body,
  action,
  done,
  save: send,
  ...shared
}: Shared & {
  title: string;
  body: string;
  action: string;
  done: string;
  save: (reason: string) => Promise<DeliveryActionResult>;
}) {
  const { problems, error, pending, clear, save } = useSave(shared.onSaved);
  const [reason, setReason] = useState("");
  return (
    <Frame
      {...shared}
      busy
      error={error}
      footer={
        <Buttons
          onBack={shared.onBack}
          pending={pending}
          label={action}
          danger
          onSave={() =>
            save(reason.trim() ? ({} as Problems) : { reason: "Say what happened" }, () => send(reason), done)
          }
        />
      }
    >
      <PanelSection title={title} quiet>
        <p className={styles.ask}>{title}</p>
        <p className={styles.note}>{body}</p>
        <Field label="Reason" required error={problems.reason}>
          <Input
            maxLength={300}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              clear("reason");
            }}
          />
        </Field>
      </PanelSection>
    </Frame>
  );
}
