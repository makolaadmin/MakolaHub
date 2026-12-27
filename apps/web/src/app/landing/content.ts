/**
 * The landing page's fixed words. What the owner changes is not here: the page's own words,
 * pictures and links are set in Admin → Landing page and start as ORIGINAL in
 * lib/landing/landing.ts (ADR-149); the phone, address and hours are in Admin → Settings and
 * Opening hours (lib/shop, ADR-107). The look follows ADR-049.
 */

export const MEDIA = "/media/landing";

export const business = { name: "Makola Marketplace" } as const;

export const header = {
  searchPlaceholder: "Search dishes and groceries",
  searchLabel: "Search products",
};

/** The pickup note at the right of the second row (Kitchen orders are picked up: PROJECT_MASTER). */
export const pickupNote = { lead: "Pickup" };

/** Behind the top of the page, unless a photo is chosen in Admin. */
export const heroVideo = {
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

export const favoritesWords = {
  /** Where the card leads. */
  places: { kitchen: "Kitchen", store: "Store" },
  unavailable: "Our online menu is being updated. Call us or visit the market.",
} as const;

export const footer = {
  visitTitle: "Visit us",
  hoursTitle: "Opening hours",
  exploreTitle: "Explore",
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
