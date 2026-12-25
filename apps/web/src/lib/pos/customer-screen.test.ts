import { afterEach, describe, expect, it, vi } from "vitest";
import type { PosCartLine } from "./cart";
import { CustomerFeed, followTill, NOTHING, orderLines, saleLines, viewOf, type ScreenView } from "./customer-screen";
import type { PosOrder } from "./types";

const line = { key: "a", name: "Jollof Rice", detail: "Large", quantity: 1, cents: 1699, photo: null };
const totals = { rows: [{ label: "Subtotal", cents: 1699 }], totalCents: 1839 };
const till = { ...NOTHING, lines: [line], totals };

describe("what the customer sees", () => {
  it("is a welcome while there is nothing, or the till is locked", () => {
    expect(viewOf(NOTHING)).toEqual({ show: "waiting" });
    expect(viewOf({ ...till, locked: true })).toEqual({ show: "waiting" });
  });

  it("is the sale, with an estimate until the server's total is there", () => {
    expect(viewOf(till)).toMatchObject({ show: "sale", lines: [line], totalCents: 1839, code: null });
    expect(viewOf({ ...till, totals: null })).toMatchObject({
      rows: [{ cents: 1699 }, { cents: null }],
      totalCents: null,
    });
  });

  it("shows the code for Zelle only, with the amount of that part", () => {
    const codes = { Zelle: "data:image/png;base64,x" };
    const paying = { taken: [{ label: "Cash", cents: 1000 }], app: "Zelle", cents: 839 };
    expect(viewOf({ ...till, codes, paying })).toMatchObject({
      rows: [{ label: "Subtotal" }, { label: "Cash", cents: 1000 }],
      code: { cents: 839, image: codes.Zelle },
    });
    expect(viewOf({ ...till, paying })).toMatchObject({ code: { cents: 839, image: null } });
    for (const other of [{ app: "Venmo" }, { app: null }, { cents: 0 }])
      expect(viewOf({ ...till, codes, paying: { ...paying, ...other } })).toMatchObject({ code: null });
  });

  it("has the newest item first, and never the note for the kitchen", () => {
    const cart = (over: Partial<PosCartLine>): PosCartLine => ({
      key: "k",
      offeringId: "o",
      divisionId: "d",
      divisionCode: "kitchen",
      variantId: "v",
      name: "Jollof",
      variantName: null,
      modifierIds: [],
      modifierNames: [],
      note: null,
      quantity: 1,
      unit: null,
      unitCents: 500,
      ...over,
    });
    const lines = saleLines(
      [
        cart({ variantName: "Large", modifierNames: ["Chicken"], note: "ID checked by Ama", quantity: 2 }),
        cart({ key: "w", name: "Goat", unit: "lb", quantity: 1.35, unitCents: 1000 }),
      ],
      [],
    );
    expect(lines).toMatchObject([
      { name: "Goat", detail: "1.35 lb", quantity: 1, cents: 1350 },
      { name: "Jollof", detail: "Large · Chicken", quantity: 2, cents: 1000 },
    ]);
    expect(JSON.stringify(lines)).not.toContain("Ama");
  });

  it("leaves out what was taken out of an earlier order", () => {
    const item = { variant: "Regular", unit: "each", note: "secret", modifiers: [], line_total_cents: 900 };
    const order = {
      groups: [
        { id: "k", status: "ready", items: [{ ...item, name: "Suya", quantity: 3, removed_quantity: 1 }] },
        { id: "s", status: "ready", items: [{ ...item, name: "Gone", quantity: 1, removed_quantity: 1 }] },
        { id: "x", status: "cancelled", items: [{ ...item, name: "Cancelled", quantity: 1, removed_quantity: 0 }] },
      ],
    } as unknown as PosOrder;
    expect(orderLines(order)).toEqual([
      { key: "k-0", name: "Suya", detail: null, quantity: 2, cents: 600, photo: null },
    ]);
  });
});

describe("the line between the two windows", () => {
  const settle = () => new Promise((done) => setTimeout(done, 20));
  let stop: (() => void)[] = [];
  afterEach(() => {
    stop.forEach((close) => close());
    stop = [];
    vi.unstubAllGlobals();
  });

  it("sends the view of now to a screen opened late, then each change, and a welcome when the till closes", async () => {
    vi.stubGlobal("window", new EventTarget());
    const feed = new CustomerFeed();
    const close = feed.open();
    feed.set("lines", [line]);
    feed.set("totals", totals);
    const seen: ScreenView[] = [];
    stop.push(followTill((view) => seen.push(view)));
    await settle();
    expect(seen.at(-1)).toMatchObject({ show: "sale", totalCents: 1839 });

    const before = seen.length;
    feed.set("totals", { ...totals });
    await settle();
    expect(seen).toHaveLength(before);

    feed.thank([{ method: "cash", amount_cents: 1839, change_cents: 161 }]);
    feed.set("lines", []);
    feed.set("totals", null);
    await settle();
    expect(seen).toHaveLength(before + 1);
    expect(seen.at(-1)).toMatchObject({
      show: "thanks",
      changeCents: 161,
      rows: [{ label: "Subtotal" }, { label: "Total", cents: 1839 }, { label: "Cash", cents: 2000 }],
    });

    close();
    await settle();
    expect(seen.at(-1)).toEqual({ show: "waiting" });
  });
});
