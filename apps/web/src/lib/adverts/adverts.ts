/**
 * Adverts (ADR-136): a pop-up or a flyer, the owner's own picture shown whole, on the main
 * site and the Kitchen menu. The database decides what is live, who may change it and where a
 * tap goes; these shape its answers for the pages.
 */

import { getAppUrl } from "@makola/config";
import type { PromotionState } from "../admin/promotions";
import { productUrl, type DivisionCode } from "../catalogue/paths";

export type AdvertStyle = "popup" | "flyer";
export type AdvertPlacement = "landing" | "kitchen" | "both";
export type AdvertLinkKind = "none" | "dish" | "category" | "page" | "url";
export type AdvertPage = "kitchen" | "store" | "faq" | "sign_up";

export const STYLE_LABEL: Record<AdvertStyle, string> = { popup: "Pop-up", flyer: "Flyer" };
export const PLACEMENT_LABEL: Record<AdvertPlacement, string> = {
  landing: "Main site",
  kitchen: "Kitchen menu",
  both: "Main site and Kitchen menu",
};
export const PAGE_LABEL: Record<AdvertPage, string> = {
  kitchen: "Kitchen menu",
  store: "Store",
  faq: "FAQ",
  sign_up: "Create an account",
};

/** A picture as stored: its path and its size, so the page keeps its place before it loads. */
export interface AdvertPicture {
  readonly path: string;
  /** Its public address (product-images bucket). */
  readonly url: string;
  readonly width: number;
  readonly height: number;
}

/** An advert in Admin (api.adverts). */
export interface Advert {
  readonly id: string;
  readonly name: string;
  readonly style: AdvertStyle;
  readonly placement: AdvertPlacement;
  readonly altText: string;
  readonly wide: AdvertPicture;
  readonly phone: AdvertPicture | null;
  readonly linkKind: AdvertLinkKind;
  readonly linkOfferingId: string | null;
  readonly linkCategoryId: string | null;
  readonly linkPage: AdvertPage | null;
  readonly linkUrl: string | null;
  readonly startsAt: string | null;
  readonly endsAt: string | null;
  readonly isActive: boolean;
  readonly state: PromotionState;
  readonly canManage: boolean;
}

export interface Adverts {
  readonly canManageKitchen: boolean;
  /** promotions.manage in every division: the main site's adverts. */
  readonly canManageAll: boolean;
  readonly adverts: readonly Advert[];
  readonly dishes: readonly { readonly id: string; readonly name: string }[];
  readonly categories: readonly { readonly id: string; readonly name: string; readonly division: DivisionCode }[];
}

type Json = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : null);
const num = (v: unknown) => Number(v ?? 0);

/** The bucket's public address of a stored path; the server passes it in (productImageUrl). */
type UrlOf = (path: string) => string;
const NONE: AdvertPicture = { path: "", url: "", width: 1, height: 1 };

function picture(urlOf: UrlOf, path: unknown, width: unknown, height: unknown): AdvertPicture | null {
  return typeof path === "string" ? { path, url: urlOf(path), width: num(width), height: num(height) } : null;
}

export function toAdverts(raw: Json, urlOf: UrlOf): Adverts {
  return {
    canManageKitchen: raw.can_manage_kitchen === true,
    canManageAll: raw.can_manage_all === true,
    adverts: ((raw.adverts as Json[] | null) ?? []).map((a) => ({
      id: String(a.id),
      name: String(a.name),
      style: a.style === "popup" ? "popup" : "flyer",
      placement: (a.placement as AdvertPlacement) ?? "landing",
      altText: String(a.alt_text ?? ""),
      wide: picture(urlOf, a.wide_path, a.wide_width, a.wide_height) ?? NONE,
      phone: picture(urlOf, a.phone_path, a.phone_width, a.phone_height),
      linkKind: (a.link_kind as AdvertLinkKind) ?? "none",
      linkOfferingId: str(a.link_offering_id),
      linkCategoryId: str(a.link_category_id),
      linkPage: str(a.link_page) as AdvertPage | null,
      linkUrl: str(a.link_url),
      startsAt: str(a.starts_at),
      endsAt: str(a.ends_at),
      isActive: a.is_active === true,
      state: a.state as PromotionState,
      canManage: a.can_manage === true,
    })),
    dishes: ((raw.dishes as Json[] | null) ?? []).map((d) => ({ id: String(d.id), name: String(d.name) })),
    categories: ((raw.categories as Json[] | null) ?? []).map((c) => ({
      id: String(c.id),
      name: String(c.name),
      division: c.division === "store" ? "store" : "kitchen",
    })),
  };
}

/** Where a tap goes, as the database resolved it; null when it opens nothing. */
export type AdvertLink =
  | { readonly kind: "dish"; readonly division: DivisionCode; readonly slug: string }
  | { readonly kind: "category"; readonly division: DivisionCode; readonly slug: string }
  | { readonly kind: "page"; readonly page: AdvertPage }
  | { readonly kind: "url"; readonly url: string };

/** A live advert, as a page shows it (api.live_adverts). */
export interface LiveAdvert {
  readonly id: string;
  readonly style: AdvertStyle;
  readonly altText: string;
  readonly wide: AdvertPicture;
  readonly phone: AdvertPicture | null;
  readonly link: AdvertLink | null;
}

export interface LiveAdverts {
  readonly popup: LiveAdvert | null;
  readonly flyers: readonly LiveAdvert[];
}

export const NO_ADVERTS: LiveAdverts = { popup: null, flyers: [] };

function toLink(raw: unknown): AdvertLink | null {
  if (!raw || typeof raw !== "object") return null;
  const l = raw as Json;
  const division: DivisionCode = l.division === "store" ? "store" : "kitchen";
  if ((l.kind === "dish" || l.kind === "category") && typeof l.slug === "string") {
    return { kind: l.kind, division, slug: l.slug };
  }
  if (l.kind === "page" && typeof l.page === "string" && l.page in PAGE_LABEL) {
    return { kind: "page", page: l.page as AdvertPage };
  }
  if (l.kind === "url" && typeof l.url === "string" && l.url.startsWith("https://")) return { kind: "url", url: l.url };
  return null;
}

function toLive(raw: Json, urlOf: UrlOf): LiveAdvert {
  return {
    id: String(raw.id),
    style: raw.style === "popup" ? "popup" : "flyer",
    altText: String(raw.alt_text ?? ""),
    wide: picture(urlOf, raw.wide_path, raw.wide_width, raw.wide_height) ?? NONE,
    phone: picture(urlOf, raw.phone_path, raw.phone_width, raw.phone_height),
    link: toLink(raw.link),
  };
}

export function toLiveAdverts(raw: Json | null, urlOf: UrlOf): LiveAdverts {
  if (!raw) return NO_ADVERTS;
  return {
    popup: raw.popup && typeof raw.popup === "object" ? toLive(raw.popup as Json, urlOf) : null,
    flyers: ((raw.flyers as Json[] | null) ?? []).map((f) => toLive(f, urlOf)),
  };
}

/** The address a tap opens, on whichever site it lives; built from the app registry, never hard-coded. */
export function advertHref(link: AdvertLink | null): string | null {
  if (!link) return null;
  switch (link.kind) {
    case "dish":
      return productUrl(link.division, link.slug);
    case "category":
      // The Kitchen menu opens a category from its address's #; the Store has category pages.
      return link.division === "kitchen"
        ? getAppUrl("kitchen", `/#${encodeURIComponent(link.slug)}`)
        : getAppUrl("store", `/category/${encodeURIComponent(link.slug)}`);
    case "page":
      return link.page === "kitchen"
        ? getAppUrl("kitchen")
        : link.page === "store"
          ? getAppUrl("store")
          : getAppUrl("landing", link.page === "faq" ? "/faq" : "/sign-up");
    case "url":
      return link.url;
  }
}
