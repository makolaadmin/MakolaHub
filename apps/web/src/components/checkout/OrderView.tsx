import { ArrowLeft, Check, ChefHat, CircleCheckBig, CircleX, CreditCard, ShoppingBag, Store } from "lucide-react";
import { Notice } from "@makola/ui";
import { cancelKitchenOrder } from "@/lib/checkout/actions";
import { AutoRefresh } from "./AutoRefresh";
import styles from "./order.module.css";

/** Lines shown before "Show all" in Your order. */
const LINES_SHOWN = 4;

/** The customer's view of an order (api.my_order / api.get_order_by_token, migration 0012). */
export interface CustomerOrder {
  order_ref: string;
  display_number: string;
  status: string;
  payment_status: string;
  placed_at: string;
  contact_name: string | null;
  customer_note: string | null;
  subtotal_cents: number;
  discount_cents: number;
  tax_cents: number;
  fee_cents?: number;
  total_cents: number;
  can_cancel: boolean;
  /** Pay now (ADR-074): the card payment, and what has been refunded. */
  pay_online?: boolean;
  payment?: {
    id: string;
    status: string;
    amount_cents: number;
    expires_at: string;
    provider_state: string | null;
    failure_message: string | null;
    card_brand: string | null;
    card_last4: string | null;
    wallet: string | null;
  } | null;
  refunded_cents?: number;
  cancel_until: string | null;
  location: {
    name: string;
    address_line1: string;
    city: string;
    region: string;
    postal_code: string;
    timezone: string;
  };
  groups: Array<{
    label: string;
    division: string;
    method: string;
    status: string;
    scheduled_for: string | null;
    ready_estimate: string | null;
    ready_at: string | null;
    items: Array<{
      name: string;
      variant_name: string | null;
      quantity: number;
      line_subtotal_cents: number;
      modifiers: string[];
    }>;
  }>;
}

const STEPS = [
  { key: "placed", label: "Placed" },
  { key: "accepted", label: "Accepted" },
  { key: "preparing", label: "Preparing" },
  { key: "ready", label: "Ready" },
  { key: "completed", label: "Picked up" },
] as const;

const STEP_OF: Record<string, number> = { held: 0, pending: 0, accepted: 1, preparing: 2, ready: 3, completed: 4 };

const HEADLINE: Record<string, string> = {
  held: "Scheduled",
  pending: "Waiting for the Kitchen to accept",
  accepted: "Accepted",
  preparing: "Being prepared",
  ready: "Ready for pickup",
  completed: "Picked up",
  cancelled: "Cancelled",
};

const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);

interface Props {
  order: CustomerOrder;
  /** How the cancel form names the order: by reference (owner or this browser) or by the tracking token. */
  cancelBy: { ref: string } | { token: string };
  placed: boolean;
  cancelResult: "done" | "failed" | null;
  /** The Kitchen's collection deadline in minutes (ADR-052), for "Please collect by". */
  collectionMinutes: number | null;
  /** The Pay page, for an order waiting for its online payment (only where this browser may pay). */
  payHref?: string;
}

export function OrderView({ order, cancelBy, placed, cancelResult, collectionMinutes, payHref }: Props) {
  const tz = order.location.timezone;
  const time = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });
  const dayTime = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const group = order.groups[0];
  const status = group?.status ?? order.status;
  const step = STEP_OF[status] ?? -1;
  const cancelled = status === "cancelled";
  const live = !["completed", "cancelled"].includes(status);
  // Pay now (ADR-074): held until paid.
  const awaitingPayment = order.status === "awaiting_payment";
  const card = order.pay_online ? order.payment : null;
  const refunded = order.refunded_cents ?? 0;
  const firstName = order.contact_name?.split(/\s+/)[0];

  // ADR-052: from the later of ready and the chosen pickup time.
  const collectBy =
    group?.status === "ready" && group.ready_at && collectionMinutes
      ? new Date(
          Math.max(Date.parse(group.ready_at), group.scheduled_for ? Date.parse(group.scheduled_for) : 0) +
            collectionMinutes * 60_000,
        )
      : null;

  const renderItem = ({ group: label, item }: (typeof items)[number], index: number) => {
    const options = [item.variant_name !== "Regular" ? item.variant_name : null, ...item.modifiers]
      .filter(Boolean)
      .join(" · ");
    return (
      <li key={`${label}-${index}`} className={styles.item}>
        <span className={styles.itemQty}>
          {Number(item.quantity)}
          <span aria-hidden="true">×</span>
          <span className="sr-only"> of</span>
        </span>
        <span className={styles.itemText}>
          <span className={styles.itemName}>{item.name}</span>
          {options ? <span className={styles.itemOptions}>{options}</span> : null}
        </span>
        <span className={styles.itemPrice}>{money(item.line_subtotal_cents)}</span>
      </li>
    );
  };
  const cardText = card?.card_last4
    ? `${brandName(card.card_brand, card.wallet)} •••• ${card.card_last4}`
    : card
      ? "card"
      : null;
  const payText =
    order.payment_status === "refunded"
      ? `Refunded ${money(refunded)}${cardText ? ` to your ${cardText}` : ""}`
      : order.payment_status === "partially_refunded"
        ? `Paid${cardText ? ` by ${cardText}` : ""} · ${money(refunded)} refunded`
        : order.payment_status === "paid"
          ? `Paid${cardText ? ` by ${cardText}` : ""}`
          : cancelled
            ? "Nothing to pay"
            : awaitingPayment
              ? "Waiting for payment"
              : `Pay ${money(order.total_cents)} at pickup`;
  const payBy = awaitingPayment && card ? time.format(new Date(card.expires_at)) : null;
  const items = order.groups.flatMap((g) => g.items.map((item) => ({ group: g.label, item })));

  return (
    <main className={styles.page}>
      <AutoRefresh active={live} seconds={15} />
      <div className={styles.primary}>
        {placed ? (
          <div className={styles.thanks} role="status">
            <span className={styles.thanksIcon} aria-hidden="true">
              <CircleCheckBig />
            </span>
            <div>
              <h1>Thank you{firstName ? `, ${firstName}` : ""}!</h1>
              <p>
                {order.payment_status === "paid" && card
                  ? "Your order is paid and on its way to the Kitchen. We'll email your receipt; this page updates by itself."
                  : "Your order is in. We'll email your receipt; this page updates by itself."}
              </p>
            </div>
          </div>
        ) : (
          <h1 className="sr-only">Order {order.display_number}</h1>
        )}
        {cancelResult === "done" ? <Notice tone="good">Your order has been cancelled.</Notice> : null}
        {cancelResult === "failed" ? (
          <Notice tone="bad">This order can no longer be cancelled online. Please call the Kitchen.</Notice>
        ) : null}

        <section className={styles.card} aria-labelledby="ov-status">
          <header className={styles.cardHead}>
            <span
              className={styles.badge}
              data-tone={cancelled ? "bad" : status === "ready" || status === "completed" ? "good" : undefined}
              aria-hidden="true"
            >
              {cancelled ? <CircleX /> : <ChefHat />}
            </span>
            <h2 id="ov-status">{awaitingPayment ? "Waiting for payment" : (HEADLINE[status] ?? status)}</h2>
            {live ? (
              <span className={styles.live}>
                <span className={styles.liveDot} aria-hidden="true" />
                Live
              </span>
            ) : null}
          </header>
          <div className={styles.cardBody}>
            {cancelled ? (
              <p className={styles.cancelled}>
                {order.payment_status === "refunded"
                  ? "This order was cancelled and your payment was refunded. Refunds take 5–10 days to appear."
                  : order.payment_status === "paid" || order.payment_status === "partially_refunded"
                    ? card
                      ? "This order was cancelled. Your payment is being refunded."
                      : "This order was cancelled. Please contact the Kitchen about your payment."
                    : card
                      ? "The payment was not completed, so this order was cancelled. Nothing was charged."
                      : "This order was cancelled. Nothing is owed."}
              </p>
            ) : awaitingPayment ? (
              <div className={styles.awaiting}>
                <p>
                  {payBy ? (
                    <>
                      Pay by <strong>{payBy}</strong> to send your order to the Kitchen.
                    </>
                  ) : null}
                  {card?.failure_message ? <> Your last try did not go through: {card.failure_message}</> : null}
                </p>
                {payHref ? (
                  <a className={styles.payLink} href={payHref}>
                    <CreditCard aria-hidden="true" />
                    Pay {money(order.total_cents)}
                  </a>
                ) : null}
              </div>
            ) : (
              <ol className={styles.progress} aria-label="Progress">
                {STEPS.map((s, index) => {
                  const state = index < step || status === "completed" ? "done" : index === step ? "current" : "todo";
                  return (
                    <li key={s.key} data-state={state} aria-current={state === "current" ? "step" : undefined}>
                      <span className={styles.dot}>{state === "done" ? <Check aria-hidden="true" /> : null}</span>
                      <span className={styles.stepLabel}>{s.label}</span>
                    </li>
                  );
                })}
              </ol>
            )}
            {collectBy ? (
              <p className={styles.collectBy}>
                Please collect by <strong>{time.format(collectBy)}</strong>. Orders not collected by then are cancelled.
              </p>
            ) : null}
          </div>
        </section>

        <section className={styles.card} aria-labelledby="ov-pickup">
          <header className={styles.cardHead}>
            <span className={styles.badge} aria-hidden="true">
              <Store />
            </span>
            <h2 id="ov-pickup">Pickup</h2>
          </header>
          <div className={styles.cardBody}>
            {/* The checkout's facts box (owner request, 2026-12-21). */}
            <dl className={styles.facts}>
              <div className={styles.fact}>
                <dt>Pickup from</dt>
                <dd>
                  {order.location.address_line1}, {order.location.city}, {order.location.region}{" "}
                  {order.location.postal_code}
                </dd>
              </div>
              {group?.scheduled_for ? (
                <div className={styles.fact}>
                  <dt>Pickup at</dt>
                  <dd>
                    {dayTime.format(new Date(group.scheduled_for))}
                    <span className={styles.factNote}>Scheduled</span>
                  </dd>
                </div>
              ) : group?.ready_at ? (
                <div className={styles.fact}>
                  <dt>Ready</dt>
                  <dd>Since {time.format(new Date(group.ready_at))}</dd>
                </div>
              ) : (
                <div className={styles.fact}>
                  <dt>Ready by</dt>
                  <dd>
                    {group?.ready_estimate ? `About ${time.format(new Date(group.ready_estimate))}` : "—"}
                    <span className={styles.factNote}>Approximate</span>
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </section>

        <section className={styles.card} aria-labelledby="ov-items">
          <header className={styles.cardHead}>
            <span className={styles.badge} aria-hidden="true">
              <ShoppingBag />
            </span>
            <h2 id="ov-items">Your order</h2>
          </header>
          <div className={styles.cardBody}>
            {/* Plain lines, as at checkout; long orders fold after four. */}
            <ul className={styles.items}>{items.slice(0, LINES_SHOWN).map(renderItem)}</ul>
            {items.length > LINES_SHOWN ? (
              <details className={styles.more}>
                <summary>Show all {items.length} items</summary>
                <ul className={styles.items}>{items.slice(LINES_SHOWN).map(renderItem)}</ul>
              </details>
            ) : null}
            {order.customer_note ? <p className={styles.note}>Your note: {order.customer_note}</p> : null}
          </div>
        </section>
      </div>

      <aside className={styles.side} aria-label="Order summary">
        <div className={styles.sideCard}>
          <div className={styles.number}>
            <span className={styles.numberLabel}>Order number</span>
            <span className={styles.numberValue}>{order.display_number}</span>
          </div>
          <dl className={styles.totals}>
            <div>
              <dt>Subtotal</dt>
              <dd>{money(order.subtotal_cents)}</dd>
            </div>
            {order.discount_cents ? (
              <div data-kind="savings">
                <dt>Savings</dt>
                <dd>−{money(order.discount_cents)}</dd>
              </div>
            ) : null}
            <div>
              <dt>Tax</dt>
              <dd>{money(order.tax_cents)}</dd>
            </div>
            <div data-kind="total">
              <dt>Total</dt>
              <dd>{money(order.total_cents)}</dd>
            </div>
          </dl>
          <p className={styles.pay} data-cancelled={cancelled ? "" : undefined}>
            {payText}
          </p>
          {order.can_cancel ? (
            <form action={cancelKitchenOrder} className={styles.cancelForm}>
              {"ref" in cancelBy ? <input type="hidden" name="ref" value={cancelBy.ref} /> : null}
              {"token" in cancelBy ? <input type="hidden" name="token" value={cancelBy.token} /> : null}
              <button type="submit" className={styles.cancelButton}>
                Cancel order
              </button>
              <span className={styles.fine}>
                {order.cancel_until
                  ? `Until ${time.format(new Date(order.cancel_until))}`
                  : "Until the Kitchen accepts it"}
              </span>
            </form>
          ) : null}
        </div>
        <a className={styles.back} href="/">
          <ArrowLeft aria-hidden="true" />
          Back to the menu
        </a>
        <p className={styles.ref}>
          {order.order_ref} · {dayTime.format(new Date(order.placed_at))}
        </p>
      </aside>
    </main>
  );
}

/** "Visa", "Apple Pay"… for "Paid by Visa •••• 4242". */
function brandName(brand: string | null, wallet: string | null): string {
  const wallets: Record<string, string> = { apple_pay: "Apple Pay", google_pay: "Google Pay", link: "Link" };
  if (wallet && wallets[wallet]) return wallets[wallet];
  const names: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", amex: "Amex", discover: "Discover" };
  return brand ? (names[brand] ?? brand.charAt(0).toUpperCase() + brand.slice(1)) : "card";
}
