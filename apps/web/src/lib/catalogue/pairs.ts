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
