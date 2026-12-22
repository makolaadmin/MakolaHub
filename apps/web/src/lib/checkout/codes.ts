/**
 * A promo code as typed: letters and numbers, 4–20 (api.save_promo_code's rule).
 * Client-safe (no server-only imports): the website checkout and the till both use it.
 */
export function normalizeCode(value: string): string | null {
  const code = value.trim().toUpperCase();
  return /^[A-Z0-9]{4,20}$/.test(code) ? code : null;
}
