import type { DivisionCode } from "@makola/config";
import type { Show } from "./division";

/** `?show=` keeps the list's Kitchen / Store choice while a product is open (ADR-093). */
function withQuery(path: string, show: Show, more: Record<string, string | undefined> = {}): string {
  const query = new URLSearchParams();
  if (show !== "all") query.set("show", show);
  for (const [key, value] of Object.entries(more)) if (value) query.set(key, value);
  return query.size ? `${path}?${query}` : path;
}

/** The products list; after a save it names the product created or saved. */
export const productsPath = (show: Show, more: { q?: string; created?: string; saved?: string } = {}): string =>
  withQuery("/products", show, more);

export const productPath = (offeringId: string, show: Show): string => withQuery(`/products/${offeringId}`, show);

/** A new product is one division's: its form, prices and tax differ. */
export const newProductPath = (division: DivisionCode, show: Show): string =>
  withQuery("/products/new", show, { for: division });
