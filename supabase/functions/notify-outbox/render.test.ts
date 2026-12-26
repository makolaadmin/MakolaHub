import { describe, expect, it } from "vitest";
import { countedSize } from "../../../apps/web/src/lib/catalogue/pieces.ts";
import { renderEmail, sizeWords, type Notification } from "./render.ts";

// The order emails notify-outbox sends (ADR-053, MAK-025). Run by Vitest; the function itself
// runs on Deno, and these templates are plain TypeScript with no imports.

const SITE = "https://example.test";

function order(over: Partial<Notification> = {}): Notification {
  return {
    id: "n1",
    kind: "order_confirmation",
    recipient: "ama@example.test",
    order: {
      order_ref: "MK-261226-7",
      display_number: "7",
      contact_name: "Ama Mensah",
      placed_at: "2026-12-26T17:00:00Z",
      total_cents: 1406,
      payment_status: "unpaid",
    },
    location: {
      name: "Makola Marketplace",
      address: "1 Market St, Houston",
      phone: "+17135550100",
      timezone: "America/Chicago",
    },
    groups: [
      {
        label: "7-K",
        division: "Makola Kitchen",
        division_code: "kitchen",
        method: "pickup",
        status: "pending",
        scheduled_for: null,
        ready_at: null,
        collect_by: null,
        prep_minutes_max: 30,
        collection_deadline_minutes: 60,
        items: [
          { name: "Jollof Rice", variant_name: "Large", quantity: 2, line_subtotal_cents: 2598 },
          { name: "Sobolo", variant_name: "Regular", quantity: 1, line_subtotal_cents: 450, removed_quantity: 1 },
        ],
      },
    ],
    changes: null,
    ...over,
  };
}

describe("renderEmail", () => {
  it("confirms an ASAP order: number, pickup, payment, the lines left and the order link", () => {
    const email = renderEmail(order(), SITE)!;
    expect(email.subject).toBe("Your Makola order 7 is in");
    expect(email.text).toContain("Thank you, Ama.");
    expect(email.text).toContain("Pickup: As soon as possible (about 30 min)");
    expect(email.text).toContain("Payment: $14.06 to pay at pickup");
    expect(email.text).toContain("2 × Jollof Rice (Large)  $25.98");
    // A line taken out whole is not listed (ADR-090).
    expect(email.text).not.toContain("Sobolo");
    expect(email.text).toContain(`Your order: ${SITE}/orders/MK-261226-7`);
    expect(email.text).toContain("Questions? Call Makola Marketplace at (713) 555-0100.");
    expect(email.html).toContain(`href="${SITE}/orders/MK-261226-7"`);
  });

  it("gives a scheduled pickup time in the shop's time zone", () => {
    const base = order();
    const email = renderEmail(
      { ...base, groups: [{ ...base.groups[0]!, scheduled_for: "2026-12-27T16:00:00Z" }] },
      SITE,
    )!;
    expect(email.text).toContain("Pickup: Sun, Dec 27, 10:00 AM");
    expect(email.text).toContain("in time for your pickup");
  });

  it("says the pieces of a size counted in pieces (ADR-146)", () => {
    const base = order();
    const items = [
      { name: "Tilapia", variant_name: "Plate", pieces: 2, quantity: 2, line_subtotal_cents: 3000 },
      { name: "Kelewele", variant_name: "Regular", pieces: 6, quantity: 1, line_subtotal_cents: 500 },
    ];
    const email = renderEmail({ ...base, groups: [{ ...base.groups[0]!, items }] }, SITE)!;
    expect(email.text).toContain("2 × Tilapia (2 Plates = 4 pcs)  $30.00");
    expect(email.text).toContain("1 × Kelewele (1 order, 6 pcs)  $5.00");
    expect(email.html).toContain("1 order (6 pcs)");
  });

  it("uses the site's words for pieces", () => {
    for (const size of ["Plate", "8 Pieces", "Party Box", "Large", "Regular", "Glass", null]) {
      for (const pieces of [2, 8]) {
        for (const quantity of [1, 3]) {
          expect(sizeWords(quantity, size, pieces)).toBe(countedSize(quantity, size, pieces));
        }
      }
    }
    expect(sizeWords(2, "Large", null)).toBe("Large");
    expect(sizeWords(2, "Regular", 1)).toBeNull();
  });

  it("says ready and what is still owed", () => {
    const email = renderEmail({ ...order({ kind: "order_ready" }), order: { ...order().order, due_cents: 0 } }, SITE)!;
    expect(email.subject).toBe("Order 7 is ready for pickup");
    expect(email.text).toContain("Payment: Paid");
  });

  it("escapes what customers typed in the HTML part", () => {
    const email = renderEmail({ ...order(), order: { ...order().order, contact_name: "<b>Ama</b> & co" } }, SITE)!;
    expect(email.html).toContain("Thank you, &lt;b&gt;Ama&lt;/b&gt;.");
    expect(email.html).not.toContain("<b>Ama</b>");
  });

  it("leaves the link out without a site address, and has no template for an unknown kind", () => {
    expect(renderEmail(order(), "")!.text).not.toContain("Your order:");
    expect(renderEmail(order({ kind: "something_else" }), SITE)).toBeNull();
    expect(renderEmail(order({ kind: "order_adjusted", changes: null }), SITE)).toBeNull();
  });

  it("tells the kitchen alert address that an order is waiting", () => {
    const base = order({ kind: "kitchen_missed_order" });
    const email = renderEmail(
      { ...base, groups: [{ ...base.groups[0]!, released_at: "2026-12-26T17:00:00Z" }] },
      SITE,
    )!;
    expect(email.subject).toBe("Order 7 is waiting on the kitchen screens");
  });
});
