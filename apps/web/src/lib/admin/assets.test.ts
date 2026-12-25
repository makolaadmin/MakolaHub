import { describe, expect, it } from "vitest";
import {
  assetsHref,
  csvCell,
  csvLine,
  dueWords,
  EMPTY_QUERY,
  everyWords,
  formatDay,
  formatGain,
  formatMonths,
  listRequest,
  maintenanceHref,
  maintenanceRequest,
  parseAssetQuery,
  parseMaintenanceQuery,
  serviceAfter,
  toMaintenanceList,
  parseDollars,
  toAsset,
  toAssetList,
  toHistory,
  whereWords,
} from "./assets";

const ID = "0198f2a4-1c2b-7d3e-8f40-123456789abc";

describe("the list's address", () => {
  it("leaves defaults out", () => {
    expect(assetsHref(EMPTY_QUERY)).toBe("/assets");
  });

  it("round-trips every choice", () => {
    const query = {
      ...EMPTY_QUERY,
      show: "service" as const,
      q: "walk in",
      place: ID,
      sort: "service" as const,
      dir: "desc" as const,
      page: 3,
    };
    const href = assetsHref(query);
    const params = Object.fromEntries(new URLSearchParams(href.split("?")[1]));
    expect(parseAssetQuery(params)).toEqual(query);
  });

  it("ignores what it does not know", () => {
    expect(
      parseAssetQuery({
        show: "everything",
        sort: "price",
        dir: "sideways",
        page: "-2",
        place: "../x",
        category: [ID],
      }),
    ).toEqual({ ...EMPTY_QUERY, category: ID });
  });

  it("asks the database for one page of the filtered list", () => {
    expect(listRequest("L", { ...EMPTY_QUERY, q: "  fryer ", supplier: ID }, 200)).toEqual({
      location_id: "L",
      show: "all",
      search: "fryer",
      supplier_id: ID,
      sort: "tag",
      dir: "asc",
      page: 1,
      size: 200,
    });
  });
});

describe("words for numbers and days", () => {
  it("reads dollars as cents", () => {
    expect(parseDollars("")).toBeNull();
    expect(parseDollars("$1,200.5")).toBe(120050);
    expect(parseDollars("12.345")).toBeUndefined();
    expect(parseDollars("ten")).toBeUndefined();
  });

  it("signs a gain or a loss", () => {
    expect(formatGain(1200)).toBe("+$12.00");
    expect(formatGain(-5714)).toBe("−$57.14");
  });

  it("says months as years and months", () => {
    expect(formatMonths(84)).toBe("7 years");
    expect(formatMonths(18)).toBe("1 year 6 months");
    expect(formatMonths(1)).toBe("1 month");
    expect(formatMonths(null)).toBe("—");
  });

  it("says when something is due", () => {
    expect(dueWords("2026-12-23", "2026-12-23")).toBe("Due today");
    expect(dueWords("2026-12-24", "2026-12-23")).toBe("Due in 1 day");
    expect(dueWords("2026-12-20", "2026-12-23")).toBe("3 days late");
  });

  it("writes a stored day without moving it across a time zone", () => {
    expect(formatDay("2024-01-15")).toBe("Jan 15, 2024");
    expect(formatDay(null)).toBe("—");
  });

  it("says how often", () => {
    expect(everyWords(1, "year")).toBe("Every year");
    expect(everyWords(3, "month")).toBe("Every 3 months");
  });

  it("says where something is", () => {
    expect(whereWords({ place: null, division: "Kitchen", staff: null })).toBe("No place · Kitchen");
    expect(whereWords({ place: "Walk-in", division: null, staff: "Ama" }, "West Bellfort")).toBe(
      "West Bellfort · Walk-in · Ama",
    );
  });
});

describe("CSV", () => {
  it("quotes what needs it", () => {
    expect(csvLine(["Fryer, double", 'The "big" one', null, 3])).toBe('"Fryer, double","The ""big"" one",,3');
  });

  it("keeps a spreadsheet from running typed text as a formula", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-1+2")).toBe("'-1+2");
    expect(csvCell("@sum")).toBe("'@sum");
  });

  it("leaves the page's own numbers alone", () => {
    expect(csvCell(-57.14)).toBe("-57.14");
  });
});

describe("the database's answers", () => {
  it("reads a list with its counts", () => {
    const list = toAssetList({
      today: "2026-12-23",
      counts: { all: 3, service: 1 },
      total: 3,
      page: 1,
      size: 50,
      rows: [{ id: "a", tag: "A-0001", name: "Fryer", quantity: 1, category: "Kitchen", status: "in_use" }],
    });
    expect(list.counts).toEqual({ all: 3, service: 1, repair: 0, warranty: 0, no_place: 0, retired: 0 });
    expect(list.rows[0]).toMatchObject({ tag: "A-0001", place: null, hasPhoto: false });
  });

  it("reads an asset without costs as having none", () => {
    const asset = toAsset({ id: "a", tag: "A-1", name: "Chair", version: 2, status: "in_use", costs: null, can: {} });
    expect(asset.costs).toBeNull();
    expect(asset.can).toEqual({
      edit: false,
      move: false,
      check: false,
      costs: false,
      retire: false,
      bringBack: false,
    });
  });

  it("reads a history and skips what it does not know", () => {
    const events = toHistory([
      {
        kind: "split",
        at: "t",
        quantity: 3,
        to: { location_id: "L", place: "Walk-in" },
        split_to: { id: "b", tag: "A-2" },
      },
      { kind: "repair", at: "t", done_on: "2026-01-02", work: "Fan", removed: { at: "t", reason: "Wrong asset" } },
      { kind: "something new", at: "t" },
    ]);
    expect(events.map((e) => e.kind)).toEqual(["split", "repair"]);
    expect(events[0]).toMatchObject({ splitTo: { tag: "A-2" }, to: { place: "Walk-in" } });
    expect(events[1]).toMatchObject({ removed: { reason: "Wrong asset" } });
  });
});

describe("service", () => {
  it("counts the next day as the database does", () => {
    expect(serviceAfter("2025-01-10", 3, "month")).toBe("2025-04-10");
    expect(serviceAfter("2025-01-31", 1, "month")).toBe("2025-02-28");
    expect(serviceAfter("2024-01-31", 1, "month")).toBe("2024-02-29");
    expect(serviceAfter("2024-02-29", 1, "year")).toBe("2025-02-28");
    expect(serviceAfter("2025-12-30", 2, "week")).toBe("2026-01-13");
    expect(serviceAfter("2025-12-31", 1, "day")).toBe("2026-01-01");
  });

  it("keeps the log's filters only with the log", () => {
    const query = parseMaintenanceQuery({
      show: "log",
      q: " oven ",
      kind: "repair",
      supplier: "00000000-0000-4000-8000-000000000001",
      from: "2026-01-01",
      to: "2026-13-40",
      page: "2",
    });
    expect(query).toMatchObject({ show: "log", kind: "repair", from: "2026-01-01", to: null, page: 2 });
    expect(maintenanceHref(query)).toBe(
      "/maintenance?show=log&q=oven&kind=repair&supplier=00000000-0000-4000-8000-000000000001&from=2026-01-01&page=2",
    );
    const due = { ...query, show: "due" as const, page: 1 };
    expect(maintenanceHref(due)).toBe("/maintenance?q=oven");
    expect(maintenanceRequest("L", due)).toEqual({ location_id: "L", show: "due", search: "oven", page: 1, size: 50 });
    expect(parseMaintenanceQuery({ show: "everything", kind: "inspection" })).toMatchObject({
      show: "due",
      kind: null,
    });
  });

  it("reads each list of the Maintenance page", () => {
    const due = toMaintenanceList(
      {
        today: "2026-12-24",
        costs: false,
        counts: { due: 2, late: 1, repair: 0, log: 4, plans: 3 },
        total: 1,
        rows: [
          {
            id: "p",
            name: "Descale",
            every_count: 3,
            every_unit: "month",
            next_due: "2026-12-01",
            late: true,
            asset: { id: "a", tag: "A-0001", name: "Oven", place: "Line" },
          },
        ],
        cost_cents: null,
      },
      "due",
    );
    expect(due.counts.late).toBe(1);
    expect(due.costCents).toBeNull();
    expect(due.list.show).toBe("due");
    if (due.list.show === "due") expect(due.list.rows[0]).toMatchObject({ late: true, asset: { place: "Line" } });
    const log = toMaintenanceList(
      {
        costs: true,
        counts: {},
        rows: [
          {
            id: "r",
            kind: "repair",
            done_on: "2026-05-01",
            work: "Fan",
            removed: true,
            cost_cents: 4200,
            asset: { id: "a", tag: "A-1", name: "Oven" },
          },
        ],
        cost_cents: 0,
      },
      "log",
    );
    expect(log.costCents).toBe(0);
    if (log.list.show === "log") expect(log.list.rows[0]).toMatchObject({ removed: true, costCents: 4200 });
  });

  it("reads an asset's latest records and what a paper is about", () => {
    const asset = toAsset({
      id: "a",
      tag: "A-1",
      name: "Oven",
      version: 1,
      status: "in_use",
      records: [
        {
          id: "r",
          kind: "service",
          done_on: "2026-01-02",
          work: "Descale",
          version: 2,
          plan: "Descale",
          moved_plan: true,
          who: "Fixit",
          files: 1,
        },
      ],
      records_total: 12,
      files: [
        {
          id: "f",
          kind: "invoice",
          title: "Invoice",
          path: "p",
          content_type: "application/pdf",
          bytes: 10,
          maintenance: { kind: "service", done_on: "2026-01-02" },
        },
      ],
    });
    expect(asset.records[0]).toMatchObject({ version: 2, movedPlan: true, who: "Fixit", files: 1, costCents: null });
    expect(asset.recordsTotal).toBe(12);
    expect(asset.files[0]!.maintenance).toEqual({ kind: "service", doneOn: "2026-01-02" });
  });
});
