"use server";

import { revalidatePath } from "next/cache";
import { requireWorkspace } from "@/lib/auth/staff";
import { runPaymentSweep, stripeConfig } from "@/lib/payments/stripe";
import {
  isDepositMethod,
  parseTransactionsQuery,
  toRefund,
  toTransactions,
  type Refund,
  type Transaction,
  type TransactionsQuery,
} from "./finance";
import { financeLock } from "./finance-lock-server";
import { transactionsParams } from "./finance-server";
import { auditExport, EXPORT_NOT_RECORDED } from "./export-audit";

/**
 * Finance writes (ADR-113). The database checks finance.manage (the admin, with the
 * authenticator code) and every value; these only shape the request and turn its answer
 * into a sentence, with the field it is about.
 */

export interface FinanceActionResult {
  readonly ok: boolean;
  readonly error?: string;
  /** The field the refusal is about, as the form names it. */
  readonly field?: string;
  /** Finance's own code has run out (ADR-121): reloading shows the code card. */
  readonly locked?: boolean;
}

const FIELDS: Record<string, string> = {
  method: "method",
  covers_from: "from",
  covers_to: "to",
  deposited_on: "on",
  amount_cents: "amount",
  reference: "reference",
  note: "note",
  reason: "reason",
  order: "order",
  payment: "payment",
  group_id: "part",
  code: "code",
};

function refusal(message: string): FinanceActionResult {
  const [code, ...rest] = message.split(": ");
  let detail = rest.join(": ").trim();
  let field: string | undefined;
  const named = /^([a-z_]+): (.+)$/.exec(detail);
  if (named && FIELDS[named[1]!]) {
    field = FIELDS[named[1]!];
    detail = named[2]!;
  }
  const sentence = detail
    ? `${detail.charAt(0).toUpperCase()}${detail.slice(1)}${/[.!?]$/.test(detail) ? "" : "."}`
    : "";
  switch (code) {
    case "MAKOLA_FORBIDDEN":
      return { ok: false, error: sentence || "Finance is for the admin." };
    case "MAKOLA_STALE":
      return { ok: false, error: sentence || "Someone else changed this. Reload the page." };
    case "MAKOLA_CONFLICT":
      return { ok: false, error: sentence || "Those days are already deposited.", field };
    case "MAKOLA_NOT_FOUND":
      return { ok: false, error: sentence || "It is no longer there. Reload the page.", field };
    case "MAKOLA_INVALID_INPUT":
      return { ok: false, error: sentence || "Check the details.", field };
    case "MAKOLA_STEP_UP_REQUIRED":
      return { ok: false, error: sentence || "Enter a code from your authenticator app.", field: "code" };
    case "MAKOLA_TRANSITION_NOT_ALLOWED":
      return { ok: false, error: sentence || "This cannot be done now. Reload the page.", field };
    default:
      return { ok: false, error: "Something went wrong. Nothing was saved. Try again." };
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reload = { ok: false, error: "Reload the page and try again." } as const;
const text = (value: unknown, max: number) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
const day = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null);

async function openClient() {
  const { context } = await requireWorkspace("admin.platform");
  return context.client;
}

const LOCKED = {
  ok: false,
  locked: true,
  error: "Finance needs your authenticator code again. Reload the page.",
} as const;

/** The session's client, or null while Finance waits for its own code (ADR-121). */
async function client() {
  const supabase = await openClient();
  return (await financeLock(supabase)).locked ? null : supabase;
}

export interface DepositPreview {
  readonly ok: boolean;
  readonly coversFrom?: string;
  readonly coversTo?: string;
  readonly today?: string;
  readonly expectedCents?: number | null;
  readonly clash?: { readonly depositedOn: string; readonly coversFrom: string; readonly coversTo: string } | null;
  readonly error?: string;
}

/** What the till took on the chosen days, the deposit in the way if any, or the days to suggest. */
export async function previewDeposit(input: {
  locationId: string;
  method: string;
  coversFrom?: string;
  coversTo?: string;
}): Promise<DepositPreview> {
  if (!UUID.test(input.locationId) || !isDepositMethod(input.method)) return reload;
  const supabase = await client();
  if (!supabase) return LOCKED;
  const { data, error } = await supabase.rpc("deposit_preview", {
    p: {
      location_id: input.locationId,
      method: input.method,
      covers_from: day(input.coversFrom),
      covers_to: day(input.coversTo),
    },
  });
  if (error) return refusal(error.message);
  const r = data as Record<string, unknown>;
  const clash = r.clash as Record<string, string> | null;
  return {
    ok: true,
    coversFrom: String(r.covers_from),
    coversTo: String(r.covers_to),
    today: String(r.today),
    expectedCents: r.expected_cents === null || r.expected_cents === undefined ? null : Number(r.expected_cents),
    clash: clash
      ? { depositedOn: clash.deposited_on!, coversFrom: clash.covers_from!, coversTo: clash.covers_to! }
      : null,
  };
}

export async function recordDeposit(input: {
  locationId: string;
  method: string;
  coversFrom: string;
  coversTo: string;
  depositedOn: string;
  amountCents: number | null;
  reference: string;
  note: string;
}): Promise<FinanceActionResult> {
  if (!UUID.test(input.locationId) || !isDepositMethod(input.method)) return reload;
  const supabase = await client();
  if (!supabase) return LOCKED;
  const { error } = await supabase.rpc("record_deposit", {
    p: {
      location_id: input.locationId,
      method: input.method,
      covers_from: day(input.coversFrom),
      covers_to: day(input.coversTo),
      deposited_on: day(input.depositedOn),
      amount_cents: Number.isInteger(input.amountCents) ? input.amountCents : null,
      reference: text(input.reference, 40),
      note: text(input.note, 300),
    },
  });
  if (error) return refusal(error.message);
  revalidatePath("/payouts");
  return { ok: true };
}

export async function voidDeposit(input: { id: string; reason: string }): Promise<FinanceActionResult> {
  if (!UUID.test(input.id)) return reload;
  const supabase = await client();
  if (!supabase) return LOCKED;
  const { error } = await supabase.rpc("void_deposit", { p: { id: input.id, reason: text(input.reason, 300) } });
  if (error) return refusal(error.message);
  revalidatePath("/payouts");
  return { ok: true };
}

// ── Refunds (ADR-114) ───────────────────────────────────────────────────────────────────────
const COUNTER_METHODS = ["cash", "card_present", "check", "direct_pay", "ebt_snap"];

/**
 * The authenticator code, checked first: it gives the session a fresh two-step proof, which
 * the database asks for (five minutes) before any refund the admin records.
 */
async function withCode(code: string) {
  const digits = String(code ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(digits)) {
    return { client: null, refusal: { ok: false, error: "Enter the 6-digit code", field: "code" } as const };
  }
  const supabase = await openClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const factor = factors?.totp.find((f) => f.status === "verified");
  if (!factor) {
    return {
      client: null,
      refusal: {
        ok: false,
        error: "Your authenticator was reset. Sign out and in again to set it up.",
        field: "code",
      } as const,
    };
  }
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: digits });
  if (error) {
    return { client: null, refusal: { ok: false, error: "That code is not valid", field: "code" } as const };
  }
  return { client: supabase, refusal: null };
}

/**
 * Finance's own code (ADR-121): a verified code stamps the session, and Finance opens for the
 * minutes MAKOLA_FINANCE_CODE_MINUTES gives. Refund codes stamp it the same way.
 */
export async function unlockFinance(input: { code: string }): Promise<FinanceActionResult> {
  const { refusal: wrong } = await withCode(input.code);
  return wrong ?? { ok: true };
}

export interface CounterRefundOrder {
  readonly id: string;
  readonly orderRef: string;
  readonly displayNumber: string;
  readonly placedAt: string;
  readonly totalCents: number;
  readonly customer: string | null;
  readonly payments: readonly {
    readonly id: string;
    readonly method: string;
    readonly amountCents: number;
    readonly refundableCents: number;
  }[];
  readonly onlineCents: number;
  readonly parts: readonly { readonly id: string; readonly division: string }[];
}

/** The order the admin typed, with what each counter payment still holds. */
export async function findRefundOrder(input: {
  locationId: string;
  order: string;
}): Promise<FinanceActionResult & { order?: CounterRefundOrder }> {
  if (!UUID.test(input.locationId)) return reload;
  const order = text(input.order, 40);
  if (!order) return { ok: false, error: "Enter the order number", field: "order" };
  const supabase = await client();
  if (!supabase) return LOCKED;
  const { data, error } = await supabase.rpc("counter_refund_order", { p: { location_id: input.locationId, order } });
  if (error) return refusal(error.message);
  const r = data as Record<string, unknown>;
  const rows = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
  return {
    ok: true,
    order: {
      id: String(r.id),
      orderRef: String(r.order_ref ?? ""),
      displayNumber: String(r.display_number ?? ""),
      placedAt: String(r.placed_at ?? ""),
      totalCents: Number(r.total_cents ?? 0),
      customer: typeof r.customer === "string" && r.customer ? r.customer : null,
      payments: rows(r.payments).map((p) => ({
        id: String(p.id),
        method: String(p.method),
        amountCents: Number(p.amount_cents ?? 0),
        refundableCents: Number(p.refundable_cents ?? 0),
      })),
      onlineCents: Number(r.online_cents ?? 0),
      parts: rows(r.parts).map((g) => ({ id: String(g.id), division: String(g.division) })),
    },
  };
}

export async function recordCounterRefund(input: {
  paymentId: string;
  method: string;
  amountCents: number | null;
  reason: string;
  groupId: string | null;
  code: string;
}): Promise<FinanceActionResult & { refund?: Refund }> {
  if (!UUID.test(input.paymentId) || !COUNTER_METHODS.includes(input.method)) return reload;
  if (input.groupId && !UUID.test(input.groupId)) return reload;
  const { client: supabase, refusal: wrong } = await withCode(input.code);
  if (!supabase) return wrong;
  const { data, error } = await supabase.rpc("record_counter_refund", {
    p: {
      payment_id: input.paymentId,
      method: input.method,
      amount_cents: Number.isInteger(input.amountCents) ? input.amountCents : null,
      reason: text(input.reason, 300),
      group_id: input.groupId || null,
    },
  });
  if (error) return refusal(error.message);
  revalidatePath("/refunds");
  revalidatePath("/payouts");
  return { ok: true, refund: toRefund(data as Record<string, unknown>) };
}

/** A refund Stripe refused, given back at the counter instead. */
export async function settleRefund(input: { id: string; method: string; code: string }): Promise<FinanceActionResult> {
  if (!UUID.test(input.id) || !["cash", "direct_pay", "check"].includes(input.method)) return reload;
  const { client: supabase, refusal: wrong } = await withCode(input.code);
  if (!supabase) return wrong;
  const { error } = await supabase.rpc("settle_refund", { p: { id: input.id, method: input.method } });
  if (error) return refusal(error.message);
  revalidatePath("/refunds");
  revalidatePath("/payouts");
  return { ok: true };
}

/** A refund Stripe has not answered, sent again now with the same idempotency key. */
export async function retryRefund(input: { id: string }): Promise<FinanceActionResult> {
  if (!UUID.test(input.id)) return reload;
  const supabase = await client();
  if (!supabase) return LOCKED;
  const { error } = await supabase.rpc("retry_refund", { p: { id: input.id } });
  if (error) return refusal(error.message);
  if (stripeConfig().configured) {
    try {
      await runPaymentSweep();
    } catch (sweepError) {
      console.error("refund: sending now failed", sweepError instanceof Error ? sweepError.message : sweepError);
    }
  }
  revalidatePath("/refunds");
  return { ok: true };
}

// ── Transactions (ADR-116) ──────────────────────────────────────────────────────────────────
/** The filters as the address would give them: anything else is dropped. */
const clean = (q: TransactionsQuery) =>
  parseTransactionsQuery({
    range: q?.range ?? "",
    from: q?.from ?? "",
    to: q?.to ?? "",
    type: q?.type ?? "",
    method: q?.method ?? "",
    division: q?.division ?? "",
    staff: q?.staff ?? "",
    q: typeof q?.q === "string" ? q.q : "",
  });

/** Every movement of the filtered days (up to 10,000), for the CSV. */
export async function exportTransactions(
  query: TransactionsQuery,
): Promise<FinanceActionResult & { rows?: readonly Transaction[]; truncated?: boolean }> {
  const supabase = await client();
  if (!supabase) return LOCKED;
  const { data, error } = await supabase.rpc("finance_transactions", {
    p: { ...transactionsParams(clean(query), true), page: 1 },
  });
  if (error) return refusal(error.message);
  const result = toTransactions(data);
  const asked = clean(query);
  const filters = Object.fromEntries(Object.entries(asked).filter(([, v]) => typeof v === "string"));
  if (!(await auditExport(supabase, "transactions", result.transactions.length, filters))) {
    return { ok: false, error: EXPORT_NOT_RECORDED };
  }
  return { ok: true, rows: result.transactions, truncated: result.truncated };
}
