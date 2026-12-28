import {
  ArrowLeft,
  Check,
  ChefHat,
  CircleCheckBig,
  CircleX,
  ClipboardCheck,
  CreditCard,
  ReceiptText,
  ShoppingBag,
  ShoppingBasket,
  PackageCheck,
  Store,
  Utensils,
} from "lucide-react";
import { Notice } from "@makola/ui";
import { cancelOrder } from "@/lib/checkout/actions";
import type { DivisionCode } from "@/lib/catalogue/paths";
import { countedSize } from "@/lib/catalogue/pieces";
import { PART_NAME } from "@/lib/catalogue/shop";
import { AutoRefresh } from "./AutoRefresh";
import { ShowAll } from "./ShowAll";
import styles from "./order.module.css";

/** Lines shown, of each part, before "Show all" in Your order. */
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
  /** What the order costs now: cancelled parts and items taken out are not paid for (ADR-090). */
  owed_cents?: number;
  /** Still to pay: owed less what was paid and not refunded. */
  due_cents?: number;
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
    division_code: DivisionCode;
    method: string;
    status: string;
    scheduled_for: string | null;
    ready_estimate: string | null;
    ready_at: string | null;
    total_cents?: number;
    owed_cents?: number;
    /** Why the part was cancelled; only while it is. */
    cancel_reason?: string | null;
    items: Array<{
      name: string;
      variant_name: string | null;
      pieces?: number | null;
      quantity: number;
      line_subtotal_cents: number;
      line_total_cents?: number;
      /** Taken out by staff (ADR-090): some units, or a weighed line whole; quantity 0 when nothing. */
      removed?: { quantity: number; total_cents: number; reason: string | null };
      modifiers: string[];
    }>;
  }>;
}

const STEPS = [
  { key: "placed", label: "Placed", Icon: ReceiptText },
  { key: "accepted", label: "Accepted", Icon: ClipboardCheck },
  { key: "preparing", label: "Preparing", Icon: ChefHat },
  { key: "ready", label: "Ready", Icon: ShoppingBag },
  { key: "completed", label: "Picked up", Icon: Utensils },
] as const;

const STEP_OF: Record<string, number> = { held: 0, pending: 0, accepted: 1, preparing: 2, ready: 3, completed: 4 };

const HEADLINE: Record<string, string> = {
  held: "Scheduled",
  pending: "Waiting to be accepted",
  accepted: "Accepted",
  preparing: "Being prepared",
  ready: "Ready for pickup",
  completed: "Picked up",
  cancelled: "Cancelled",
};

/** The Store packs what the Kitchen prepares. */
const stepsFor = (division: DivisionCode) =>
  division === "store"
    ? STEPS.map((s) =>
        s.key === "preparing"
          ? { ...s, label: "Packing", Icon: ShoppingBasket }
          : s.key === "completed"
            ? { ...s, Icon: PackageCheck }
            : s,
      )
    : STEPS;
const headline = (status: string, division: DivisionCode | null) => {
  if (division === "store" && status === "preparing") return "Being packed";
  return HEADLINE[status] ?? status;
};

/**
 * The order as a whole (ADR-083): the customer comes once, so it is as far along as its
 * slowest part that is not cancelled.
 */
function overall(groups: CustomerOrder["groups"]): { status: string; active: CustomerOrder["groups"] } {
  const active = groups.filter((g) => g.status !== "cancelled");
  const slowest = [...active].sort((a, b) => (STEP_OF[a.status] ?? 0) - (STEP_OF[b.status] ?? 0))[0];
  return { status: slowest?.status ?? "cancelled", active };
}

const latest = (times: (string | null | undefined)[]) => {
  const known = times.flatMap((t) => (t ? [Date.parse(t)] : []));
  return known.length > 0 ? new Date(Math.max(...known)) : null;
};

const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);

type Item = CustomerOrder["groups"][number]["items"][number];

/**
 * What is left of a line (ADR-090): its units less those taken out, and its price for them.
 * A line taken out whole is `gone`.
 */
function leftOf(item: Item): { quantity: number; removed: number; gone: boolean; cents: number } {
  const quantity = Number(item.quantity);
  const removed = Number(item.removed?.quantity ?? 0);
  const left = Math.max(0, quantity - removed);
  const gone = removed > 0 && left === 0;
  const cents =
    removed > 0 && !gone ? Math.round((item.line_subtotal_cents * left) / quantity) : item.line_subtotal_cents;
  return { quantity: Number(left.toFixed(3)), removed: Number(removed.toFixed(3)), gone, cents };
}

interface Props {
  order: CustomerOrder;
  /** How the cancel form names the order: by reference (owner or this browser) or by the tracking token. */
  cancelBy: { ref: string } | { token: string };
  placed: boolean;
  cancelResult: "done" | "asked" | "failed" | null;
  /** Each division's collection deadline in minutes (ADR-052), for "Please collect by". */
  collectionMinutes: Partial<Record<DivisionCode, number>>;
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
  const { status, active } = overall(order.groups);
  const mixed = order.groups.length > 1;
  const only = mixed ? null : (order.groups[0]?.division_code ?? null);
  const scheduledFor = latest(active.map((g) => g.scheduled_for));
  const readyEstimate = latest(active.map((g) => g.ready_estimate ?? g.ready_at));
  const readyAt = status === "ready" ? latest(active.map((g) => g.ready_at)) : null;
  const cancelled = status === "cancelled";
  const live = !["completed", "cancelled"].includes(status);
  // Pay now (ADR-074): held until paid.
  const awaitingPayment = order.status === "awaiting_payment";
  const card = order.pay_online ? order.payment : null;
  const refunded = order.refunded_cents ?? 0;
  const firstName = order.contact_name?.split(/\s+/)[0];

  // ADR-052: from the later of ready and the chosen pickup time.
  const collectBy =
    status === "ready"
      ? earliest(
          active.flatMap((g) => {
            const minutes = collectionMinutes[g.division_code];
            const from = latest([g.ready_at, g.scheduled_for]);
            return g.status === "ready" && minutes && from ? [from.getTime() + minutes * 60_000] : [];
          }),
        )
      : null;

  // The one line under the headline: when, or where, or nothing.
  const statusLine =
    cancelled || awaitingPayment
      ? null
      : status === "completed"
        ? only === "kitchen"
          ? "Enjoy your meal."
          : "Thank you for shopping with us."
        : status === "ready"
          ? `At ${order.location.address_line1}`
          : scheduledFor
            ? `Pickup ${dayTime.format(scheduledFor)}`
            : readyEstimate
              ? `${mixed ? "Everything ready" : "Ready"} about ${time.format(readyEstimate)}`
              : null;

  const renderItem = (label: string, item: Item, index: number) => {
    const left = leftOf(item);
    const size =
      countedSize(left.gone ? item.quantity : left.quantity, item.variant_name, item.pieces) ??
      (item.variant_name !== "Regular" ? item.variant_name : null);
    const options = [size, ...item.modifiers].filter(Boolean).join(" · ");
    const reason = item.removed?.reason ? `: ${item.removed.reason}` : "";
    return (
      <li key={`${label}-${index}`} className={styles.item} data-removed={left.gone ? "" : undefined}>
        <span className={styles.itemQty}>
          {left.gone ? Number(item.quantity) : left.quantity}
          <span aria-hidden="true">×</span>
          <span className="sr-only"> of</span>
        </span>
        <span className={styles.itemText}>
          <span className={styles.itemName}>{item.name}</span>
          {options ? <span className={styles.itemOptions}>{options}</span> : null}
          {left.removed > 0 ? (
            <span className={styles.itemTaken}>
              {left.gone ? `Taken out${reason}` : `${left.removed} taken out${reason}`}
            </span>
          ) : null}
        </span>
        <span className={styles.itemPrice}>{money(left.cents)}</span>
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
              : `Pay ${money(order.due_cents ?? order.total_cents)} at pickup`;
  const payBy = awaitingPayment && card ? time.format(new Date(card.expires_at)) : null;
  // Items taken out or a part cancelled (ADR-090): the order costs less now.
  const owed =
    !cancelled && order.owed_cents !== undefined && order.owed_cents !== order.total_cents ? order.owed_cents : null;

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
                  ? "Your order is paid and on its way to us. We'll email your receipt; this page updates by itself."
                  : "Your order is in. We'll email your receipt; this page updates by itself."}
              </p>
            </div>
          </div>
        ) : (
          <h1 className="sr-only">Order {order.display_number}</h1>
        )}
        {cancelResult === "done" ? <Notice tone="good">Your order has been cancelled.</Notice> : null}
        {cancelResult === "asked" && !cancelled ? (
          <Notice tone="info">We have asked the shop to cancel this order. It takes a few seconds.</Notice>
        ) : null}
        {cancelResult === "failed" ? (
          <Notice tone="bad">This order can no longer be cancelled online. Please call us.</Notice>
        ) : null}

        <section className={styles.card} aria-labelledby="ov-status">
          <header className={styles.trackHead}>
            {cancelled ? (
              <span className={styles.badge} data-tone="bad" aria-hidden="true">
                <CircleX />
              </span>
            ) : null}
            <div className={styles.trackTitle}>
              <h2 id="ov-status">{awaitingPayment ? "Waiting for payment" : headline(status, only)}</h2>
              {statusLine ? <p>{statusLine}</p> : null}
            </div>
            {live ? (
              <span className={styles.live}>
                <span className={styles.liveDot} aria-hidden="true" />
                Live
              </span>
            ) : null}
          </header>
          <div className={styles.trackBody}>
            {cancelled ? (
              <p className={styles.cancelled}>
                {order.payment_status === "refunded"
                  ? "This order was cancelled and your payment was refunded. Refunds take 5–10 days to appear."
                  : order.payment_status === "paid" || order.payment_status === "partially_refunded"
                    ? card
                      ? "This order was cancelled. Your payment is being refunded."
                      : "This order was cancelled. Please contact us about your payment."
                    : card
                      ? "The payment was not completed, so this order was cancelled. Nothing was charged."
                      : "This order was cancelled. Nothing is owed."}
              </p>
            ) : awaitingPayment ? (
              <div className={styles.awaiting}>
                <p>
                  {payBy ? (
                    <>
                      Pay by <strong>{payBy}</strong> to send us your order.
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
              <>
                {order.groups.map((g) => (
                  <div key={g.label} className={styles.trail}>
                    {mixed ? (
                      <h3 className={styles.trailHead}>
                        <span>{PART_NAME[g.division_code]}</span>
                        <span>{headline(g.status, g.division_code)}</span>
                      </h3>
                    ) : null}
                    {g.status !== "cancelled" ? (
                      <Trail status={g.status} division={g.division_code} />
                    ) : g.cancel_reason ? (
                      <p className={styles.partNote}>{g.cancel_reason}</p>
                    ) : null}
                  </div>
                ))}
              </>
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
              {scheduledFor ? (
                <div className={styles.fact}>
                  <dt>Pickup at</dt>
                  <dd>
                    {dayTime.format(scheduledFor)}
                    <span className={styles.factNote}>Scheduled</span>
                  </dd>
                </div>
              ) : readyAt ? (
                <div className={styles.fact}>
                  <dt>Ready</dt>
                  <dd>Since {time.format(readyAt)}</dd>
                </div>
              ) : (
                <div className={styles.fact}>
                  <dt>Ready by</dt>
                  <dd>
                    {readyEstimate ? `About ${time.format(readyEstimate)}` : "—"}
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
            {order.groups.map((g) => (
              <div
                key={g.label}
                className={styles.part}
                data-cancelled={mixed && g.status === "cancelled" ? "" : undefined}
              >
                {mixed ? (
                  <h3 className={styles.partHead}>
                    <span>{PART_NAME[g.division_code]}</span>
                    <span>
                      {g.status === "cancelled"
                        ? "Cancelled"
                        : money(g.items.reduce((sum, item) => sum + leftOf(item).cents, 0))}
                    </span>
                  </h3>
                ) : null}
                <ul className={styles.items}>
                  {g.items.slice(0, LINES_SHOWN).map((item, index) => renderItem(g.label, item, index))}
                </ul>
                {g.items.length > LINES_SHOWN ? (
                  <ShowAll count={g.items.length}>
                    <ul className={`${styles.items} ${styles.rest}`}>
                      {g.items.slice(LINES_SHOWN).map((item, index) => renderItem(g.label, item, index))}
                    </ul>
                  </ShowAll>
                ) : null}
              </div>
            ))}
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
            <div data-kind="total" data-changed={owed !== null ? "" : undefined}>
              <dt>Total</dt>
              <dd>{money(order.total_cents)}</dd>
            </div>
            {owed !== null ? (
              <div data-kind="now">
                <dt>Now</dt>
                <dd>{money(owed)}</dd>
              </div>
            ) : null}
          </dl>
          <p className={styles.pay} data-cancelled={cancelled ? "" : undefined}>
            {payText}
          </p>
          {order.can_cancel ? (
            <form action={cancelOrder} className={styles.cancelForm}>
              {"ref" in cancelBy ? <input type="hidden" name="ref" value={cancelBy.ref} /> : null}
              {"token" in cancelBy ? <input type="hidden" name="token" value={cancelBy.token} /> : null}
              <button type="submit" className={styles.cancelButton}>
                Cancel order
              </button>
              <span className={styles.fine}>
                {order.cancel_until ? `Until ${time.format(new Date(order.cancel_until))}` : "Until we accept it"}
              </span>
            </form>
          ) : null}
        </div>
        <a className={styles.back} href="/">
          <ArrowLeft aria-hidden="true" />
          Back to the market
        </a>
      </aside>
    </main>
  );
}

/** One part's way from placed to picked up. */
function Trail({ status, division }: { status: string; division: DivisionCode }) {
  const step = STEP_OF[status] ?? -1;
  return (
    <div
      className={styles.track}
      data-step={step}
      data-moving={["pending", "accepted", "preparing"].includes(status) ? "" : undefined}
    >
      <span className={styles.rail} aria-hidden="true">
        <span className={styles.railFill} />
        <span className={styles.railNext} />
      </span>
      <ol className={styles.steps} aria-label={`${PART_NAME[division]} progress`}>
        {stepsFor(division).map(({ key, label, Icon }, index) => {
          const state = index < step || status === "completed" ? "done" : index === step ? "current" : "todo";
          return (
            <li key={key} data-step={key} data-state={state} aria-current={state === "current" ? "step" : undefined}>
              <span className={styles.node} aria-hidden="true">
                {state === "done" ? <Check /> : <Icon />}
              </span>
              <span>{label}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const earliest = (times: number[]) => (times.length > 0 ? new Date(Math.min(...times)) : null);

/** "Visa", "Apple Pay"… for "Paid by Visa •••• 4242". */
function brandName(brand: string | null, wallet: string | null): string {
  const wallets: Record<string, string> = { apple_pay: "Apple Pay", google_pay: "Google Pay", link: "Link" };
  if (wallet && wallets[wallet]) return wallets[wallet];
  const names: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", amex: "Amex", discover: "Discover" };
  return brand ? (names[brand] ?? brand.charAt(0).toUpperCase() + brand.slice(1)) : "card";
}
