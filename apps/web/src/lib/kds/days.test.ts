import { describe, expect, it } from "vitest";
import { boardDays, dayKey } from "./days";
import type { KdsTicket } from "./types";

const zone = "America/Chicago";
// 9 PM on Wed 23 Dec in Chicago (03:00 UTC on the 24th).
const now = Date.parse("2026-12-24T03:00:00Z");

const ticket = (id: string, scheduled: string | null, status: KdsTicket["status"] = "pending") =>
  ({
    id,
    status,
    scheduled_for: scheduled,
    released_at: null,
    release_at: null,
    placed_at: "2026-12-24T02:50:00Z",
    prep_minutes: 20,
  }) as unknown as KdsTicket;

describe("day tabs", () => {
  it("are Today, Tomorrow and the two days after, in the outlet's time zone", () => {
    const days = boardDays([], now, zone);
    expect(days.map((d) => d.key)).toEqual(["2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26"]);
    expect(days.map((d) => d.label)).toEqual(["Today", "Tomorrow", "Fri 25", "Sat 26"]);
  });

  it("put each scheduled order on the local day it is due, earliest first", () => {
    const days = boardDays(
      [
        ticket("late-tomorrow", "2026-12-25T01:00:00Z", "held"), // 7 PM on the 24th
        ticket("asap", null), // 9:10 PM today
        ticket("early-tomorrow", "2026-12-24T15:00:00Z", "held"), // 9 AM on the 24th
        ticket("christmas", "2026-12-25T18:00:00Z", "held"),
      ],
      now,
      zone,
    );
    expect(days[0]!.tickets.map((t) => t.id)).toEqual(["asap"]);
    expect(days[1]!.tickets.map((t) => t.id)).toEqual(["early-tomorrow", "late-tomorrow"]);
    expect(days[2]!.tickets.map((t) => t.id)).toEqual(["christmas"]);
    expect(days[3]!.tickets).toEqual([]);
  });

  it("keep an order already sent to the kitchen on Today, whatever its pickup day", () => {
    const days = boardDays([ticket("started-early", "2026-12-25T18:00:00Z", "pending")], now, zone);
    expect(days[0]!.tickets.map((t) => t.id)).toEqual(["started-early"]);
    expect(days[2]!.tickets).toEqual([]);
  });

  it("keep an order due on an earlier day on Today, and one past the last tab on the last", () => {
    const days = boardDays(
      [ticket("yesterday", "2026-12-22T18:00:00Z", "ready"), ticket("far", "2026-12-30T18:00:00Z", "held")],
      now,
      zone,
    );
    expect(days[0]!.tickets.map((t) => t.id)).toEqual(["yesterday"]);
    expect(days[3]!.tickets.map((t) => t.id)).toEqual(["far"]);
  });

  it("count the orders still open", () => {
    const days = boardDays(
      [ticket("a", null), ticket("b", null, "ready"), ticket("c", null, "cancelled"), ticket("d", null, "completed")],
      now,
      zone,
    );
    expect(days[0]!.open).toBe(2);
  });

  it("read the local date across midnight", () => {
    expect(dayKey("2026-12-24T05:59:00Z", zone)).toBe("2026-12-23");
    expect(dayKey("2026-12-24T06:00:00Z", zone)).toBe("2026-12-24");
  });
});
