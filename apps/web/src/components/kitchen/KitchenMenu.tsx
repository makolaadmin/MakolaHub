import { cache } from "react";
import { notFound } from "next/navigation";
import { getAppUrl } from "@makola/config";
import { googleSignInEnabled } from "@/lib/auth/google-callback";
import { business } from "@/app/landing/content";
import { computeOpenStatus, zonedDayAndMinutes } from "@/app/landing/open-status";
import {
  getModifierGroupsFor,
  listCategories,
  listDivisionCatalogue,
  listLiveBanners,
  type CatalogueCategory,
  type CatalogueItem,
  type MenuBanner,
  type ModifierGroup,
} from "@/lib/catalogue/catalogue";
import { KitchenRegister } from "./KitchenRegister";

/** Read once per request: the menu and the sidebar of every Kitchen page use it. */
export const loadKitchenMenu = cache(async function load(): Promise<{
  items: CatalogueItem[];
  categories: CatalogueCategory[];
  groups: Record<string, ModifierGroup[]>;
  banners: MenuBanner[];
}> {
  try {
    const [items, categories, banners] = await Promise.all([
      listDivisionCatalogue("kitchen"),
      listCategories("kitchen"),
      // A banner problem never hides the menu.
      listLiveBanners("kitchen").catch((error: unknown) => {
        console.error("kitchen: banners unavailable", error);
        return [];
      }),
    ]);
    const groups = await getModifierGroupsFor(items.map((i) => i.offeringId));
    return { items, categories, groups: Object.fromEntries(groups), banners };
  } catch (error) {
    // The page must render even if the catalogue cannot be read (it is also
    // prerendered at build time); it then shows an empty menu.
    console.error("kitchen: catalogue unavailable", error);
    return { items: [], categories: [], groups: {}, banners: [] };
  }
});

/** Sidebar categories: only those with dishes on the menu. */
export function menuCategories(items: CatalogueItem[], categories: CatalogueCategory[]): CatalogueCategory[] {
  return categories.filter((c) => items.some((i) => i.categoryIds.includes(c.id)));
}

/**
 * The Kitchen customer menu (ADR-049, owner request 2026-12-20): the register
 * layout cashiers use on the POS (UI_UX §3.3) with the storefront sidebar
 * (UI_UX §5.4). `openSlug` opens that dish's options, for /menu/<slug> links.
 */
export async function KitchenMenu({ openSlug }: { openSlug?: string }) {
  const { items, categories, groups, banners } = await loadKitchenMenu();
  if (openSlug && !items.some((i) => i.slug === openSlug)) notFound();
  const { day, minutes } = zonedDayAndMinutes(new Date(), business.timeZone);
  const status = computeOpenStatus(day, minutes);
  return (
    <KitchenRegister
      items={items}
      categories={menuCategories(items, categories)}
      groups={groups}
      banners={banners}
      openSlug={openSlug ?? null}
      status={status}
      links={{
        marketplace: getAppUrl("landing"),
        store: getAppUrl("store"),
        staffSignIn: getAppUrl("admin", "/sign-in"),
        googleSignIn: googleSignInEnabled(),
      }}
    />
  );
}
