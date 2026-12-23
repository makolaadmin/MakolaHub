"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import type { ApiClient } from "@makola/auth/server";
import { requireWorkspace } from "@/lib/auth/staff";
import { getProduct, type OfferingStatus } from "./catalogue";
import { isDivision } from "./division";
import { ADMIN_DIVISION_KEYS, adminDivision, refreshDivisions } from "./division-server";
import { productsPath } from "./product-paths";
import { ImageRejected, processProductImage } from "./image";

/**
 * Catalogue writes for the Kitchen and the Store (M2.2, M5.1, FR-M-01/02/07). Server Actions call the
 * database API with the staff session; the database checks every permission
 * (catalogue.edit, catalogue.price with MFA, catalogue.archive) and every value.
 * Prices typed here are the new list prices themselves, not a client total.
 */

export interface ProductFormState {
  readonly error?: string;
  readonly fields?: Partial<Record<"name" | "sizes" | "photo", string>>;
}

const EDITABLE: ReadonlySet<OfferingStatus> = new Set(["active", "draft", "hidden"]);
const STOCK_MODES: ReadonlySet<string> = new Set(["untracked", "tracked", "tracked_allow_negative"]);

function text(form: FormData, name: string, max: number): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** A database error as one short sentence for the form. */
function friendly(message: string): string {
  const [code, ...rest] = message.split(": ");
  const detail = rest.join(": ");
  switch (code) {
    case "MAKOLA_FORBIDDEN":
      if (detail.includes("catalogue.shared.edit")) {
        return "The Kitchen and the Store both sell this. Only someone who manages both can change its name or packs.";
      }
      return detail.includes("catalogue.price")
        ? "Prices need a manager signed in with two-step verification."
        : "You don't have permission to do that.";
    case "MAKOLA_PRICE_MISSING":
      return "Every size needs a price before the product can be active.";
    case "MAKOLA_INVALID_INPUT":
      return detail ? detail.charAt(0).toUpperCase() + detail.slice(1) + "." : "Check the highlighted fields.";
    default:
      return "Something went wrong. Please try again.";
  }
}

async function rpc(client: ApiClient, fn: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await client.rpc(fn as never, args as never);
  if (error) throw new Error(error.message);
  return data;
}

interface Size {
  id: string | null;
  name: string;
  priceCents: number;
  /** Store packs only (M5.1); undefined where the form does not ask for them. */
  sku?: string | null;
  barcode?: string | null;
  /** A new Store row priced per lb (ADR-089). What a saved one is sold by never changes. */
  byWeight?: boolean;
}

/** A code another product already has, as the packs' own error; null for any other failure. */
function duplicateCode(message: string): string | null {
  if (message.includes("product_variants_barcode")) return "Another product already has that barcode.";
  if (message.includes("product_variants_sku")) return "Another product already has that SKU.";
  return message.includes("SKU, barcode or variant name is already used")
    ? "Another product already has that barcode or SKU."
    : null;
}

function readSizes(form: FormData, withCodes: boolean): Size[] | string {
  const ids = form.getAll("sizeId").map(String);
  const names = form.getAll("sizeName").map((v) => String(v).trim().slice(0, 80));
  const prices = form.getAll("sizePrice").map(String);
  const skus = form.getAll("sizeSku").map((v) => String(v).trim());
  const barcodes = form.getAll("sizeBarcode").map((v) => String(v).replace(/[\s-]/g, ""));
  const per = form.getAll("sizePer").map(String);
  const what = withCodes ? "pack" : "size";
  if (names.length === 0 || names.length > 20) return "Add at least one price.";
  const sizes: Size[] = [];
  for (let i = 0; i < names.length; i++) {
    const clean = (prices[i] ?? "").replace(/[$,\s]/g, "");
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(clean)) return "Enter each price like 12.99.";
    const byWeight = withCodes && !ids[i] && per[i] === "lb";
    const name = names[i] || (byWeight ? "Per lb" : names.length === 1 ? "Regular" : "");
    if (!name) return `Give each ${what} a name.`;
    const size: Size = { id: ids[i] || null, name, priceCents: Math.round(Number(clean) * 100) };
    if (withCodes) {
      size.byWeight = byWeight;
      size.sku = skus[i] || null;
      size.barcode = barcodes[i] || null;
      if (size.sku && size.sku.length > 64) return "A SKU is at most 64 characters.";
      if (size.barcode && !/^\d{8,14}$/.test(size.barcode)) return "A barcode is 8 to 14 digits.";
    }
    sizes.push(size);
  }
  if (new Set(sizes.map((s) => s.name.toLowerCase())).size !== sizes.length)
    return withCodes ? "Pack names must differ." : "Size names must differ.";
  return sizes;
}

async function attachPhoto(
  client: ApiClient,
  productId: string,
  offeringId: string,
  file: File,
  alt: string,
  variantId: string | null = null,
) {
  const image = await processProductImage(file);
  const path = `products/${productId}/${randomUUID()}.webp`;
  const { error } = await client.storage
    .from("product-images")
    .upload(path, image.data, { contentType: "image/webp", upsert: false });
  if (error) throw new Error(`MAKOLA_FORBIDDEN: upload refused (${error.message})`);
  const imageId = await rpc(client, "add_product_image", {
    p_product_id: productId,
    p_storage_path: path,
    p_width: image.width,
    p_height: image.height,
    p_alt_text: alt,
    ...(variantId ? { p_variant_id: variantId } : {}),
  });
  // A size photo (0034) shows for that size only; the product keeps its own photo.
  if (!variantId) await rpc(client, "save_offering", { p: { id: offeringId, image_id: imageId } });
}

export async function saveProduct(_previous: ProductFormState, form: FormData): Promise<ProductFormState> {
  const scope = await adminDivision(form.get("division"));
  if ("error" in scope) return { error: scope.error };
  const { client, divisionId } = scope;
  const store = scope.code === "store";

  const offeringId = text(form, "offeringId", 40) || null;
  const name = text(form, "name", 120);
  const description = text(form, "description", 500) || null;
  const status = text(form, "status", 10) as OfferingStatus;
  const categoryId = text(form, "categoryId", 40);
  const taxCategoryId = text(form, "taxCategoryId", 40);
  const prepRaw = text(form, "prepMinutes", 4);
  const photo = form.get("photo");
  const file = photo instanceof File && photo.size > 0 ? photo : null;
  // One file input per size row while there are several sizes, in the rows' order.
  const sizeFiles = form.getAll("sizePhoto").map((f) => (f instanceof File && f.size > 0 ? f : null));

  const fields: ProductFormState["fields"] = {};
  if (!name) fields.name = "Add a name.";
  const sizes = readSizes(form, store);
  if (typeof sizes === "string") fields.sizes = sizes;
  if (Object.keys(fields).length || typeof sizes === "string") return { fields };
  if (!EDITABLE.has(status)) return { error: "Choose a status." };
  const prepMinutes = prepRaw ? Number.parseInt(prepRaw, 10) : null;
  if (prepMinutes !== null && (!Number.isInteger(prepMinutes) || prepMinutes < 0 || prepMinutes > 240)) {
    return { error: "Prep time is between 0 and 240 minutes." };
  }

  const common = {
    status,
    available_online: form.get("online") === "on",
    available_pos: form.get("pos") === "on",
    is_featured: form.get("featured") === "on",
    // Stock (ADR-080): only a value the form offers.
    ...(STOCK_MODES.has(text(form, "inventoryMode", 30)) ? { inventory_mode: text(form, "inventoryMode", 30) } : {}),
    category_ids: categoryId ? [categoryId] : [],
    // Prep time and options belong to dishes; groceries have neither (M5.1).
    ...(store ? {} : { kitchen: { prep_minutes: prepMinutes } }),
    ...(taxCategoryId ? { tax_category_id: taxCategoryId } : {}),
    // Options & extras (ADR-067): the ticked groups replace the dish's set.
    ...(!store && form.get("optionGroupsShown") === "1"
      ? { modifier_group_ids: form.getAll("optionGroupId").map(String).slice(0, 30) }
      : {}),
  };

  /** The pack's codes, when the form has them; left alone otherwise. */
  const codes = (s: Size) => (store ? { sku: s.sku ?? null, barcode: s.barcode ?? null } : {});

  /** Loose weight: per lb, to the hundredth the scale shows (ADR-035). Fixed once saved, as its stock is in lb. */
  const measure = (s: Size) => (s.byWeight ? { sold_by: "weight", unit_of_measure: "lb", quantity_step: 0.01 } : {});

  let savedOfferingId = offeringId;
  try {
    if (!offeringId) {
      const result = (await rpc(client, "save_offering", {
        p: {
          division_id: divisionId,
          product: {
            name,
            description,
            kind: store ? "packaged_good" : "prepared_food",
            variants: sizes.map((s, i) => ({
              name: s.name,
              is_default: i === 0,
              sort_order: i,
              ...codes(s),
              ...measure(s),
            })),
          },
          ...common,
          prices: sizes.map((s) => ({ variant_name: s.name, price_cents: s.priceCents })),
        },
      })) as { offering_id: string; product_id: string };
      savedOfferingId = result.offering_id;
      if (file) await attachPhoto(client, result.product_id, result.offering_id, file, name);
    } else {
      const current = await getProduct(client, divisionId, offeringId);
      if (!current) return { error: "This product no longer exists." };

      const keep = new Set(sizes.map((s) => s.id).filter(Boolean));
      const variants = [
        ...sizes.map((s, i) => ({
          ...(s.id ? { id: s.id } : {}),
          name: s.name,
          is_default: i === 0,
          sort_order: i,
          ...codes(s),
          ...measure(s),
        })),
        ...current.variants
          .filter((v) => !keep.has(v.id))
          .map((v) => ({ id: v.id, archived: true, is_default: false })),
      ];
      const identityChanged =
        name !== current.name ||
        (description ?? null) !== (current.description ?? null) ||
        JSON.stringify(sizes.map((s) => [s.id, s.name, ...Object.values(codes(s))])) !==
          JSON.stringify(current.variants.map((v) => [v.id, v.name, ...(store ? [v.sku, v.barcode] : [])]));
      if (identityChanged) {
        await rpc(client, "save_product", { p: { id: current.productId, name, description, variants } });
      }

      const priceChanges = sizes
        .filter((s) => !s.id || current.variants.find((v) => v.id === s.id)?.priceCents !== s.priceCents)
        .map((s) =>
          s.id ? { variant_id: s.id, price_cents: s.priceCents } : { variant_name: s.name, price_cents: s.priceCents },
        );

      await rpc(client, "save_offering", {
        p: {
          id: offeringId,
          ...common,
          // A new name or blurb is the product's own; until then a name this division
          // gave a shared product stays.
          ...(identityChanged ? { display_name: null, short_description: null } : {}),
          ...(priceChanges.length ? { prices: priceChanges } : {}),
        },
      });
      if (file) await attachPhoto(client, current.productId, offeringId, file, name);
    }
    // Size photos last, once every size has an id (new sizes get theirs on save).
    if (savedOfferingId && sizeFiles.some(Boolean)) {
      const saved = await getProduct(client, divisionId, savedOfferingId);
      if (saved) {
        for (const [index, size] of sizes.entries()) {
          const sizeFile = sizeFiles[index];
          const variant = saved.variants.find((v) => v.name.toLowerCase() === size.name.toLowerCase());
          if (sizeFile && variant) {
            await attachPhoto(client, saved.productId, savedOfferingId, sizeFile, `${name}, ${size.name}`, variant.id);
          }
        }
      }
    }
  } catch (error) {
    if (error instanceof ImageRejected) return { fields: { photo: error.message } };
    const message = error instanceof Error ? error.message : "";
    const duplicate = duplicateCode(message);
    return duplicate ? { fields: { sizes: duplicate } } : { error: friendly(message) };
  }

  refreshDivisions();
  // Back to the table, which confirms what was saved (owner request, 2026-12-21).
  // The list opens on the Kitchen / Store choice it was left with.
  const shown = form.get("show");
  redirect(
    productsPath(isDivision(shown) ? shown : "all", {
      [offeringId ? "saved" : "created"]: savedOfferingId ?? undefined,
    }),
  );
}

export interface QuickActionResult {
  readonly error?: string;
}

/** Row menu: activate, hide, move to drafts, archive or restore. */
export async function setProductStatus(offeringId: string, status: OfferingStatus): Promise<QuickActionResult> {
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  try {
    await rpc(context.client, "save_offering", { p: { id: offeringId, status } });
  } catch (error) {
    return { error: friendly(error instanceof Error ? error.message : "") };
  }
  refreshDivisions();
  return {};
}

/** Bulk bar: the same status change for every selected product, one at a time. */
export async function setProductsStatus(offeringIds: string[], status: OfferingStatus): Promise<QuickActionResult> {
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  try {
    for (const id of offeringIds.slice(0, 200)) {
      await rpc(context.client, "save_offering", { p: { id, status } });
    }
  } catch (error) {
    return { error: friendly(error instanceof Error ? error.message : "") };
  } finally {
    refreshDivisions();
  }
  return {};
}

/** Table switch: shows the product in the storefront's Popular / featured spots. */
export async function setProductFeatured(offeringId: string, featured: boolean): Promise<QuickActionResult> {
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  try {
    await rpc(context.client, "save_offering", { p: { id: offeringId, is_featured: featured } });
  } catch (error) {
    return { error: friendly(error instanceof Error ? error.message : "") };
  }
  refreshDivisions();
  return {};
}

/** Row menu: the "86" switch at every outlet of the product's division. */
export async function setProductSoldOut(offeringId: string, soldOut: boolean): Promise<QuickActionResult> {
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const { data, error } = await context.client
    .schema("public")
    .from("offering_locations")
    .select("division_location_id")
    .eq("offering_id", offeringId);
  if (error) return { error: "Something went wrong. Please try again." };
  try {
    for (const row of data ?? []) {
      await rpc(context.client, "set_offering_availability", {
        p_offering_id: offeringId,
        p_division_location_id: row.division_location_id,
        p_available: !soldOut,
      });
    }
  } catch (caught) {
    return { error: friendly(caught instanceof Error ? caught.message : "") };
  }
  refreshDivisions();
  return {};
}
