import { afterEach, describe, expect, it, vi } from "vitest";
import { reportUnexpected } from "./report";

describe("reportUnexpected (MAK-024)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("leaves one log line saying where, with email addresses taken out", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    reportUnexpected("admin/stock-actions", 'duplicate key for ama@example.com in "stock_levels"');
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]?.[0]).toBe(
      '[makola] unexpected failure in admin/stock-actions: duplicate key for [email] in "stock_levels"',
    );
  });

  it("never throws, whatever it is given", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => reportUnexpected("pos/actions", undefined)).not.toThrow();
    expect(() => reportUnexpected("pos/actions", "x".repeat(10_000))).not.toThrow();
  });
});
