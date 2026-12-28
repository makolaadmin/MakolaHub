import type { CatalogueItem, ModifierGroup } from "./catalogue";

/** A dish with one unit-priced option and nothing to choose is added in one tap (UI_UX §3.6). */
export function addsDirectly(item: CatalogueItem, groups: readonly ModifierGroup[]): boolean {
  return item.orderableOnline && item.variants.length === 1 && groups.length === 0;
}

/** How many dishes Goes well with offers. */
export const PAIRS = 3;

/**
 * Goes well with (UI_UX §5.8, K3): for a dish with nothing to choose, up to three other dishes
 * that add in one tap and are not sold out. Dishes from other categories first (a stew with
 * rice, a drink with either), then those with a photo, then the popular ones, then menu order.
 */
export function pairsFor(
  item: CatalogueItem,
  items: readonly CatalogueItem[],
  groups: Readonly<Record<string, readonly ModifierGroup[]>>,
): CatalogueItem[] {
  if (!addsDirectly(item, groups[item.offeringId] ?? [])) return [];
  const shares = (other: CatalogueItem) => other.categoryIds.some((id) => item.categoryIds.includes(id));
  return items
    .filter(
      (other) =>
        other.offeringId !== item.offeringId &&
        addsDirectly(other, groups[other.offeringId] ?? []) &&
        other.variants[0]!.isAvailable,
    )
    .map((other, index) => ({ other, index }))
    .sort(
      (a, b) =>
        Number(shares(a.other)) - Number(shares(b.other)) ||
        Number(!a.other.imageUrl) - Number(!b.other.imageUrl) ||
        Number(b.other.isFeatured) - Number(a.other.isFeatured) ||
        a.index - b.index,
    )
    .slice(0, PAIRS)
    .map(({ other }) => other);
}

/** The Store's categories that are not food: soap is never offered with a drink. */
const NOT_FOOD: ReadonlySet<string> = new Set(["beauty-care", "home-kitchen"]);

/** A steady number for two products, so each page has its own choice and keeps it. */
function mix(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return hash >>> 0;
}

/**
 * Goes well with on a grocery's page (UI_UX §5.10): up to three products to add beside it, and only
 * when it comes in one pack: with several, the choice of pack fills the place (owner, 2026-12-27). They
 * are on sale online now and from other categories, food with food and the rest with the rest;
 * those with a photo and one pack first, then one from each category before a second. `shown`
 * are the products already under the page (More from).
 */
export function groceryPairs(
  item: CatalogueItem,
  items: readonly CatalogueItem[],
  categories: readonly { readonly id: string; readonly slug: string }[],
  shown: readonly CatalogueItem[] = [],
): CatalogueItem[] {
  if (item.variants.length > 1) return [];
  const apart = new Set(categories.filter((c) => NOT_FOOD.has(c.slug)).map((c) => c.id));
  const isFood = (i: CatalogueItem) => !i.categoryIds.some((id) => apart.has(id));
  const leave = new Set([item, ...shown].map((i) => i.offeringId));
  const ranked = items
    .filter(
      (other) =>
        !leave.has(other.offeringId) &&
        other.orderableOnline &&
        other.variants.some((v) => v.isAvailable) &&
        isFood(other) === isFood(item) &&
        !other.categoryIds.some((id) => item.categoryIds.includes(id)),
    )
    .map((other) => ({ other, turn: mix(item.offeringId + other.offeringId) }))
    .sort(
      (a, b) =>
        Number(!a.other.imageUrl) - Number(!b.other.imageUrl) ||
        Number(a.other.variants.length > 1) - Number(b.other.variants.length > 1) ||
        a.turn - b.turn,
    )
    .map(({ other }) => other);
  const seen = new Set<string>();
  const first: CatalogueItem[] = [];
  const second: CatalogueItem[] = [];
  for (const other of ranked) {
    const home = other.categoryIds[0] ?? "";
    (seen.has(home) ? second : first).push(other);
    seen.add(home);
  }
  return [...first, ...second].slice(0, PAIRS);
}
