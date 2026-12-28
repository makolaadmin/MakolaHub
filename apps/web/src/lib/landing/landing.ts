import type { DivisionCode } from "@makola/config";

/**
 * The landing page's words, pictures and links (ADR-149), set in Admin → Administration →
 * Landing page. A part nobody has saved shows ORIGINAL below, and so does the whole page while
 * the database cannot be read. Pure: the site, the editor and its preview all use this file. The
 * database checks every field again (private.landing_content, 0164): a limit changes in both.
 */

/** The parts in the middle of the page: they move and can be switched off. */
export type MiddleKey = "categories" | "favorites" | "banner";
export const MIDDLE: readonly MiddleKey[] = ["categories", "favorites", "banner"];

/** Words and what they open: `page:kitchen`, `section:visit`, `category:store/snacks` or an `https://` address. */
export interface LandingLink {
  readonly label: string;
  readonly to: string;
}

/** A picture: `media:cat.jpg` came with the site, `landing/<id>.webp` was uploaded for this page. */
export type LandingPicture = string;

/** How one photo gives way to the next, and the seconds each may stay. */
export type Transition = "fade" | "slide" | "zoom";
export const TRANSITIONS: readonly Transition[] = ["fade", "slide", "zoom"];
export const SECONDS = [4, 6, 8, 10] as const;

/** One photo, or several that follow one another. */
export interface LandingPhotos {
  readonly photos: readonly LandingPicture[];
  readonly transition: Transition;
  readonly seconds: number;
}

export interface LandingCard {
  /** `kitchen/beef`: a category's division and slug, which never change. */
  readonly category: string;
  readonly photo: LandingPicture | null;
  /** Zooms in on a plate with a wide rim, so its food is as big as in the other photos. */
  readonly zoom: boolean;
}

export interface LandingSections {
  readonly header: { readonly tagline: string | null; readonly links: readonly LandingLink[] };
  readonly hero: LandingPhotos & {
    /** Behind the words. The photos are kept while the video plays. */
    readonly background: "video" | "photos";
    readonly label: string | null;
    readonly title: string;
    /** The heading's second line, in yellow. */
    readonly accent: string | null;
    readonly line: string | null;
    readonly buttons: readonly LandingLink[];
  };
  readonly categories: { readonly title: string; readonly items: readonly LandingCard[] };
  readonly favorites: { readonly title: string; readonly line: string | null; readonly items: readonly LandingCard[] };
  readonly banner: LandingPhotos & {
    readonly title: string;
    readonly points: readonly string[];
    readonly buttons: readonly LandingLink[];
    readonly alt: string;
  };
  readonly footer: {
    readonly line: string | null;
    readonly links: readonly LandingLink[];
    readonly closing: string | null;
  };
  /** What a search engine shows for the page. */
  readonly search: { readonly title: string; readonly description: string };
  readonly layout: { readonly order: readonly MiddleKey[]; readonly off: readonly MiddleKey[] };
}
export type SectionKey = keyof LandingSections;

/** The longest text of each field, and how many of each list. */
export const LIMITS = {
  tagline: 40,
  navLinks: 6,
  label: 50,
  title: 60,
  accent: 40,
  line: 140,
  buttons: 2,
  photos: 5,
  link: 24,
  heading: 50,
  subheading: 90,
  tiles: 12,
  cards: 8,
  points: 8,
  point: 30,
  alt: 140,
  footerLine: 100,
  footerLinks: 8,
  footerLink: 30,
  closing: 60,
  searchTitle: 70,
  searchDescription: 170,
} as const;

const card = (category: string, photo: string): LandingCard => ({ category, photo: `media:${photo}`, zoom: false });

/** The page as it starts (owner's choices, 2026-12-20 to 2026-12-27: ADR-049, UI_UX §2). */
export const ORIGINAL: LandingSections = {
  header: {
    tagline: "African groceries & more",
    links: [
      { label: "Restaurant", to: "page:kitchen" },
      { label: "Groceries", to: "page:store" },
      { label: "Market favorites", to: "section:favorites" },
      { label: "Visit us", to: "section:visit" },
    ],
  },
  hero: {
    background: "video",
    photos: [],
    transition: "fade",
    seconds: 6,
    label: "Your neighborhood African market",
    title: "Authentic African groceries,",
    accent: "right here in Houston.",
    line: "Discover the flavors of Africa, all in one place.",
    buttons: [
      { label: "Groceries", to: "page:store" },
      { label: "Our Restaurant", to: "page:kitchen" },
    ],
  },
  categories: {
    title: "Shop by category",
    items: [
      card("store/snacks", "tile-snacks.jpg"),
      card("store/drinks", "tile-drinks.jpg"),
      card("kitchen/fried-rice", "tile-fried-rice.jpg"),
      card("kitchen/waakye", "tile-waakye.jpg"),
      card("kitchen/soups", "tile-soups.jpg"),
      card("kitchen/sides", "tile-sides.jpg"),
    ],
  },
  favorites: {
    title: "Market favorites",
    line: "Picked from our kitchen and shelves",
    items: [
      card("kitchen/jollof-rice", "card-jollof.jpg"),
      card("kitchen/beef", "card-beef.jpg"),
      card("store/pantry", "card-pantry.jpg"),
      card("store/meat-fish", "card-meat-fish.jpg"),
    ],
  },
  banner: {
    title: "Feeding a crowd?",
    points: ["Jollof rice", "Fried rice", "Chicken", "Beef", "Plantain", "Feeds 4"],
    buttons: [{ label: "See Family Meals", to: "category:kitchen/family-meals" }],
    photos: ["media:cat.jpg"],
    transition: "fade",
    seconds: 6,
    alt: "Trays of jollof rice, fried rice and stews",
  },
  footer: {
    line: "Authentic African groceries, right here in Houston.",
    links: [
      { label: "Makola Kitchen", to: "page:kitchen" },
      { label: "Makola Store", to: "page:store" },
      { label: "Shop", to: "section:categories" },
      { label: "Store hours & location", to: "section:visit" },
    ],
    closing: "Made for the love of good food.",
  },
  search: {
    title: "Makola Marketplace | Authentic African Groceries in Houston",
    description: "Makola Marketplace: authentic African groceries, fresh produce, meat, fish and bakery in Houston.",
  },
  layout: { order: MIDDLE, off: [] },
};

export interface Landing {
  readonly sections: LandingSections;
  /** The version of each part, sent back with a save; 0 for one never saved. */
  readonly versions: Readonly<Record<SectionKey, number>>;
  /** The categories on show (`kitchen/beef`), or null when they could not be read. */
  readonly categories: readonly string[] | null;
}

const KEYS = Object.keys(ORIGINAL) as SectionKey[];
const NEVER_SAVED = Object.fromEntries(KEYS.map((k) => [k, 0])) as Record<SectionKey, number>;
export const ORIGINAL_LANDING: Landing = { sections: ORIGINAL, versions: NEVER_SAVED, categories: null };

export const isSectionKey = (v: unknown): v is SectionKey => KEYS.includes(v as SectionKey);

/** api.landing_page over the original: the database keeps only parts that passed its checks. */
export function toLanding(raw: unknown): Landing {
  const { sections = {}, categories } = (raw ?? {}) as {
    sections?: Partial<Record<SectionKey, { content: object; version: number }>>;
    categories?: string[];
  };
  return {
    sections: Object.fromEntries(
      KEYS.map((k) => [k, { ...ORIGINAL[k], ...sections[k]?.content }]),
    ) as unknown as LandingSections,
    versions: Object.fromEntries(KEYS.map((k) => [k, sections[k]?.version ?? 0])) as Record<SectionKey, number>,
    categories: categories ?? null,
  };
}

/** The middle of the page in order, without what is switched off. */
export const shownMiddle = ({ layout }: Pick<LandingSections, "layout">): MiddleKey[] =>
  layout.order.filter((key) => !layout.off.includes(key));

// ── Links and pictures ────────────────────────────────────────────────────────────────────

/** Where the sites and the uploaded pictures are, given by the server: nothing here knows a host. */
export interface Places {
  readonly market: string;
  readonly kitchen: string;
  readonly store: string;
  /** The address of the stored pictures, ending in a slash. */
  readonly pictures: string;
}

const ANCHOR = { categories: "#categories", favorites: "#products", banner: "#market", visit: "#visit" } as const;
const PAGE = { faq: "/faq", "sign-up": "/sign-up" } as const;

/** The page of a category: a part of the Kitchen's menu, or a page of the Store (ADR-104 §4). */
export function categoryHref(category: string, places: Places): string {
  const [division, slug] = category.split("/") as [DivisionCode, string];
  return new URL(division === "store" ? `/category/${slug}` : `/#${slug}`, places[division]).href;
}

/**
 * Where a link leads, or null when that is not on show (a part switched off, a hidden category):
 * the page then leaves the link out. `away` is on the Kitchen, the Store and the order pages,
 * where the landing page's own parts are on another page.
 */
export function linkHref(to: string, landing: Landing, places: Places, away = false): string | null {
  if (to.startsWith("https://")) return to;
  const [kind, name = ""] = to.split(/:(.*)/s);
  if (kind === "category") {
    return landing.categories && !landing.categories.includes(name) ? null : categoryHref(name, places);
  }
  if (kind === "section") {
    if (name !== "visit" && landing.sections.layout.off.includes(name as MiddleKey)) return null;
    const anchor = ANCHOR[name as keyof typeof ANCHOR];
    return anchor ? (away ? `${places.market}${anchor}` : anchor) : null;
  }
  if (name === "kitchen" || name === "store") return places[name];
  const path = PAGE[name as keyof typeof PAGE];
  return path ? (away ? new URL(path, places.market).href : path) : null;
}

export interface ResolvedLink {
  readonly label: string;
  readonly href: string;
}

export function resolveLinks(
  links: readonly LandingLink[],
  landing: Landing,
  places: Places,
  away = false,
): ResolvedLink[] {
  return links.flatMap(({ label, to }) => {
    const href = linkHref(to, landing, places, away);
    return href ? [{ label, href }] : [];
  });
}

/** The address of a picture; one just chosen in the editor (`blob:`) is its own. */
export function pictureSrc(picture: LandingPicture, places: Places): string {
  if (picture.startsWith("media:")) return `/media/landing/${picture.slice(6)}`;
  return picture.startsWith("blob:") ? picture : `${places.pictures}${picture}`;
}

// ── Category cards ────────────────────────────────────────────────────────────────────────

/** A category a visitor can see, as the page and the editor's list need it. */
export interface LandingCategory {
  readonly key: string;
  readonly name: string;
  /** Its own photo, set in Admin → Categories. */
  readonly photo: string | null;
  /** The first photo among its products. */
  readonly itemPhoto: string | null;
  /** Something in it is for sale online. */
  readonly stocked: boolean;
}

export interface CardView {
  readonly key: string;
  readonly division: DivisionCode;
  readonly name: string;
  readonly href: string;
  readonly src: string | null;
  readonly zoom: boolean;
}

const title = (slug: string) => slug.replace(/(^|-)([a-z])/g, (_, gap, c) => `${gap && " "}${c.toUpperCase()}`);

/**
 * What a card shows. The picture is the page's, uploaded or the one the site came with; only a
 * card without one shows the category's own, set in Admin → Categories, else one of its
 * products'. `own` is the page's picture, the only one that can be removed or zoomed here.
 */
export function cardPicture(
  { photo }: Pick<LandingCard, "photo">,
  category: LandingCategory | undefined,
  places: Places,
): { readonly src: string | null; readonly own: boolean } {
  if (photo) return { src: pictureSrc(photo, places), own: true };
  return { src: category?.photo ?? category?.itemPhoto ?? null, own: false };
}

/**
 * The cards set in Admin → Landing page, under the names set there. What is for sale never changes
 * them (owner, 2026-12-27); only a category hidden or archived in Admin, which has no page to open,
 * is left out. While the catalogue cannot be read (null) every card stays, named after its address.
 */
export function cardViews(
  cards: readonly LandingCard[],
  categories: readonly LandingCategory[] | null,
  places: Places,
): CardView[] {
  return cards.flatMap((card) => {
    const key = card.category;
    const category = categories?.find((c) => c.key === key);
    if (!key || (categories && !category)) return [];
    const [division, slug] = key.split("/") as [DivisionCode, string];
    const { src, own } = cardPicture(card, category, places);
    const name = category?.name ?? title(slug);
    return [{ key, division, name, href: categoryHref(key, places), src, zoom: card.zoom && own }];
  });
}

// ── What the editor checks before a save ──────────────────────────────────────────────────

/** The problems of a part, by field: `title`, `links.0.label`, `items.2.category`. The database checks again. */
export function problemsOf<K extends SectionKey>(key: K, content: LandingSections[K]): Record<string, string> {
  const problems: Record<string, string> = {};
  const c = content as Partial<Record<string, unknown>>;
  const need = (field: string, text: string) => {
    if (!(c[field] as string | null)?.trim()) problems[field] = text;
  };
  if (key !== "header" && key !== "footer" && key !== "layout") need("title", "Enter the heading");
  if (key === "search") need("description", "Enter the description");
  if (key === "banner") need("alt", "Say what the photos show");
  if ((key === "banner" || c.background === "photos") && (c.photos as string[]).length === 0) {
    problems.photos = "Add a photo";
  }
  for (const list of ["links", "buttons"]) {
    ((c[list] as LandingLink[] | undefined) ?? []).forEach(({ label, to }, i) => {
      if (!label.trim()) problems[`${list}.${i}.label`] = "Enter the words";
      if (!to) problems[`${list}.${i}.to`] = "Choose what it opens";
      else if (to.startsWith("https:") && !/^https:\/\/\S+\.\S+$/.test(to.trim())) {
        problems[`${list}.${i}.to`] = "Enter an address that starts with https://";
      }
    });
  }
  const items = c.items as LandingCard[] | undefined;
  if (items?.length === 0) problems.items = "Add at least one category";
  items?.forEach(({ category }, i) => {
    if (!category) problems[`items.${i}.category`] = "Choose a category";
    else if (items.findIndex((o) => o.category === category) < i) {
      problems[`items.${i}.category`] = "This category is already in the list";
    }
  });
  return problems;
}
