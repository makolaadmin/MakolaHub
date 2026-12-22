"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ApiClient } from "@makola/auth/server";
import { requireWorkspace } from "@/lib/auth/staff";
import { getProduct, type OfferingStatus } from "./catalogue";
import { ImageRejected, processProductImage } from "./image";

/**
 * Kitchen catalogue writes (M2.2, FR-M-01/02/07). Server Actions call the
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
}

function readSizes(form: FormData): Size[] | string {
  const ids = form.getAll("sizeId").map(String);
  const names = form.getAll("sizeName").map((v) => String(v).trim().slice(0, 80));
  const prices = form.getAll("sizePrice").map(String);
  if (names.length === 0 || names.length > 20) return "Add at least one price.";
  const sizes: Size[] = [];
  for (let i = 0; i < names.length; i++) {
    const clean = (prices[i] ?? "").replace(/[$,\s]/g, "");
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(clean)) return "Enter each price like 12.99.";
    const name = names.length === 1 ? names[i] || "Regular" : names[i];
    if (!name) return "Give each size a name.";
    sizes.push({ id: ids[i] || null, name, priceCents: Math.round(Number(clean) * 100) });
  }
  if (new Set(sizes.map((s) => s.name.toLowerCase())).size !== sizes.length) return "Size names must differ.";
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

function refreshStorefronts() {
  // New prices, photos and statuses show on the menu, the landing page and the register.
  revalidatePath("/kitchen", "layout");
  revalidatePath("/landing", "layout");
  revalidatePath("/admin/kitchen/products", "layout");
}

export async function saveProduct(_previous: ProductFormState, form: FormData): Promise<ProductFormState> {
  const { context, instances } = await requireWorkspace("admin.kitchen");
  const divisionId = instances[0]?.division_id;
  if (!divisionId) return { error: "No Kitchen division is assigned to you." };
  const client = context.client;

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
  const sizes = readSizes(form);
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
    kitchen: { prep_minutes: prepMinutes },
    ...(taxCategoryId ? { tax_category_id: taxCategoryId } : {}),
    // Options & extras (ADR-067): the ticked groups replace the dish's set.
    ...(form.get("optionGroupsShown") === "1"
      ? { modifier_group_ids: form.getAll("optionGroupId").map(String).slice(0, 30) }
      : {}),
  };

  let savedOfferingId = offeringId;
  try {
    if (!offeringId) {
      const result = (await rpc(client, "save_offering", {
        p: {
          division_id: divisionId,
          product: {
            name,
            description,
            kind: "prepared_food",
            variants: sizes.map((s, i) => ({ name: s.name, is_default: i === 0, sort_order: i })),
          },
          ...common,
          prices: sizes.map((s) => ({ variant_name: s.name, price_cents: s.priceCents })),
        },
      })) as { offering_id: string; product_id: string };
      savedOfferingId = result.offering_id;
      if (file) await attachPhoto(client, result.product_id, result.offering_id, file, name);
    } else {
      const current = await getProduct(client, offeringId);
      if (!current) return { error: "This product no longer exists." };

      const keep = new Set(sizes.map((s) => s.id).filter(Boolean));
      const variants = [
        ...sizes.map((s, i) => ({ ...(s.id ? { id: s.id } : {}), name: s.name, is_default: i === 0, sort_order: i })),
        ...current.variants
          .filter((v) => !keep.has(v.id))
          .map((v) => ({ id: v.id, archived: true, is_default: false })),
      ];
      const identityChanged =
        name !== current.name ||
        (description ?? null) !== (current.description ?? null) ||
        JSON.stringify(sizes.map((s) => [s.id, s.name])) !==
          JSON.stringify(current.variants.map((v) => [v.id, v.name]));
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
          // The offering's own name and blurb follow the product (one division).
          display_name: null,
          short_description: null,
          ...(priceChanges.length ? { prices: priceChanges } : {}),
        },
      });
      if (file) await attachPhoto(client, current.productId, offeringId, file, name);
    }
    // Size photos last, once every size has an id (new sizes get theirs on save).
    if (savedOfferingId && sizeFiles.some(Boolean)) {
      const saved = await getProduct(client, savedOfferingId);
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
    return { error: friendly(error instanceof Error ? error.message : "") };
  }

  refreshStorefronts();
  // Back to the table, which confirms what was saved (owner request, 2026-12-21).
  redirect(`/kitchen/products?${offeringId ? "saved" : "created"}=${savedOfferingId}`);
}

export interface QuickActionResult {
  readonly error?: string;
}

/** Row menu: activate, hide, move to drafts, archive or restore. */
export async function setProductStatus(offeringId: string, status: OfferingStatus): Promise<QuickActionResult> {
  const { context } = await requireWorkspace("admin.kitchen");
  try {
    await rpc(context.client, "save_offering", { p: { id: offeringId, status } });
  } catch (error) {
    return { error: friendly(error instanceof Error ? error.message : "") };
  }
  refreshStorefronts();
  return {};
}

/** Bulk bar: the same status change for every selected product, one at a time. */
export async function setProductsStatus(offeringIds: string[], status: OfferingStatus): Promise<QuickActionResult> {
  const { context } = await requireWorkspace("admin.kitchen");
  try {
    for (const id of offeringIds.slice(0, 200)) {
      await rpc(context.client, "save_offering", { p: { id, status } });
    }
  } catch (error) {
    return { error: friendly(error instanceof Error ? error.message : "") };
  } finally {
    refreshStorefronts();
  }
  return {};
}

/** Table switch: shows the product in the storefront's Popular / featured spots. */
export async function setProductFeatured(offeringId: string, featured: boolean): Promise<QuickActionResult> {
  const { context } = await requireWorkspace("admin.kitchen");
  try {
    await rpc(context.client, "save_offering", { p: { id: offeringId, is_featured: featured } });
  } catch (error) {
    return { error: friendly(error instanceof Error ? error.message : "") };
  }
  refreshStorefronts();
  return {};
}

/** Row menu: the "86" switch at every Kitchen outlet the caller may toggle. */
export async function setProductSoldOut(offeringId: string, soldOut: boolean): Promise<QuickActionResult> {
  const { context, instances } = await requireWorkspace("admin.kitchen");
  const divisionId = instances[0]?.division_id;
  const { data, error } = await context.client
    .schema("public")
    .from("offering_locations")
    .select("division_location_id, division_locations!inner(division_id)")
    .eq("offering_id", offeringId)
    .eq("division_locations.division_id", divisionId ?? "");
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
  refreshStorefronts();
  return {};
}
