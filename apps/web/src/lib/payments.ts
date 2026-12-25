import { readablePhone } from "./pos/cart";

/** The ways a payment can be made, in words, for the till and Admin alike (ADR-109). */
export const PAYMENT_LABELS: Readonly<Record<string, string>> = {
  cash: "Cash",
  card_present: "Card",
  card_online: "Card online",
  check: "Check",
  direct_pay: "Direct pay",
  ebt_snap: "EBT SNAP",
  pay_at_pickup: "Pay at pickup",
};

export const paymentLabel = (method: string): string => PAYMENT_LABELS[method] ?? method;

/** What the cashier wrote down about a check or a direct payment (ADR-109). */
export interface PaymentDetails {
  /** A check's number, or a direct payment's reference number. */
  readonly reference?: string | null;
  /** The app a direct payment came through. */
  readonly sent_with?: string | null;
  readonly receipt_number?: string | null;
  /** Who wrote the check. */
  readonly payer_phone?: string | null;
}

/** In words, the most telling first: "Zelle", "Ref 88412", "Receipt 7"; or "No. 1042", "(713) 555-0142". */
export const paymentDetails = (d: PaymentDetails, method: string): string[] =>
  [
    d.sent_with,
    d.reference && `${method === "check" ? "No." : "Ref"} ${d.reference}`,
    d.receipt_number && `Receipt ${d.receipt_number}`,
    d.payer_phone && readablePhone(d.payer_phone),
  ].filter((text): text is string => Boolean(text));
