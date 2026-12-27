import type { ApiClient } from "@makola/auth/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reportUnexpected } from "@/lib/observability/report";
import { removePictures } from "./pictures";

vi.mock("@/lib/observability/report", () => ({ reportUnexpected: vi.fn() }));

const remove = vi.fn();
const client = { storage: { from: () => ({ remove }) } } as unknown as ApiClient;

describe("removePictures (ADR-148)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    remove.mockResolvedValue({ data: [], error: null });
  });

  it("asks once for each file, and for nothing when there is none", async () => {
    await removePictures(client, ["a.webp", null, "", undefined, "a.webp", "b.webp"]);
    expect(remove).toHaveBeenCalledExactlyOnceWith(["a.webp", "b.webp"]);
    await removePictures(client, [null, "", undefined]);
    expect(remove).toHaveBeenCalledOnce();
  });

  it("reports a failure instead of failing a save that went through", async () => {
    remove.mockResolvedValueOnce({ data: null, error: { message: "refused" } });
    await removePictures(client, ["a.webp"]);
    remove.mockRejectedValueOnce(new Error("offline"));
    await removePictures(client, ["a.webp"]);
    expect(vi.mocked(reportUnexpected).mock.calls).toEqual([
      ["admin/pictures", "refused"],
      ["admin/pictures", "offline"],
    ]);
  });
});
