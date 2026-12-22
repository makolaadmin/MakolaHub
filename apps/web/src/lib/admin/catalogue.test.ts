import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/catalogue/catalogue", () => ({ productImageUrl: () => null }));

const { rangeContainsNow } = await import("./catalogue");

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
