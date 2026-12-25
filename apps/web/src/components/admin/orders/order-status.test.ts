import { describe, expect, it } from "vitest";
import { canCancel, canUndoReady, historyLine, itemSummary, nextStep } from "./order-status";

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

describe("order history", () => {
  const line = (type: string, more: { to?: string; note?: string; actor?: string } = {}, division = "Kitchen") =>
    historyLine({ type, to: more.to ?? null, note: more.note ?? null, actor: more.actor ?? "Ama" }, division);

  it("says what happened in plain words, never the database's", () => {
    expect(line("group_created", { to: "held", note: "held: scheduled" })).toEqual({
      text: "Scheduled",
      detail: "Ama",
    });
    expect(line("group_created", { to: "held", note: "held: awaiting_payment" }).text).toBe("Waiting for payment");
    expect(line("group_created", { to: "accepted" }, "Store").text).toBe("Sent to the Store");
    expect(line("group_created", { to: "completed" }, "Store").text).toBe("Handed over at the counter");
    expect(line("cutoff_overridden", { note: "Approved by Abena" })).toEqual({
      text: "Taken after the last-order time",
      detail: "Ama · Approved by Abena",
    });
    expect(line("payment_recorded", { note: "card_present" })).toEqual({
      text: "Payment recorded · card",
      detail: "Ama",
    });
    expect(line("payment_recorded", { note: "ebt_snap" }).text).toBe("Payment recorded · EBT SNAP");
    expect(line("something_new").text).toBe("Something new");
    // Where orders move by themselves (ADR-103).
    expect(
      line("collection_unknown", { to: "ready", note: "Not marked collected an hour after pickup", actor: "System" }),
    ).toEqual({
      text: "Not marked collected",
      detail: "System · Not marked collected an hour after pickup",
    });
  });

  it("gives a voided order's reason once", () => {
    expect(line("status_changed", { to: "cancelled", note: "Voided: Rang up twice" })).toEqual({
      text: "Cancelled",
      detail: "Ama",
    });
    expect(line("voided", { note: "Rang up twice" })).toEqual({ text: "Voided", detail: "Ama · Rang up twice" });
    expect(line("status_changed", { to: "cancelled", note: "Not collected" }).detail).toBe("Ama · Not collected");
  });

  it("names the screen of the part's own division", () => {
    expect(line("status_changed", { to: "ready", actor: "Kitchen display" }, "Store")).toEqual({
      text: "Ready",
      detail: "Store display",
    });
  });
});
