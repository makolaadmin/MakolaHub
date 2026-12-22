import { describe, expect, it } from "vitest";
import { canCancel, canUndoReady, itemSummary, nextStep } from "./order-status";

describe("order steps", () => {
  it("walks a pickup order forward", () => {
    expect(nextStep("held", "pickup")).toEqual({ kind: "release", label: "Start now" });
    expect(nextStep("pending", "pickup")).toMatchObject({ to: "accepted" });
    expect(nextStep("accepted", "pickup")).toMatchObject({ to: "preparing" });
    expect(nextStep("preparing", "pickup")).toMatchObject({ to: "ready" });
    expect(nextStep("ready", "pickup")).toMatchObject({ to: "completed", label: "Picked up" });
    expect(nextStep("ready", "delivery")).toMatchObject({ to: "out_for_delivery" });
    expect(nextStep("completed", "pickup")).toBeNull();
    expect(nextStep("cancelled", "pickup")).toBeNull();
  });

  it("needs the after-accept permission to cancel once accepted", () => {
    const staff = { cancel: true, cancel_after_accept: false };
    expect(canCancel("pending", staff)).toBe(true);
    expect(canCancel("preparing", staff)).toBe(false);
    expect(canCancel("preparing", { cancel: true, cancel_after_accept: true })).toBe(true);
    expect(canCancel("completed", { cancel: true, cancel_after_accept: true })).toBe(false);
  });

  it("allows undoing Ready for five minutes", () => {
    const now = Date.parse("2026-12-20T20:00:00Z");
    expect(canUndoReady("ready", "2026-12-20T19:56:00Z", now)).toBe(true);
    expect(canUndoReady("ready", "2026-12-20T19:54:00Z", now)).toBe(false);
    expect(canUndoReady("preparing", "2026-12-20T19:59:00Z", now)).toBe(false);
  });

  it("summarises items with their options", () => {
    expect(
      itemSummary([
        { name: "Jollof Rice", quantity: 2, variant_name: "Large", modifiers: [{ option: "Beef" }] },
        { name: "Chilled Sobolo", quantity: 1, variant_name: "Regular", modifiers: [] },
      ]),
    ).toBe("2× Jollof Rice (Large, Beef), 1× Chilled Sobolo");
  });
});
