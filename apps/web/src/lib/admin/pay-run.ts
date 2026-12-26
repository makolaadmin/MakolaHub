import type { DivisionCode } from "@makola/config";
import { isDivision } from "./division";

/**
 * The pay run (ADR-134): what `api.pay_run` returns. Everything owed, by supplier, oldest first,
 * for those who pay; the deliveries with no invoice; and the checks waiting at the shop for
 * their supplier. The database leaves the money out for those who do not pay.
 */

export type PayRunTab = "pay" | "missing" | "checks";
export const PAY_RUN_TABS: readonly PayRunTab[] = ["pay", "missing", "checks"];

export interface OwedInvoice {
  readonly id: string;
  readonly receivedAt: string;
  readonly invoiceNumber: string | null;
  readonly division: DivisionCode;
  /** Null until someone reads it off the invoice. */
  readonly totalCents: number | null;
  readonly paidCents: number;
  readonly hasInvoice: boolean;
}

export interface OwedSupplier {
  readonly id: string;
  readonly name: string;
  readonly oldest: string;
  /** What is left on the invoices whose total is known. */
  readonly owedCents: number;
  /** Invoices with no total yet. */
  readonly unknown: number;
  /** Invoices never scanned. */
  readonly missing: number;
  readonly invoices: readonly OwedInvoice[];
}

export interface MissingInvoice {
  readonly id: string;
  readonly receivedAt: string;
  readonly outletId: string;
  readonly supplier: string;
  readonly division: DivisionCode;
  readonly who: string;
}

export interface WaitingCheck {
  /** The check's id: the payment's, or its batch's when it paid several invoices. */
  readonly id: string;
  readonly paidOn: string;
  readonly reference: string | null;
  readonly supplier: string;
  readonly invoices: number;
  /** Null for those who do not pay. */
  readonly amountCents: number | null;
  readonly who: string;
}

export interface PayRun {
  readonly canPay: boolean;
  readonly counts: { readonly toPay: number; readonly missing: number; readonly checks: number };
  readonly suppliers: readonly OwedSupplier[];
  readonly missing: readonly MissingInvoice[];
  readonly checks: readonly WaitingCheck[];
}

type Raw = Record<string, unknown>;
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : []);
const str = (value: unknown): string | null => (typeof value === "string" && value ? value : null);
const division = (value: unknown): DivisionCode => (isDivision(value) ? value : "kitchen");

export function toPayRun(raw: Raw): PayRun {
  const counts = (raw.counts ?? {}) as Raw;
  return {
    canPay: raw.can_pay === true,
    counts: {
      toPay: Number(counts.to_pay ?? 0),
      missing: Number(counts.missing ?? 0),
      checks: Number(counts.checks ?? 0),
    },
    suppliers: list(raw.suppliers).map((s) => ({
      id: String(s.id),
      name: String(s.name),
      oldest: String(s.oldest),
      owedCents: Number(s.owed_cents ?? 0),
      unknown: Number(s.unknown ?? 0),
      missing: Number(s.missing ?? 0),
      invoices: list(s.deliveries).map((d) => ({
        id: String(d.id),
        receivedAt: String(d.received_at),
        invoiceNumber: str(d.invoice_number),
        division: division(d.division),
        totalCents: d.total_cents === null || d.total_cents === undefined ? null : Number(d.total_cents),
        paidCents: Number(d.paid_cents ?? 0),
        hasInvoice: d.has_invoice === true,
      })),
    })),
    missing: list(raw.missing).map((m) => ({
      id: String(m.id),
      receivedAt: String(m.received_at),
      outletId: String(m.outlet_id),
      supplier: String(m.supplier ?? ""),
      division: division(m.division),
      who: str(m.who) ?? "",
    })),
    checks: list(raw.checks).map((c) => ({
      id: String(c.id),
      paidOn: String(c.paid_on),
      reference: str(c.reference),
      supplier: String(c.supplier ?? ""),
      invoices: Number(c.invoices ?? 1),
      amountCents: c.amount_cents === null || c.amount_cents === undefined ? null : Number(c.amount_cents),
      who: str(c.who) ?? "",
    })),
  };
}

/** What is left on an invoice, or null while its total is unknown. */
export const leftOn = (invoice: Pick<OwedInvoice, "totalCents" | "paidCents">): number | null =>
  invoice.totalCents === null ? null : invoice.totalCents - invoice.paidCents;

/**
 * How one payment is spread over the invoices it pays: oldest first, each up to what is left on
 * it, as `api.pay_suppliers` does. What it does not reach gets nothing.
 */
export function spread(
  amountCents: number,
  invoices: ReadonlyArray<{ readonly id: string; readonly receivedAt: string; readonly leftCents: number }>,
): Map<string, number> {
  const parts = new Map<string, number>();
  let rest = Math.max(0, amountCents);
  for (const invoice of [...invoices].sort(
    (a, b) => a.receivedAt.localeCompare(b.receivedAt) || a.id.localeCompare(b.id),
  )) {
    const part = Math.min(Math.max(0, invoice.leftCents), rest);
    parts.set(invoice.id, part);
    rest -= part;
  }
  return parts;
}
