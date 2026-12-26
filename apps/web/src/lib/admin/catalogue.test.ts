import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/catalogue/catalogue", () => ({ productImageUrl: () => null }));

const { listProducts, rangeContainsNow } = await import("./catalogue");

describe("rangeContainsNow (offering_prices.effective)", () => {
  const at = Date.parse("2026-12-20T12:00:00Z");
  it("reads Postgres timestamps with microseconds and a short offset", () => {
    expect(rangeContainsNow('["2026-12-20 11:59:59.123456+00",)', at)).toBe(true);
    expect(rangeContainsNow('["2026-12-20 12:00:01+00",)', at)).toBe(false);
  });
  it("treats the upper bound as exclusive", () => {
    expect(rangeContainsNow('["2026-12-01 00:00:00+00","2026-12-20 12:00:00+00")', at)).toBe(false);
    expect(rangeContainsNow('["2026-12-01 00:00:00+00","2026-12-20 12:00:01+00")', at)).toBe(true);
  });
  it("handles other offsets and unbounded ranges", () => {
    expect(rangeContainsNow('["2026-12-20 06:59:00-05",)', at)).toBe(true);
    expect(rangeContainsNow("(,)", at)).toBe(true);
    expect(rangeContainsNow("garbage", at)).toBe(false);
  });
});

describe("listProducts reads past the API's 1,000 rows (MAK-021)", () => {
  // 2,345 offerings behind a fake API that, like PostgREST with max_rows 1000, never returns
  // more than 1,000 rows for one request, whatever range is asked for.
  const offerings = Array.from({ length: 2345 }, (_, i) => ({
    id: `o-${String(i).padStart(5, "0")}`,
    status: "active",
    available_online: true,
    available_pos: true,
    is_featured: false,
    snap_eligible: false,
    inventory_mode: "untracked",
    display_name: null,
    short_description: null,
    image_id: null,
    tax_category_id: "t",
    updated_at: "2026-12-26T00:00:00Z",
    products: {
      id: `p-${i}`,
      slug: `p-${i}`,
      name: `Product ${String(i).padStart(5, "0")}`,
      description: null,
      brand: null,
      product_variants: [],
      product_images: [],
    },
    category_assignments: [],
    offering_prices: [],
    offering_locations: [],
    outlet_availability: [],
    kitchen_offering_settings: null,
  }));
  const ranges: [number, number][] = [];
  const query = {
    select: () => query,
    eq: () => query,
    order: () => query,
    range: async (from: number, to: number) => {
      ranges.push([from, to]);
      return { data: offerings.slice(from, Math.min(to + 1, from + 1000)), error: null };
    },
  };
  const client = { schema: () => ({ from: () => query }) };

  it("lists every product, each once, sorted by name", async () => {
    const products = await listProducts(client as never, "d");
    expect(products).toHaveLength(2345);
    expect(new Set(products.map((p) => p.offeringId)).size).toBe(2345);
    expect(products[0]?.name).toBe("Product 00000");
    expect(products.at(-1)?.name).toBe("Product 02344");
    expect(ranges).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });
});
