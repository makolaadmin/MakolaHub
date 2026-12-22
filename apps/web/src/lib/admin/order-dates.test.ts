import { describe, expect, it } from "vitest";
import { localToday, startOfLocalDay } from "./order-dates";

describe("order dates", () => {
  it("finds midnight in Houston, in winter and in summer", () => {
    expect(startOfLocalDay("2026-12-20", "America/Chicago").toISOString()).toBe("2026-12-20T06:00:00.000Z");
    expect(startOfLocalDay("2026-07-04", "America/Chicago").toISOString()).toBe("2026-07-04T05:00:00.000Z");
  });

  it("gives today's local date", () => {
    // 3:30 AM UTC on 21 Dec is still 20 Dec in Houston.
    expect(localToday("America/Chicago", new Date("2026-12-21T03:30:00Z"))).toBe("2026-12-20");
  });
});
