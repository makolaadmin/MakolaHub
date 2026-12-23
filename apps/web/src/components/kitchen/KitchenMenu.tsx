import { cache } from "react";
import { notFound } from "next/navigation";
import { getAppUrl } from "@makola/config";
import { googleSignInEnabled } from "@/lib/auth/google-callback";
import { turnstileSiteKey } from "@/lib/security/turnstile";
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
import type { DivisionCode } from "@/lib/catalogue/paths";
import { KitchenRegister } from "./KitchenRegister";
import type { KitchenLinks } from "./KitchenTopBar";

/** Read once per request: the menu and the sidebar of every page of the site use it. */
export const loadMenu = cache(async function load(division: DivisionCode): Promise<{
  items: CatalogueItem[];
  categories: CatalogueCategory[];
  groups: Record<string, ModifierGroup[]>;
  banners: MenuBanner[];
}> {
  try {
    const [items, categories, banners] = await Promise.all([
      listDivisionCatalogue(division),
      listCategories(division),
      // A banner problem never hides the menu.
      listLiveBanners(division).catch((error: unknown) => {
        console.error(`${division}: banners unavailable`, error);
        return [];
      }),
    ]);
    const groups = await getModifierGroupsFor(items.map((i) => i.offeringId));
    return { items, categories, groups: Object.fromEntries(groups), banners };
  } catch (error) {
    // The page must render even if the catalogue cannot be read (it is also
    // prerendered at build time); it then shows an empty menu.
    console.error(`${division}: catalogue unavailable`, error);
    return { items: [], categories: [], groups: {}, banners: [] };
  }
});

/** The links and sign-in settings every page of the site needs. */
export function shopLinks(division: DivisionCode): KitchenLinks {
  return {
    division,
    marketplace: getAppUrl("landing"),
    other: getAppUrl(division === "kitchen" ? "store" : "kitchen"),
    googleSignIn: googleSignInEnabled(),
    turnstileSiteKey: turnstileSiteKey(),
  };
}

/** Sidebar categories: only those with products to show. */
export function menuCategories(items: CatalogueItem[], categories: CatalogueCategory[]): CatalogueCategory[] {
  return categories.filter((c) => items.some((i) => i.categoryIds.includes(c.id)));
}

/**
 * The Kitchen customer menu (ADR-049, owner request 2026-12-20): the register
 * layout cashiers use on the POS (UI_UX §3.3) with the storefront sidebar
 * (UI_UX §5.4). The Store's site is the same with its own products (ADR-084).
 * `openSlug` opens that item, for /menu/<slug> and /products/<slug> links.
 */
export async function KitchenMenu({ division = "kitchen", openSlug }: { division?: DivisionCode; openSlug?: string }) {
  const { items, categories, groups, banners } = await loadMenu(division);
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
      links={shopLinks(division)}
    />
  );
}
