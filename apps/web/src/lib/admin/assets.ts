/**
 * Assets (ADR-108): the shapes api.asset_setup, api.asset_list, api.asset, api.asset_history
 * and api.maintenance_list return, the words the pages use for them, and the lists' addresses.
 * The database decides who sees what (costs only with assets.costs); these only describe it.
 */

export type AssetStatus = "in_use" | "in_storage" | "in_repair" | "out_of_service" | "retired";
export type AssetCondition = "new" | "good" | "fair" | "poor";
export type Retirement = "sold" | "donated" | "scrapped" | "lost" | "stolen";
export type FileKind = "receipt" | "invoice" | "warranty" | "manual" | "photo" | "other";
export type MaintenanceKind = "repair" | "service";
export type ServiceUnit = "day" | "week" | "month" | "year";
export const SERVICE_UNITS: ReadonlyArray<{ key: ServiceUnit; one: string; many: string }> = [
  { key: "day", one: "day", many: "days" },
  { key: "week", one: "week", many: "weeks" },
  { key: "month", one: "month", many: "months" },
  { key: "year", one: "year", many: "years" },
];

export const STATUS_LABEL: Record<AssetStatus, string> = {
  in_use: "In use",
  in_storage: "In storage",
  in_repair: "In repair",
  out_of_service: "Out of service",
  retired: "Retired",
};
export const STATUS_TONE: Record<AssetStatus, "good" | "neutral" | "info" | "warn" | "bad"> = {
  in_use: "good",
  in_storage: "neutral",
  in_repair: "warn",
  out_of_service: "bad",
  retired: "neutral",
};
/** The statuses a person chooses; Retired comes only from retiring. */
export const LIVE_STATUSES: readonly AssetStatus[] = ["in_use", "in_storage", "in_repair", "out_of_service"];

export const CONDITION_LABEL: Record<AssetCondition, string> = { new: "New", good: "Good", fair: "Fair", poor: "Poor" };
export const CONDITIONS = Object.keys(CONDITION_LABEL) as AssetCondition[];

export const RETIREMENT_LABEL: Record<Retirement, string> = {
  sold: "Sold",
  donated: "Given away",
  scrapped: "Scrapped",
  lost: "Lost",
  stolen: "Stolen",
};
export const RETIREMENTS = Object.keys(RETIREMENT_LABEL) as Retirement[];

export const FILE_KIND_LABEL: Record<FileKind, string> = {
  receipt: "Receipt",
  invoice: "Invoice",
  warranty: "Warranty",
  manual: "Manual",
  photo: "Photo",
  other: "Other",
};
export const FILE_KINDS = Object.keys(FILE_KIND_LABEL) as FileKind[];
/** Papers that show what was paid: only for those who see costs. */
export const COST_KINDS: readonly FileKind[] = ["receipt", "invoice"];

export type AssetShow = "all" | "service" | "repair" | "warranty" | "no_place" | "retired";
export const SHOWS: ReadonlyArray<{ key: AssetShow; label: string }> = [
  { key: "all", label: "All assets" },
  { key: "service", label: "Service due" },
  { key: "repair", label: "In repair" },
  { key: "warranty", label: "Warranty ending" },
  { key: "no_place", label: "No place" },
  { key: "retired", label: "Retired" },
];

export type AssetSort = "tag" | "name" | "category" | "place" | "assigned" | "status" | "service";
const SORTS: readonly AssetSort[] = ["tag", "name", "category", "place", "assigned", "status", "service"];

// ── Reading the database's answers ──────────────────────────────────────────────────────────
type Raw = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));
const list = (v: unknown): Raw[] => (Array.isArray(v) ? (v as Raw[]) : []);

export interface Can {
  readonly edit: boolean;
  readonly move: boolean;
  readonly check: boolean;
  readonly costs: boolean;
  readonly retire: boolean;
}

export interface Category {
  readonly id: string;
  readonly name: string;
  readonly usefulLifeMonths: number | null;
  readonly residualPercent: number;
  readonly isActive: boolean;
  /** Live assets of this category at the location. */
  readonly assets: number;
}
export interface Place {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly assets: number;
}
export interface Supplier {
  readonly id: string;
  readonly name: string;
  readonly contactName: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly accountNumber: string | null;
  readonly notes: string | null;
  readonly isActive: boolean;
}
export interface Choice {
  readonly id: string;
  readonly name: string;
}

export interface AssetSetup {
  readonly location: { id: string; name: string; timeZone: string; today: string };
  readonly can: Can;
  readonly categories: readonly Category[];
  readonly places: readonly Place[];
  readonly suppliers: readonly Supplier[];
  readonly divisions: readonly (Choice & { code: string })[];
  readonly staff: readonly Choice[];
}

function toCan(raw: unknown): Can {
  const c = (raw ?? {}) as Raw;
  return {
    edit: c.edit === true,
    move: c.move === true,
    check: c.check === true,
    costs: c.costs === true,
    retire: c.retire === true,
  };
}

export function toSetup(raw: Raw): AssetSetup {
  const location = (raw.location ?? {}) as Raw;
  return {
    location: {
      id: String(location.id),
      name: String(location.name ?? ""),
      timeZone: String(location.timezone ?? "America/Chicago"),
      today: String(location.today ?? ""),
    },
    can: toCan(raw.can),
    categories: list(raw.categories).map((c) => ({
      id: String(c.id),
      name: String(c.name),
      usefulLifeMonths: num(c.useful_life_months),
      residualPercent: Number(c.residual_percent ?? 0),
      isActive: c.is_active !== false,
      assets: Number(c.assets ?? 0),
    })),
    places: list(raw.places).map((p) => ({
      id: String(p.id),
      name: String(p.name),
      isActive: p.is_active !== false,
      assets: Number(p.assets ?? 0),
    })),
    suppliers: list(raw.suppliers).map((s) => ({
      id: String(s.id),
      name: String(s.name),
      contactName: str(s.contact_name),
      phone: str(s.phone),
      email: str(s.email),
      accountNumber: str(s.account_number),
      notes: str(s.notes),
      isActive: s.is_active !== false,
    })),
    divisions: list(raw.divisions).map((d) => ({ id: String(d.id), name: String(d.name), code: String(d.code) })),
    staff: list(raw.staff).map((s) => ({ id: String(s.id), name: String(s.name) })),
  };
}

export interface AssetRow {
  readonly id: string;
  readonly tag: string;
  readonly name: string;
  readonly quantity: number;
  readonly category: string;
  readonly place: string | null;
  readonly division: string | null;
  readonly staff: string | null;
  readonly status: AssetStatus;
  readonly condition: AssetCondition | null;
  readonly serialNumber: string | null;
  readonly nextService: string | null;
  readonly serviceLate: boolean;
  readonly warrantyUntil: string | null;
  readonly hasPhoto: boolean;
  readonly make: string | null;
  readonly model: string | null;
  readonly boughtOn: string | null;
  readonly supplier: string | null;
  /** For the export; null for someone who does not see costs. */
  readonly costs: {
    priceCents: number | null;
    paidCents: number | null;
    usefulLifeMonths: number | null;
    valueCents: number | null;
  } | null;
}

export interface AssetList {
  readonly today: string;
  readonly counts: Record<AssetShow, number>;
  readonly total: number;
  readonly page: number;
  readonly size: number;
  readonly rows: readonly AssetRow[];
}

export function toAssetList(raw: Raw): AssetList {
  const counts = (raw.counts ?? {}) as Raw;
  return {
    today: String(raw.today ?? ""),
    counts: Object.fromEntries(SHOWS.map(({ key }) => [key, Number(counts[key] ?? 0)])) as Record<AssetShow, number>,
    total: Number(raw.total ?? 0),
    page: Number(raw.page ?? 1),
    size: Number(raw.size ?? 50),
    rows: list(raw.rows).map((r) => ({
      id: String(r.id),
      tag: String(r.tag),
      name: String(r.name),
      quantity: Number(r.quantity ?? 1),
      category: String(r.category ?? ""),
      place: str(r.place),
      division: str(r.division),
      staff: str(r.staff),
      status: r.status as AssetStatus,
      condition: (str(r.condition) as AssetCondition | null) ?? null,
      serialNumber: str(r.serial_number),
      nextService: str(r.next_service),
      serviceLate: r.service_late === true,
      warrantyUntil: str(r.warranty_until),
      hasPhoto: r.has_photo === true,
      make: str(r.make),
      model: str(r.model),
      boughtOn: str(r.bought_on),
      supplier: str(r.supplier),
      costs:
        r.costs && typeof r.costs === "object"
          ? {
              priceCents: num((r.costs as Raw).price_cents),
              paidCents: num((r.costs as Raw).paid_cents),
              usefulLifeMonths: num((r.costs as Raw).useful_life_months),
              valueCents: num((r.costs as Raw).value_cents),
            }
          : null,
    })),
  };
}

export interface Where {
  readonly locationId: string;
  readonly location: string | null;
  readonly placeId: string | null;
  readonly place: string | null;
  readonly divisionId: string | null;
  readonly division: string | null;
  readonly staffId: string | null;
  readonly staff: string | null;
}

function toWhere(raw: unknown): Where {
  const w = (raw ?? {}) as Raw;
  return {
    locationId: String(w.location_id ?? ""),
    location: str(w.location),
    placeId: str(w.place_id),
    place: str(w.place),
    divisionId: str(w.division_id),
    division: str(w.division),
    staffId: str(w.staff_id),
    staff: str(w.staff),
  };
}

export interface AssetCosts {
  /** Per piece. */
  readonly priceCents: number | null;
  /** All the pieces. */
  readonly paidCents: number | null;
  /** This asset's own useful life, when it differs from its category's. */
  readonly usefulLifeMonths: number | null;
  readonly categoryLifeMonths: number | null;
  readonly valueCents: number | null;
  readonly valueOn: string | null;
  readonly gainCents: number | null;
}

export interface Plan {
  readonly id: string;
  readonly name: string;
  readonly everyCount: number;
  readonly everyUnit: ServiceUnit;
  readonly nextDue: string;
  readonly late: boolean;
  readonly supplierId: string | null;
  readonly supplier: string | null;
  readonly isActive: boolean;
  readonly lastDone: string | null;
  readonly version: number;
}

export interface MaintenanceLine {
  readonly id: string;
  readonly kind: MaintenanceKind;
  readonly doneOn: string;
  readonly work: string;
  readonly costCents: number | null;
}

/** A repair or service as the asset page lists it, with what correcting it needs. */
export interface MaintenanceRecord extends MaintenanceLine {
  readonly version: number;
  readonly planId: string | null;
  readonly plan: string | null;
  readonly supplierId: string | null;
  /** Someone who is not a supplier. */
  readonly doneBy: string | null;
  /** The supplier's name or doneBy. */
  readonly who: string | null;
  /** It set its plan's next day. */
  readonly movedPlan: boolean;
  readonly files: number;
}

export interface AssetFile {
  readonly id: string;
  readonly kind: FileKind;
  readonly title: string;
  readonly path: string;
  readonly contentType: string;
  readonly bytes: number;
  readonly addedAt: string;
  /** The repair or service it is about, if any. */
  readonly maintenance: { kind: MaintenanceKind; doneOn: string } | null;
}

export interface Asset {
  readonly id: string;
  readonly tag: string;
  readonly name: string;
  readonly version: number;
  readonly categoryId: string;
  readonly category: string;
  readonly quantity: number;
  readonly make: string | null;
  readonly model: string | null;
  readonly serialNumber: string | null;
  readonly power: string | null;
  readonly status: AssetStatus;
  readonly condition: AssetCondition | null;
  readonly notes: string | null;
  readonly photoPath: string | null;
  readonly where: Where;
  readonly supplierId: string | null;
  readonly supplier: string | null;
  readonly boughtOn: string | null;
  readonly warrantyUntil: string | null;
  readonly warrantyEnded: boolean;
  readonly nextService: string | null;
  readonly serviceLate: boolean;
  readonly retired: { on: string; how: Retirement; reason: string; receivedCents: number | null } | null;
  readonly splitFrom: { id: string; tag: string; name: string } | null;
  readonly today: string;
  /** Null for someone who does not see costs. */
  readonly costs: AssetCosts | null;
  readonly can: Can & { bringBack: boolean };
  readonly plans: readonly Plan[];
  readonly thisYear: { from: string; count: number; costCents: number | null; records: readonly MaintenanceLine[] };
  /** The latest ten, of any year. */
  readonly records: readonly MaintenanceRecord[];
  readonly recordsTotal: number;
  readonly files: readonly AssetFile[];
  readonly parts: ReadonlyArray<{ id: string; tag: string; quantity: number; status: AssetStatus }>;
}

export function toAsset(raw: Raw): Asset {
  const costs = raw.costs && typeof raw.costs === "object" ? (raw.costs as Raw) : null;
  const retired = raw.retired && typeof raw.retired === "object" ? (raw.retired as Raw) : null;
  const split = raw.split_from && typeof raw.split_from === "object" ? (raw.split_from as Raw) : null;
  const year = (raw.this_year ?? {}) as Raw;
  const can = (raw.can ?? {}) as Raw;
  return {
    id: String(raw.id),
    tag: String(raw.tag),
    name: String(raw.name),
    version: Number(raw.version),
    categoryId: String(raw.category_id),
    category: String(raw.category ?? ""),
    quantity: Number(raw.quantity ?? 1),
    make: str(raw.make),
    model: str(raw.model),
    serialNumber: str(raw.serial_number),
    power: str(raw.power),
    status: raw.status as AssetStatus,
    condition: (str(raw.condition) as AssetCondition | null) ?? null,
    notes: str(raw.notes),
    photoPath: str(raw.photo_path),
    where: toWhere(raw.where),
    supplierId: str(raw.supplier_id),
    supplier: str(raw.supplier),
    boughtOn: str(raw.bought_on),
    warrantyUntil: str(raw.warranty_until),
    warrantyEnded: raw.warranty_ended === true,
    nextService: str(raw.next_service),
    serviceLate: raw.service_late === true,
    retired: retired
      ? {
          on: String(retired.on),
          how: retired.how as Retirement,
          reason: String(retired.reason ?? ""),
          receivedCents: num(retired.received_cents),
        }
      : null,
    splitFrom: split ? { id: String(split.id), tag: String(split.tag), name: String(split.name) } : null,
    today: String(raw.today ?? ""),
    costs: costs
      ? {
          priceCents: num(costs.price_cents),
          paidCents: num(costs.paid_cents),
          usefulLifeMonths: num(costs.useful_life_months),
          categoryLifeMonths: num(costs.category_life_months),
          valueCents: num(costs.value_cents),
          valueOn: str(costs.value_on),
          gainCents: num(costs.gain_cents),
        }
      : null,
    can: { ...toCan(can), bringBack: can.bring_back === true },
    plans: list(raw.plans).map((p) => ({
      id: String(p.id),
      name: String(p.name),
      everyCount: Number(p.every_count),
      everyUnit: p.every_unit as Plan["everyUnit"],
      nextDue: String(p.next_due),
      late: p.late === true,
      supplierId: str(p.supplier_id),
      supplier: str(p.supplier),
      isActive: p.is_active !== false,
      lastDone: str(p.last_done),
      version: Number(p.version ?? 1),
    })),
    thisYear: {
      from: String(year.from ?? ""),
      count: Number(year.count ?? 0),
      costCents: num(year.cost_cents),
      records: list(year.records).map((r) => ({
        id: String(r.id),
        kind: r.kind as MaintenanceKind,
        doneOn: String(r.done_on),
        work: String(r.work),
        costCents: num(r.cost_cents),
      })),
    },
    records: list(raw.records).map(toRecord),
    recordsTotal: Number(raw.records_total ?? 0),
    files: list(raw.files).map((f) => ({
      id: String(f.id),
      kind: f.kind as FileKind,
      title: String(f.title),
      path: String(f.path),
      contentType: String(f.content_type),
      bytes: Number(f.bytes ?? 0),
      addedAt: String(f.added_at),
      maintenance:
        f.maintenance && typeof f.maintenance === "object"
          ? {
              kind: (f.maintenance as Raw).kind as MaintenanceKind,
              doneOn: String((f.maintenance as Raw).done_on),
            }
          : null,
    })),
    parts: list(raw.parts).map((p) => ({
      id: String(p.id),
      tag: String(p.tag),
      quantity: Number(p.quantity),
      status: p.status as AssetStatus,
    })),
  };
}

/** The asset a service panel is about: what logging and planning need of it. */
export interface ServiceTarget {
  readonly id: string;
  readonly tag: string;
  readonly name: string;
  readonly version: number;
  readonly status: AssetStatus;
  readonly boughtOn: string | null;
  /** The person sees and enters costs. */
  readonly costs: boolean;
  /** Its plans in use, for a service. */
  readonly plans: ReadonlyArray<{
    id: string;
    name: string;
    everyCount: number;
    everyUnit: ServiceUnit;
    lastDone: string | null;
    supplierId: string | null;
  }>;
}

/** What the service panels need of an asset. */
export function serviceTarget(asset: Asset): ServiceTarget {
  return {
    id: asset.id,
    tag: asset.tag,
    name: asset.name,
    version: asset.version,
    status: asset.status,
    boughtOn: asset.boughtOn,
    costs: asset.costs !== null,
    plans: asset.plans.filter((p) => p.isActive),
  };
}

function toRecord(r: Raw): MaintenanceRecord {
  return {
    id: String(r.id),
    kind: r.kind as MaintenanceKind,
    doneOn: String(r.done_on),
    work: String(r.work ?? ""),
    costCents: num(r.cost_cents),
    version: Number(r.version ?? 1),
    planId: str(r.plan_id),
    plan: str(r.plan),
    supplierId: str(r.supplier_id),
    doneBy: str(r.done_by),
    who: str(r.who),
    movedPlan: r.moved_plan === true,
    files: Number(r.files ?? 0),
  };
}

// ── History ─────────────────────────────────────────────────────────────────────────────────
export type HistoryEvent =
  | {
      kind: "added" | "moved" | "split";
      at: string;
      by: string | null;
      quantity: number;
      note: string | null;
      from: Where | null;
      to: Where;
      splitTo: { id: string; tag: string } | null;
    }
  | {
      kind: "repair" | "service";
      at: string;
      by: string | null;
      doneOn: string;
      work: string;
      doneBy: string | null;
      plan: string | null;
      costCents: number | null;
      removed: { at: string; by: string | null; reason: string } | null;
    }
  | {
      kind: "check";
      at: string;
      by: string | null;
      place: string | null;
      result: "seen" | "missing" | "elsewhere";
      found: number;
      expected: number;
    }
  | { kind: "change"; at: string; by: string | null; action: string; before: Raw | null; after: Raw | null };

export function toHistory(raw: unknown): HistoryEvent[] {
  return list(raw).flatMap((e): HistoryEvent[] => {
    const at = String(e.at ?? "");
    const by = str(e.by);
    switch (e.kind) {
      case "added":
      case "moved":
      case "split": {
        const split = e.split_to && typeof e.split_to === "object" ? (e.split_to as Raw) : null;
        return [
          {
            kind: e.kind,
            at,
            by,
            quantity: Number(e.quantity ?? 1),
            note: str(e.note),
            from: e.from ? toWhere(e.from) : null,
            to: toWhere(e.to),
            splitTo: split ? { id: String(split.id), tag: String(split.tag) } : null,
          },
        ];
      }
      case "repair":
      case "service": {
        const removed = e.removed && typeof e.removed === "object" ? (e.removed as Raw) : null;
        return [
          {
            kind: e.kind,
            at,
            by,
            doneOn: String(e.done_on),
            work: String(e.work ?? ""),
            doneBy: str(e.done_by),
            plan: str(e.plan),
            costCents: num(e.cost_cents),
            removed: removed
              ? { at: String(removed.at), by: str(removed.by), reason: String(removed.reason ?? "") }
              : null,
          },
        ];
      }
      case "check":
        return [
          {
            kind: "check",
            at,
            by,
            place: str(e.place),
            result: (e.result as "seen" | "missing" | "elsewhere") ?? "seen",
            found: Number(e.found ?? 0),
            expected: Number(e.expected ?? 0),
          },
        ];
      case "change":
        return [
          {
            kind: "change",
            at,
            by,
            action: String(e.action ?? ""),
            before: (e.before as Raw | null) ?? null,
            after: (e.after as Raw | null) ?? null,
          },
        ];
      default:
        return [];
    }
  });
}

/** Where something is, in a few words: "Walk-in · Kitchen · Ama". */
export function whereWords(where: Pick<Where, "place" | "division" | "staff">, location?: string | null): string {
  const parts = [where.place ?? "No place", where.division, where.staff];
  if (location) parts.unshift(location);
  return parts.filter(Boolean).join(" · ");
}

// ── Words for numbers and days ─────────────────────────────────────────────────────────────
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function formatCents(cents: number | null | undefined): string {
  return cents === null || cents === undefined ? "—" : dollars.format(cents / 100);
}

/** A gain with its sign: "+$12.00", "−$57.14". */
export function formatGain(cents: number): string {
  if (cents === 0) return dollars.format(0);
  return `${cents > 0 ? "+" : "−"}${dollars.format(Math.abs(cents) / 100)}`;
}

/** Dollars typed as cents: null when left empty, undefined when it is not an amount. */
export function parseDollars(value: string): number | null | undefined {
  const text = value.replace(/[$,\s]/g, "");
  if (!text) return null;
  return /^\d{1,9}(\.\d{1,2})?$/.test(text) ? Math.round(Number(text) * 100) : undefined;
}

/** Cents as the text of a money field: 120000 → "1200.00". */
export function centsText(cents: number | null | undefined): string {
  return cents === null || cents === undefined ? "" : (cents / 100).toFixed(2);
}

/** "7 years", "18 months", "2 years 6 months". */
export function formatMonths(months: number | null | undefined): string {
  if (!months) return "—";
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const y = years ? `${years} ${years === 1 ? "year" : "years"}` : "";
  const m = rest ? `${rest} ${rest === 1 ? "month" : "months"}` : "";
  return [y, m].filter(Boolean).join(" ");
}

const dayFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/** A day as stored (YYYY-MM-DD) in words: "Jan 15, 2024". */
export function formatDay(day: string | null | undefined): string {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return "—";
  return dayFormat.format(new Date(`${day}T00:00:00Z`));
}

/** Days from one day to another, both YYYY-MM-DD. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** "Due in 12 days", "Due today", "3 days late". */
export function dueWords(day: string, today: string): string {
  const d = daysBetween(today, day);
  if (d === 0) return "Due today";
  if (d > 0) return `Due in ${d} ${d === 1 ? "day" : "days"}`;
  return `${-d} ${d === -1 ? "day" : "days"} late`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** "Every 3 months", "Every year". */
export function everyWords(count: number, unit: ServiceUnit): string {
  const words = SERVICE_UNITS.find((u) => u.key === unit) ?? SERVICE_UNITS[2]!;
  return count === 1 ? `Every ${words.one}` : `Every ${count} ${words.many}`;
}

/**
 * The day a plan is next due when done on a day, as the database counts it
 * (private.service_after): a month later from Jan 31 is the last day of February.
 */
export function serviceAfter(day: string, count: number, unit: ServiceUnit): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  if (unit === "day" || unit === "week") {
    const t = new Date(Date.UTC(y, m - 1, d + count * (unit === "week" ? 7 : 1)));
    return t.toISOString().slice(0, 10);
  }
  const months = unit === "month" ? count : count * 12;
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

// ── The list's address ──────────────────────────────────────────────────────────────────────
/** What the list shows, kept in the address so a refresh, Back and a shared link keep it. */
export interface AssetQuery {
  readonly show: AssetShow;
  readonly q: string;
  readonly category: string | null;
  readonly place: string | null;
  readonly division: string | null;
  readonly supplier: string | null;
  readonly sort: AssetSort;
  readonly dir: "asc" | "desc";
  readonly page: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

type Params = Record<string, string | string[] | undefined>;
const one = (params: Params, key: string) => {
  const value = params[key];
  return typeof value === "string" ? value : Array.isArray(value) ? (value[0] ?? "") : "";
};

export function parseAssetQuery(params: Params): AssetQuery {
  const show = one(params, "show");
  const sort = one(params, "sort");
  const page = Number(one(params, "page"));
  const id = (key: string) => {
    const value = one(params, key);
    return isUuid(value) ? value : null;
  };
  return {
    show: SHOWS.some((s) => s.key === show) ? (show as AssetShow) : "all",
    q: one(params, "q").slice(0, 120),
    category: id("category"),
    place: id("place"),
    division: id("division"),
    supplier: id("supplier"),
    sort: SORTS.includes(sort as AssetSort) ? (sort as AssetSort) : "tag",
    dir: one(params, "dir") === "desc" ? "desc" : "asc",
    page: Number.isInteger(page) && page > 1 && page < 10_000 ? page : 1,
  };
}

export const EMPTY_QUERY: AssetQuery = parseAssetQuery({});

/** The list's address for a query; defaults are left out. */
export function assetsHref(query: AssetQuery, base = "/assets"): string {
  const params = new URLSearchParams();
  if (query.show !== "all") params.set("show", query.show);
  if (query.q.trim()) params.set("q", query.q.trim());
  for (const key of ["category", "place", "division", "supplier"] as const) {
    if (query[key]) params.set(key, query[key]!);
  }
  if (query.sort !== "tag") params.set("sort", query.sort);
  if (query.dir !== "asc") params.set("dir", query.dir);
  if (query.page > 1) params.set("page", String(query.page));
  const text = params.toString();
  return text ? `${base}?${text}` : base;
}

/** The api.asset_list request for a query. */
export function listRequest(locationId: string, query: AssetQuery, size = 50) {
  return {
    location_id: locationId,
    show: query.show,
    ...(query.q.trim() ? { search: query.q.trim() } : {}),
    ...(query.category ? { category_id: query.category } : {}),
    ...(query.place ? { place_id: query.place } : {}),
    ...(query.division ? { division_id: query.division } : {}),
    ...(query.supplier ? { supplier_id: query.supplier } : {}),
    sort: query.sort,
    dir: query.dir,
    page: query.page,
    size,
  };
}

// ── CSV ─────────────────────────────────────────────────────────────────────────────────────
/** One CSV cell: quoted when needed, and a leading = + - @ made harmless for spreadsheets. */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  // Numbers are the page's own, never typed text: a minus stays a minus.
  if (typeof value === "number") return String(value);
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function csvLine(values: ReadonlyArray<string | number | null | undefined>): string {
  return values.map(csvCell).join(",");
}

// ── Maintenance ─────────────────────────────────────────────────────────────────────────────
export type MaintenanceShow = "due" | "repair" | "log" | "plans";
export const MAINTENANCE_SHOWS: ReadonlyArray<{ key: MaintenanceShow; label: string }> = [
  { key: "due", label: "Due soon" },
  { key: "repair", label: "In repair" },
  { key: "log", label: "Work done" },
  { key: "plans", label: "All plans" },
];

export interface AssetRef {
  readonly id: string;
  readonly tag: string;
  readonly name: string;
}

export interface DuePlan {
  readonly id: string;
  readonly name: string;
  readonly everyCount: number;
  readonly everyUnit: ServiceUnit;
  readonly nextDue: string;
  readonly late: boolean;
  readonly isActive: boolean;
  readonly version: number;
  readonly supplierId: string | null;
  readonly supplier: string | null;
  readonly lastDone: string | null;
  readonly asset: AssetRef & { place: string | null };
}
export interface InRepair extends AssetRef {
  readonly version: number;
  readonly place: string | null;
  readonly since: string | null;
  readonly lastRepair: { id: string; doneOn: string; work: string; doneBy: string | null } | null;
}
export interface LogLine {
  readonly id: string;
  readonly kind: MaintenanceKind;
  readonly doneOn: string;
  readonly work: string;
  readonly doneBy: string | null;
  readonly plan: string | null;
  readonly costCents: number | null;
  readonly removed: boolean;
  readonly asset: AssetRef;
}

export type MaintenanceRows =
  | { show: "due"; rows: readonly DuePlan[] }
  | { show: "plans"; rows: readonly DuePlan[] }
  | { show: "repair"; rows: readonly InRepair[] }
  | { show: "log"; rows: readonly LogLine[] };

export interface MaintenanceList {
  readonly today: string;
  readonly costs: boolean;
  readonly counts: Record<MaintenanceShow | "late", number>;
  readonly total: number;
  readonly page: number;
  readonly size: number;
  /** What the log's repairs and services cost, for those who see costs. */
  readonly costCents: number | null;
  readonly list: MaintenanceRows;
}

const ref = (raw: unknown): AssetRef => {
  const a = (raw ?? {}) as Raw;
  return { id: String(a.id), tag: String(a.tag ?? ""), name: String(a.name ?? "") };
};

export function toMaintenanceList(raw: Raw, show: MaintenanceShow): MaintenanceList {
  const counts = (raw.counts ?? {}) as Raw;
  const rows = list(raw.rows);
  const listed: MaintenanceRows =
    show === "repair"
      ? {
          show,
          rows: rows.map((r) => {
            const last = r.last_repair && typeof r.last_repair === "object" ? (r.last_repair as Raw) : null;
            return {
              ...ref(r),
              version: Number(r.version ?? 1),
              place: str(r.place),
              since: str(r.since),
              lastRepair: last
                ? {
                    id: String(last.id),
                    doneOn: String(last.done_on),
                    work: String(last.work ?? ""),
                    doneBy: str(last.done_by),
                  }
                : null,
            };
          }),
        }
      : show === "log"
        ? {
            show,
            rows: rows.map((r) => ({
              id: String(r.id),
              kind: r.kind as MaintenanceKind,
              doneOn: String(r.done_on),
              work: String(r.work ?? ""),
              doneBy: str(r.done_by),
              plan: str(r.plan),
              costCents: num(r.cost_cents),
              removed: r.removed === true,
              asset: ref(r.asset),
            })),
          }
        : {
            show: show === "plans" ? "plans" : "due",
            rows: rows.map((r) => ({
              id: String(r.id),
              name: String(r.name),
              everyCount: Number(r.every_count),
              everyUnit: r.every_unit as ServiceUnit,
              nextDue: String(r.next_due),
              late: r.late === true,
              isActive: r.is_active !== false,
              version: Number(r.version ?? 1),
              supplierId: str(r.supplier_id),
              supplier: str(r.supplier),
              lastDone: str(r.last_done),
              asset: { ...ref(r.asset), place: str(((r.asset ?? {}) as Raw).place) },
            })),
          };
  return {
    today: String(raw.today ?? ""),
    costs: raw.costs === true,
    counts: {
      due: Number(counts.due ?? 0),
      late: Number(counts.late ?? 0),
      repair: Number(counts.repair ?? 0),
      log: Number(counts.log ?? 0),
      plans: Number(counts.plans ?? 0),
    },
    total: Number(raw.total ?? 0),
    page: Number(raw.page ?? 1),
    size: Number(raw.size ?? 50),
    costCents: num(raw.cost_cents),
    list: listed,
  };
}

/** What the Maintenance page shows, kept in the address. */
export interface MaintenanceQuery {
  readonly show: MaintenanceShow;
  readonly q: string;
  readonly kind: MaintenanceKind | null;
  readonly supplier: string | null;
  readonly from: string | null;
  readonly to: string | null;
  readonly page: number;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseMaintenanceQuery(params: Params): MaintenanceQuery {
  const show = one(params, "show");
  const kind = one(params, "kind");
  const page = Number(one(params, "page"));
  const supplier = one(params, "supplier");
  const day = (key: string) => {
    const value = one(params, key);
    return DAY.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ? value : null;
  };
  return {
    show: MAINTENANCE_SHOWS.some((s) => s.key === show) ? (show as MaintenanceShow) : "due",
    q: one(params, "q").slice(0, 120),
    kind: kind === "repair" || kind === "service" ? kind : null,
    supplier: isUuid(supplier) ? supplier : null,
    from: day("from"),
    to: day("to"),
    page: Number.isInteger(page) && page > 1 && page < 10_000 ? page : 1,
  };
}

export function maintenanceHref(query: MaintenanceQuery): string {
  const params = new URLSearchParams();
  if (query.show !== "due") params.set("show", query.show);
  if (query.q.trim()) params.set("q", query.q.trim());
  // The log's own filters go only with the log.
  if (query.show === "log") {
    if (query.kind) params.set("kind", query.kind);
    if (query.supplier) params.set("supplier", query.supplier);
    if (query.from) params.set("from", query.from);
    if (query.to) params.set("to", query.to);
  }
  if (query.page > 1) params.set("page", String(query.page));
  const text = params.toString();
  return text ? `/maintenance?${text}` : "/maintenance";
}

export function maintenanceRequest(locationId: string, query: MaintenanceQuery, size = 50) {
  return {
    location_id: locationId,
    show: query.show,
    ...(query.q.trim() ? { search: query.q.trim() } : {}),
    ...(query.show === "log" && query.kind ? { kind: query.kind } : {}),
    ...(query.show === "log" && query.supplier ? { supplier_id: query.supplier } : {}),
    ...(query.show === "log" && query.from ? { from: query.from } : {}),
    ...(query.show === "log" && query.to ? { to: query.to } : {}),
    page: query.page,
    size,
  };
}
