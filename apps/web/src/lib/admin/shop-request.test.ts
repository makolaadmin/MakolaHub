import { describe, expect, it } from "vitest";
import { awaitAnswer, heldByShop, orderChange } from "./shop-request";

describe("asking the shop (ADR-157)", () => {
  it("asks only when the shop's own server holds the order", () => {
    expect(heldByShop("MAKOLA_NOT_OWNER: this orders row belongs to 01a2-…; send a request to its owner")).toBe(true);
    expect(heldByShop("MAKOLA_NOT_OWNER: this orders row belongs to the cloud; send a request to its owner")).toBe(
      false,
    );
    expect(heldByShop("MAKOLA_STALE: group K is at version 3")).toBe(false);
  });

  it("keeps the version the page showed in every change", () => {
    const args = { p_expected_version: 4, p_to: "cancelled", p_reason: "Out of rice" };
    expect(orderChange("transition_fulfillment", args)).toEqual([
      "transition",
      { to: "cancelled", version: 4, reason: "Out of rice" },
    ]);
    for (const fn of ["resolve_unknown_order", "remove_order_item", "release_group_now", "update_group_pickup"]) {
      expect(orderChange(fn, args)?.[1], fn).toMatchObject({ version: 4 });
    }
    // Money taken at the counter is the till's own work, never asked from afar.
    expect(orderChange("record_counter_payment", args)).toBeNull();
  });

  const answering = (...answers: object[]) =>
    ({ rpc: async () => ({ data: answers.length > 1 ? answers.shift() : answers[0], error: null }) }) as never;

  it("waits for the answer, and says so when none comes", async () => {
    const quick = { waitMs: 40, everyMs: 1 };
    expect(await awaitAnswer(answering({ answered: false }, { answered: true, ok: true }), "r", quick)).toEqual({
      state: "done",
    });
    expect(await awaitAnswer(answering({ answered: true, ok: false, error: "MAKOLA_STALE: x" }), "r", quick)).toEqual({
      state: "refused",
      message: "MAKOLA_STALE: x",
    });
    expect(await awaitAnswer(answering({ answered: false }), "r", quick)).toEqual({ state: "waiting" });
  });
});
