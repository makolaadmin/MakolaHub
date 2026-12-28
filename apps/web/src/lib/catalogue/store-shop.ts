/**
 * Sorting and filtering on the Store's shelves (ADR-101): a category, all products
 * or search results. Pure, so the page renders the same list on the server and the
 * browser keeps it in step with the address (?sort=price&price=5-20&brand=Ola&offer=1).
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

/** A price range in dollars, both ends included; a null max is open. In the address: 2.5-20, or 5- when open. */
export interface PriceFilter {
  readonly min: number;
  readonly max: number | null;
}

function readPrice(text: string | null): PriceFilter | null {
  const match = /^(\d{1,5}(?:\.\d{1,2})?)-(\d{1,5}(?:\.\d{1,2})?)?$/.exec(text ?? "");
  if (!match) return null;
  const min = Number(match[1]);
  const max = match[2] === undefined ? null : Number(match[2]);
  return (max === null ? min === 0 : max <= min) ? null : { min, max };
}

/** The top of a shelf's price range: its dearest product, up to the next whole dollar. 0 when it is empty. */
export function shelfTopPrice(items: readonly ShelfItem[]): number {
  return Math.ceil(items.reduce((top, item) => Math.max(top, item.fromPriceCents), 0) / 100);
}

export interface ShelfFilters {
  readonly sort: SortKey;
  /** Slugs of the ticked categories; none is every product. */
  readonly categories: readonly string[];
  readonly price: PriceFilter | null;
  readonly brands: readonly string[];
  readonly offer: boolean;
  readonly inStock: boolean;
}

export const NO_FILTERS: ShelfFilters = {
  sort: "featured",
  categories: [],
  price: null,
  brands: [],
  offer: false,
  inStock: false,
};

type Params = { get(name: string): string | null; getAll(name: string): string[] };

/** Filters from the address. Anything unknown is ignored. */
export function readFilters(params: Params, search = false): ShelfFilters {
  const sort = params.get("sort");
  const known = [...SORTS.map((s) => s.value), ...(search ? [SEARCH_SORT.value] : [])] as string[];
  return {
    sort: sort && known.includes(sort) ? (sort as SortKey) : search ? SEARCH_SORT.value : "featured",
    categories: [...new Set(params.getAll("category").filter((c) => /^[a-z0-9-]{1,60}$/.test(c)))].slice(0, 40),
    price: readPrice(params.get("price")),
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
  for (const category of filters.categories) query.append("category", category);
  if (filters.price) query.set("price", `${filters.price.min}-${filters.price.max ?? ""}`);
  for (const brand of filters.brands) query.append("brand", brand);
  if (filters.offer) query.set("offer", "1");
  if (filters.inStock) query.set("stock", "1");
  const text = query.toString();
  return text ? `?${text}` : "";
}

/**
 * The address of a shelf. One category is its own page, /category/<slug>; several, or a
 * search's, are in the query (?category=a&category=b); none is the whole shop. A brand's page
 * keeps its address while it shows only that brand.
 */
export function shelfAddress(filters: ShelfFilters, path: string, words?: string, page?: BrandPage): string {
  if (words !== undefined) return `${path}${filtersQuery(filters, true, { q: words })}`;
  if (page && showsBrand(filters, page)) return `/brand/${page.slug}${filtersQuery({ ...filters, brands: [] })}`;
  const [only, more] = filters.categories;
  if (only && !more) return `/category/${only}${filtersQuery({ ...filters, categories: [] })}`;
  return `${/^\/(category|brand)\//.test(path) ? "/" : path}${filtersQuery(filters)}`;
}

/** The brand a page is about (ADR-150). */
export interface BrandPage {
  readonly slug: string;
  readonly name: string;
}

/** Whether these filters are the brand's page: that brand alone, in every category. */
export function showsBrand(filters: ShelfFilters, page: BrandPage): boolean {
  return (
    filters.categories.length === 0 &&
    filters.brands.length === 1 &&
    filters.brands[0]!.toLowerCase() === page.name.toLowerCase()
  );
}

export function isOnOffer(item: ShelfItem): boolean {
  return item.fromWasCents !== null || item.offerLabel !== null;
}

export function isInStock(item: ShelfItem): boolean {
  return item.variants.some((v) => v.isAvailable);
}

/** How many filters are chosen, for the Filters button on a phone. The categories are in the title instead. */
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

/** Categories, and brands, listed at the side before More. */
export const TOP_ROWS = 4;

/** The rows with the most products, most first; a ticked one is always there, so it can be unticked. */
export function topRows<Row extends { readonly count: number }>(
  rows: readonly Row[],
  ticked: (row: Row) => boolean,
): Row[] {
  return [...rows].sort((a, b) => b.count - a.count).filter((row, i) => i < TOP_ROWS || ticked(row));
}

/**
 * The shelf with its filters applied, in the chosen order. Items come in the
 * catalogue's order (featured first) or, for a search, best match first; both of
 * those keep it.
 */
export function applyFilters<Item extends ShelfItem>(items: readonly Item[], filters: ShelfFilters): Item[] {
  const { price } = filters;
  const brands = new Set(filters.brands.map((b) => b.toLowerCase()));
  const kept = items.filter(
    (item) =>
      (!price ||
        (item.fromPriceCents >= Math.round(price.min * 100) &&
          (price.max === null || item.fromPriceCents <= Math.round(price.max * 100)))) &&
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
