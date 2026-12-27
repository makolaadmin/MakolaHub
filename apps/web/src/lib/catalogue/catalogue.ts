import "server-only";
import { cache } from "react";
import { createEphemeralClient } from "@makola/auth/supabase";
import { readSupabasePublicEnv } from "@makola/database";
import { isDivisionCode, type DivisionCode } from "./paths";
import { nowCents, wasCents } from "./pricing";

/**
 * The public online catalogue (ADR-049), read with the publishable key and no
 * session, so RLS shows exactly what any visitor may see: active offerings that
 * are available online at an online outlet, with their current price. Prices
 * always come from here (per division, ADR-005), never from the browser.
 */

export interface CatalogueVariant {
  readonly variantId: string;
  readonly name: string;
  readonly priceCents: number;
  readonly compareAtCents: number | null;
  /** The best offer on this size (ADR-079): its name, and what it takes off one unit. */
  readonly offerLabel: string | null;
  readonly offerCents: number;
  readonly soldBy: "unit" | "weight" | "volume";
  readonly unit: string;
  readonly isDefault: boolean;
  readonly isAvailable: boolean;
  /** Pieces in one (ADR-146); null when it is not counted in pieces. */
  readonly pieces?: number | null;
  /** How many are left, only when it runs low (0068); null otherwise. */
  readonly left: number | null;
  /** The size's own photo (0034); null shows the item's photo. */
  readonly imageUrl: string | null;
}

export interface CatalogueItem {
  readonly offeringId: string;
  readonly productId: string;
  readonly division: DivisionCode;
  readonly slug: string;
  readonly name: string;
  readonly description: string | null;
  readonly imageUrl: string | null;
  readonly imageAlt: string;
  /** Every photo of the product, its main photo first (size photos are on the sizes). */
  readonly gallery: readonly CataloguePhoto[];
  /** The maker's name on the pack (groceries), when it was given. */
  readonly brand: string | null;
  readonly isFeatured: boolean;
  readonly sortOrder: number;
  readonly categoryIds: readonly string[];
  readonly variants: readonly CatalogueVariant[];
  /** False for items sold by weight, which are POS-only until scale integration (ADR-035). */
  readonly orderableOnline: boolean;
  /** The lowest price now (after offers), and the price struck through beside it. */
  readonly fromPriceCents: number;
  readonly fromWasCents: number | null;
  /** The offer on the cheapest size, for the menu badge. */
  readonly offerLabel: string | null;
}

export interface CataloguePhoto {
  readonly url: string;
  readonly alt: string;
}

export interface ModifierOption {
  readonly id: string;
  readonly name: string;
  readonly priceDeltaCents: number;
  readonly isDefault: boolean;
  /** Switched off by staff (ADR-067): shown as sold out, not chosen. */
  readonly isAvailable: boolean;
}

export interface ModifierGroup {
  readonly id: string;
  readonly name: string;
  readonly minSelect: number;
  readonly maxSelect: number;
  readonly options: readonly ModifierOption[];
}

export interface CatalogueCategory {
  readonly id: string;
  readonly division: DivisionCode;
  readonly slug: string;
  readonly name: string;
  /** Lucide icon name (kebab case), e.g. "cooking-pot". */
  readonly icon: string | null;
  /** The category's photo (0091), for the Store's category tiles. */
  readonly imageUrl: string | null;
  readonly sortOrder: number;
}

/** A maker of the Store's groceries (ADR-150), when it is shown. */
export interface CatalogueBrand {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly logoUrl: string | null;
}

/** A banner on a division's menu (ADR-079): at most three, in order. */
export interface MenuBanner {
  readonly id: string;
  readonly title: string;
  readonly body: string | null;
  readonly imageUrl: string | null;
  /** The button, when its dish or category is still on the menu. */
  readonly buttonLabel: string | null;
  readonly offeringId: string | null;
  readonly categorySlug: string | null;
}

function client() {
  return createEphemeralClient().schema("public");
}

export function productImageUrl(path: string | null): string | null {
  if (!path) return null;
  const { url } = readSupabasePublicEnv();
  return `${url}/storage/v1/object/public/product-images/${path.split("/").map(encodeURIComponent).join("/")}`;
}

interface SellableRow {
  offering_id: string;
  product_id: string;
  division_code: string;
  variant_id: string;
  name: string;
  variant_name: string;
  pieces: number | null;
  is_default_variant: boolean;
  sold_by: CatalogueVariant["soldBy"];
  unit_of_measure: string;
  price_cents: number;
  compare_at_cents: number | null;
  offer_label: string | null;
  offer_unit_discount_cents: number | null;
  is_available: boolean;
  low_stock_left: number | null;
  image_path: string | null;
  variant_image_path: string | null;
  category_ids: string[];
  is_featured: boolean;
  sort_order: number;
}

/** The Data API returns at most this many rows a request (config.jsonc, max_rows). */
const PAGE = 1000;
/** Ids travel in the address, which has a length limit. */
const IDS = 100;

function chunks<T>(list: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
}

/** Every row, a page at a time: a grocery list can pass the Data API's limit. */
async function sellableRows(offeringIds?: readonly string[]): Promise<SellableRow[]> {
  const rows: SellableRow[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = client()
      .from("sellable_items")
      .select(
        "offering_id, product_id, division_code, variant_id, name, variant_name, is_default_variant, sold_by, " +
          "unit_of_measure, price_cents, compare_at_cents, is_available, low_stock_left, image_path, category_ids, " +
          "is_featured, sort_order, variant_sort_order, variant_image_path, offer_label, offer_unit_discount_cents, pieces",
      )
      .eq("available_online", true)
      .order("sort_order")
      .order("variant_sort_order")
      // A full order, so no row falls between two pages.
      .order("offering_id")
      .order("variant_id")
      .order("division_location_id")
      .range(from, from + PAGE - 1);
    if (offeringIds) query = query.in("offering_id", [...offeringIds]);
    const { data, error } = await query;
    if (error) throw new Error(`catalogue: ${error.message}`);
    rows.push(...((data ?? []) as unknown as SellableRow[]));
    if ((data?.length ?? 0) < PAGE) return rows;
  }
}

async function loadItems(offeringIds?: readonly string[]): Promise<CatalogueItem[]> {
  const list = await sellableRows(offeringIds);
  if (list.length === 0) return [];

  const productById = new Map<string, { id: string; slug: string; description: string | null; brand: string | null }>();
  const altByPath = new Map<string, string | null>();
  /** The product's extra photos (0091), in their order. */
  const photosByProduct = new Map<string, { path: string; alt: string | null }[]>();
  await Promise.all(
    chunks([...new Set(list.map((r) => r.product_id))], IDS).map(async (ids) => {
      const [{ data: products, error }, { data: images }] = await Promise.all([
        client().from("products").select("id, slug, description, brand").in("id", ids),
        client()
          .from("product_images")
          .select("product_id, variant_id, storage_path, alt_text, in_gallery, sort_order, created_at")
          .in("product_id", ids)
          .order("sort_order")
          .order("created_at"),
      ]);
      if (error) throw new Error(`catalogue: ${error.message}`);
      for (const p of products ?? []) productById.set(p.id, p);
      for (const i of images ?? []) {
        altByPath.set(i.storage_path, i.alt_text);
        // A replaced main photo stays in the table: only the extra photos join the main one.
        if (!i.in_gallery) continue;
        photosByProduct.set(i.product_id, [
          ...(photosByProduct.get(i.product_id) ?? []),
          { path: i.storage_path, alt: i.alt_text },
        ]);
      }
    }),
  );

  // One row per outlet × variant: keep the first outlet's row for each variant.
  const byOffering = new Map<string, { first: (typeof list)[number]; variants: Map<string, CatalogueVariant> }>();
  for (const row of list) {
    if (!isDivisionCode(row.division_code)) continue;
    const entry = byOffering.get(row.offering_id) ?? { first: row, variants: new Map() };
    if (!entry.variants.has(row.variant_id)) {
      entry.variants.set(row.variant_id, {
        variantId: row.variant_id,
        name: row.variant_name,
        priceCents: row.price_cents,
        compareAtCents: row.compare_at_cents,
        offerLabel: row.offer_label,
        offerCents: row.offer_unit_discount_cents ?? 0,
        soldBy: row.sold_by,
        unit: row.unit_of_measure,
        isDefault: row.is_default_variant,
        isAvailable: row.is_available,
        pieces: row.pieces,
        left: row.low_stock_left,
        imageUrl: productImageUrl(row.variant_image_path),
      });
    }
    byOffering.set(row.offering_id, entry);
  }

  const items: CatalogueItem[] = [];
  for (const [offeringId, { first, variants }] of byOffering) {
    const product = productById.get(first.product_id);
    if (!product || !isDivisionCode(first.division_code)) continue;
    // Loose weight is sold at the counter only (ADR-083): an item with packs shows its packs.
    const all = [...variants.values()];
    const packs = all.filter((v) => v.soldBy === "unit");
    const variantList = packs.length > 0 ? packs : all;
    const cheapest = variantList.reduce((a, b) => (nowCents(b) < nowCents(a) ? b : a));
    // The main photo first, then the extra photos. No main photo means none is shown, as on the menu.
    const gallery = first.image_path
      ? [
          { path: first.image_path, alt: altByPath.get(first.image_path) ?? null },
          ...(photosByProduct.get(first.product_id) ?? []).filter((p) => p.path !== first.image_path),
        ].map((p) => ({ url: productImageUrl(p.path)!, alt: p.alt || first.name }))
      : [];
    items.push({
      offeringId,
      productId: first.product_id,
      division: first.division_code,
      slug: product.slug,
      name: first.name,
      description: product.description,
      imageUrl: productImageUrl(first.image_path),
      imageAlt: (first.image_path && altByPath.get(first.image_path)) || first.name,
      gallery,
      brand: product.brand?.trim() || null,
      isFeatured: first.is_featured,
      sortOrder: first.sort_order,
      categoryIds: first.category_ids ?? [],
      variants: variantList,
      orderableOnline: packs.length > 0,
      fromPriceCents: nowCents(cheapest),
      fromWasCents: wasCents(cheapest),
      offerLabel: cheapest.offerLabel ?? variantList.find((v) => v.offerLabel)?.offerLabel ?? null,
    });
  }
  return items.sort(
    (a, b) => Number(b.isFeatured) - Number(a.isFeatured) || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name),
  );
}

/** Every item sold online, both divisions, featured first. */
export const listOnlineCatalogue = cache(async (): Promise<CatalogueItem[]> => loadItems());

export const listDivisionCatalogue = cache(async (division: DivisionCode) =>
  (await listOnlineCatalogue()).filter((item) => item.division === division),
);

/** Items for the given offerings (the cart). */
export async function getOfferings(offeringIds: readonly string[]): Promise<CatalogueItem[]> {
  return offeringIds.length === 0 ? [] : loadItems(offeringIds);
}

export const getProduct = cache(async (division: DivisionCode, slug: string) => {
  const item = (await listDivisionCatalogue(division)).find((i) => i.slug === slug);
  if (!item) return null;
  return { item, modifierGroups: await getModifierGroups(item.offeringId) };
});

/** Visible categories of a division, in menu order. */
export const listCategories = cache(async (division: DivisionCode): Promise<CatalogueCategory[]> => {
  const { data, error } = await client()
    .from("categories")
    .select("id, slug, name, icon, image_path, sort_order, divisions!inner(code)")
    .eq("divisions.code", division)
    .eq("is_visible", true)
    .is("archived_at", null)
    .order("sort_order");
  if (error) throw new Error(`catalogue: ${error.message}`);
  return (data ?? []).map((c) => ({
    id: c.id,
    division,
    slug: c.slug,
    name: c.name,
    icon: c.icon,
    imageUrl: productImageUrl(c.image_path),
    sortOrder: c.sort_order,
  }));
});

/** Shown brands of a division, A to Z. A product names its brand exactly as here (0167). */
export const listBrands = cache(async (division: DivisionCode): Promise<CatalogueBrand[]> => {
  const brands: CatalogueBrand[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client()
      .from("brands")
      .select("id, slug, name, image_path, divisions!inner(code)")
      .eq("divisions.code", division)
      .eq("is_visible", true)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`catalogue: ${error.message}`);
    for (const b of data ?? []) {
      brands.push({ id: b.id, slug: b.slug, name: b.name, logoUrl: productImageUrl(b.image_path) });
    }
    if ((data?.length ?? 0) < PAGE) break;
  }
  return brands.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
});

/** The banners on a division's menu now (api.live_banners, readable by any visitor). */
export async function listLiveBanners(division: DivisionCode): Promise<MenuBanner[]> {
  const { data, error } = await createEphemeralClient().rpc("live_banners", { p_division_code: division });
  if (error) throw new Error(`catalogue: ${error.message}`);
  return ((data ?? []) as Array<Record<string, string | undefined>>).map((b) => ({
    id: String(b.id),
    title: String(b.title),
    body: b.body ?? null,
    imageUrl: productImageUrl(b.image_path ?? null),
    buttonLabel: b.button_label ?? null,
    offeringId: b.offering_id ?? null,
    categorySlug: b.category_slug ?? null,
  }));
}

/** Modifier groups of an offering, with their available options. */
export async function getModifierGroups(offeringId: string): Promise<ModifierGroup[]> {
  return (await getModifierGroupsFor([offeringId])).get(offeringId) ?? [];
}

/** Modifier groups of several offerings in three queries (a menu page). */
export async function getModifierGroupsFor(offeringIds: readonly string[]): Promise<Map<string, ModifierGroup[]>> {
  const result = new Map<string, ModifierGroup[]>();
  const links = (
    await Promise.all(
      chunks(offeringIds, IDS).map(async (ids) => {
        const { data, error } = await client()
          .from("offering_modifier_groups")
          .select("offering_id, group_id, sort_order, min_override, max_override")
          .in("offering_id", ids)
          .order("sort_order");
        if (error) throw new Error(`catalogue: ${error.message}`);
        return data ?? [];
      }),
    )
  ).flat();
  if (links.length === 0) return result;
  const groupIds = [...new Set(links.map((l) => l.group_id))];
  const [{ data: groups }, { data: options }] = await Promise.all([
    client()
      .from("modifier_groups")
      .select("id, name, min_select, max_select")
      .in("id", groupIds)
      .is("archived_at", null),
    client()
      .from("modifier_options")
      .select("id, group_id, name, price_delta_cents, is_default, is_available, sort_order")
      .in("group_id", groupIds)
      .is("archived_at", null)
      .order("sort_order"),
  ]);
  const groupById = new Map((groups ?? []).map((g) => [g.id, g]));
  for (const link of links) {
    const group = groupById.get(link.group_id);
    if (!group) continue;
    result.set(link.offering_id, [
      ...(result.get(link.offering_id) ?? []),
      {
        id: group.id,
        name: group.name,
        minSelect: link.min_override ?? group.min_select,
        maxSelect: link.max_override ?? group.max_select,
        options: (options ?? [])
          .filter((o) => o.group_id === group.id)
          .map((o) => ({
            id: o.id,
            name: o.name,
            priceDeltaCents: o.price_delta_cents,
            isDefault: o.is_default && o.is_available,
            isAvailable: o.is_available,
          })),
      },
    ]);
  }
  return result;
}
