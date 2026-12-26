import { shopHours, type Shop } from "../lib/shop/shop";
import type { ReaderSection } from "./reader";

/**
 * The questions at /faq on the main site. Answers say what the platform does today, in
 * step with the terms (content/legal.ts). The phone, address and hours come from Admin (ADR-107).
 * What depends on a switch is worded with "if" or points to the checkout, so it stays
 * true when the switch changes. At most four short questions a topic: a topic fits on
 * one screen without scrolling.
 */
const topic = (id: string, title: string, questions: NonNullable<ReaderSection["questions"]>): ReaderSection => ({
  id,
  title,
  blocks: [],
  questions,
});

const hoursLine = (shop: Shop) =>
  shopHours(shop, undefined, " to ")
    .map((g) => `${g.name ? `${g.name}: ` : ""}${g.rows.map((r) => `${r.days}, ${r.hours}.`).join(" ")}`)
    .join(" ");

export const faq = (shop: Shop): readonly ReaderSection[] => [
  topic("ordering-and-pickup", "Ordering and pickup", [
    {
      q: "How do I order online?",
      a: "Open Makola Kitchen, add dishes to your cart and check out. You can order as a guest or with an account.",
    },
    {
      q: "Can I choose a pickup time?",
      a: "Yes. Ask for your order as soon as possible, or choose one of the later times offered at checkout.",
    },
    {
      q: "How do I know when it is ready?",
      a: "We email you when your order is ready. You can also follow it on your order's page.",
    },
    {
      q: "Do you deliver, or sell groceries online?",
      a: "Not yet. Online orders are for pickup from Makola Kitchen. For groceries, visit the market.",
    },
  ]),
  topic("payment-and-refunds", "Payment and refunds", [
    {
      q: "How do I pay?",
      a: "By cash or card when you collect your order. If online payment is available, you will see it at checkout. Sales tax is added there too.",
    },
    {
      q: "Can I cancel my order?",
      a: `For a short time after you order, you may be able to cancel it on your order's page. If you no longer see that option, call us right away${shop.phone ? ` at ${shop.phone.display}` : ""}.`,
    },
    {
      q: "Something is wrong with my order. What do I do?",
      a: "Call us or speak to us at the counter, and we will work with you to put it right. A refund for a card payment made online goes back to the same card.",
    },
    {
      q: "What if I am running late?",
      a: "Call us. Your order's page shows the time to collect it by. An order not collected by then is cancelled.",
    },
  ]),
  topic("account-and-rewards", "Account and rewards", [
    {
      q: "Is it one account for every Makola site?",
      a: "Yes. The same account works on the main site, Makola Kitchen and Makola Store.",
    },
    {
      q: "I forgot my password.",
      a: "Choose “Forgot your password?” when you sign in. We will email you a link to set a new one.",
    },
    {
      q: "How do promo codes and points work?",
      a: "Enter a promo code at checkout. When the rewards program is running, you earn points on orders you place while signed in. Makola Kitchen and Makola Store share one rewards program, so your points build up and can be used at either. An order can take one code or one reward, not both.",
    },
    {
      q: "How do I close my account?",
      a: `Ask us at the market${shop.phone ? ` or call ${shop.phone.display}` : ""}. We may need to check who you are, and to keep some records of past orders.`,
    },
  ]),
  topic("food-and-visits", "Food and visits", [
    {
      q: "I have a food allergy. Can I order?",
      a: "Tell us before you order: add a note or call us. We cannot guarantee that any dish is free of allergens, and the menu may not list every ingredient.",
    },
    {
      q: "Why is a dish not available?",
      a: "Dishes can sell out during the day. The menu shows what you can order now.",
    },
    {
      q: "When are you open?",
      a: hoursLine(shop),
    },
    {
      q: "Where are you, and how can I reach you?",
      a: `${shop.addressLines.join(", ")}.${shop.phone ? ` Call ${shop.phone.display} during opening hours.` : ""}`,
    },
  ]),
];
