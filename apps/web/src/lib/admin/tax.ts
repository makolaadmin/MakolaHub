/**
 * Sales tax in Admin (migrations 0060 and 0087): the shape `api.tax_rates_admin` returns and pure
 * helpers between a percent as typed ("8.25") and basis points (825). The database
 * checks every change again and keeps the history of rates.
 */

export interface TaxCategoryRate {
  readonly tax_category_id: string;
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
  /** The rate in effect now, in basis points; null when the category has no rate. */
  readonly rate_bps: number | null;
  readonly since: string | null;
  readonly is_confirmed: boolean;
  readonly note: string | null;
  /** Products (not archived) in this category, in both divisions (0087). */
  readonly products: number;
}

export interface TaxRates {
  readonly location_id: string;
  readonly location: string;
  readonly timezone: string;
  readonly categories: readonly TaxCategoryRate[];
}

/**
 * A percent field as basis points: "8.25", "8.25%", "8", ".5" → 825, 825, 800, 50.
 * Null when it is not a percent from 0 to 100 with at most two decimals.
 */
export function parsePercent(value: string): number | null {
  const clean = value.replace(/[%\s]/g, "");
  if (!/^(\d{1,3}(\.\d{0,2})?|\.\d{1,2})$/.test(clean)) return null;
  const [whole = "", decimals = ""] = clean.split(".");
  const bps = Number(whole || "0") * 100 + Number(decimals.padEnd(2, "0"));
  return bps <= 10_000 ? bps : null;
}

/** Basis points as a percent field: 825 → "8.25", 800 → "8", 50 → "0.5". */
export function percentInput(bps: number): string {
  return String(bps / 100);
}

/** Basis points as shown: 825 → "8.25%", 0 → "0%". */
export function percentLabel(bps: number): string {
  return `${percentInput(bps)}%`;
}
