import { describe, expect, it } from "vitest";
import { localNow, openStatus, weekRows, type Schedule } from "./hours";
import { FALLBACK_SHOP, shopHours, shopSchedule, toShop, type ShopRow } from "./shop";

const week = shopSchedule(FALLBACK_SHOP, "kitchen");
// 2026-12-20 is a Sunday.
const at = (day: number, minutes: number) => ({ date: `2026-12-${20 + day}`, minutes });

const row = (over: Partial<ShopRow> = {}): ShopRow => ({
  phone_e164: "+17135550142",
  address_line1: "1 Main & Oak St",
  address_line2: "Suite 2",
  city: "Houston",
  region: "TX",
  postal_code: "77001",
  timezone: "America/Chicago",
  outlets: [],
  ...over,
});
const day = (weekday: number, opens_at: string, closes_at: string) => ({ weekday, opens_at, closes_at });

describe("openStatus", () => {
  it.each([
    [1, 8 * 60 + 59, "closed", "Closed · opens today at 9:00 AM"],
    [1, 9 * 60, "open", "Open now · until 9:00 PM"],
    [1, 19 * 60 + 59, "open", "Open now · until 9:00 PM"],
    [1, 20 * 60, "soon", "Closing soon · until 9:00 PM"],
    [1, 21 * 60, "closed", "Closed · opens tomorrow at 9:00 AM"],
    [6, 22 * 60, "closed", "Closed · opens tomorrow at 11:00 AM"],
    [0, 10 * 60, "closed", "Closed · opens today at 11:00 AM"],
    [0, 11 * 60, "open", "Open now · until 9:00 PM"],
  ])("day %i at minute %i is %s", (d, minutes, state, text) => {
    expect(openStatus(week, at(d, minutes))).toEqual({ state, text });
  });

  it("follows special days, and names the next open day", () => {
    const closed: Schedule = { ...week, special: { "2026-12-25": [], "2026-12-24": [{ open: 540, close: 900 }] } };
    expect(openStatus(closed, at(4, 600)).text).toBe("Open now · until 3:00 PM");
    expect(openStatus(closed, at(4, 1000)).text).toBe("Closed · opens Saturday at 9:00 AM");
    expect(openStatus(closed, at(5, 600)).text).toBe("Closed · opens tomorrow at 9:00 AM");
  });

  it("handles a break in the day, a far opening and no hours at all", () => {
    const none: Schedule = { ...week, week: [[], [], [], [], [], [], []] };
    const split = [
      { open: 600, close: 840 },
      { open: 1020, close: 1290 },
    ];
    expect(openStatus({ ...none, special: { "2026-12-21": split } }, at(1, 900)).text).toBe(
      "Closed · opens today at 5:00 PM",
    );
    expect(openStatus({ ...none, special: { "2026-12-30": split } }, at(0, 900)).text).toBe(
      "Closed · opens Dec 30 at 10:00 AM",
    );
    expect(openStatus(none, at(1, 900)).text).toBe("Closed");
  });
});

describe("weekRows", () => {
  it("puts neighbouring days with the same hours on one line, from Monday", () => {
    expect(weekRows(week)).toEqual([
      { days: "Monday to Saturday", hours: "9:00 AM – 9:00 PM" },
      { days: "Sunday", hours: "11:00 AM – 9:00 PM" },
    ]);
    const r = [{ open: 570, close: 1320 }];
    expect(weekRows({ ...week, week: [r, r, r, r, r, r, r] })).toEqual([
      { days: "Every day", hours: "9:30 AM – 10:00 PM" },
    ]);
    expect(weekRows({ ...week, week: [r, [], r, r, r, r, r] }).map((x) => x.days)).toEqual([
      "Monday",
      "Tuesday to Sunday",
    ]);
  });
});

describe("localNow", () => {
  it("uses Houston time, including daylight saving", () => {
    // 02:30 UTC is 20:30 the evening before in Chicago (CST, UTC-6).
    expect(localNow(new Date("2026-12-20T02:30:00Z"), "America/Chicago")).toEqual({
      date: "2026-12-19",
      minutes: 20 * 60 + 30,
    });
    expect(localNow(new Date("2026-07-01T14:05:00Z"), "America/Chicago")).toEqual({
      date: "2026-07-01",
      minutes: 9 * 60 + 5,
    });
  });
});

describe("the shop from Admin", () => {
  it("writes the phone, the address and the map links", () => {
    const shop = toShop(row());
    expect(shop.phone).toEqual({ display: "(713) 555-0142", href: "tel:+17135550142" });
    expect(shop.addressLines).toEqual(["1 Main & Oak St, Suite 2", "Houston, TX 77001"]);
    expect(new URL(shop.directionsHref).searchParams.get("destination")).toBe("1 Main & Oak St Houston TX 77001");
    expect(new URL(shop.mapEmbedHref).searchParams.get("q")).toBe("1 Main & Oak St, Houston, TX 77001");
    expect(toShop(row({ phone_e164: null })).phone).toBeNull();
  });

  it("shows each division its own hours, and the main site both", () => {
    const shop = toShop(
      row({
        outlets: [
          {
            division: "kitchen",
            hours: [day(1, "11:00:00", "15:00:00"), day(1, "15:00:00", "20:00:00")],
            special: [{ date: "2026-12-21", is_closed: true, opens_at: null, closes_at: null }],
          },
          { division: "store", hours: [day(1, "09:00:00", "18:00:00")], special: [] },
        ],
      }),
    );
    expect(shopSchedule(shop, "kitchen").week[1]).toEqual([{ open: 660, close: 1200 }]);
    expect(openStatus(shopSchedule(shop, "kitchen"), at(1, 700)).state).toBe("closed");
    // The Kitchen is closed that day, the Store is not: the market is open, on the Store's hours.
    expect(openStatus(shopSchedule(shop), at(1, 700)).text).toBe("Open now · until 6:00 PM");
    expect(shopSchedule(shop).week[1]).toEqual([{ open: 540, close: 1200 }]);
    expect(shopHours(shop).map((g) => g.name)).toEqual(["Kitchen", "Store"]);
    expect(shopHours(shop, "store")).toHaveLength(1);
    expect(shopHours(FALLBACK_SHOP)).toEqual([{ name: null, rows: weekRows(week) }]);
  });
});
