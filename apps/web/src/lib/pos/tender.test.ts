import { describe, expect, it } from "vitest";
import {
  addNote,
  balanceAfter,
  changeDue,
  EMPTY,
  entryCents,
  entryText,
  percentOf,
  preset,
  settle,
  shareOf,
  takeBack,
  typeKey,
  type Tender,
} from "./tender";

const t = (method: Tender["method"], cents: number, details?: Tender["details"]): Tender => ({
  method,
  cents,
  details,
});

describe("settle", () => {
  it("takes the exact total from cash and gives the rest back", () => {
    expect(settle(4499, [t("cash", 5000)])).toEqual([{ method: "cash", amount_cents: 4499, received_cents: 5000 }]);
    expect(changeDue(4499, [t("cash", 5000)])).toBe(501);
  });
  it("counts all the cash as one payment, whenever it came", () => {
    expect(settle(4499, [t("cash", 2000), t("card_present", 1500), t("cash", 2000)])).toEqual([
      { method: "card_present", amount_cents: 1500 },
      { method: "cash", amount_cents: 2999, received_cents: 4000 },
    ]);
    expect(changeDue(4499, [t("cash", 2000), t("card_present", 1500), t("cash", 2000)])).toBe(1001);
  });
  it("is null while something is still due, and when a card took more than the total", () => {
    expect(settle(4499, [t("card_present", 4000)])).toBeNull();
    expect(settle(4499, [t("card_present", 5000)])).toBeNull();
    expect(changeDue(4499, [t("card_present", 5000)])).toBe(0);
  });
  it("gives cash back whole when the others already cover the total", () => {
    expect(settle(1000, [t("card_present", 1000), t("cash", 500)])).toEqual([
      { method: "card_present", amount_cents: 1000 },
    ]);
    expect(changeDue(1000, [t("card_present", 1000), t("cash", 500)])).toBe(500);
  });
  it("keeps what was written down, and pays a free sale with nothing", () => {
    expect(
      settle(700, [
        t("check", 300, { reference: "1042", payer_phone: "+17135550142" }),
        t("direct_pay", 400, { sent_with: "Zelle", reference: "88412", receipt_number: "7" }),
      ]),
    ).toEqual([
      { method: "check", amount_cents: 300, reference: "1042", payer_phone: "+17135550142" },
      { method: "direct_pay", amount_cents: 400, sent_with: "Zelle", reference: "88412", receipt_number: "7" },
    ]);
    expect(settle(0, [])).toEqual([]);
  });
  it("says what is left", () => {
    expect(balanceAfter(4499, [t("card_present", 2000)])).toBe(2499);
    expect(balanceAfter(4499, [t("cash", 5000)])).toBe(0);
  });
});

describe("the amount", () => {
  it("adds up notes, and – takes the last one back", () => {
    const two = addNote(addNote(EMPTY, 2000), 2000);
    expect(entryCents(two)).toBe(4000);
    expect(entryText(two)).toBe("40.00");
    expect(entryCents(takeBack(two))).toBe(2000);
    expect(takeBack(takeBack(two))).toEqual(EMPTY);
  });
  it("types digits as they come, and – takes the last digit back", () => {
    const typed = [..."12.5"].reduce((e, key) => typeKey(e, key as "1"), EMPTY);
    expect(entryText(typed)).toBe("12.5");
    expect(entryCents(typed)).toBe(1250);
    expect(entryText(takeBack(typed))).toBe("12.");
  });
  it("puts notes on top of typed coins, and starts afresh after an amount filled in", () => {
    expect(entryCents(addNote(typeKey(EMPTY, "3"), 2000))).toBe(2300);
    expect(entryCents(addNote(preset(4499), 5000))).toBe(5000);
    expect(entryText(typeKey(preset(4499), "7"))).toBe("7");
    expect(entryText(typeKey(addNote(EMPTY, 5000), "7"))).toBe("7");
    expect(takeBack(preset(4499))).toEqual(EMPTY);
  });
  it("turns a number into a percent of the balance", () => {
    const fifty = typeKey(typeKey(EMPTY, "5"), "0");
    expect(entryCents(percentOf(fifty, 4499)!)).toBe(2250);
    expect(percentOf(EMPTY, 4499)).toBeNull();
    expect(percentOf(typeKey(fifty, "0"), 4499)).toBeNull();
    expect(percentOf(preset(2000), 4499)).toBeNull();
  });
  it("never holds more than the keypad can show", () => {
    let entry = EMPTY;
    for (let n = 0; n < 1200; n += 1) entry = addNote(entry, 10000);
    expect(entryCents(entry)).toBe(9_990_000);
  });
  it("splits evenly, the first shares carrying the odd cents", () => {
    let left = 4499;
    const shares = [3, 2, 1].map((ways) => {
      const share = shareOf(left, ways);
      left -= share;
      return share;
    });
    expect(shares).toEqual([1500, 1500, 1499]);
    expect(left).toBe(0);
  });
});
