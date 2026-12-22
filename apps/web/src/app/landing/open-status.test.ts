import { describe, expect, it } from "vitest";
import { computeOpenStatus, zonedDayAndMinutes } from "./open-status";

describe("computeOpenStatus", () => {
  it.each([
    [1, 8 * 60 + 59, "closed", "Closed · opens today at 9:00 AM"],
    [1, 9 * 60, "open", "Open now · until 9:00 PM"],
    [1, 19 * 60 + 59, "open", "Open now · until 9:00 PM"],
    [1, 20 * 60, "soon", "Closing soon · until 9:00 PM"],
    [1, 21 * 60, "closed", "Closed · opens tomorrow at 9:00 AM"],
    [6, 22 * 60, "closed", "Closed · opens tomorrow at 11:00 AM"],
    [0, 10 * 60, "closed", "Closed · opens today at 11:00 AM"],
    [0, 11 * 60, "open", "Open now · until 9:00 PM"],
  ])("day %i at minute %i is %s", (day, minutes, state, text) => {
    expect(computeOpenStatus(day, minutes)).toEqual({ state, text });
  });
});

describe("zonedDayAndMinutes", () => {
  it("uses Houston time, including daylight saving", () => {
    // 2026-12-20 02:30 UTC is Saturday 20:30 in Chicago (CST, UTC-6).
    expect(zonedDayAndMinutes(new Date("2026-12-20T02:30:00Z"), "America/Chicago")).toEqual({
      day: 6,
      minutes: 20 * 60 + 30,
    });
    // 2026-07-01 14:05 UTC is Wednesday 09:05 in Chicago (CDT, UTC-5).
    expect(zonedDayAndMinutes(new Date("2026-07-01T14:05:00Z"), "America/Chicago")).toEqual({
      day: 3,
      minutes: 9 * 60 + 5,
    });
  });
});
