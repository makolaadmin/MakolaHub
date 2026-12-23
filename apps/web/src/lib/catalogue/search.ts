import type { DivisionCode } from "./paths";

/** What the landing search needs of an item sold online (`GET /api/search`). Public data only. */
export interface SearchItem {
  readonly id: string;
  readonly division: DivisionCode;
  readonly name: string;
  readonly description: string | null;
  readonly imageUrl: string | null;
  readonly href: string;
  /** "$12.99", "From $6.50", "$8.99 / lb". */
  readonly price: string;
}

/** Lower case without accents, so "cafe" finds "Café". */
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * The items that hold every word typed, best first: the name starts with the words,
 * then a word of the name does, then the name or the description holds them.
 * Equal matches keep the catalogue's own order.
 */
export function searchItems<Item extends { readonly name: string; readonly description: string | null }>(
  items: readonly Item[],
  query: string,
): Item[] {
  const typed = fold(query).trim();
  const words = typed.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const found: { item: Item; rank: number }[] = [];
  for (const item of items) {
    const name = fold(item.name);
    const all = `${name} ${fold(item.description ?? "")}`;
    if (!words.every((word) => all.includes(word))) continue;
    const starts = name.split(/[^\p{L}\p{N}]+/u);
    const rank = name.startsWith(typed)
      ? 0
      : words.every((word) => starts.some((start) => start.startsWith(word)))
        ? 1
        : words.every((word) => name.includes(word))
          ? 2
          : 3;
    found.push({ item, rank });
  }
  return found.sort((a, b) => a.rank - b.rank).map((f) => f.item);
}
