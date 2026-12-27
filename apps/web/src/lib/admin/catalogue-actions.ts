"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import type { ApiClient } from "@makola/auth/server";
import { requireWorkspace } from "@/lib/auth/staff";
import { getOtherSide, getProduct, type OfferingStatus } from "./catalogue";
import { isDivision } from "./division";
import { ADMIN_DIVISION_KEYS, adminDivision, refreshDivisions } from "./division-server";
import { removePictures } from "./pictures";
import { toDeletedProducts, type DeletedProducts } from "./product-delete";
import { productsPath } from "./product-paths";
import { ImageRejected, processProductImage, type ProcessedImage } from "./image";
import { reportUnexpected } from "@/lib/observability/report";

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
      if (detail.includes("catalogue.archive")) {
        return "Archiving and deleting need a manager signed in with two-step verification.";
      }
      return detail.includes("catalogue.price")
        ? "Prices need a manager signed in with two-step verification."
        : "You don't have permission to do that.";
    case "MAKOLA_PRICE_MISSING": {
      // "an active offering needs a price for Large at kitchen/main (offering …)"
      const missing = /needs a price for (.+) at (kitchen|store)\//.exec(detail);
      return missing
        ? `“${missing[1]}” needs a price in the ${missing[2] === "store" ? "Store" : "Kitchen"} before the product can be active.`
        : "Every size needs a price before the product can be active.";
    }
    case "MAKOLA_INVALID_INPUT":
      return detail ? detail.charAt(0).toUpperCase() + detail.slice(1) + "." : "Check the highlighted fields.";
    case "MAKOLA_IN_USE":
      return detail ? detail.charAt(0).toUpperCase() + detail.slice(1) + "." : "It is in use.";
    case "MAKOLA_CODE_TAKEN":
      return "Another product now uses one of its barcodes or product codes. Open it and change that code first.";
    default:
      reportUnexpected("admin/catalogue-actions", message);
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
  /** Kitchen sizes only (ADR-146): pieces in one, or null when it is not counted. */
  pieces?: number | null;
}

/** A code another product already has, as the packs' own error; null for any other failure. */
function duplicateCode(message: string): string | null {
  if (message.includes("product_variants_barcode")) return "Another product already has that barcode.";
  if (message.includes("product_variants_sku")) return "Another product already has that product code.";
  return message.includes("SKU, barcode or variant name is already used")
    ? "Another product already has that barcode or product code."
    : null;
}

/** "12.99", "$1,200" as cents; null when it is not a price. */
function priceCents(text: string): number | null {
  const clean = text.replace(/[$,\s]/g, "");
  return /^\d{1,5}(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
}

function readSizes(form: FormData, withCodes: boolean): Size[] | string {
  const ids = form.getAll("sizeId").map(String);
  const names = form.getAll("sizeName").map((v) => String(v).trim().slice(0, 80));
  const prices = form.getAll("sizePrice").map(String);
  const skus = form.getAll("sizeSku").map((v) => String(v).trim());
  const barcodes = form.getAll("sizeBarcode").map((v) => String(v).replace(/[\s-]/g, ""));
  const per = form.getAll("sizePer").map(String);
  const pieces = form.getAll("sizePieces").map((v) => String(v).trim());
  const what = withCodes ? "pack" : "size";
  if (names.length === 0 || names.length > 20) return "Add at least one price.";
  const sizes: Size[] = [];
  for (let i = 0; i < names.length; i++) {
    const cents = priceCents(prices[i] ?? "");
    if (cents === null) return "Enter each price like 12.99.";
    const byWeight = withCodes && !ids[i] && per[i] === "lb";
    const name = names[i] || (byWeight ? "Per lb" : names.length === 1 ? "Regular" : "");
    if (!name) return `Give each ${what} a name.`;
    const size: Size = { id: ids[i] || null, name, priceCents: cents };
    if (withCodes) {
      size.byWeight = byWeight;
      size.sku = skus[i] || null;
      size.barcode = barcodes[i] || null;
      if (size.sku && size.sku.length > 64) return "A product code is at most 64 characters.";
      if (size.barcode && !/^\d{8,14}$/.test(size.barcode)) return "A barcode is 8 to 14 digits.";
    } else {
      const count = pieces[i] ?? "";
      if (count && !/^[1-9]\d{0,2}$/.test(count)) return "Pieces is a whole number up to 999, or empty.";
      size.pieces = count ? Number(count) : null;
    }
    sizes.push(size);
  }
  if (new Set(sizes.map((s) => s.name.toLowerCase())).size !== sizes.length)
    return withCodes ? "Pack names must differ." : "Size names must differ.";
  return sizes;
}

/** Reads a photo before anything is saved, so one that cannot be used never leaves a half-saved product. */
async function readPhoto(file: File | null, whose = ""): Promise<ProcessedImage | null> {
  try {
    return file ? await processProductImage(file) : null;
  } catch (error) {
    if (error instanceof ImageRejected && whose) throw new ImageRejected(`${whose}: ${error.message}`);
    throw error;
  }
}

async function attachPhoto(
  client: ApiClient,
  productId: string,
  offeringId: string,
  image: ProcessedImage,
  alt: string,
  variantId: string | null = null,
) {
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

/** At most this many extra photos a product (private.gallery_limit, 0091). */
const MORE_PHOTOS = 8;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** An extra photo for the Store product's page (0091), stored like the main photo. */
async function addMorePhoto(client: ApiClient, productId: string, image: ProcessedImage, alt: string) {
  const path = `products/${productId}/${randomUUID()}.webp`;
  const { error } = await client.storage
    .from("product-images")
    .upload(path, image.data, { contentType: "image/webp", upsert: false });
  if (error) throw new Error(`MAKOLA_FORBIDDEN: upload refused (${error.message})`);
  try {
    await rpc(client, "add_product_photo", {
      p_product_id: productId,
      p_storage_path: path,
      p_width: image.width,
      p_height: image.height,
      p_alt_text: alt,
    });
  } catch (error) {
    await removePictures(client, [path]);
    throw error;
  }
}

/** Takes an extra photo off the product, then its file. */
async function removeMorePhoto(client: ApiClient, imageId: string) {
  const path = (await rpc(client, "remove_product_photo", { p_image_id: imageId })) as string;
  await removePictures(client, [path]);
}

/** Takes the main and size photos that new ones replaced off the product, then their files. */
async function removeReplacedPhotos(client: ApiClient, productId: string) {
  const { data, error } = await client.rpc("remove_replaced_photos", { p_product_id: productId });
  // The new photo is saved and shown: an old one left behind is no reason to say it failed.
  if (error) return reportUnexpected("admin/catalogue-actions", error.message);
  await removePictures(client, data ?? []);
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
  // The Store's extra photos and brand (ADR-101).
  const moreFiles = store
    ? form
        .getAll("morePhoto")
        .filter((f): f is File => f instanceof File && f.size > 0)
        .slice(0, MORE_PHOTOS)
    : [];
  const removePhotos = store
    ? form
        .getAll("removePhoto")
        .map(String)
        .filter((id) => UUID.test(id))
    : [];
  const brand = text(form, "brand", 80) || null;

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
    // EBT SNAP pays for marked groceries only, never for a dish (ADR-109).
    ...(store ? { snap_eligible: form.get("snapEligible") === "on" } : { kitchen: { prep_minutes: prepMinutes } }),
    ...(taxCategoryId ? { tax_category_id: taxCategoryId } : {}),
    // Options & extras (ADR-067): the ticked groups replace the dish's set.
    ...(!store && form.get("optionGroupsShown") === "1"
      ? { modifier_group_ids: form.getAll("optionGroupId").map(String).slice(0, 30) }
      : {}),
  };

  /** The pack's codes, when the form has them; left alone otherwise. */
  const codes = (s: Size) =>
    store ? { sku: s.sku ?? null, barcode: s.barcode ?? null } : { pieces: s.pieces ?? null };

  /** Loose weight: per lb, to the hundredth the scale shows (ADR-035). Fixed once saved, as its stock is in lb. */
  const measure = (s: Size) => (s.byWeight ? { sold_by: "weight", unit_of_measure: "lb", quantity_step: 0.01 } : {});

  let savedOfferingId = offeringId;
  let photoFailed = false;
  try {
    const image = await readPhoto(file);
    const sizeImages = await Promise.all(sizes.map((s, i) => readPhoto(sizeFiles[i] ?? null, s.name)));
    const moreImages = await Promise.all(moreFiles.map((f) => readPhoto(f)));
    let productId: string;
    if (!offeringId) {
      const result = (await rpc(client, "save_offering", {
        p: {
          division_id: divisionId,
          product: {
            name,
            description,
            ...(store ? { brand } : {}),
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
      productId = result.product_id;
    } else {
      const current = await getProduct(client, divisionId, offeringId);
      if (!current) return { error: "This product no longer exists." };
      productId = current.productId;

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
          JSON.stringify(current.variants.map((v) => [v.id, v.name, ...(store ? [v.sku, v.barcode] : [v.pieces])]));

      // The brand is the product's, like its name, but changing it keeps this division's own name.
      const brandChanged = store && brand !== (current.brand ?? null);

      const priceChanges = sizes
        .filter((s) => !s.id || current.variants.find((v) => v.id === s.id)?.priceCents !== s.priceCents)
        .map((s) =>
          s.id ? { variant_id: s.id, price_cents: s.priceCents } : { variant_name: s.name, price_cents: s.priceCents },
        );

      const offering = {
        id: offeringId,
        ...common,
        // A new name or blurb is the product's own; until then a name this division
        // gave a shared product stays.
        ...(identityChanged ? { display_name: null, short_description: null } : {}),
        ...(priceChanges.length ? { prices: priceChanges } : {}),
      };
      // The other division that sells it: a new size needs a price there too (ADR-100).
      const typed = form.getAll("sizeOtherPrice").map((v) => priceCents(String(v)));
      const other = typed.length ? await getOtherSide(client, current.productId, divisionId) : null;
      if (other && (typed.length !== sizes.length || typed.includes(null))) {
        return { fields: { sizes: `Enter each ${store ? "Kitchen" : "Store"} price like 12.99.` } };
      }
      const otherPrices = sizes.flatMap((s, i) =>
        s.id && other?.prices[s.id] === typed[i]
          ? []
          : [{ ...(s.id ? { variant_id: s.id } : { variant_name: s.name }), price_cents: typed[i] }],
      );
      if (identityChanged || brandChanged) {
        // Together (ADR-099): a new size is refused if its price is not saved with it.
        await rpc(client, "save_product_and_offering", {
          p_product: {
            id: current.productId,
            ...(identityChanged ? { name, description, variants } : {}),
            ...(store ? { brand } : {}),
          },
          p_offering: offering,
          ...(other ? { p_other_prices: [{ id: other.offeringId, prices: otherPrices }] } : {}),
        });
      } else {
        await rpc(client, "save_offering", { p: offering });
      }
    }
    // The product is saved from here on: a photo that cannot be stored is said so on the list,
    // never as a refused save, which would be pressed again and make a second product.
    try {
      if (image) await attachPhoto(client, productId, savedOfferingId!, image, name);
      // Size photos last, once every size has an id (new sizes get theirs on save).
      const saved = sizeImages.some(Boolean) ? await getProduct(client, divisionId, savedOfferingId!) : null;
      for (const [index, size] of sizes.entries()) {
        const sizeImage = sizeImages[index];
        const variant = saved?.variants.find((v) => v.name.toLowerCase() === size.name.toLowerCase());
        if (sizeImage && variant) {
          await attachPhoto(client, productId, savedOfferingId!, sizeImage, `${name}, ${size.name}`, variant.id);
        }
      }
      if (image || sizeImages.some(Boolean)) await removeReplacedPhotos(client, productId);
      for (const imageId of removePhotos) await removeMorePhoto(client, imageId);
      for (const image of moreImages) if (image) await addMorePhoto(client, productId, image, name);
    } catch {
      photoFailed = true;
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
      ...(photoFailed ? { photo: "failed" as const } : {}),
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

/**
 * Bulk bar: the same status for every selected product, in one database call (ADR-127): all of
 * them change or none does, and a refusal names the product. The refreshed page comes back in
 * this action's answer (refreshDivisions), so the table needs no second refresh.
 */
export async function setProductsStatus(offeringIds: string[], status: OfferingStatus): Promise<QuickActionResult> {
  const ids = [...new Set(Array.isArray(offeringIds) ? offeringIds : [])].filter((id) => UUID.test(id)).slice(0, 200);
  if (ids.length === 0) return { error: "Choose the products again." };
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const { error } = await context.client.rpc("set_offerings_status", { p: { ids, status } });
  refreshDivisions();
  if (error) {
    const why = friendly(error.message);
    return { error: error.details ? `${error.details}: ${why}` : why };
  }
  return {};
}

/**
 * Deletes archived products nothing ever used (ADR-147), one or several, then their photo files.
 * The database keeps every product with a record and says why.
 */
export async function deleteProducts(
  offeringIds: string[],
): Promise<{ readonly ok: true; readonly result: DeletedProducts } | { readonly ok: false; readonly error: string }> {
  const ids = [...new Set(Array.isArray(offeringIds) ? offeringIds : [])].filter((id) => UUID.test(id));
  if (ids.length === 0) return { ok: false, error: "Choose the products again." };
  if (ids.length > 200) return { ok: false, error: "Choose at most 200 products at a time." };
  const { context } = await requireWorkspace(ADMIN_DIVISION_KEYS);
  const { data, error } = await context.client.rpc("delete_products", { p: { ids } });
  if (error) return { ok: false, error: friendly(error.message) };
  const result = toDeletedProducts(data);
  await removePictures(context.client, result.photos);
  refreshDivisions();
  return { ok: true, result };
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
