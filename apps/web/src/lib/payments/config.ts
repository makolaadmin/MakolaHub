/**
 * Stripe configuration (ADR-074, defect D in KNOWN_ISSUES R-62). Test or live is
 * decided only by the keys: `sk_test_`/`rk_test_` with `pk_test_` is test mode;
 * `sk_live_`/`rk_live_` with `pk_live_` is live mode and needs
 * `MAKOLA_PAYMENTS_LIVE=true`, which in turn refuses test keys. Nothing in code
 * changes to go live. Pure, so it is unit-tested; the server reads `process.env`.
 */

export type StripeMode = "test" | "live";

export type StripeConfig =
  | {
      readonly configured: true;
      readonly mode: StripeMode;
      readonly secretKey: string;
      readonly publishableKey: string;
      readonly webhookSecret: string;
    }
  | { readonly configured: false; readonly problem: string };

export interface StripeEnv {
  readonly STRIPE_SECRET_KEY?: string | undefined;
  readonly NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?: string | undefined;
  readonly STRIPE_WEBHOOK_SECRET?: string | undefined;
  readonly MAKOLA_PAYMENTS_LIVE?: string | undefined;
}

/** Nothing is set yet: no mistake, only not done. */
export const NO_KEYS = "Stripe keys are not set";

const SECRET = /^(sk|rk)_(test|live)_[A-Za-z0-9]{10,}$/;
const PUBLISHABLE = /^pk_(test|live)_[A-Za-z0-9]{10,}$/;
const WEBHOOK = /^whsec_[A-Za-z0-9+/=]{10,}$/;

export function readStripeConfig(env: StripeEnv): StripeConfig {
  const secretKey = env.STRIPE_SECRET_KEY?.trim() ?? "";
  const publishableKey = env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() ?? "";
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET?.trim() ?? "";
  if (!secretKey && !publishableKey) return { configured: false, problem: NO_KEYS };

  const secret = SECRET.exec(secretKey);
  const publishable = PUBLISHABLE.exec(publishableKey);
  if (!secret) return { configured: false, problem: "STRIPE_SECRET_KEY is not a Stripe secret or restricted key" };
  if (!publishable)
    return { configured: false, problem: "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is not a publishable key" };
  if (secret[2] !== publishable[1]) {
    return { configured: false, problem: "the secret and publishable keys are not in the same mode" };
  }
  if (!WEBHOOK.test(webhookSecret)) return { configured: false, problem: "STRIPE_WEBHOOK_SECRET is not set" };

  const mode = secret[2] as StripeMode;
  const liveAllowed = env.MAKOLA_PAYMENTS_LIVE === "true";
  if (mode === "live" && !liveAllowed) {
    return { configured: false, problem: "live keys need MAKOLA_PAYMENTS_LIVE=true" };
  }
  if (mode === "test" && liveAllowed) {
    return { configured: false, problem: "MAKOLA_PAYMENTS_LIVE=true refuses test keys" };
  }
  return { configured: true, mode, secretKey, publishableKey, webhookSecret };
}

/** The smallest amount Stripe charges in USD; smaller orders offer pay at pickup only. */
export const STRIPE_MINIMUM_CENTS = 50;
