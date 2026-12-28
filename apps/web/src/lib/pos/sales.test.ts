import { describe, expect, it } from "vitest";
import type { PosCartLine } from "./cart";
import {
  activeSale,
  changeActive,
  clearSale,
  firstSale,
  MAX_SALES,
  nextCustomer,
  openSale,
  startSale,
  takeOrder,
  type Sales,
} from "./sales";

const line = { key: "rice" } as PosCartLine;
const sell = (sales: Sales) => changeActive(sales, (s) => ({ ...s, lines: [line] }));
const numbers = (sales: Sales) => sales.list.map((s) => s.number);

describe("waiting sales", () => {
  it("holds the sale on the screen and brings it back as it was", () => {
    const two = startSale(sell(firstSale("a")), "b");
    expect(numbers(two)).toEqual([1, 2]);
    expect(activeSale(two).lines).toHaveLength(0);
    const back = openSale(sell(two), "a");
    expect(activeSale(back)).toMatchObject({ id: "a", lines: [line] });
    expect(numbers(back)).toEqual([1, 2]);
  });
  it("starts no second empty sale, and drops an empty one that is left", () => {
    expect(startSale(firstSale("a"), "b").list).toHaveLength(1);
    const two = startSale(sell(firstSale("a")), "b");
    expect(numbers(openSale(two, "a"))).toEqual([1]);
  });
  it("keeps a sale with only a customer", () => {
    const named = changeActive(firstSale("a"), (s) => ({ ...s, details: { ...s.details, name: "Ama" } }));
    expect(startSale(named, "b").list).toHaveLength(2);
  });
  it("empties a paid sale under a new key and gives its number again", () => {
    const paid = clearSale(sell(firstSale("a")), "c");
    expect(activeSale(paid)).toMatchObject({ id: "c", key: "c", number: 1, lines: [] });
    // Sale 1 is gone, Sale 2 is on the screen: the next one is Sale 1.
    const two = sell(startSale(sell(firstSale("a")), "b"));
    const gone = openSale(clearSale(openSale(two, "a"), "c"), "b");
    expect(numbers(gone)).toEqual([2]);
    expect(numbers(startSale(gone, "d"))).toEqual([1, 2]);
  });
  it("calls the next customer Sale 1 when nobody else waits", () => {
    const second = openSale(clearSale(openSale(sell(startSale(sell(firstSale("a")), "b")), "a"), "c"), "b");
    expect(numbers(nextCustomer(second))).toEqual([2]);
    expect(numbers(nextCustomer(clearSale(second, "d")))).toEqual([1]);
  });
  it("takes an order to be paid as a sale of its own, and the one on the screen waits", () => {
    const order = activeSale(sell(firstSale("o")));
    const beside = takeOrder(sell(firstSale("a")), order)!;
    expect(numbers(beside)).toEqual([1, 2]);
    expect(activeSale(beside)).toMatchObject({ id: "o", key: "o", number: 2, lines: [line] });
    expect(activeSale(openSale(beside, "a")).lines).toEqual([line]);
    // An empty sale is not kept waiting.
    expect(takeOrder(firstSale("a"), order)!.list).toEqual([{ ...order, number: 1 }]);
  });
  it("takes no order when no more sales can wait", () => {
    let sales = sell(firstSale("0"));
    for (let n = 1; n < MAX_SALES; n += 1) sales = sell(startSale(sales, String(n)));
    expect(takeOrder(sales, activeSale(sell(firstSale("o"))))).toBeNull();
  });
  it("stops at the most tabs that fit", () => {
    let sales = firstSale("0");
    for (let n = 1; n < 10; n += 1) sales = startSale(sell(sales), String(n));
    expect(sales.list).toHaveLength(MAX_SALES);
  });
});
