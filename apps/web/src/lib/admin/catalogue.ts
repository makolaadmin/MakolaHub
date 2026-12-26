import "server-only";
import type { ApiClient } from "@makola/auth/server";
import { productImageUrl } from "@/lib/catalogue/catalogue";
import { readAllPages } from "./order-pages";

/**
 * Back-office catalogue reads (M2.2). Every query runs with the staff session, so
 * row-level security decides what the caller sees (catalogue.view per division);
 * nothing here uses the secret key.
 */

export type OfferingStatus = "draft" | "active" | "hidden" | "archived";

export interface AdminAccess {
  readonly divisionId: string;
  /** The division's outlets (division_locations) the caller can see. */
  readonly outletIds: string[];
  readonly canEdit: boolean;
  readonly canPrice: boolean;
  readonly canArchive: boolean;
  readonly canToggleAvailability: boolean;
}

export interface AdminVariant {
  readonly id: string;
  readonly name: string;
  readonly isDefault: boolean;
  readonly soldBy: string;
  /** "each", or what the price is per: "lb". */
  readonly unit: string;
  /** The shop's own code and the barcode on the pack (Store products, M5.1). */
  readonly sku: string | null;
  readonly barcode: string | null;
  /** Pieces in one of it (ADR-146); null when it is not counted in pieces. */
  readonly pieces: number | null;
  readonly priceCents: number | null;
  /** The size's own photo (0034), or null when it shows the product's photo. */
  readonly imageUrl: string | null;
}

export type InventoryMode = "untracked" | "tracked" | "tracked_allow_negative";

export interface AdminProduct {
  readonly offeringId: string;
  readonly productId: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string | null;
  /** The maker's name on the pack (groceries); shared by every division that sells it. */
  readonly brand: string | null;
  readonly status: OfferingStatus;
  readonly availableOnline: boolean;
  readonly availablePos: boolean;
  readonly isFeatured: boolean;
  /** EBT SNAP may pay for it (ADR-109); groceries only. */
  readonly snapEligible: boolean;
  /** Stock (ADR-080): untracked, sold out at zero, or keep selling and flag. */
  readonly inventoryMode: InventoryMode;
  readonly soldOut: boolean;
  readonly imageId: string | null;
  readonly imageUrl: string | null;
  /** More photos for the product's page (0091), in their order. */
  readonly photos: readonly { readonly id: string; readonly url: string }[];
  readonly categoryIds: string[];
  readonly taxCategoryId: string;
  readonly prepMinutes: number | null;
  readonly variants: AdminVariant[];
  readonly fromPriceCents: number | null;
  /** "lb" when that price is per lb; null for a pack's price. */
  readonly priceUnit: string | null;
  readonly updatedAt: string;
}

export interface AdminCategory {
  readonly id: string;
  readonly name: string;
}

export interface TaxCategory {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

interface AccessJson {
  outlets: { division_location_id: string; division_id: string; division_code: string; permissions: string[] }[];
}

/** What the caller may do in a division, from api.my_access (MFA-gated keys drop out without MFA). */
export async function getAccess(client: ApiClient, divisionId: string): Promise<AdminAccess> {
  const { data, error } = await client.rpc("my_access");
  if (error) throw new Error(`my_access: ${error.message}`);
  const outlets = ((data as unknown as AccessJson | null)?.outlets ?? []).filter((o) => o.division_id === divisionId);
  const everywhere = (key: string) => outlets.length > 0 && outlets.every((o) => o.permissions.includes(key));
  return {
    divisionId,
    outletIds: outlets.map((o) => o.division_location_id),
    canEdit: everywhere("catalogue.edit"),
    canPrice: everywhere("catalogue.price"),
    canArchive: everywhere("catalogue.archive"),
    canToggleAvailability: outlets.some((o) => o.permissions.includes("catalogue.availability")),
  };
}

/** A Postgres timestamptz ("2026-12-20 10:00:00.123456+00") as epoch milliseconds. */
function pgTime(value: string): number {
  const iso = value
    .trim()
    .replace(" ", "T")
    .replace(/(\.\d{3})\d+/, "$1")
    .replace(/([+-]\d{2})$/, "$1:00");
  return Date.parse(iso);
}

/** True when a tstzrange literal such as ["2026-01-01 00:00:00+00",) contains the moment. */
export function rangeContainsNow(range: string, now = Date.now()): boolean {
  const match = /^[[(]"?([^",]*)"?,"?([^"\])]*)"?[\])]$/.exec(range);
  if (!match) return false;
  const lower = match[1] ? pgTime(match[1]) : -Infinity;
  const upper = match[2] ? pgTime(match[2]) : Infinity;
  return lower <= now && now < upper;
}

const OFFERING_SELECT = `
  id, status, available_online, available_pos, is_featured, snap_eligible, display_name, short_description,
  image_id, tax_category_id, updated_at, inventory_mode,
  products!inner ( id, slug, name, description, brand,
    product_variants ( id, name, is_default, sort_order, sold_by, unit_of_measure, sku, barcode, pieces, archived_at ),
    product_images ( id, storage_path, sort_order, variant_id, in_gallery, created_at ) ),
  category_assignments ( category_id ),
  offering_prices ( variant_id, price_cents, location_id, effective ),
  offering_locations ( division_location_id, is_listed ),
  outlet_availability ( division_location_id, variant_id, is_available, unavailable_until ),
  kitchen_offering_settings ( prep_minutes )
`;

interface OfferingRow {
  id: string;
  status: OfferingStatus;
  available_online: boolean;
  available_pos: boolean;
  is_featured: boolean;
  snap_eligible: boolean;
  inventory_mode: InventoryMode;
  display_name: string | null;
  short_description: string | null;
  image_id: string | null;
  tax_category_id: string;
  updated_at: string;
  products: {
    id: string;
    slug: string;
    name: string;
    description: string | null;
    brand: string | null;
    product_variants: {
      id: string;
      name: string;
      is_default: boolean;
      sort_order: number;
      sold_by: string;
      unit_of_measure: string;
      sku: string | null;
      barcode: string | null;
      pieces: number | null;
      archived_at: string | null;
    }[];
    product_images: {
      id: string;
      storage_path: string;
      sort_order: number;
      variant_id: string | null;
      in_gallery: boolean;
      created_at: string;
    }[];
  };
  category_assignments: { category_id: string }[];
  offering_prices: { variant_id: string; price_cents: number; location_id: string | null; effective: string }[];
  offering_locations: { division_location_id: string; is_listed: boolean }[];
  /** The 86 switch per outlet (ADR-076); a row for the whole offering has no variant. */
  outlet_availability: {
    division_location_id: string;
    variant_id: string | null;
    is_available: boolean;
    unavailable_until: string | null;
  }[];
  kitchen_offering_settings: { prep_minutes: number | null } | { prep_minutes: number | null }[] | null;
}

function toProduct(row: OfferingRow): AdminProduct {
  const now = Date.now();
  const prices = new Map(
    row.offering_prices
      .filter((p) => p.location_id === null && rangeContainsNow(p.effective, now))
      .map((p) => [p.variant_id, Number(p.price_cents)]),
  );
  // A size's newest own photo (0034); the product's photo never comes from one.
  const sizePhoto = (variantId: string) => {
    const own = row.products.product_images
      .filter((i) => i.variant_id === variantId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    return own ? productImageUrl(own.storage_path) : null;
  };
  const productPhotos = row.products.product_images.filter((i) => i.variant_id === null);
  const variants = row.products.product_variants
    .filter((v) => !v.archived_at)
    .sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.sort_order - b.sort_order)
    .map((v) => ({
      id: v.id,
      name: v.name,
      isDefault: v.is_default,
      soldBy: v.sold_by,
      unit: v.unit_of_measure,
      sku: v.sku,
      barcode: v.barcode,
      pieces: v.pieces,
      priceCents: prices.get(v.id) ?? null,
      imageUrl: sizePhoto(v.id),
    }));
  // The price shown is a pack's; per lb only when loose weight is all there is (ADR-088).
  const packs = variants.filter((v) => v.soldBy === "unit");
  const known = (packs.length ? packs : variants).map((v) => v.priceCents).filter((c): c is number => c !== null);
  // The chosen photo, else the product's first one (as the storefront shows it).
  const image =
    productPhotos.find((i) => i.id === row.image_id) ??
    [...productPhotos].sort((a, b) => a.sort_order - b.sort_order)[0];
  const listed = row.offering_locations.filter((l) => l.is_listed);
  const kitchen = Array.isArray(row.kitchen_offering_settings)
    ? row.kitchen_offering_settings[0]
    : row.kitchen_offering_settings;
  return {
    offeringId: row.id,
    productId: row.products.id,
    slug: row.products.slug,
    name: row.display_name ?? row.products.name,
    description: row.short_description ?? row.products.description,
    brand: row.products.brand,
    status: row.status,
    availableOnline: row.available_online,
    availablePos: row.available_pos,
    isFeatured: row.is_featured,
    snapEligible: row.snap_eligible,
    inventoryMode: row.inventory_mode,
    soldOut:
      listed.length > 0 &&
      listed.every((l) =>
        row.outlet_availability.some(
          (a) =>
            a.division_location_id === l.division_location_id &&
            a.variant_id === null &&
            !a.is_available &&
            (a.unavailable_until === null || Date.parse(a.unavailable_until) > now),
        ),
      ),
    imageId: row.image_id,
    imageUrl: image ? productImageUrl(image.storage_path) : null,
    photos: productPhotos
      .filter((i) => i.in_gallery && i.id !== row.image_id)
      .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at))
      .map((i) => ({ id: i.id, url: productImageUrl(i.storage_path)! })),
    categoryIds: row.category_assignments.map((c) => c.category_id),
    taxCategoryId: row.tax_category_id,
    prepMinutes: kitchen?.prep_minutes ?? null,
    variants,
    fromPriceCents: known.length ? Math.min(...known) : null,
    priceUnit: packs.length ? null : (variants[0]?.unit ?? null),
    updatedAt: row.updated_at,
  };
}

/**
 * The API returns at most 1,000 rows a request (`max_rows`), so lists that can be longer are
 * read page by page, in id order (MAK-021). A page must not be larger than `max_rows`.
 */
const ADMIN_PAGE = 1000;
const ADMIN_PAGES = 100;

export async function listProducts(client: ApiClient, divisionId: string): Promise<AdminProduct[]> {
  const { rows, complete } = await readAllPages<OfferingRow>(
    async (offset, limit) => {
      const { data, error } = await client
        .schema("public")
        .from("division_offerings")
        .select(OFFERING_SELECT)
        .eq("division_id", divisionId)
        .order("id")
        .range(offset, offset + limit - 1);
      if (error) throw new Error(`division_offerings: ${error.message}`);
      return data as unknown as OfferingRow[];
    },
    ADMIN_PAGE,
    ADMIN_PAGES,
  );
  // Never a list that looks whole but is not.
  if (!complete) throw new Error(`division_offerings: more than ${ADMIN_PAGE * ADMIN_PAGES} products`);
  // A steady order, by name (owner request, 2026-12-21): sorting by last change moved a
  // row to the top whenever it was toggled, so the next click landed on another product.
  return rows.map(toProduct).sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

/** The division a product (an offering) is sold by, or null when there is none the caller can read. */
export async function getProductDivisionId(client: ApiClient, offeringId: string): Promise<string | null> {
  const { data, error } = await client
    .schema("public")
    .from("division_offerings")
    .select("division_id")
    .eq("id", offeringId)
    .maybeSingle();
  if (error) throw new Error(`division_offerings: ${error.message}`);
  return data?.division_id ?? null;
}

/** One product of one division; another division's product is not found here. */
export async function getProduct(
  client: ApiClient,
  divisionId: string,
  offeringId: string,
): Promise<AdminProduct | null> {
  const { data, error } = await client
    .schema("public")
    .from("division_offerings")
    .select(OFFERING_SELECT)
    .eq("id", offeringId)
    .eq("division_id", divisionId)
    .maybeSingle();
  if (error) throw new Error(`division_offerings: ${error.message}`);
  return data ? toProduct(data as unknown as OfferingRow) : null;
}

/** The other division that sells the same product, with its own prices. */
export interface OtherSide {
  readonly offeringId: string;
  readonly divisionId: string;
  /** By size; a size without a price there is missing. */
  readonly prices: Readonly<Record<string, number>>;
}

/** Who else sells this product, or null: a size added to it needs a price there too (ADR-100). */
export async function getOtherSide(
  client: ApiClient,
  productId: string,
  divisionId: string,
): Promise<OtherSide | null> {
  const { data, error } = await client
    .schema("public")
    .from("division_offerings")
    .select("id, division_id, offering_prices ( variant_id, price_cents, location_id, effective )")
    .eq("product_id", productId)
    .neq("division_id", divisionId)
    .neq("status", "archived")
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`division_offerings: ${error.message}`);
  if (!data) return null;
  const prices = (data.offering_prices as unknown as OfferingRow["offering_prices"])
    .filter((p) => p.location_id === null && rangeContainsNow(p.effective))
    .map((p) => [p.variant_id, Number(p.price_cents)] as const);
  return { offeringId: data.id, divisionId: data.division_id, prices: Object.fromEntries(prices) };
}

export async function listAdminCategories(client: ApiClient, divisionId: string): Promise<AdminCategory[]> {
  const { data, error } = await client
    .schema("public")
    .from("categories")
    .select("id, name")
    .eq("division_id", divisionId)
    .is("archived_at", null)
    .order("sort_order")
    .order("name");
  if (error) throw new Error(`categories: ${error.message}`);
  return data ?? [];
}

export async function listTaxCategories(client: ApiClient): Promise<TaxCategory[]> {
  const { data, error } = await client
    .schema("public")
    .from("tax_categories")
    .select("id, code, name")
    // A deleted category (0087) is kept for history, never offered again.
    .is("archived_at", null)
    .order("name");
  if (error) throw new Error(`tax_categories: ${error.message}`);
  return data ?? [];
}
