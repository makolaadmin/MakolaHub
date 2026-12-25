import { describe, expect, it } from "vitest";
import {
  newScanKey,
  checkParts,
  labelLink,
  labelSheets,
  LABEL_SHEETS,
  MAX_LABELS,
  scanWords,
  SeenLabels,
  sheetOf,
  tagFromPath,
  toCheck,
  toScan,
  type CheckLine,
  type Label,
} from "./asset-checks";

const line = (over: Partial<CheckLine>): CheckLine => ({
  assetId: "a",
  tag: "A-0001",
  name: "Fryer",
  category: null,
  quantity: 1,
  status: "in_use",
  version: 1,
  expected: 1,
  found: 0,
  byHand: false,
  foundBy: null,
  foundAt: null,
  listedPlace: null,
  listedHere: false,
  elsewhere: false,
  movedHere: false,
  ...over,
});

describe("a room check's lines (ADR-128)", () => {
  it("are read from the database's answer", () => {
    const check = toCheck({
      id: "c1",
      state: "open",
      location_id: "l1",
      place: { id: "p1", name: "Kitchen line" },
      started_at: "2026-12-24T10:00:00Z",
      started_by: "Ama",
      counts: { listed: 12, found: 3, missing: 2, missing_pieces: 9, extra: 1, unknown: 0 },
      can_check: true,
      lines: [{ asset_id: "a1", tag: "A-0001", name: "Fryer", expected: 1, found: 1, by_hand: true }],
      codes: [{ code: "XYZ", seen_at: "2026-12-24T10:01:00Z" }],
    });
    expect(check.place.name).toBe("Kitchen line");
    expect(check.counts).toEqual({ listed: 12, found: 3, missing: 2, missingPieces: 9, extra: 1, unknown: 0 });
    expect(check.canCheck).toBe(true);
    expect(check.canMove).toBe(false);
    expect(check.lines[0]).toMatchObject({ tag: "A-0001", found: 1, byHand: true, movedHere: false });
    expect(check.codes).toEqual([{ code: "XYZ", seenAt: "2026-12-24T10:01:00Z" }]);
  });

  it("fall into still to find, found and extra", () => {
    const parts = checkParts([
      line({ assetId: "a", expected: 1, found: 0 }),
      line({ assetId: "b", expected: 10, found: 4 }),
      line({ assetId: "c", expected: 1, found: 2 }),
      line({ assetId: "d", expected: 0, found: 1 }),
      line({ assetId: "e", expected: 0, found: 0 }),
    ]);
    expect(parts.toFind.map((l) => l.assetId)).toEqual(["a", "b"]);
    expect(parts.found.map((l) => l.assetId)).toEqual(["c"]);
    expect(parts.extra.map((l) => l.assetId)).toEqual(["d"]);
  });
});

describe("what a scan says", () => {
  const scan = (raw: Record<string, unknown>) => scanWords(toScan(raw));
  const asset = { tag: "A-0042", name: "Chair" };
  it("names what was found, and how many of a group", () => {
    expect(scan({ outcome: "found", asset, found: 1, expected: 1 })).toEqual({ text: "A-0042 Chair", tone: "good" });
    expect(scan({ outcome: "found", asset, found: 3, expected: 10 }).text).toBe("A-0042 Chair: 3 of 10");
    expect(scan({ outcome: "more", asset, found: 2, expected: 1 })).toEqual({
      text: "A-0042 Chair: 2, more than 1 listed",
      tone: "warn",
    });
  });
  it("says where something extra belongs", () => {
    expect(scan({ outcome: "extra", asset, listed_place: "Walk-in" }).text).toBe("A-0042 Chair belongs in Walk-in");
    expect(scan({ outcome: "extra", asset }).text).toBe("A-0042 Chair belongs in no place");
  });
  it("says when a label is no use", () => {
    expect(scan({ outcome: "retired", asset })).toEqual({ text: "A-0042 Chair is retired", tone: "bad" });
    expect(scan({ outcome: "unknown", code: "https://x" })).toEqual({ text: "No asset has this label", tone: "bad" });
  });
});

describe("scan keys", () => {
  it("are version 4 UUIDs, a new one each time", () => {
    const keys = new Set(Array.from({ length: 50 }, newScanKey));
    expect(keys.size).toBe(50);
    for (const key of keys)
      expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("which camera frames count as a scan", () => {
  it("counts a label when it comes into view, not while it stays", () => {
    const seen = new SeenLabels(1500);
    expect(seen.frame(["A"], 0)).toEqual(["A"]);
    expect(seen.frame(["A"], 200)).toEqual([]);
    expect(seen.frame(["A", "A", "B"], 400)).toEqual(["B"]);
    expect(seen.frame(["A"], 1800)).toEqual([]);
  });
  it("counts it again once it has been out of view", () => {
    const seen = new SeenLabels(1500);
    seen.frame(["A"], 0);
    expect(seen.frame([], 1000)).toEqual([]);
    expect(seen.frame(["A"], 1600)).toEqual(["A"]);
  });
});

describe("labels (ADR-128)", () => {
  it("hold the asset's address in Admin", () => {
    expect(labelLink("https://admin.makolamarketplace.com/", "A-0042")).toBe(
      "https://admin.makolamarketplace.com/a/A-0042",
    );
  });

  it("are read back from that address", () => {
    expect(tagFromPath("A-0042")).toBe("A-0042");
    expect(tagFromPath("a42")).toBe("A-0042");
    expect(tagFromPath("A-123456")).toBe("A-123456");
    expect(tagFromPath("A-0000")).toBeNull();
    expect(tagFromPath("chair")).toBeNull();
  });

  it("fit Avery's sheets on US Letter", () => {
    for (const s of LABEL_SHEETS) {
      expect(s.side * 2 + s.pitchX * (s.columns - 1) + s.width).toBeCloseTo(8.5, 5);
      expect(s.top * 2 + s.pitchY * (s.rows - 1) + s.height).toBeCloseTo(11, 5);
    }
    expect(sheetOf("nope").key).toBe("5160");
  });

  const labels: Label[] = [
    { id: "1", tag: "A-0001", name: "Fryer", quantity: 1 },
    { id: "2", tag: "A-0002", name: "Chairs", quantity: 3 },
  ];

  it("leave the used places of a sheet empty, and fill the last one with blanks", () => {
    const pages = labelSheets(labels, sheetOf("5163"), { skip: 3 });
    expect(pages).toHaveLength(1);
    expect(pages[0]!.map((l) => l?.tag ?? null)).toEqual([
      null,
      null,
      null,
      "A-0001",
      "A-0002",
      null,
      null,
      null,
      null,
      null,
    ]);
  });

  it("give a group one label per piece when asked", () => {
    const pages = labelSheets(labels, sheetOf("5163"), { skip: 8, perPiece: true });
    expect(pages).toHaveLength(2);
    expect(pages[1]!.filter(Boolean)).toHaveLength(2);
  });

  it("stop at the most one print takes", () => {
    const many = labelSheets([{ id: "1", tag: "A-0001", name: "Chair", quantity: 10_000 }], sheetOf("5160"), {
      perPiece: true,
    });
    expect(many.flat().filter(Boolean)).toHaveLength(MAX_LABELS);
  });
});
