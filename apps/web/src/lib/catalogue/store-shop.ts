/**
 * Sorting and filtering on the Store's shelves (ADR-101): a category, all products
 * or search results. Pure, so the page renders the same list on the server and the
 * browser keeps it in step with the address (?sort=price&price=5-10&brand=Ola&offer=1).
 */

export interface ShelfItem {
  readonly name: string;
  readonly brand: string | null;
  readonly fromPriceCents: number;
  readonly fromWasCents: number | null;
  readonly offerLabel: string | null;
  readonly variants: readonly { readonly isAvailable: boolean }[];
}

export const SORTS = [
  { value: "featured", label: "Featured" },
  { value: "price", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
  { value: "name", label: "Name: A to Z" },
] as const;

/** Search results add their own order, best match first. */
export const SEARCH_SORT = { value: "match", label: "Best match" } as const;

export type SortKey = (typeof SORTS)[number]["value"] | typeof SEARCH_SORT.value;

/** Price bands in cents, the upper bound excluded; null is open. */
export const PRICE_BANDS = [
  { value: "0-5", label: "Under $5", min: 0, max: 500 },
  { value: "5-10", label: "$5 to $10", min: 500, max: 1000 },
  { value: "10-25", label: "$10 to $25", min: 1000, max: 2500 },
  { value: "25-", label: "$25 and over", min: 2500, max: null },
] as const;

export type PriceBand = (typeof PRICE_BANDS)[number]["value"];

export interface ShelfFilters {
  readonly sort: SortKey;
  readonly price: PriceBand | null;
  readonly brands: readonly string[];
  readonly offer: boolean;
  readonly inStock: boolean;
}

export const NO_FILTERS: ShelfFilters = { sort: "featured", price: null, brands: [], offer: false, inStock: false };

type Params = { get(name: string): string | null; getAll(name: string): string[] };

/** Filters from the address. Anything unknown is ignored. */
export function readFilters(params: Params, search = false): ShelfFilters {
  const sort = params.get("sort");
  const price = params.get("price");
  const known = [...SORTS.map((s) => s.value), ...(search ? [SEARCH_SORT.value] : [])] as string[];
  return {
    sort: sort && known.includes(sort) ? (sort as SortKey) : search ? SEARCH_SORT.value : "featured",
    price: PRICE_BANDS.some((b) => b.value === price) ? (price as PriceBand) : null,
    brands: [
      ...new Set(
        params
          .getAll("brand")
          .map((b) => b.trim())
          .filter((b) => b && b.length <= 80),
      ),
    ].slice(0, 20),
    offer: params.get("offer") === "1",
    inStock: params.get("stock") === "1",
  };
}

/** The address's query for these filters; the default sort is left out. */
export function filtersQuery(filters: ShelfFilters, search = false, extra: Record<string, string> = {}): string {
  const query = new URLSearchParams(extra);
  if (filters.sort !== (search ? SEARCH_SORT.value : "featured")) query.set("sort", filters.sort);
  if (filters.price) query.set("price", filters.price);
  for (const brand of filters.brands) query.append("brand", brand);
  if (filters.offer) query.set("offer", "1");
  if (filters.inStock) query.set("stock", "1");
  const text = query.toString();
  return text ? `?${text}` : "";
}

export function isOnOffer(item: ShelfItem): boolean {
  return item.fromWasCents !== null || item.offerLabel !== null;
}

export function isInStock(item: ShelfItem): boolean {
  return item.variants.some((v) => v.isAvailable);
}

/** How many filters are chosen, for the Filters button on a phone. */
export function filterCount(filters: ShelfFilters): number {
  return (filters.price ? 1 : 0) + filters.brands.length + (filters.offer ? 1 : 0) + (filters.inStock ? 1 : 0);
}

/** The brands on a shelf, A to Z, with how many products each has. "OLA" and "Ola" are one brand, named as first seen. */
export function shelfBrands(items: readonly ShelfItem[]): { name: string; count: number }[] {
  const brands = new Map<string, { name: string; count: number }>();
  for (const item of items) {
    if (!item.brand) continue;
    const key = item.brand.toLowerCase();
    const seen = brands.get(key);
    brands.set(key, { name: seen?.name ?? item.brand, count: (seen?.count ?? 0) + 1 });
  }
  return [...brands.values()].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

/**
 * The shelf with its filters applied, in the chosen order. Items come in the
 * catalogue's order (featured first) or, for a search, best match first; both of
 * those keep it.
 */
export function applyFilters<Item extends ShelfItem>(items: readonly Item[], filters: ShelfFilters): Item[] {
  const band = PRICE_BANDS.find((b) => b.value === filters.price);
  const brands = new Set(filters.brands.map((b) => b.toLowerCase()));
  const kept = items.filter(
    (item) =>
      (!band || (item.fromPriceCents >= band.min && (band.max === null || item.fromPriceCents < band.max))) &&
      (brands.size === 0 || (item.brand !== null && brands.has(item.brand.toLowerCase()))) &&
      (!filters.offer || isOnOffer(item)) &&
      (!filters.inStock || isInStock(item)),
  );
  const byName = (a: Item, b: Item) => a.name.localeCompare(b.name, "en", { sensitivity: "base" });
  switch (filters.sort) {
    case "price":
      return kept.sort((a, b) => a.fromPriceCents - b.fromPriceCents || byName(a, b));
    case "price-desc":
      return kept.sort((a, b) => b.fromPriceCents - a.fromPriceCents || byName(a, b));
    case "name":
      return kept.sort(byName);
    default:
      return kept;
  }
}
