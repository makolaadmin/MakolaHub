import { describe, expect, it } from "vitest";
import { applyCartChange, CART_MAX_LINES, decodeCart, encodeCart, lineKey, type CartLine } from "./codec";

const A = "00000000-0000-4000-8000-0000000d0001";
const V = "00000000-0000-4000-8000-0000000c0011";
const M1 = "00000000-0000-4000-8000-0000000f0101";
const M2 = "00000000-0000-4000-8000-0000000f0102";
const line: CartLine = { offeringId: A, variantId: V, quantity: 2, modifierIds: [M2, M1].sort() };

describe("cart cookie", () => {
  it("round-trips ids and quantities, and nothing else", () => {
    const value = encodeCart([line])!;
    expect(decodeCart(value)).toEqual([line]);
    const raw = Buffer.from(value, "base64url").toString("utf8");
    expect(raw).not.toMatch(/price|cents|total|name/i);
  });

  it("drops anything malformed instead of trusting it", () => {
    expect(decodeCart("not base64 json")).toEqual([]);
    expect(decodeCart(undefined)).toEqual([]);
    const p = (id: string) => Buffer.from(id.replace(/-/g, ""), "hex").toString("base64url");
    const bad = Buffer.from(
      JSON.stringify({
        v: 1,
        l: [
          [p(A), p(V), 0],
          [p(A), p(V), 1.5],
          [p(A), p(V), 100],
          ["x", p(V), 1],
          [A, V, 1],
          [p(A), p(V), 1, ["nope"]],
          [p(A), p(V), 1, [], 9, 9],
        ],
      }),
    ).toString("base64url");
    expect(decodeCart(bad)).toEqual([]);
    const priced = Buffer.from(JSON.stringify({ v: 1, l: [[p(A), p(V), 1]], price_cents: 1 })).toString("base64url");
    expect(decodeCart(priced)).toEqual([{ offeringId: A, variantId: V, quantity: 1, modifierIds: [] }]);
  });

  it("merges additions of the same item and caps lines and quantities", () => {
    let lines = applyCartChange([], { action: "add", line });
    lines = applyCartChange(lines, { action: "add", line: { ...line, quantity: 98 } });
    expect(lines).toEqual([{ ...line, quantity: 99 }]);
    lines = applyCartChange(lines, { action: "set", key: lineKey(line), quantity: 3 });
    expect(lines[0]?.quantity).toBe(3);
    expect(applyCartChange(lines, { action: "remove", key: lineKey(line) })).toEqual([]);
    const many = Array.from({ length: CART_MAX_LINES }, (_, i) => ({
      ...line,
      variantId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    }));
    // Twenty dishes with two modifiers each, or a full cart of groceries, fit in one cookie.
    expect(decodeCart(encodeCart(many.slice(0, 20)))).toHaveLength(20);
    const groceries = many.map((l) => ({ ...l, modifierIds: [] }));
    expect(decodeCart(encodeCart(groceries))).toHaveLength(CART_MAX_LINES);
    expect(encodeCart([...groceries, { ...line, offeringId: M1 }])).toBeNull();
    // What does not fit is refused, never cut short.
    expect(encodeCart(many)).toBeNull();
  });
});
