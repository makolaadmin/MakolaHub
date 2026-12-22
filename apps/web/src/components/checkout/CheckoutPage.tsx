import { randomUUID } from "node:crypto";
import { ShoppingBag } from "lucide-react";
import { createEphemeralClient } from "@makola/auth/server";
import { getCustomer } from "@/lib/auth/customer";
import { readCartLines, viewCart } from "@/lib/cart/cart";
import { lineKey } from "@/lib/cart/codec";
import { STRIPE_MINIMUM_CENTS } from "@/lib/payments/config";
import { stripeConfig } from "@/lib/payments/stripe";
import {
  kitchenCardPayment,
  kitchenDivisionId,
  kitchenPickupTimes,
  kitchenRewards,
  pickupLocation,
  quoteKitchen,
  splitKitchenLines,
} from "@/lib/checkout/checkout";
import { KitchenShell, kitchenFrameProps } from "@/components/kitchen/KitchenShell";
import { CheckoutForm, type CheckoutLine } from "./CheckoutForm";
import styles from "./checkout.module.css";
import { turnstileSiteKey } from "@/lib/security/turnstile";
import { getAppUrl } from "@makola/config";

/**
 * Kitchen checkout (UI_UX §5.8, FR-C-14…20), inside the Kitchen frame. Every
 * amount shown comes from `api.quote_cart`; the form posts only choices and the
 * total it showed. Photos and option names come from the catalogue.
 */
export async function CheckoutPage() {
  const [customer, lines, times] = await Promise.all([getCustomer(), readCartLines(), kitchenPickupTimes()]);
  const { kitchen, other } = await splitKitchenLines(lines);

  if (kitchen.length === 0 || !times) {
    return (
      <CheckoutEmpty
        title={times ? "Your cart has no Kitchen dishes" : "Online ordering is closed"}
        body={
          times
            ? "Add a dish from the menu, then come back here to choose your pickup time."
            : "The Kitchen is not taking online orders right now. You can still order at the counter."
        }
        link="Browse the menu"
      />
    );
  }

  // ASAP when the Kitchen is open; otherwise the first pickup slot.
  const initialWhen = times.asap ? "asap" : (times.slots[0] ?? null);
  const client = customer?.client ?? createEphemeralClient();
  const quoted = initialWhen
    ? await quoteKitchen(client, {
        divisionId: await kitchenDivisionId(),
        lines: kitchen,
        scheduledFor: initialWhen === "asap" ? null : initialWhen,
      })
    : null;
  if (!quoted?.ok || !initialWhen) {
    return (
      <CheckoutEmpty
        title="Checkout is not available"
        body={quoted && !quoted.ok ? quoted.message : "There are no pickup times in the next few days."}
        link="Back to the menu"
      />
    );
  }
  const [location, frame, view, card, rewards] = await Promise.all([
    pickupLocation(quoted.quote.locationId),
    kitchenFrameProps(),
    viewCart(kitchen),
    kitchenCardPayment(stripeConfig().configured, quoted.quote.totalCents, STRIPE_MINIMUM_CENTS),
    customer ? kitchenRewards(customer.client) : null,
  ]);

  // The quote returns its lines in the cart's order; the cart view adds each dish's photo and option names.
  const viewByKey = new Map(view.groups.flatMap((g) => g.lines).map((l) => [l.key, l]));
  const orderLines: CheckoutLine[] = quoted.quote.lines.map((line, index) => {
    const cartLine = kitchen[index];
    const seen = cartLine ? viewByKey.get(lineKey(cartLine)) : undefined;
    return {
      name: line.name,
      variant: seen ? seen.variantName : line.variantName !== "Regular" ? line.variantName : null,
      options: seen?.modifiers ?? line.modifiers,
      quantity: line.quantity,
      cents: line.lineSubtotalCents,
      imageUrl: seen?.imageUrl ?? null,
    };
  });

  return (
    <CheckoutForm
      frame={frame}
      idempotencyKey={randomUUID()}
      quote={quoted.quote}
      lines={orderLines}
      times={times}
      initialWhen={initialWhen}
      location={location}
      storeLines={other}
      card={card}
      signedIn={customer ? { name: customer.displayName ?? "", email: customer.email ?? "" } : null}
      turnstileSiteKey={customer ? null : turnstileSiteKey()}
      legal={{ terms: getAppUrl("landing", "/terms"), privacy: getAppUrl("landing", "/privacy") }}
      rewards={rewards}
    />
  );
}

function CheckoutEmpty({ title, body, link }: { title: string; body: string; link: string }) {
  return (
    <KitchenShell selected="checkout">
      <main className={styles.emptyPage}>
        <div className={styles.emptyCard}>
          <span className={styles.emptyIcon} aria-hidden="true">
            <ShoppingBag />
          </span>
          <h1>{title}</h1>
          <p>{body}</p>
          <a className={styles.emptyLink} href="/">
            {link}
          </a>
        </div>
      </main>
    </KitchenShell>
  );
}
