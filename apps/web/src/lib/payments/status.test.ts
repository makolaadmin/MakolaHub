import { describe, expect, it } from "vitest";
import { readStripeConfig } from "./config";
import { paymentsStatus, type PaymentsState } from "./status";

const both = (kitchen: boolean, store: boolean) => [
  { code: "kitchen", on: kitchen },
  { code: "store", on: store },
];
const well: PaymentsState = { last_message_at: "2026-12-24T18:00:00Z", job: "ready", divisions: both(true, true) };
const shop = { kind: "account", name: "Makola", canCharge: true } as const;
const live = { configured: true, mode: "live" } as const;
const testing = { configured: true, mode: "test" } as const;

describe("how online card payment stands (ADR-074)", () => {
  it("is not set up without keys, which is no alarm while the switch is off", () => {
    const off = { ...well, job: "missing", divisions: both(false, false) } as const;
    expect(paymentsStatus(readStripeConfig({}), null, off)).toEqual({
      badge: { label: "Not set up", tone: "neutral" },
      account: "Not connected",
      problems: ["Stripe keys are not set."],
    });
    const on = paymentsStatus(readStripeConfig({}), null, well);
    expect(on.badge.tone).toBe("warn");
    expect(on.problems[0]).toBe("Card payment is on, but customers cannot pay by card.");
  });

  it("names the account and the mode when all is well", () => {
    expect(paymentsStatus(live, shop, well)).toEqual({
      badge: { label: "Live", tone: "good" },
      account: "Makola",
      problems: [],
    });
    expect(paymentsStatus(testing, { kind: "limited" }, well)).toMatchObject({
      badge: { label: "Test mode" },
      account: "Connected",
      problems: [],
    });
  });

  it("does not call a key connected that Stripe refused or did not answer", () => {
    for (const kind of ["refused", "silent"] as const) {
      const status = paymentsStatus(live, { kind }, well);
      expect(status.account).toBe("Not connected");
      expect(status.badge).toEqual({ label: "Live · needs attention", tone: "warn" });
      expect(status.problems).toHaveLength(1);
    }
  });

  it("says when Stripe has not approved the account, which test mode does not need", () => {
    const waiting = { ...shop, canCharge: false };
    expect(paymentsStatus(live, waiting, well).problems).toEqual([
      "Stripe has not yet approved this account to take cards.",
    ]);
    expect(paymentsStatus(testing, waiting, well).problems).toEqual([]);
  });

  it("says when the job is missing or stopped, and when only one division is on", () => {
    expect(paymentsStatus(live, shop, { ...well, job: "missing" }).problems[0]).toMatch(/not set up/);
    expect(paymentsStatus(live, shop, { ...well, job: "stopped" }).problems[0]).toMatch(/has stopped/);
    expect(paymentsStatus(live, shop, { ...well, divisions: both(true, false) }).problems[0]).toMatch(/turn on both/);
  });

  it("never repeats a key", () => {
    const key = `sk_live_${"abcdefghijklmnop"}`;
    const half = paymentsStatus(readStripeConfig({ STRIPE_SECRET_KEY: key }), null, {
      ...well,
      divisions: both(false, false),
    });
    expect(half.badge.tone).toBe("warn");
    const shown = JSON.stringify(half);
    expect(shown).not.toContain(key);
  });
});
