import { NO_KEYS, type StripeConfig } from "./config";

/** What Stripe says about the account behind the secret key. */
export type StripeAnswer =
  | { readonly kind: "account"; readonly name: string | null; readonly canCharge: boolean }
  /** The key works, but a restricted key may not read the account. */
  | { readonly kind: "limited" }
  | { readonly kind: "refused" }
  | { readonly kind: "silent" };

/** `api.payments_status()` (migration 0130). */
export interface PaymentsState {
  readonly last_message_at: string | null;
  readonly job: "ready" | "missing" | "stopped";
  readonly divisions: ReadonlyArray<{ readonly code: string; readonly on: boolean }>;
}

export interface PaymentsStatus {
  readonly badge: { readonly label: string; readonly tone: "neutral" | "info" | "good" | "warn" };
  readonly account: string;
  /** What is missing, most important first; none when all is well. */
  readonly problems: readonly string[];
}

/**
 * How online card payment stands, for Admin → Settings → Payments (ADR-074). Names what is
 * missing and never a key: `config` is read here only for its mode and its problem.
 */
export function paymentsStatus(
  config: { readonly configured: true; readonly mode: "test" | "live" } | Extract<StripeConfig, { configured: false }>,
  answer: StripeAnswer | null,
  state: PaymentsState,
): PaymentsStatus {
  const on = state.divisions.filter((d) => d.on).length;
  const problems: string[] = [];
  if (!config.configured) {
    if (on) problems.push("Card payment is on, but customers cannot pay by card.");
    problems.push(`${config.problem[0]!.toUpperCase()}${config.problem.slice(1)}.`);
    return {
      badge: { label: "Not set up", tone: on || config.problem !== NO_KEYS ? "warn" : "neutral" },
      account: "Not connected",
      problems,
    };
  }
  if (answer?.kind === "refused") problems.push("Stripe refused the secret key.");
  if (answer?.kind === "silent") problems.push("Stripe did not answer. Reload the page to ask again.");
  if (config.mode === "live" && answer?.kind === "account" && !answer.canCharge) {
    problems.push("Stripe has not yet approved this account to take cards.");
  }
  if (state.job === "missing") problems.push("The job that releases unpaid orders is not set up.");
  if (state.job === "stopped") problems.push("The job that releases unpaid orders and sends refunds has stopped.");
  if (on && on < state.divisions.length) {
    problems.push("An order with both Kitchen and Store items cannot be paid online: turn on both.");
  }
  const mode =
    config.mode === "live"
      ? ({ label: "Live", tone: "good" } as const)
      : ({ label: "Test mode", tone: "info" } as const);
  return {
    badge: problems.length ? { label: `${mode.label} · needs attention`, tone: "warn" } : mode,
    account:
      answer?.kind === "account"
        ? (answer.name ?? "Connected")
        : answer?.kind === "limited"
          ? "Connected"
          : "Not connected",
    problems,
  };
}
