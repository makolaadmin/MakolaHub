import { getAppUrl } from "@makola/config";

/** The two selling divisions. Each has its own customer site (ADR-040). */
export type DivisionCode = "kitchen" | "store";

export function isDivisionCode(value: unknown): value is DivisionCode {
  return value === "kitchen" || value === "store";
}

export const DIVISION_LABEL: Record<DivisionCode, string> = {
  kitchen: "Makola Kitchen",
  store: "Makola Store",
};

/** Path of a product page on its division's site: Kitchen dishes under /menu, Store items under /products. */
export function productPath(division: DivisionCode, slug: string): string {
  return `${division === "kitchen" ? "/menu" : "/products"}/${encodeURIComponent(slug)}`;
}

/** Absolute URL of a product page, for links from another host (the landing page, the cart). */
export function productUrl(division: DivisionCode, slug: string): string {
  return getAppUrl(division, productPath(division, slug));
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function isSlug(value: string): boolean {
  return value.length <= 120 && SLUG.test(value);
}

/** "$12.99" */
export function formatCents(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}
