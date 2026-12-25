import { describe, expect, it } from "vitest";
import { dateText, monthCells, parseDate, parseTime, shiftDay, shiftMonth, timeText } from "./dates";

const TODAY = "2026-12-23";

describe("typed dates", () => {
  it.each([
    ["1/5/2026", "2026-01-05"],
    ["01/05/26", "2026-01-05"],
    ["7/4/90", "1990-07-04"],
    ["Jan 5, 2026", "2026-01-05"],
    ["january 5 2026", "2026-01-05"],
    ["Dec 24", "2026-12-24"],
    ["12/24", "2026-12-24"],
    ["2026-01-05", "2026-01-05"],
    [" 2/29/2028 ", "2028-02-29"],
  ])("%s", (text, key) => expect(parseDate(text, TODAY)).toBe(key));
  it.each(["", "2/29/2026", "13/1/2026", "tomorrow", "Janx 5", "1/5/202", "0/5/2026"])("refuses %j", (text) =>
    expect(parseDate(text, TODAY)).toBeNull(),
  );
  it("reads back what it shows", () => expect(parseDate(dateText("2026-09-30"), TODAY)).toBe("2026-09-30"));
});

describe("typed times", () => {
  it.each([
    ["9", "09:00"],
    ["9pm", "21:00"],
    ["9:30 PM", "21:30"],
    ["930 p.m.", "21:30"],
    ["21:05", "21:05"],
    ["12am", "00:00"],
    ["12 pm", "12:00"],
  ])("%s", (text, time) => expect(parseTime(text)).toBe(time));
  it.each(["", "24:00", "13pm", "9:75", "noon", "0am"])("refuses %j", (text) => expect(parseTime(text)).toBeNull());
  it("shows them as people say them", () => {
    expect(["00:00", "09:05", "12:00", "23:59", ""].map(timeText)).toEqual([
      "12:00 AM",
      "9:05 AM",
      "12:00 PM",
      "11:59 PM",
      "",
    ]);
  });
});

it("walks days and months across a year's end", () => {
  expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
  expect(shiftMonth("2027-01", -1)).toBe("2026-12");
  const cells = monthCells("2026-12");
  expect(cells.slice(0, 3)).toEqual([null, null, "2026-12-01"]);
  expect(cells).toHaveLength(33);
});
