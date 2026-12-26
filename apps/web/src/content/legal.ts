import type { Shop } from "../lib/shop/shop";

/**
 * The privacy notice and the terms of service (M3.8, ADR-077), served on the main site
 * at /privacy and /terms and linked from the footer, sign-up and checkout.
 *
 * **Both texts are a starter draft** (owner decision, 2026-12-22: "draft a starter for
 * me"). They describe what the platform does today and are written for the owner, and
 * then the owner's lawyer, to review. Until the owner approves a text, its
 * `placeholder` stays true: the page shows the draft under a notice that says it is a
 * draft, and asks search engines not to index it. To publish: correct `body`, set
 * `updated` to the approval date and set `placeholder` to false.
 * docs/LAUNCH_READINESS.md §5 lists what the app collects; keep the text in step with it.
 *
 * Statements that depend on a switch (online card payment, delivery, Google sign-in,
 * error reports, the rewards program) are worded with "if we offer", so they stay true
 * when the switch changes. Review the text when delivery is turned on: it will add the
 * delivery address and a map lookup service (ADR-070).
 *
 * {address} and {phone} are filled in from Admin → Settings (ADR-107); the wording never is.
 *
 * Body format: paragraphs separated by a blank line; a line starting with "## " is a
 * heading; lines starting with "- " form a list. Plain text only (no HTML).
 */

export interface LegalDocument {
  readonly title: string;
  /**
   * "December 21, 2026", shown as "Last updated". OWNER: fill in on approval. While it
   * is null the page shows that the date will be set when the text is approved.
   */
  readonly updated: string | null;
  readonly placeholder: boolean;
  readonly body: string;
}

export const LEGAL = {
  privacy: {
    title: "Privacy notice",
    updated: null, // OWNER: the approval date, for example "January 15, 2027".
    placeholder: true, // Stays true until the owner approves the text.
    body: `This notice explains what personal information Makola Marketplace ("Makola", "we", "us") collects when you use our website and order online from Makola Kitchen, how we use it, and the choices you have.

## What we collect

Information you give us:

- Account details. If you create an account, we collect your first and last name, your email address and a password. Your password is stored only in a scrambled (hashed) form by our sign-in provider. We cannot read it.
- Contact details for an order. When you place an order, with or without an account, we collect your first and last name, your phone number and your email address. The kitchen uses them to reach you about the order and to send you order emails.
- Your orders. We keep the dishes and options you chose, any note you wrote for the kitchen, your pickup time, the prices, tax and total, any promo code or points you used, and the order's status history.
- Payment details. If you pay at the restaurant, we record the amount and how you paid. If we offer online card payment and you use it, your card details go straight to Stripe, our payment processor. We receive the payment status, the amount, Stripe's reference, and the card brand and last four digits. We never see or store your full card number.
- Rewards. If you have an account and our rewards program is running, we keep a record of the points you earn and use.
- Things you tell our staff. Staff can add a note to your customer record, for example an allergy you told us about.
- Sign-in with Google. If we offer sign-in with Google and you choose it, Google shares your name and email address with us.

Information we collect automatically:

- Cookies and browser storage that the site needs to work. See "Cookies" below.
- Security records. To stop password guessing and fake sign-ups, we keep a short record of attempts to sign in, sign up or reset a password. The record holds one-way hashes of the email address and of the internet (IP) address used, not the addresses themselves. Our app does not store your raw IP address.
- Technical information. As with any website, the companies that host our site receive your IP address and basic details about your browser when you visit. They use them to deliver the pages and to keep the site secure.
- Error reports. If we turn on error monitoring and something breaks, a technical report of the error is sent to our error-monitoring provider. Before a report is sent, we remove cookies, form contents, email addresses and other details of your request from it.

We do not collect your precise location. We do not use advertising or analytics trackers.

## How we use your information

- To take, prepare and hand over your orders, and to contact you about them.
- To send you emails about your order: a confirmation, a notice when it is ready, a reminder to collect it, and notices about a cancellation or a refund.
- To send you emails about your account: a link to confirm your email address, and a link to reset your password when you ask for one.
- To run your account, including your order history and your points.
- To apply promo codes and their limits, such as a limit on uses per customer.
- To keep the sales, tax and accounting records that a business must keep.
- To protect the site and our customers. This includes checking that a visitor is not a robot, limiting repeated sign-in attempts, and stopping online orders from a customer after abuse.
- To find and fix errors on the site.

We do not send marketing email. We do not sell your personal information, and we do not share it with advertisers.

## Cookies

We use only the cookies and browser storage that the site needs to work:

- A sign-in cookie that keeps you signed in. Scripts on the page cannot read it. It ends when you sign out or when it expires.
- A cart cookie that remembers what is in your cart for up to 30 days.
- A guest order cookie. If you order without an account, it remembers your order for 30 days, so you can open the order's page again on the same device. Scripts on the page cannot read it.
- Your favorites. The dishes you save as favorites are kept in your browser's storage until you clear it.
- The robot check. When you sign in, sign up, reset a password or check out as a guest, Cloudflare Turnstile checks that you are a person and not a robot. It runs in a small frame from Cloudflare and uses signals from your browser to make the check.
- Sign-in with Google. If we offer it and you use it, two short-lived cookies are set while you sign in.

The map is separate. If you open the map of our address, it loads from Google. Google then sees your network (IP) address and may set its own cookies, under its own privacy policy. Nothing loads from Google Maps until you open the map.

We do not use advertising cookies or analytics trackers ourselves. If you block cookies, the cart and sign-in will not work.

## Who we share it with

We share personal information with the companies that help us run the service, and only so that they can do that work for us:

- Supabase: our database, sign-in system and file storage, hosted in the United States.
- Vercel: hosts the website.
- Cloudflare: our domain name service and the Turnstile robot check.
- Google Workspace: sends our order and account emails.
- Stripe: processes card payments, if we offer online card payment.
- Sentry: receives error reports, if we turn on error monitoring.
- Google: if you open the map of our address, or if we offer sign-in with Google and you choose it.

We may also share information when the law requires it, or when it is needed to protect our customers, our staff or our business.

## How long we keep it

- Orders, and the contact details on them: for as long as we need them for orders, tax and accounting records.
- Your account: until you ask us to close it. We may have to keep some records, such as past orders, after your account is closed.
- Records of the emails we sent you: deleted after 90 days.
- Security records of sign-in, sign-up and password reset attempts: deleted after about one day.
- The cart cookie and the guest order cookie: 30 days.
- Reward points: reset to zero after 12 months without an order that earns or uses points.

## Your choices and rights

- You can order as a guest, without creating an account.
- If you have an account, your account page shows your name, your email address, your recent orders and your points. You can change your password there.
- You can ask us for a copy of the personal information we hold about you, ask us to correct it, or ask us to delete it. To do so, contact us at the restaurant (see "Contact us" below). We may need to check who you are before we act. We may have to keep some records, such as past orders, for tax and accounting.

If you live in Texas, the Texas Data Privacy and Security Act may give you rights over your personal data. These include the right to confirm whether we hold it, to see it, to correct it, to delete it and to get a copy of it, and the right to appeal if we refuse a request. Where that law applies to us, we answer within the time it sets. Whether or not it applies, you can make these requests and we will do our best to help.

## Children

Our online ordering is not directed to children under 13, and we do not knowingly collect personal information from them. If you believe a child under 13 has given us personal information, contact us and we will delete it.

## Changes to this notice

We may update this notice from time to time. When we do, we post the new version on this page and change the date at the top.

## Contact us

If you have a question about this notice, or a request about your personal information, contact us at the restaurant:

- Makola Marketplace, {address}
- Phone: {phone}`,
  },
  terms: {
    title: "Terms of service",
    updated: null, // OWNER: the approval date, for example "January 15, 2027".
    placeholder: true, // Stays true until the owner approves the text.
    body: `These terms apply when you use the Makola Marketplace website and order online from Makola Kitchen. By creating an account or placing an order, you agree to them. Our privacy notice explains how we handle your personal information.

## Who we are

Makola Marketplace is at {address}, USA. In these terms, "Makola", "we" and "us" mean Makola Marketplace.

Online ordering is for Makola Kitchen: prepared food that you collect at the restaurant. Online ordering from the Makola Store is not open yet.

## Your account

- You can order as a guest or create an account.
- Give us accurate details, and use one account per person.
- Keep your password secret. You are responsible for orders placed with your account. Tell us if you think someone else has used it.
- We may suspend or close an account, or stop online orders from a customer, when it is used for fraud, for abuse or against these terms.
- You can ask us to close your account at any time.

## Ordering

- The menu, prices and availability can change, and a dish can sell out.
- Prices are in US dollars and are shown before you place your order. Sales tax is added and shown at checkout.
- If a price changes while you are checking out, we show you the new total and ask you to confirm it before the order is placed.
- Placing an order is a request. Your order is accepted when the restaurant confirms it. You can follow its status on the order's page, and we email you about it.
- We may decline or cancel an order, for example when a dish has run out, when we are closed, when we cannot reach you, or when we suspect a mistake or fraud. If we cancel an order that you have already paid for because we cannot prepare it, we refund what you paid for it.
- To prevent abuse, we may limit how many orders can be placed in a short time.

## Pickup and delivery

- Online orders are for pickup at the restaurant. You can ask for your order as soon as possible, or choose one of the later pickup times offered at checkout.
- Pickup times are estimates. At busy times your order may take longer.
- Please collect your order by the time shown on the order's page. We send you a reminder. An order that is not collected by then is cancelled as not collected. Because the food has already been prepared, a payment you made for it is not refunded automatically. Contact the restaurant.
- We do not offer delivery at the moment. If we add delivery, the delivery area and the delivery fee will be shown at checkout before you place your order.

## Payment

- At present, you pay at the restaurant when you collect your order.
- If we offer online card payment, it is processed by Stripe. We never see or store your full card number.
- If you choose to pay online, your order is held and is not sent to the kitchen until the payment goes through. If the payment is not completed in the time shown, the order is cancelled.
- You agree to pay the total shown at checkout, including sales tax.

## Cancellations and refunds

- For a short time after you place an order, you may be able to cancel it yourself on the order's page. If the page no longer offers that, call the restaurant as soon as you can.
- Once the kitchen has started to prepare your order, we may not be able to cancel it.
- If something is wrong with your order, contact the restaurant and we will work with you to put it right. The restaurant decides on refunds.
- A refund for a card payment made online goes back to the same card.

## Allergens

Our food is prepared in a kitchen that handles common food allergens. If you have a food allergy or a dietary need, tell us before you order: add a note to your order or call the restaurant. We will do our best, but we cannot guarantee that any dish is free of allergens. Menu descriptions may not list every ingredient.

## Promo codes and rewards

- Offers, promo codes and reward points have no cash value. They cannot be exchanged for money.
- A promo code can have limits, such as dates, a minimum order and a number of uses.
- You can use one promo code or one reward on an order, not both. A promo code does not combine with the offers on the menu: when those offers already save you more, they stay and the code is not used.
- Makola Kitchen and Makola Store share one rewards program and one points balance.
- You earn points only when our rewards program is running and you order while signed in to your account. Points are added when your order is handed over to you.
- If an order is cancelled in full, the points you used on it are returned. If an order is refunded, the points you earned from it are taken back in proportion.
- Points reset to zero after 12 months without an order that earns or uses points. Your account page shows the date.
- We may change or end any offer, any promo code or the rewards program at any time. We may cancel promo codes or points that were obtained by fraud, by mistake or by misuse.

## Acceptable use

When you use our website, do not:

- place false or fraudulent orders, or orders that you do not intend to collect;
- use another person's account or details without their permission;
- try to break, overload or get around the security of the site;
- use robots or scripts to open accounts or place orders;
- copy or reuse our text, photos or logos without our permission.

## Disclaimers

We work to keep the website accurate and available, but we provide it "as is". We do not promise that it will always be available or free of errors. The menu, prices and descriptions may sometimes contain mistakes, and we may correct them.

## Limits on our liability

To the extent the law allows:

- we are not liable for indirect losses, or for losses we could not reasonably have foreseen, that result from your use of the website;
- our total liability for a claim about an order is limited to the amount you paid for that order.

Nothing in these terms limits any liability that the law does not allow us to limit, or takes away rights that you have by law as a consumer.

## Governing law

The laws of the State of Texas govern these terms and your use of the website.

## Changes to these terms

We may update these terms from time to time. When we do, we post the new version on this page and change the date at the top. The terms in place when you place an order apply to that order.

## Contact us

If you have a question about these terms or about an order, contact us at the restaurant:

- Makola Marketplace, {address}
- Phone: {phone}`,
  },
} as const satisfies Record<"privacy" | "terms", LegalDocument>;

export type LegalKey = keyof typeof LEGAL;

/** The text with the shop's address and phone; without a phone number its line is left out. */
export function legalBody(key: LegalKey, shop: Pick<Shop, "addressLines" | "phone">): string {
  const body = LEGAL[key].body.replaceAll("{address}", shop.addressLines.join(", "));
  return shop.phone ? body.replaceAll("{phone}", shop.phone.display) : body.replace(/\n.*\{phone\}.*/g, "");
}

export type LegalBlock =
  | { readonly kind: "heading"; readonly text: string }
  | { readonly kind: "paragraph"; readonly text: string }
  | { readonly kind: "list"; readonly items: readonly string[] };

/** Splits a body into headings, paragraphs and lists (see the format above). */
export function parseLegalBody(body: string): LegalBlock[] {
  return body
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk): LegalBlock => {
      if (chunk.startsWith("## ")) return { kind: "heading", text: chunk.slice(3).trim() };
      const lines = chunk.split("\n").map((l) => l.trim());
      if (lines.every((l) => l.startsWith("- "))) return { kind: "list", items: lines.map((l) => l.slice(2).trim()) };
      return { kind: "paragraph", text: lines.join(" ") };
    });
}
