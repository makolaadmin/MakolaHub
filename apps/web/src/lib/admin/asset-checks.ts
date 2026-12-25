/**
 * Room checks and asset labels (ADR-108 A3, ADR-128): the shapes the database returns, the
 * words a scan answers with, which camera frames count as a new scan, and how labels fall
 * on an Avery sheet. Pure, and unit-tested (asset-checks.test.ts).
 */

type Raw = Record<string, unknown>;
const list = (v: unknown): Raw[] => (Array.isArray(v) ? (v as Raw[]) : []);
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const int = (v: unknown): number => (typeof v === "number" ? v : Number(v ?? 0) || 0);

export type CheckState = "open" | "finished" | "given_up";

export interface CheckCounts {
  /** Pieces the register listed in the place when the check started. */
  readonly listed: number;
  /** Of those, how many were found (more than listed counts as listed). */
  readonly found: number;
  /** Listed assets not all found. */
  readonly missing: number;
  readonly missingPieces: number;
  /** Assets found here that the register lists elsewhere (or nowhere). */
  readonly extra: number;
  /** Labels no asset has, and retired assets. */
  readonly unknown: number;
}

export interface CheckHead {
  readonly id: string;
  readonly state: CheckState;
  readonly locationId: string;
  readonly place: { id: string; name: string };
  readonly startedAt: string;
  readonly startedBy: string | null;
  readonly finishedAt: string | null;
  readonly finishedBy: string | null;
  readonly counts: CheckCounts;
}

export interface CheckLine {
  readonly assetId: string;
  readonly tag: string;
  readonly name: string;
  readonly category: string | null;
  readonly quantity: number;
  readonly status: string;
  readonly version: number;
  readonly expected: number;
  readonly found: number;
  readonly byHand: boolean;
  readonly foundBy: string | null;
  readonly foundAt: string | null;
  /** Where the register listed it, for something that was not expected here. */
  readonly listedPlace: string | null;
  /** Moved to this place after the check began, by someone else. */
  readonly listedHere: boolean;
  /** Kept at another location. */
  readonly elsewhere: boolean;
  readonly movedHere: boolean;
}

export interface Check extends CheckHead {
  readonly canCheck: boolean;
  readonly canMove: boolean;
  readonly lines: readonly CheckLine[];
  readonly codes: readonly { code: string; seenAt: string }[];
}

export interface CheckList {
  readonly open: readonly CheckHead[];
  readonly ended: readonly CheckHead[];
}

function toCounts(raw: unknown): CheckCounts {
  const c = (raw ?? {}) as Raw;
  return {
    listed: int(c.listed),
    found: int(c.found),
    missing: int(c.missing),
    missingPieces: int(c.missing_pieces),
    extra: int(c.extra),
    unknown: int(c.unknown),
  };
}

export function toCheckHead(raw: Raw): CheckHead {
  const place = (raw.place ?? {}) as Raw;
  return {
    id: String(raw.id),
    state: (raw.state as CheckState) ?? "open",
    locationId: String(raw.location_id ?? ""),
    place: { id: String(place.id ?? ""), name: String(place.name ?? "") },
    startedAt: String(raw.started_at ?? ""),
    startedBy: str(raw.started_by),
    finishedAt: str(raw.finished_at),
    finishedBy: str(raw.finished_by),
    counts: toCounts(raw.counts),
  };
}

export function toCheck(raw: Raw): Check {
  return {
    ...toCheckHead(raw),
    canCheck: raw.can_check === true,
    canMove: raw.can_move === true,
    lines: list(raw.lines).map((l) => ({
      assetId: String(l.asset_id),
      tag: String(l.tag),
      name: String(l.name),
      category: str(l.category),
      quantity: int(l.quantity),
      status: String(l.status ?? ""),
      version: int(l.version),
      expected: int(l.expected),
      found: int(l.found),
      byHand: l.by_hand === true,
      foundBy: str(l.found_by),
      foundAt: str(l.found_at),
      listedPlace: str(l.listed_place),
      listedHere: l.listed_here === true,
      elsewhere: l.elsewhere === true,
      movedHere: l.moved_here === true,
    })),
    codes: list(raw.codes).map((c) => ({ code: String(c.code), seenAt: String(c.seen_at ?? "") })),
  };
}

export function toCheckList(raw: Raw): CheckList {
  return { open: list(raw.open).map(toCheckHead), ended: list(raw.ended).map(toCheckHead) };
}

// ── The list of a check, in its three parts ─────────────────────────────────────────────────
export interface CheckParts {
  /** Listed here and not all found yet. */
  readonly toFind: readonly CheckLine[];
  /** Listed here and found (all their pieces, or more). */
  readonly found: readonly CheckLine[];
  /** Found here, listed elsewhere. */
  readonly extra: readonly CheckLine[];
}

export function checkParts(lines: readonly CheckLine[]): CheckParts {
  return {
    toFind: lines.filter((l) => l.expected > 0 && l.found < l.expected),
    found: lines.filter((l) => l.expected > 0 && l.found >= l.expected),
    extra: lines.filter((l) => l.expected === 0 && l.found > 0),
  };
}

// ── What a scan says ────────────────────────────────────────────────────────────────────────
export type ScanOutcome = "found" | "more" | "extra" | "unknown" | "retired";

export interface ScanResult {
  readonly outcome: ScanOutcome;
  readonly tag: string | null;
  readonly name: string | null;
  readonly found: number;
  readonly expected: number;
  readonly listedPlace: string | null;
  readonly code: string | null;
}

export function toScan(raw: Raw): ScanResult {
  const asset = (raw.asset ?? {}) as Raw;
  return {
    outcome: (raw.outcome as ScanOutcome) ?? "unknown",
    tag: str(asset.tag),
    name: str(asset.name),
    found: int(raw.found),
    expected: int(raw.expected),
    listedPlace: str(raw.listed_place),
    code: str(raw.code),
  };
}

/** One short line for the last scan, and its tone. */
export function scanWords(r: ScanResult): { text: string; tone: "good" | "warn" | "bad" } {
  const who = r.tag && r.name ? `${r.tag} ${r.name}` : (r.tag ?? r.code ?? "This label");
  switch (r.outcome) {
    case "found":
      return { text: r.expected > 1 ? `${who}: ${r.found} of ${r.expected}` : who, tone: "good" };
    case "more":
      return { text: `${who}: ${r.found}, more than ${r.expected} listed`, tone: "warn" };
    case "extra":
      return { text: `${who} belongs in ${r.listedPlace ?? "no place"}`, tone: "warn" };
    case "retired":
      return { text: `${who} is retired`, tone: "bad" };
    default:
      return { text: "No asset has this label", tone: "bad" };
  }
}

/**
 * A new scan key (a version 4 UUID). From getRandomValues, which works on any page, where
 * randomUUID needs HTTPS.
 */
export function newScanKey(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// ── Which camera frames count ───────────────────────────────────────────────────────────────
/**
 * The camera sees a label in many frames in a row. A label counts when it comes into view;
 * it counts again only after it has been out of view for `gapMs` (the next chair of a group
 * with the same label, or the same label shown again on purpose).
 */
export class SeenLabels {
  private readonly last = new Map<string, number>();
  constructor(private readonly gapMs = 1500) {}

  /** The labels of one frame that count as new scans. */
  frame(codes: readonly string[], now: number): string[] {
    const fresh: string[] = [];
    for (const code of new Set(codes)) {
      const seen = this.last.get(code);
      if (seen === undefined || now - seen > this.gapMs) fresh.push(code);
      this.last.set(code, now);
    }
    return fresh;
  }
}

// ── Labels ──────────────────────────────────────────────────────────────────────────────────
/** What a label's QR code holds: the asset's address in Admin, which opens it after sign-in. */
export function labelLink(adminOrigin: string, tag: string): string {
  return `${adminOrigin.replace(/\/+$/, "")}/a/${encodeURIComponent(tag)}`;
}

/** A tag as the label's address gives it (`A-0042`), or null. */
export function tagFromPath(value: string): string | null {
  const m = /^A-?0*([1-9][0-9]{0,8})$/i.exec(decodeURIComponent(value).trim());
  return m ? `A-${m[1]!.padStart(4, "0")}` : null;
}

export interface LabelSheet {
  readonly key: "5160" | "5163";
  readonly name: string;
  readonly columns: number;
  readonly rows: number;
  /** In inches, on a US Letter page (8.5 × 11). */
  readonly top: number;
  readonly side: number;
  readonly width: number;
  readonly height: number;
  readonly pitchX: number;
  readonly pitchY: number;
}

/** Avery's own layouts (owner's choice, 2026-12-24: Avery sheets on an office printer). */
export const LABEL_SHEETS: readonly LabelSheet[] = [
  {
    key: "5160",
    name: "Avery 5160 · 30 per sheet",
    columns: 3,
    rows: 10,
    top: 0.5,
    side: 0.1875,
    width: 2.625,
    height: 1,
    pitchX: 2.75,
    pitchY: 1,
  },
  {
    key: "5163",
    name: "Avery 5163 · 10 per sheet",
    columns: 2,
    rows: 5,
    top: 0.5,
    side: 0.15625,
    width: 4,
    height: 2,
    pitchX: 4.1875,
    pitchY: 2,
  },
];

export const sheetOf = (key: string | null | undefined): LabelSheet =>
  LABEL_SHEETS.find((s) => s.key === key) ?? LABEL_SHEETS[0]!;

/** At most this many labels in one print: 20 sheets of 30. */
export const MAX_LABELS = 600;

export interface Label {
  readonly id: string;
  readonly tag: string;
  readonly name: string;
  readonly quantity: number;
}

/**
 * The labels as sheets: `skip` places left empty at the start of the first sheet (a sheet
 * already used in part), each asset once, or once per piece of a group when `perPiece`.
 */
export function labelSheets(
  labels: readonly Label[],
  sheet: LabelSheet,
  options: { skip?: number; perPiece?: boolean } = {},
): (Label | null)[][] {
  const per = sheet.columns * sheet.rows;
  const skip = Math.max(0, Math.min(per - 1, Math.floor(options.skip ?? 0)));
  const slots: (Label | null)[] = Array.from({ length: skip }, () => null);
  for (const label of labels) {
    const copies = options.perPiece ? Math.max(1, label.quantity) : 1;
    for (let i = 0; i < copies && slots.length - skip < MAX_LABELS; i++) slots.push(label);
  }
  const pages: (Label | null)[][] = [];
  for (let i = 0; i < slots.length; i += per) {
    const page = slots.slice(i, i + per);
    while (page.length < per) page.push(null);
    pages.push(page);
  }
  return pages;
}
