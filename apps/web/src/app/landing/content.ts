/**
 * Landing page copy. The phone, address and hours are not here: they come from Admin
 * (lib/shop, ADR-107). The hero is as on the reference page (ADR-018); the look and the product section follow ADR-049: storefront
 * colours, real catalogue items, no cart actions on this page. Every piece of
 * copy lives here, not in components.
 */

export const MEDIA = "/media/landing";

export const business = {
  name: "Makola Marketplace",
  tagline: "African groceries & more",
  footerTagline: "Authentic African groceries, right here in Houston.",
} as const;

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
export const pickupNote = { lead: "Pickup" };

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
  items: [
    // The tile photos are decorative: the label beside each one names the tile.
    { label: "Fried Rice", division: "kitchen", anchor: "fried-rice", image: "mak2.jpg", crop: "close" },
    { label: "Waakye", division: "kitchen", anchor: "waakye", image: "cat3.jpg" },
    { label: "Sides", division: "kitchen", anchor: "sides", image: "cat2.jpg" },
    { label: "Soups", division: "kitchen", anchor: "soups", image: "mak4.jpg", crop: "close" },
    { label: "Family Meals", division: "kitchen", anchor: "family-meals", image: "cat.jpg" },
    { label: "Snacks", division: "store", anchor: "snacks", image: "chip2.jpg" },
  ] satisfies ReadonlyArray<{
    label: string;
    division: "kitchen" | "store";
    anchor: string;
    image: string;
    /** Zooms in on a plate with a wide rim, so its food is as big as in the other photos. */
    crop?: "close";
  }>,
};

export const productsSection = {
  title: "Market favorites",
  line: "Picked from our kitchen and shelves",
  /**
   * The categories shown, in order (owner's choice, 2026-12-24); none is also in "Shop by
   * category". The name is the one set in Admin, and so is the photo when the category has one.
   * Until then `image` stands in, or with none, the first photo among the category's own items.
   */
  items: [
    { division: "kitchen", slug: "jollof-rice", image: null },
    { division: "kitchen", slug: "beef", image: "suya.jpg" },
    { division: "store", slug: "pantry", image: "chips.jpg" },
    { division: "store", slug: "meat-fish", image: "mak.jpeg" },
  ] satisfies ReadonlyArray<{ division: "kitchen" | "store"; slug: string; image: string | null }>,
  /** Where the card leads. */
  places: { kitchen: "Kitchen", store: "Store" },
  unavailable: "Our online menu is being updated. Call us or visit the market.",
};

/**
 * The banner above the footer (owner's choice, 2026-12-24). It opens Family Meals on the
 * Kitchen's menu; the list names only what that category sells (Family Feast for 4).
 */
export const marketSection = {
  title: "Feeding a crowd?",
  points: ["Jollof rice", "Fried rice", "Chicken", "Beef", "Plantain", "Feeds 4"],
  cta: { label: "See Family Meals", anchor: "family-meals" },
  image: "cat.jpg",
  alt: "Trays of jollof rice, fried rice and stews",
};

export const footer = {
  visitTitle: "Visit us",
  hoursTitle: "Opening hours",
  exploreTitle: "Explore",
  explore: [
    { label: "Shop", href: "#categories" },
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
