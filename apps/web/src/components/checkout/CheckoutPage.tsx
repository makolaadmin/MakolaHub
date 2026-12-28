import { randomUUID } from "node:crypto";
import type { ReactNode } from "react";
import { ShoppingBag } from "lucide-react";
import { createEphemeralClient } from "@makola/auth/server";
import { getCustomer } from "@/lib/auth/customer";
import { STRIPE_MINIMUM_CENTS } from "@/lib/payments/config";
import { stripeConfig } from "@/lib/payments/stripe";
import { cardPayment, checkoutCart, orderRewards, pickupLocation, quoteOrder } from "@/lib/checkout/checkout";
import { getAppUrl } from "@makola/config";
import { turnstileSiteKey } from "@/lib/security/turnstile";
import { checkoutKey, lineLabel, listNames } from "@/lib/checkout/cart-change";
import { CheckoutForm, type CheckoutLine } from "./CheckoutForm";
import { EditCartButton, FollowCart } from "./CartSync";
import styles from "./checkout.module.css";

/**
 * The checkout (UI_UX §5.8, FR-C-14…20, ADR-057): everything in the cart, one order and
 * one pickup. Every amount shown comes from `api.quote_cart`; the form posts only choices
 * and the total it showed. Photos and option names come from the catalogue.
 */
export async function CheckoutPage() {
  const [customer, cart] = await Promise.all([getCustomer(), checkoutCart()]);
  const { items, divisions, heldBack, pickup } = cart;
  // The page follows the cart: a change in the cart panel prices it again.
  const cartKey = checkoutKey(items.map((i) => i.view));
  const allKeys = [...items.map((i) => i.view), ...cart.stayingViews];
  const follow = <FollowCart shown={allKeys.map((v) => `${v.key}x${v.quantity}`).join("|")} />;
  const leftOut = cart.leftOut.map(lineLabel);

  // FR-C-13: a cart of lines that cannot be ordered is not empty; they are named, to take out.
  if (items.length === 0 && heldBack.length === 0 && leftOut.length > 0) {
    return (
      <CheckoutEmpty
        title="Nothing in your cart can be ordered"
        body={`${listNames(leftOut)} can't be ordered right now. Take ${leftOut.length === 1 ? "it" : "them"} out of your cart and choose something else.`}
        edit
      >
        {follow}
      </CheckoutEmpty>
    );
  }
  if (items.length === 0 || !pickup) {
    return (
      <CheckoutEmpty
        title={heldBack.length > 0 ? "Online ordering is closed" : "Your cart is empty"}
        body={
          heldBack.length > 0
            ? "We are not taking online orders right now. You can still order at the counter."
            : "Add a dish or some groceries, then come back here to choose your pickup time."
        }
      >
        {follow}
      </CheckoutEmpty>
    );
  }

  const short = items.find((i) => i.view.left !== null && i.view.quantity > i.view.left);
  if (short) {
    return (
      <CheckoutEmpty
        title={`Only ${short.view.left} left`}
        body={`Change how many ${short.view.name} are in your cart.`}
        edit
      >
        {follow}
      </CheckoutEmpty>
    );
  }

  // ASAP when everything can start now; otherwise the first time that suits every part.
  const initialWhen = pickup.asap ? "asap" : (pickup.slots[0] ?? null);
  const client = customer?.client ?? createEphemeralClient();
  const quoted = initialWhen
    ? await quoteOrder(client, { items, scheduledFor: initialWhen === "asap" ? null : initialWhen })
    : null;
  if (!quoted?.ok || !initialWhen) {
    // Paused, the database refuses every online order, for later too: no other time would help.
    if (pickup.paused) {
      return (
        <CheckoutEmpty
          title="Online ordering is paused"
          body="Your cart is saved. You can still order at the counter or call us."
        >
          {follow}
        </CheckoutEmpty>
      );
    }
    return (
      <CheckoutEmpty
        title="Checkout is not available"
        body={
          quoted && !quoted.ok
            ? quoted.message
            : divisions.length > 1
              ? "The Kitchen and the Store have no pickup time in common in the next few days. Order from one at a time."
              : "There are no pickup times in the next few days."
        }
        edit
      >
        {follow}
      </CheckoutEmpty>
    );
  }
  const [location, card, rewards] = await Promise.all([
    pickupLocation(quoted.quote.locationId),
    cardPayment(divisions, stripeConfig().configured, quoted.quote.totalCents, STRIPE_MINIMUM_CENTS),
    customer ? orderRewards(customer.client) : null,
  ]);

  // The quote returns its lines in the order they were sent; the cart adds photos and option names.
  const orderLines: CheckoutLine[] = quoted.quote.lines.map((line, index) => {
    const item = items[index];
    return {
      division: item?.division ?? "kitchen",
      name: line.name,
      variant: item ? item.view.variantName : line.variantName !== "Regular" ? line.variantName : null,
      options: item?.view.modifiers ?? line.modifiers,
      quantity: line.quantity,
      cents: line.lineSubtotalCents,
    };
  });

  return (
    <>
      {follow}
      <CheckoutForm
        cartKey={cartKey}
        idempotencyKey={randomUUID()}
        quote={quoted.quote}
        lines={orderLines}
        times={pickup}
        initialWhen={initialWhen}
        location={location}
        heldBack={heldBack}
        removed={cart.removed}
        leftOut={leftOut}
        card={card}
        signedIn={customer ? { name: customer.displayName ?? "", email: customer.email ?? "" } : null}
        turnstileSiteKey={customer ? null : turnstileSiteKey()}
        legal={{ terms: getAppUrl("landing", "/terms"), privacy: getAppUrl("landing", "/privacy") }}
        rewards={rewards}
      />
    </>
  );
}

function CheckoutEmpty({
  title,
  body,
  edit = false,
  children,
}: {
  title: string;
  body: string;
  /** The way out is in the cart, not back at the market. */
  edit?: boolean;
  children: ReactNode;
}) {
  return (
    <main className={styles.emptyPage}>
      {children}
      <div className={styles.emptyCard}>
        <span className={styles.emptyIcon} aria-hidden="true">
          <ShoppingBag />
        </span>
        <h1>{title}</h1>
        <p>{body}</p>
        {edit ? (
          <EditCartButton className={styles.emptyLink}>Open your cart</EditCartButton>
        ) : (
          <a className={styles.emptyLink} href="/">
            Back to the market
          </a>
        )}
      </div>
    </main>
  );
}
