"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireWorkspace } from "@/lib/auth/staff";
import { processPaper } from "./asset-files";
import { auditExport, EXPORT_NOT_RECORDED } from "./export-audit";
import {
  LIVE_STATUSES,
  SERVICE_UNITS,
  COST_KINDS,
  FILE_KINDS,
  isUuid,
  parseAssetQuery,
  csvLine,
  formatMonths,
  STATUS_LABEL,
  CONDITION_LABEL,
  serviceTarget,
  toAsset,
  type AssetQuery,
  type AssetStatus,
  type FileKind,
  type ServiceTarget,
  type Retirement,
  RETIREMENTS,
} from "./assets";
import { ASSET_BUCKET, assetLocation, loadAssetList, loadAssetSetup } from "./assets-server";
import { ImageRejected, processProductImage } from "./image";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Asset writes (ADR-108). The database checks every permission (assets.edit, .move,
 * .retire with the authenticator code, .costs for money) and every value; these only shape
 * the request and turn its answer into a sentence, with the field it is about.
 */

export interface AssetActionResult {
  readonly ok: boolean;
  readonly error?: string;
  /** The field the refusal is about, as the form names it. */
  readonly field?: string;
  readonly id?: string;
  readonly tag?: string;
  readonly split?: boolean;
}

/** The database's field names, as the forms name them. */
const FIELDS: Record<string, string> = {
  name: "name",
  category: "category",
  quantity: "quantity",
  status: "status",
  condition: "condition",
  bought_on: "boughtOn",
  price_cents: "price",
  useful_life_months: "life",
  residual_percent: "residual",
  supplier: "supplier",
  location: "location",
  place: "place",
  division: "division",
  staff: "staff",
  how: "how",
  on: "on",
  reason: "reason",
  received_cents: "received",
  email: "email",
  kind: "kind",
  title: "title",
  every_count: "every",
  every_unit: "every",
  next_due: "nextDue",
  done_on: "doneOn",
  work: "work",
  cost_cents: "cost",
  supplier_id: "supplier",
  plan_id: "plan",
};

function refusal(message: string, what: string): AssetActionResult {
  const [code, ...rest] = message.split(": ");
  let detail = rest.join(": ").trim();
  let field: string | undefined;
  const named = /^([a-z_]+): (.+)$/.exec(detail);
  if (named && FIELDS[named[1]!]) {
    field = FIELDS[named[1]!];
    detail = named[2]!;
  }
  const sentence = detail
    ? `${detail.charAt(0).toUpperCase()}${detail.slice(1)}${/[.!?]$/.test(detail) ? "" : "."}`
    : "";
  switch (code) {
    case "MAKOLA_FORBIDDEN":
      return { ok: false, error: sentence || `You don't have permission to ${what}.` };
    case "MAKOLA_STALE":
      return { ok: false, error: "Someone else changed this in the meantime. Reload the page and try again." };
    case "MAKOLA_CONFLICT":
      return { ok: false, error: sentence || "That is already there.", field };
    case "MAKOLA_NOT_FOUND":
      return { ok: false, error: sentence || "It is no longer there. Reload the page." };
    case "MAKOLA_INVALID_INPUT":
      return { ok: false, error: sentence || "Check the details.", field };
    case "MAKOLA_IN_USE":
      return { ok: false, error: sentence || "It is in use, so it is kept." };
    default:
      reportUnexpected("admin/asset-actions", message);
      return { ok: false, error: "Something went wrong. Nothing was saved. Try again." };
  }
}

const reload = { ok: false, error: "Reload the page and try again." } as const;
const text = (value: unknown, max: number) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
const day = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null);
const whole = (value: unknown) => (typeof value === "number" && Number.isInteger(value) ? value : null);

async function client() {
  const { context } = await requireWorkspace("admin.assets");
  return context.client;
}

function refreshAssets(id?: string) {
  revalidatePath("/assets", "layout");
  revalidatePath("/maintenance");
  if (id) revalidatePath(`/assets/${id}`);
}

// ── Adding and changing ────────────────────────────────────────────────────────────────────
export interface SaveAssetInput {
  readonly id?: string;
  readonly version?: number;
  /** Where a new asset starts; an existing one moves instead. */
  readonly locationId?: string;
  readonly placeId?: string | null;
  readonly divisionId?: string | null;
  readonly staffId?: string | null;
  readonly name: string;
  readonly categoryId: string;
  readonly quantity: number;
  readonly make: string;
  readonly model: string;
  readonly serialNumber: string;
  readonly power: string;
  readonly status: string;
  readonly condition: string | null;
  readonly notes: string;
  readonly supplierId: string | null;
  readonly boughtOn: string | null;
  readonly warrantyUntil: string | null;
  /** Left out by someone who does not see costs: the database keeps what is there. */
  readonly priceCents?: number | null;
  readonly usefulLifeMonths?: number | null;
}

export async function saveAsset(input: SaveAssetInput): Promise<AssetActionResult> {
  const editing = input.id !== undefined;
  if (editing ? !isUuid(input.id) || !whole(input.version) : !isUuid(input.locationId)) return reload;
  if (!isUuid(input.categoryId)) return { ok: false, error: "Choose a category.", field: "category" };
  for (const id of [input.placeId, input.divisionId, input.staffId, input.supplierId]) {
    if (id && !isUuid(id)) return reload;
  }
  const p: Record<string, unknown> = {
    name: text(input.name, 120),
    category_id: input.categoryId,
    quantity: whole(input.quantity) ?? 0,
    make: text(input.make, 80),
    model: text(input.model, 80),
    serial_number: text(input.serialNumber, 80),
    power: text(input.power, 40),
    status: input.status,
    condition: input.condition,
    notes: text(input.notes, 4000),
    supplier_id: input.supplierId,
    bought_on: day(input.boughtOn),
    warranty_until: day(input.warrantyUntil),
  };
  if (input.priceCents !== undefined) p.price_cents = input.priceCents;
  if (input.usefulLifeMonths !== undefined) p.useful_life_months = input.usefulLifeMonths;
  if (editing) {
    p.id = input.id;
    p.version = input.version;
  } else {
    p.location_id = input.locationId;
    p.place_id = input.placeId ?? null;
    p.division_id = input.divisionId ?? null;
    p.assigned_staff_id = input.staffId ?? null;
  }
  const { data, error } = await (await client()).rpc("save_asset", { p: p as never });
  if (error) return refusal(error.message, editing ? "change assets" : "add assets");
  const saved = data as { id: string; tag: string };
  refreshAssets(saved.id);
  return { ok: true, id: saved.id, tag: saved.tag };
}

// ── Moving, retiring, bringing back ────────────────────────────────────────────────────────
export async function moveAsset(input: {
  id: string;
  version: number;
  quantity: number;
  locationId: string;
  placeId: string | null;
  divisionId: string | null;
  staffId: string | null;
  note: string;
}): Promise<AssetActionResult> {
  if (!isUuid(input.id) || !whole(input.version) || !isUuid(input.locationId)) return reload;
  for (const id of [input.placeId, input.divisionId, input.staffId]) if (id && !isUuid(id)) return reload;
  const { data, error } = await (
    await client()
  ).rpc("move_asset", {
    p: {
      id: input.id,
      version: input.version,
      quantity: whole(input.quantity) ?? 0,
      location_id: input.locationId,
      place_id: input.placeId,
      division_id: input.divisionId,
      assigned_staff_id: input.staffId,
      note: text(input.note, 300),
    },
  });
  if (error) return refusal(error.message, "move assets");
  const moved = data as { id: string; tag: string; split: boolean };
  refreshAssets(input.id);
  return { ok: true, id: moved.id, tag: moved.tag, split: moved.split };
}

export async function retireAsset(input: {
  id: string;
  version: number;
  quantity: number;
  how: Retirement;
  on: string;
  reason: string;
  receivedCents: number | null;
}): Promise<AssetActionResult> {
  if (!isUuid(input.id) || !whole(input.version) || !RETIREMENTS.includes(input.how)) return reload;
  const { data, error } = await (
    await client()
  ).rpc("retire_asset", {
    p: {
      id: input.id,
      version: input.version,
      quantity: whole(input.quantity) ?? 0,
      how: input.how,
      on: day(input.on),
      reason: text(input.reason, 500),
      ...(input.how === "sold" && input.receivedCents !== null ? { received_cents: input.receivedCents } : {}),
    },
  });
  if (error) {
    const result = refusal(error.message, "retire assets");
    return error.message.startsWith("MAKOLA_FORBIDDEN")
      ? { ok: false, error: "Retiring needs the admin or the location manager, signed in with the authenticator code." }
      : result;
  }
  const retired = data as { id: string; tag: string; split: boolean };
  refreshAssets(input.id);
  return { ok: true, id: retired.id, tag: retired.tag, split: retired.split };
}

export async function bringBackAsset(input: {
  id: string;
  version: number;
  reason: string;
}): Promise<AssetActionResult> {
  if (!isUuid(input.id) || !whole(input.version)) return reload;
  const { error } = await (
    await client()
  ).rpc("bring_back_asset", {
    p: { id: input.id, version: input.version, reason: text(input.reason, 500) },
  });
  if (error) return refusal(error.message, "bring assets back");
  refreshAssets(input.id);
  return { ok: true, id: input.id };
}

// ── Photo and papers ───────────────────────────────────────────────────────────────────────
export async function setAssetPhoto(form: FormData): Promise<AssetActionResult> {
  const id = form.get("id");
  const file = form.get("photo");
  if (!isUuid(id)) return reload;
  const db = await client();
  if (!(file instanceof File) || file.size === 0) {
    const { error } = await db.rpc("set_asset_photo", { p_id: id, p_path: null as never });
    if (error) return refusal(error.message, "change assets");
    refreshAssets(id);
    return { ok: true, id };
  }
  let image;
  try {
    image = await processProductImage(file);
  } catch (error) {
    return { ok: false, error: error instanceof ImageRejected ? error.message : "That photo could not be used." };
  }
  const path = `assets/${id}/${randomUUID()}.webp`;
  const upload = await db.storage
    .from(ASSET_BUCKET)
    .upload(path, image.data, { contentType: "image/webp", upsert: false });
  if (upload.error) return { ok: false, error: "You don't have permission to change this asset's photo." };
  const { error } = await db.rpc("set_asset_photo", { p_id: id, p_path: path });
  if (error) return refusal(error.message, "change assets");
  refreshAssets(id);
  return { ok: true, id };
}

export async function addAssetFile(form: FormData): Promise<AssetActionResult> {
  const assetId = form.get("assetId");
  const maintenanceId = form.get("maintenanceId");
  const kind = form.get("kind");
  const title = text(form.get("title"), 120);
  const file = form.get("file");
  if (!isUuid(assetId) || (maintenanceId && !isUuid(maintenanceId))) return reload;
  if (!FILE_KINDS.includes(kind as FileKind)) return { ok: false, error: "Say what the paper is.", field: "kind" };
  if (!title) return { ok: false, error: "Give the paper a name.", field: "title" };
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a file.", field: "file" };
  let paper;
  try {
    paper = await processPaper(file);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof ImageRejected ? error.message : "That file could not be used.",
      field: "file",
    };
  }
  const db = await client();
  const path = `assets/${assetId}/files/${randomUUID()}.${paper.extension}`;
  const upload = await db.storage
    .from(ASSET_BUCKET)
    .upload(path, paper.data, { contentType: paper.contentType, upsert: false });
  if (upload.error) return { ok: false, error: "You don't have permission to add papers to this asset." };
  const { data, error } = await db.rpc("add_asset_file", {
    p: {
      asset_id: assetId,
      ...(maintenanceId ? { maintenance_id: maintenanceId } : {}),
      kind: kind as FileKind,
      title,
      path,
      bytes: paper.data.length,
    },
  });
  if (error) {
    return error.message.startsWith("MAKOLA_FORBIDDEN") && COST_KINDS.includes(kind as FileKind)
      ? {
          ok: false,
          error: "Receipts and invoices show what was paid: only those who see costs add them.",
          field: "kind",
        }
      : refusal(error.message, "add papers");
  }
  refreshAssets(assetId);
  return { ok: true, id: (data as { id: string }).id };
}

export async function removeAssetFile(input: {
  id: string;
  assetId: string;
  reason: string;
}): Promise<AssetActionResult> {
  if (!isUuid(input.id) || !isUuid(input.assetId)) return reload;
  const { error } = await (
    await client()
  ).rpc("remove_asset_file", {
    p: { id: input.id, reason: text(input.reason, 300) },
  });
  if (error) return refusal(error.message, "take papers off");
  refreshAssets(input.assetId);
  return { ok: true };
}

// ── Places and categories ──────────────────────────────────────────────────────────
export async function savePlace(input: {
  id?: string;
  locationId: string;
  name: string;
  isActive: boolean;
}): Promise<AssetActionResult> {
  if ((input.id !== undefined && !isUuid(input.id)) || !isUuid(input.locationId)) return reload;
  const { data, error } = await (
    await client()
  ).rpc("save_place", {
    p: {
      ...(input.id ? { id: input.id } : { location_id: input.locationId }),
      name: text(input.name, 60),
      is_active: input.isActive === true,
    },
  });
  if (error) return refusal(error.message, "change places");
  refreshAssets();
  return { ok: true, id: (data as { id: string }).id };
}

export async function saveAssetCategory(input: {
  id?: string;
  name: string;
  usefulLifeMonths?: number | null;
  residualPercent?: number;
  isActive: boolean;
}): Promise<AssetActionResult> {
  if (input.id !== undefined && !isUuid(input.id)) return reload;
  const { data, error } = await (
    await client()
  ).rpc("save_asset_category", {
    p: {
      ...(input.id ? { id: input.id } : {}),
      name: text(input.name, 60),
      ...(input.usefulLifeMonths !== undefined ? { useful_life_months: input.usefulLifeMonths } : {}),
      ...(input.residualPercent !== undefined ? { residual_percent: input.residualPercent } : {}),
      is_active: input.isActive === true,
    },
  });
  if (error) return refusal(error.message, "change categories");
  refreshAssets();
  return { ok: true, id: (data as { id: string }).id };
}

// ── Finding and exporting ──────────────────────────────────────────────────────────────────
/** An asset from a typed or scanned label: its tag, or a serial number only one asset has. */
export async function findAsset(code: string): Promise<AssetActionResult> {
  const value = typeof code === "string" ? code.trim().slice(0, 200) : "";
  if (!value) return { ok: false, error: "Type or scan a label." };
  const { data, error } = await (await client()).rpc("find_asset", { p_code: value });
  if (error) return refusal(error.message, "see assets");
  const found = data as { id: string; tag: string };
  return { ok: true, id: found.id, tag: found.tag };
}

/** The list as it is filtered, every page, as CSV (costs only for those who see them). */
// ── Service (A2) ───────────────────────────────────────────────────────────────────────────
export interface SavePlanInput {
  readonly id?: string;
  readonly version?: number;
  readonly assetId: string;
  readonly name: string;
  readonly everyCount: number;
  readonly everyUnit: string;
  readonly nextDue: string | null;
  readonly supplierId: string | null;
  readonly isActive: boolean;
}

export async function saveMaintenancePlan(input: SavePlanInput): Promise<AssetActionResult> {
  if (!isUuid(input.assetId) || (input.id !== undefined && !isUuid(input.id))) return reload;
  if (!SERVICE_UNITS.some((u) => u.key === input.everyUnit))
    return { ok: false, error: "Choose how often.", field: "every" };
  const { data, error } = await (
    await client()
  ).rpc("save_maintenance_plan", {
    p: {
      ...(input.id ? { id: input.id, version: whole(input.version) } : { asset_id: input.assetId }),
      name: text(input.name, 80),
      every_count: whole(input.everyCount),
      every_unit: input.everyUnit,
      next_due: day(input.nextDue),
      supplier_id: isUuid(input.supplierId) ? input.supplierId : null,
      is_active: input.isActive === true,
    },
  });
  if (error) return refusal(error.message, "plan service");
  refreshAssets(input.assetId);
  return { ok: true, id: String((data as { id: string }).id) };
}

export interface LogMaintenanceInput {
  readonly assetId: string;
  /** Needed only with a new status. */
  readonly version?: number;
  readonly kind: string;
  readonly planId: string | null;
  readonly doneOn: string | null;
  readonly work: string;
  readonly supplierId: string | null;
  readonly doneBy: string;
  /** Left out by someone who does not see costs. */
  readonly costCents?: number | null;
  /** The asset's status afterwards; null leaves it. */
  readonly status: string | null;
}

export async function logMaintenance(
  input: LogMaintenanceInput,
): Promise<AssetActionResult & { planNextDue?: string | null }> {
  if (!isUuid(input.assetId) || (input.planId !== null && !isUuid(input.planId))) return reload;
  if (input.kind !== "repair" && input.kind !== "service")
    return { ok: false, error: "Choose repair or service.", field: "kind" };
  if (input.status !== null && !LIVE_STATUSES.includes(input.status as never)) return reload;
  const supplier = isUuid(input.supplierId) ? input.supplierId : null;
  const { data, error } = await (
    await client()
  ).rpc("log_maintenance", {
    p: {
      asset_id: input.assetId,
      ...(input.status ? { status: input.status, version: whole(input.version) } : {}),
      kind: input.kind,
      ...(input.planId ? { plan_id: input.planId } : {}),
      done_on: day(input.doneOn),
      work: text(input.work, 500),
      supplier_id: supplier,
      done_by: supplier ? null : text(input.doneBy, 120),
      ...(input.costCents !== undefined && input.costCents !== null ? { cost_cents: whole(input.costCents) } : {}),
    },
  });
  if (error) return refusal(error.message, "log repairs and services");
  refreshAssets(input.assetId);
  const result = data as { id: string; plan_next_due: string | null };
  return { ok: true, id: String(result.id), planNextDue: result.plan_next_due ?? null };
}

export interface CorrectMaintenanceInput {
  readonly id: string;
  readonly assetId: string;
  readonly version: number;
  readonly doneOn: string | null;
  readonly work: string;
  readonly supplierId: string | null;
  readonly doneBy: string;
  /** Left out by someone who does not see costs: the database keeps what is there. */
  readonly costCents?: number | null;
}

export async function correctMaintenance(
  input: CorrectMaintenanceInput,
): Promise<AssetActionResult & { planNextDue?: string | null }> {
  if (!isUuid(input.id) || !isUuid(input.assetId)) return reload;
  const supplier = isUuid(input.supplierId) ? input.supplierId : null;
  const { data, error } = await (
    await client()
  ).rpc("correct_maintenance", {
    p: {
      id: input.id,
      version: whole(input.version),
      done_on: day(input.doneOn),
      work: text(input.work, 500),
      supplier_id: supplier,
      done_by: supplier ? null : text(input.doneBy, 120),
      ...(input.costCents !== undefined
        ? { cost_cents: input.costCents === null ? null : whole(input.costCents) }
        : {}),
    },
  });
  if (error) return refusal(error.message, "correct repairs and services");
  refreshAssets(input.assetId);
  return { ok: true, planNextDue: (data as { plan_next_due?: string | null }).plan_next_due ?? null };
}

/** An asset as the service panels need it, fresh, for logging from the Maintenance page. */
export async function loadServiceTarget(
  assetId: string,
): Promise<{ ok: true; target: ServiceTarget } | { ok: false; error: string }> {
  if (!isUuid(assetId)) return { ok: false, error: "Reload the page and try again." };
  const { data, error } = await (await client()).rpc("asset", { p_id: assetId });
  if (error) return { ok: false, error: refusal(error.message, "see this asset").error ?? "Try again." };
  const asset = toAsset(data as Record<string, unknown>);
  if (!asset.can.edit) return { ok: false, error: "You can't log repairs or services for this asset." };
  return { ok: true, target: serviceTarget(asset) };
}

/**
 * Maintenance → Log work (owner request, 2026-12-24): the assets at the location a name, tag or
 * serial finds, at most eight, retired ones left out, to choose the one the work was on.
 */
export async function findAssetsToLog(input: {
  locationId: string;
  q: string;
}): Promise<
  | { ok: true; rows: readonly { id: string; tag: string; name: string; status: AssetStatus }[] }
  | { ok: false; error: string }
> {
  if (!isUuid(input.locationId)) return { ok: false, error: "Reload the page and try again." };
  const q = typeof input.q === "string" ? input.q.trim().slice(0, 120) : "";
  const { context, instances } = await requireWorkspace("admin.assets");
  if (assetLocation(instances, input.locationId) !== input.locationId) {
    return { ok: false, error: "You don't have access to this location." };
  }
  const result = await loadAssetList(context.client, input.locationId, { ...parseAssetQuery({ q }), page: 1 }, 8);
  if (!result.ok) return { ok: false, error: "The assets could not be searched. Try again." };
  return {
    ok: true,
    rows: result.value.rows.map((r) => ({ id: r.id, tag: r.tag, name: r.name, status: r.status })),
  };
}

export async function takeBackMaintenance(input: {
  id: string;
  assetId: string;
  version: number;
  reason: string;
}): Promise<AssetActionResult & { planNextDue?: string | null; planRestored?: boolean }> {
  if (!isUuid(input.id) || !isUuid(input.assetId)) return reload;
  const { data, error } = await (
    await client()
  ).rpc("take_back_maintenance", {
    p: { id: input.id, version: whole(input.version), reason: text(input.reason, 300) },
  });
  if (error) return refusal(error.message, "take back repairs and services");
  refreshAssets(input.assetId);
  const result = data as { plan_restored: boolean; plan_next_due: string | null };
  return { ok: true, planRestored: result.plan_restored === true, planNextDue: result.plan_next_due ?? null };
}

export async function exportAssets(input: {
  locationId: string;
  query: Partial<Record<keyof AssetQuery, string>>;
  /** The assets ticked in the list. */
  ids: readonly string[];
}): Promise<{ ok: true; csv: string; filename: string } | { ok: false; error: string }> {
  if (!isUuid(input.locationId)) return { ok: false, error: "Reload the page and try again." };
  const { context, instances } = await requireWorkspace("admin.assets");
  const locationId = assetLocation(instances, input.locationId);
  if (locationId !== input.locationId) return { ok: false, error: "You don't have access to this location." };
  const query = { ...parseAssetQuery(input.query ?? {}), page: 1 };
  const setup = await loadAssetSetup(context.client, locationId);
  if (!setup.ok) return { ok: false, error: "The list could not be exported. Try again." };

  const picked = new Set(input.ids);
  const rows = [];
  for (let page = 1; page <= 100; page++) {
    const result = await loadAssetList(context.client, locationId, { ...query, page }, 200);
    if (!result.ok) return { ok: false, error: "The list could not be exported. Try again." };
    rows.push(...result.value.rows.filter((r) => picked.has(r.id)));
    if (rows.length >= picked.size || page * 200 >= result.value.total) break;
  }
  const costs = setup.value.can.costs;
  const head = [
    "Tag",
    "Name",
    "Quantity",
    "Category",
    "Place",
    "Division",
    "Assigned to",
    "Status",
    "Condition",
    "Make",
    "Model",
    "Serial number",
    "Supplier",
    "Bought on",
    "Next service",
    "Warranty until",
    ...(costs ? ["Price each", "Paid", "Useful life", "Estimated value"] : []),
  ];
  const money = (v: unknown) => (v === null || v === undefined ? null : Number(v) / 100);
  const lines = rows.map((r) => {
    const d = r.costs;
    return csvLine([
      r.tag,
      r.name,
      r.quantity,
      r.category,
      r.place,
      r.division,
      r.staff,
      STATUS_LABEL[r.status],
      r.condition ? CONDITION_LABEL[r.condition] : null,
      r.make,
      r.model,
      r.serialNumber,
      r.supplier,
      r.boughtOn,
      r.nextService,
      r.warrantyUntil,
      ...(costs
        ? [
            money(d?.priceCents),
            money(d?.paidCents),
            d?.usefulLifeMonths ? formatMonths(d.usefulLifeMonths) : null,
            money(d?.valueCents),
          ]
        : []),
    ]);
  });
  const filters = {
    location: setup.value.location.name,
    show: query.show === "all" ? null : query.show,
    search: query.q,
    category: query.category,
    place: query.place,
    division: query.division,
    supplier: query.supplier,
  };
  if (!(await auditExport(context.client, "assets", rows.length, filters))) {
    return { ok: false, error: EXPORT_NOT_RECORDED };
  }
  const today = setup.value.location.today || new Date().toISOString().slice(0, 10);
  return {
    ok: true,
    csv: `\uFEFF${[csvLine(head), ...lines].join("\r\n")}\r\n`,
    filename: `assets-${today}${query.show !== "all" ? `-${query.show}` : ""}.csv`,
  };
}

// ── Deleting what was made by mistake (ADR-129) ────────────────────────────────────────────
// Each works only while nothing names the thing; the database says what to do instead.

export async function deleteAsset(input: { id: string; version: number }): Promise<AssetActionResult> {
  if (!isUuid(input.id)) return reload;
  const { data, error } = await (
    await client()
  ).rpc("delete_asset", { p: { id: input.id, version: whole(input.version) } });
  if (error) return refusal(error.message, "delete assets");
  refreshAssets();
  const deleted = data as { tag: string; name: string };
  return { ok: true, id: input.id, tag: deleted.tag };
}

export async function deleteMaintenancePlan(input: { id: string; assetId: string }): Promise<AssetActionResult> {
  if (!isUuid(input.id) || !isUuid(input.assetId)) return reload;
  const { error } = await (await client()).rpc("delete_maintenance_plan", { p: { id: input.id } });
  if (error) return refusal(error.message, "delete plans");
  refreshAssets(input.assetId);
  return { ok: true };
}

export async function deletePlace(id: string): Promise<AssetActionResult> {
  if (!isUuid(id)) return reload;
  const { error } = await (await client()).rpc("delete_place", { p: { id } });
  if (error) return refusal(error.message, "delete places");
  refreshAssets();
  return { ok: true };
}

export async function deleteAssetCategory(id: string): Promise<AssetActionResult> {
  if (!isUuid(id)) return reload;
  const { error } = await (await client()).rpc("delete_asset_category", { p: { id } });
  if (error) return refusal(error.message, "delete categories");
  refreshAssets();
  return { ok: true };
}
