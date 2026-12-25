"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe, type Appearance } from "@stripe/stripe-js";
import { Clock, CreditCard, LockKeyhole, ShoppingBag } from "lucide-react";
import { Notice } from "@makola/ui";
import styles from "./checkout.module.css";
import pay from "./pay.module.css";

export interface PayLine {
  readonly name: string;
  readonly options: string;
  readonly quantity: number;
  readonly cents: number;
}

interface Props {
  orderRef: string;
  displayNumber: string;
  publishableKey: string;
  clientSecret: string;
  /** When the order is cancelled if still unpaid (ISO). */
  expiresAt: string;
  timeZone: string;
  totals: { subtotalCents: number; discountCents: number; feeCents: number; taxCents: number; totalCents: number };
  lines: readonly PayLine[];
}

const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);

/** Stripe's form in the storefront's colours, type and radius (UI_UX §5.8). */
const APPEARANCE: Appearance = {
  theme: "stripe",
  variables: {
    colorPrimary: "#191919",
    colorText: "#191919",
    colorTextSecondary: "#606060",
    colorDanger: "#b42318",
    colorBackground: "#ffffff",
    borderRadius: "10px",
    fontFamily: "Figtree, system-ui, sans-serif",
    fontSizeBase: "16px",
    spacingUnit: "4px",
  },
  rules: {
    ".Input": { border: "1px solid #d6d6d6", boxShadow: "none" },
    ".Input:focus": { border: "1px solid #191919", boxShadow: "0 0 0 1px #191919" },
    ".Tab": { border: "1px solid #e4e4e4", boxShadow: "none" },
    ".Tab--selected": { border: "1px solid #191919", boxShadow: "0 0 0 1px #191919" },
    ".Label": { fontWeight: "600" },
  },
};

/**
 * Pay for a Pay now order (ADR-074): Stripe's Payment Element (cards, Apple Pay,
 * Google Pay) inside the storefront shell, laid out like checkout, with the one red
 * action. The amount is the order's database total; the browser only confirms the
 * PaymentIntent the server made. A declined card shows Stripe's message and can be
 * tried again.
 */
export function PayView(props: Props) {
  const stripePromise = useMemo(() => loadStripe(props.publishableKey), [props.publishableKey]);
  return (
    <Elements
      stripe={stripePromise}
      options={{
        clientSecret: props.clientSecret,
        appearance: APPEARANCE,
        fonts: [{ cssSrc: "https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&display=swap" }],
      }}
    >
      <PayForm {...props} />
    </Elements>
  );
}

function PayForm({ orderRef, displayNumber, expiresAt, timeZone, totals, lines }: Props) {
  const router = useRouter();
  const stripe = useStripe();
  const elements = useElements();
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problem = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) problem.current?.scrollIntoView({ block: "nearest" });
  }, [error]);
  const [expired, setExpired] = useState(() => Date.parse(expiresAt) <= Date.now());
  const orderUrl = `/orders/${encodeURIComponent(orderRef)}`;
  const payBy = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(
    new Date(expiresAt),
  );

  useEffect(() => {
    const left = Date.parse(expiresAt) - Date.now();
    if (left <= 0) return;
    const timer = window.setTimeout(() => setExpired(true), left);
    return () => window.clearTimeout(timer);
  }, [expiresAt]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!stripe || !elements || pending || expired) return;
    setPending(true);
    setError(null);
    const result = await stripe.confirmPayment({
      elements,
      redirect: "if_required",
      confirmParams: { return_url: `${window.location.origin}${orderUrl}?placed=1` },
    });
    if (result.error) {
      // Declined or interrupted: nothing was charged; the customer can try again.
      setError(result.error.message ?? "The payment did not go through. Try again or use another card.");
      setPending(false);
      return;
    }
    router.push(`${orderUrl}?placed=1`);
  }

  return (
    <main className={styles.page}>
      <div className={styles.primary}>
        <h1 className="sr-only">Pay for order {displayNumber}</h1>
        <form id="pay-form" onSubmit={submit} className={styles.steps}>
          <section className={styles.step} aria-labelledby="pay-card">
            <header className={styles.stepHead}>
              <span className={styles.badge} aria-hidden="true">
                <CreditCard />
              </span>
              <h2 id="pay-card">Payment</h2>
              <span className={pay.due}>
                <Clock aria-hidden="true" />
                Pay by {payBy}
              </span>
            </header>
            <div className={styles.stepBody}>
              <div className={pay.element} data-ready={ready ? "" : undefined}>
                <PaymentElement
                  options={{ layout: "tabs", wallets: { applePay: "auto", googlePay: "auto" } }}
                  onReady={() => setReady(true)}
                />
              </div>
              <p className={pay.secure}>
                <LockKeyhole aria-hidden="true" />
                Paid securely through Stripe. Your card details never reach Makola. We start your order once it is paid.
              </p>
            </div>
          </section>

          <section className={styles.step} aria-labelledby="pay-order">
            <header className={styles.stepHead}>
              <span className={styles.badge} data-done="" aria-hidden="true">
                <ShoppingBag />
              </span>
              <h2 id="pay-order">Order {displayNumber}</h2>
            </header>
            <div className={styles.stepBody}>
              <ul className={styles.items}>
                {lines.map((line, index) => (
                  <li key={index} className={styles.item}>
                    <span className={styles.itemQty}>
                      {line.quantity}
                      <span aria-hidden="true">×</span>
                      <span className="sr-only"> of</span>
                    </span>
                    <span className={styles.itemText}>
                      <span className={styles.itemName}>{line.name}</span>
                      {line.options ? <span className={styles.itemOptions}>{line.options}</span> : null}
                    </span>
                    <span className={styles.itemPrice}>{money(line.cents)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </form>
      </div>

      <section className={styles.summary} aria-labelledby="pay-summary">
        <h2 id="pay-summary" className="sr-only">
          Order summary
        </h2>
        <dl className={styles.totals}>
          <div>
            <dt>Subtotal</dt>
            <dd>{money(totals.subtotalCents)}</dd>
          </div>
          {totals.discountCents ? (
            <div data-kind="savings">
              <dt>Savings</dt>
              <dd>−{money(totals.discountCents)}</dd>
            </div>
          ) : null}
          {totals.feeCents ? (
            <div>
              <dt>Fees</dt>
              <dd>{money(totals.feeCents)}</dd>
            </div>
          ) : null}
          <div>
            <dt>Tax</dt>
            <dd>{money(totals.taxCents)}</dd>
          </div>
          <div data-kind="total">
            <dt>Total</dt>
            <dd>{money(totals.totalCents)}</dd>
          </div>
        </dl>
        {/* Beside the button that was pressed: on a phone the top of the page is out of sight. */}
        <div ref={problem}>
          {expired ? (
            <Notice tone="bad" live>
              The time to pay is over, so this order will be cancelled. Nothing was charged.{" "}
              <a href={orderUrl}>See your order</a>
            </Notice>
          ) : error ? (
            <Notice tone="bad" live>
              {error}
            </Notice>
          ) : null}
        </div>
        <button
          type="submit"
          form="pay-form"
          className={styles.place}
          disabled={!stripe || !ready || pending || expired}
          aria-busy={pending || undefined}
        >
          {pending ? (
            <>
              <span className={styles.spin} aria-hidden="true" />
              Paying…
            </>
          ) : (
            <>
              <span>Pay</span>
              <span className={styles.placeTotal}>{money(totals.totalCents)}</span>
            </>
          )}
        </button>
        <a className={pay.later} href={orderUrl}>
          Not now: see your order
        </a>
      </section>
    </main>
  );
}
