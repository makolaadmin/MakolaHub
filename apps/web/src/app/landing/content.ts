/**
 * Landing page copy. Business details, hours and the hero are as on the reference
 * page (ADR-018); the look and the product section follow ADR-049: storefront
 * colours, real catalogue items, no cart actions on this page. Every piece of
 * copy lives here, not in components.
 */

export const MEDIA = "/media/landing";

/** Product filters: everything, or one division. */
export type FilterKey = "All" | "kitchen" | "store";

export const business = {
  name: "Makola Marketplace",
  tagline: "African groceries & more",
  footerTagline: "Authentic African groceries, right here in Houston.",
  phoneDisplay: "(713) 995-4343",
  phoneHref: "tel:+17139954343",
  addressLines: ["9051 West Bellfort Ave", "Houston, TX 77031"],
  mapsHref: "https://www.google.com/maps/search/?api=1&query=9051+West+Bellfort+Ave+Houston+TX+77031",
  /** The map in the address window (LocationMap): no key needed; it pins the address. */
  mapEmbedHref: "https://www.google.com/maps?q=9051+West+Bellfort+Ave,+Houston,+TX+77031&z=16&output=embed",
  directionsHref: "https://www.google.com/maps/dir/?api=1&destination=9051+West+Bellfort+Ave+Houston+TX+77031",
  timeZone: "America/Chicago",
} as const;

/** Opening hours by weekday (0 = Sunday), in 24-hour local time. */
export const openingHours: Record<number, readonly [open: number, close: number]> = {
  0: [11, 21],
  1: [9, 21],
  2: [9, 21],
  3: [9, 21],
  4: [9, 21],
  5: [9, 21],
  6: [9, 21],
};

export const hoursDisplay = [
  { days: "Monday to Saturday", hours: "9:00 AM – 9:00 PM" },
  { days: "Sunday", hours: "11:00 AM – 9:00 PM" },
] as const;

export const header = {
  searchPlaceholder: "Search dishes and groceries",
  searchLabel: "Search products",
};

/** Links in the header's second row. Restaurant and Groceries open the division sites; `app` hrefs are filled in by the page. */
export const navItems: ReadonlyArray<{ label: string; href: string | { app: "kitchen" | "store" } }> = [
  { label: "Restaurant", href: { app: "kitchen" } },
  { label: "Groceries", href: { app: "store" } },
  { label: "Market favorites", href: "#products" },
  { label: "Visit us", href: "#visit" },
];

/** The pickup note at the right of the second row (Kitchen orders are picked up: PROJECT_MASTER). */
export const pickupNote = { lead: "Pickup", place: "9051 West Bellfort Ave" };

export const hero = {
  eyebrow: "Your neighborhood African market",
  titleLead: "Authentic African groceries, ",
  titleAccent: "right here in Houston.",
  body: "Discover the flavors of Africa, all in one place.",
  /** Links to the Store app (owner decision 2026-12-20; FR-L-04). */
  primaryLabel: "Groceries",
  /** Links to the Kitchen app (Q-06 (a), answered yes). */
  secondaryLabel: "Our Restaurant",
  video: {
    /** First frame as a 1280px WebP, shown behind the video. Blurred and darkened by CSS. */
    poster: `${MEDIA}/hero-poster.webp`,
    // The reference's blur(3px) brightness(.78) saturate(.92) is baked into these
    // encodes, so the browser does not re-blur every video frame on the GPU (that
    // made scrolling stutter while the header animated; UI_UX §2.6).
    // H.264 first: every browser with an H.264 decoder plays it, and those without
    // one (some Linux Firefox builds) answer canPlayType honestly and fall through
    // to VP9. The codec strings let browsers decide without downloading. Screens up
    // to 1000px get the 720p encodes.
    sources: [
      { src: `${MEDIA}/hero-blurred-720.mp4`, type: 'video/mp4; codecs="avc1.64001f"', media: "(max-width: 1000px)" },
      { src: `${MEDIA}/hero-blurred-720.webm`, type: 'video/webm; codecs="vp9"', media: "(max-width: 1000px)" },
      { src: `${MEDIA}/hero-blurred-1080.mp4`, type: 'video/mp4; codecs="avc1.640029"' },
      { src: `${MEDIA}/hero-blurred-1080.webm`, type: 'video/webm; codecs="vp9"' },
      // The owner's original HEVC file, kept as the last fallback (ADR-018). It is
      // not pre-processed, so it gets the CSS filter if a browser ever plays it.
      { src: `${MEDIA}/test.mov`, type: "video/quicktime", needsFilter: true },
    ],
  },
} as const;

export type BrowseIcon = "home" | "store" | "kitchen" | "trending";

/**
 * The header's Browse list (owner request, 2026-12-20). Categories live on each
 * site's own pages; this list only picks where to go. `app` hrefs are filled in by the page.
 */
export const browseMenu = {
  label: "Browse",
  items: [
    { label: "Home", icon: "home", href: "/" },
    { label: "Store", icon: "store", href: { app: "store" } },
    { label: "Kitchen", icon: "kitchen", href: { app: "kitchen" } },
    { label: "Trending", icon: "trending", href: "#products" },
  ],
} as const satisfies {
  label: string;
  items: ReadonlyArray<{ label: string; icon: BrowseIcon; href: string | { app: "kitchen" | "store" } }>;
};

/** Category tiles link to the category on its division's site (ADR-049). */
export const categoriesSection = {
  title: "Shop by category",
  viewAll: "View all products",
  items: [
    // The tile photos are decorative: the label beside each one names the tile.
    { label: "Rice dishes", division: "kitchen", anchor: "jollof-rice", image: "mak.jpeg" },
    { label: "Grills", division: "kitchen", anchor: "beef", image: "suya.jpg" },
    { label: "Stews", division: "kitchen", anchor: "soups", image: "mak4.jpg" },
    { label: "African pantry", division: "store", anchor: "pantry", image: "chips.jpg" },
    { label: "Snacks", division: "store", anchor: "snacks", image: "chip2.jpg" },
    { label: "Meat & fish", division: "store", anchor: "meat-fish", image: "cat3.jpg" },
  ] satisfies ReadonlyArray<{
    label: string;
    division: "kitchen" | "store";
    anchor: string;
    image: string;
  }>,
};

export const productsSection = {
  title: "Market favorites",
  viewAll: "Shop all",
  filtersLabel: "Filter products",
  filters: [
    { filter: "All", label: "All products" },
    { filter: "kitchen", label: "Restaurant" },
    { filter: "store", label: "Groceries" },
  ] satisfies ReadonlyArray<{ filter: FilterKey; label: string }>,
  empty: "Nothing here yet. Try another filter.",
  unavailable: "Our online menu is being updated. Call us or visit the market.",
};

export const marketSection = {
  eyebrow: "A little closer to home",
  title: "Discover the flavors of Africa, all in one place.",
  body: "From familiar pantry staples to the ingredients for your favorite dishes, Makola Marketplace makes it easier to bring a taste of home to your table.",
  cta: { label: "Explore the market", href: "#categories" },
  image: "suya.jpg",
  alt: "Beef suya with sliced peppers and onions",
};

export const footer = {
  visitTitle: "Visit us",
  hoursTitle: "Opening hours",
  exploreTitle: "Explore",
  explore: [
    { label: "Shop", href: "#categories" },
    { label: "About Makola", href: "#market" },
    { label: "Store hours & location", href: "#visit" },
  ],
  madeWith: "Made for the love of good food.",
};

/** The Makola account pages on the main site (ADR-051; AccountFrame). */
export const accountFrame = {
  back: "Back to the market",
  image: "suya.jpg",
  eyebrow: "Makola account",
  title: "One account for all of Makola.",
  points: [
    { icon: "kitchen", text: "Order hot meals from Makola Kitchen" },
    { icon: "store", text: "Shop African groceries at Makola Store" },
    { icon: "once", text: "Sign in once, on every Makola site" },
  ],
} as const satisfies {
  back: string;
  image: string;
  eyebrow: string;
  title: string;
  points: ReadonlyArray<{ icon: "kitchen" | "store" | "once"; text: string }>;
};
