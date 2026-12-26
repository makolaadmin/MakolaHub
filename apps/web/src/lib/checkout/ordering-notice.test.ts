import { describe, expect, it } from "vitest";
import { orderingNotice, whenLabel } from "./ordering-notice";
import type { PickupTimes } from "./pickup";

const TZ = "America/Chicago";
// Thursday 24 December 2026, 8:30 PM in Houston.
const now = new Date("2026-12-25T02:30:00Z");
const times = (over: Partial<PickupTimes>): PickupTimes => ({
  timezone: TZ,
  asap: true,
  paused: false,
  prepMinutesMin: 15,
  prepMinutesMax: 30,
  slots: [],
  ...over,
});

describe("orderingNotice (FR-C-04, MAK-030)", () => {
  it("says nothing while an order can be placed for now", () => {
    expect(orderingNotice(times({ slots: ["2026-12-25T03:00:00.000Z"] }), now)).toBeNull();
  });
  it("says when online ordering is paused, even with later times", () => {
    expect(orderingNotice(times({ paused: true, asap: false, slots: ["2026-12-25T16:00:00.000Z"] }), now)).toBe(
      "Online ordering is paused right now. You can still order at the counter or call us.",
    );
  });
  it("names the first time to order ahead for, past the cutoff", () => {
    expect(orderingNotice(times({ asap: false, slots: ["2026-12-25T16:00:00.000Z"] }), now)).toBe(
      "We're not taking orders for right now. You can order ahead for pickup from tomorrow at 10:00 AM.",
    );
  });
  it("says when there are no times at all", () => {
    expect(orderingNotice(times({ asap: false }), now)).toMatch(/^There are no online pickup times/);
  });
  it("says when the division takes no online orders", () => {
    expect(orderingNotice(null, now)).toBe("Online ordering is closed right now. You can still order at the counter.");
  });
});

describe("whenLabel", () => {
  it("reads the day in the shop's time zone", () => {
    expect(whenLabel(new Date("2026-12-25T03:45:00Z"), now, TZ)).toBe("today at 9:45 PM");
    expect(whenLabel(new Date("2026-12-26T16:00:00Z"), now, TZ)).toBe("Saturday at 10:00 AM");
  });
});
