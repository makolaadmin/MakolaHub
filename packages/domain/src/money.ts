/**
 * Money is integer cents everywhere (DATABASE_DESIGN §1). Prices are never
 * computed in the browser for an order: the order core reprices (ADR-005, ADR-023).
 * These helpers only validate and display amounts the server returned.
 */

export type Cents = number & { readonly __brand: "Cents" };

export const MAX_CENTS = 99_999_999_99; // $99,999,999.99: far above any order, still exact in a double

export function isCents(value: unknown): value is Cents {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= MAX_CENTS;
}

export function toCents(value: number): Cents {
  if (!isCents(value)) throw new RangeError(`Not a valid amount in cents: ${value}`);
  return value;
}

const formatters = new Map<string, Intl.NumberFormat>();

/** "$1.50". Currency is ISO 4217; amounts are minor units (2 decimals for USD). */
export function formatCents(cents: Cents, currency = "USD", locale = "en-US"): string {
  const key = `${locale}|${currency}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { style: "currency", currency });
    formatters.set(key, formatter);
  }
  return formatter.format(cents / 100);
}
