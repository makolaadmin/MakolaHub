import { describe, expect, it } from "vitest";
import { readStripeConfig } from "./config";

// Made-up keys, built in pieces so the secret scanner (pnpm check:secrets) sees no key.
const FAKE = "abcdefghijklmnop";

const test = {
  STRIPE_SECRET_KEY: `sk_test_${FAKE}`,
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: `pk_test_${FAKE}`,
  STRIPE_WEBHOOK_SECRET: `whsec_${FAKE}`,
};
const live = {
  STRIPE_SECRET_KEY: `sk_live_${FAKE}`,
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: `pk_live_${FAKE}`,
  STRIPE_WEBHOOK_SECRET: `whsec_${FAKE}`,
};

describe("Stripe configuration (ADR-074, defect D)", () => {
  it("is off without keys", () => {
    expect(readStripeConfig({})).toEqual({ configured: false, problem: "Stripe keys are not set" });
  });

  it("takes test or live mode from the keys alone", () => {
    expect(readStripeConfig(test)).toMatchObject({ configured: true, mode: "test" });
    expect(readStripeConfig({ ...test, STRIPE_SECRET_KEY: `rk_test_${FAKE}` })).toMatchObject({
      configured: true,
      mode: "test",
    });
    expect(readStripeConfig({ ...live, MAKOLA_PAYMENTS_LIVE: "true" })).toMatchObject({
      configured: true,
      mode: "live",
    });
  });

  it("refuses live keys unless live payments are allowed, and test keys once they are", () => {
    expect(readStripeConfig(live)).toMatchObject({
      configured: false,
      problem: "live keys need MAKOLA_PAYMENTS_LIVE=true",
    });
    expect(readStripeConfig({ ...test, MAKOLA_PAYMENTS_LIVE: "true" })).toMatchObject({ configured: false });
  });

  it("never mixes modes or accepts a wrong key", () => {
    expect(
      readStripeConfig({ ...test, NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: live.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY }),
    ).toMatchObject({
      configured: false,
      problem: "the secret and publishable keys are not in the same mode",
    });
    expect(readStripeConfig({ ...test, STRIPE_SECRET_KEY: `pk_test_${FAKE}` })).toMatchObject({
      configured: false,
    });
    expect(readStripeConfig({ ...test, STRIPE_WEBHOOK_SECRET: "" })).toMatchObject({
      configured: false,
      problem: "STRIPE_WEBHOOK_SECRET is not set",
    });
  });
});
