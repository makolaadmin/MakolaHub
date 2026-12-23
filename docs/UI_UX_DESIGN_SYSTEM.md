# UI/UX Design System

> Status: **Phase 0 specification, version 2** (2026-12-19). This document records the designs the owner wants preserved, so they can be reproduced with original code (ADR-001). Values were extracted on 2026-12-19 from:
> - `../makolalandingpage/index.html` (inline `<style>`, lines 13–356) and `script.js`.
> - `../makola/app/pos/pos.css` (920 lines), `app/pos/fonts.ts`, `app/pos/page.tsx`, `components/pos/PosApp.tsx`, `PosItemDialog.tsx`, `PosPhoto.tsx`, `lib/pos/appearance.ts`, and the base tokens in `app/globals.css` (lines 33–167).
> - **The reference admin** (§4): `../makola/app/admin/admin.css` (section 13 wins), `app/globals.css`, `components/admin/*`, `lib/admin/navigation.ts`, and `http://127.0.0.1:3310/admin/login` (inspected read-only).
> - **The reference storefront** (§5): `../makola/app/globals.css` (final "DoorDash components" layer, lines 878–968, plus the tokens at 33–176), `components/menu/*` (Storefront, AccountMenu, BrandMark, ProductCard, ProductDetailDialog, OrderType, CategoryTiles, HomeBanner), `components/cart/*`, `components/checkout/CheckoutView.tsx`, `components/account/AccountNav.tsx`, `app/account/*`, and the running reference instance at `http://127.0.0.1:3310/` (inspected read-only).
>
> These reference paths are for traceability only. Nothing in this repository imports them.

## 1. Four surfaces, four design languages

| Surface | Hosts | Design language | Fonts |
|---|---|---|---|
| Brand | `makolamarketplace.com` (landing) | **Makola Brand**: deep forest, warm paper, brick and brass (from the landing page) | Newsreader (display), Hanken Grotesk (body) |
| Customer storefront | Kitchen storefront (`kitchen.`); later `store.` (default, decided at Phase 4) | **Makola Storefront**: the reference app's rendered storefront style: white, brand red `#b11111`, grey chips, left rail with account panel (owner decision, ADR-041) | Figtree |
| Back office | `admin.` (staff back office) | **Makola Admin**: the reference app's rendered admin style: white, 220px rail with collapsible groups, 64px top bar, 6px-cornered buttons (ADR-054), brand red `#eb1700` (owner decision, ADR-043) | Figtree |
| Point of sale and KDS | `pos.`; KDS displays at `admin./kds` | **Makola Flat POS**: ivory page, white bordered panels, one brick-red colour for action and selection (slate selection on the KDS); the KDS adapts it for distance reading | Inter (UI), Barlow Condensed (POS logo lockup only) |

Owner decisions 2026-12-19: "the kitchen customer site should use the old style" and "I will also maintain this admin interface style". All four languages share 44 px+ touch targets and the rule that **one red filled action** appears per view.

---

## 2. Makola Brand: landing page specification

> **Superseded in part by ADR-049 (2026-12-20).** The landing page now uses the storefront palette and Figtree (§5.1) with a thin landing layer in `brand.css` (red utility bar, a two-row header (§2.7), full-width photo hero about 58% of the viewport (420–580px; 460px on phones), dark footer), real catalogue products that link to their Kitchen or Store product page, no cart actions, and the global cart in the header. The values below record the reference page; business details, hours, the hero video (§2.6) and the sticky-header behaviour (§2.3) still apply.

### 2.1 Tokens (exact values)

```css
/* Palette: deep forest, warm paper, brick and brass */
--green: #1d3a2c;       --green-deep: #142a20;   --green-soft: #e7eadf;
--red: #9c3b2e;         --red-deep: #7f2e23;     --gold: #cdaa62;
--ink: #1c211d;         --body: #474c44;         --muted: #797a6d;
--line: #e5dfd2;        --paper: #f7f3ea;        --card: #fffdf8;
--max: 1240px;          --radius: 6px;
--font-body: 'Hanken Grotesk', system-ui, -apple-system, 'Segoe UI', sans-serif;   /* 400 500 600 700 */
--font-display: 'Newsreader', Georgia, 'Times New Roman', serif;                  /* opsz 6..72, 400 500 600 */
--fs-xs: .8125rem; --fs-sm: .875rem; --fs-base: 1rem; --fs-md: 1.125rem;
--fs-h3: 1.4375rem; --fs-h2: clamp(2rem, 3.4vw, 3rem);
```

Additional literal colours used: topline text `#dcd8c9`; hero bg `#1e2c23`; hero heading `#fbf7ee`, accent line `#dcc084`; open-status dot `#8bb99a` (open), `#c98a7d` (closed), gold (closing soon); filter border `#c8cdbb`; placeholder `#908e80`; footer body `#b9bfae`, footer list `#dcdccf`, footer muted `#a3aa98`, hours dd `#f1eee2`; photo bg `#ebe6da`; logo mark text `#f3ecd9`.

Base: `body { font-size: 1rem; line-height: 1.6; color: var(--body); background: var(--paper); antialiased }`. Headings use the display font, weight 500, `var(--ink)`, with optical sizing. Focus: `2px solid var(--green)`, offset 3px. Container: `width: min(1240px, calc(100% - 64px))` (−48px at ≤1000px, −32px at ≤560px).

### 2.2 Page anatomy (top to bottom)

| # | Section | Specification |
|---|---|---|
| 1 | **Utility bar** `.topline` | bg `--green-deep`, 13px/500, letter-spacing .02em, min-height 42px. Left: phone link with a 15px gold phone icon, "Call us (713) 995-4343". Right: **open-status** (8px dot plus text, 600, `#f3efe2`), computed in **America/Chicago**: Sunday 11–21, other days 9–21. States: "Open now · until 9:00 PM", "Closing soon · until …" (≤60 min, gold dot), "Closed · opens today/tomorrow at …" (`#c98a7d`). Updates every 60 s. Hover: a 4px translucent ring on the dot. |
| 2 | **Header** (`.site-header`, sticky behaviour below) | bg `--card`, 1px bottom `--line`. Grid `auto / minmax(0,1fr) / auto`, gap 40px, min-height 88px. **Logo**: 42px square `--green` with "M" in Newsreader 1.65rem/500 `#f3ecd9`, radius 6px; name "Makola Marketplace" Newsreader 1.4rem/600 `--ink`, −.01em, with a small caps line "AFRICAN GROCERIES & MORE" (11px/600, .15em, uppercase, `--green`). **Search**: max 560px, 48px tall, `--paper` bg, 1px `--line`, radius 6px; focus gives a green border, card bg and a 3px `rgba(29,58,44,.12)` ring; placeholder "Search groceries and pantry staples"; 48px green search-icon button. **Actions**: "Contact" link (14px/600, hover `--red`), **Basket** button (44px, 1px line border, radius 6px, 19px green bag icon, label, and a count pill 22px `--red` bg white 13px/700 radius 11px). |
| 3 | **Nav** | bg `--card`, 1px bottom line. Links 14px/500 `--body`, padding 15px 0, gap 36px, horizontal scroll with no scrollbar. Active/hover: `--green` with a 2px green underline animating `scaleX(0→1)` over .25s; active weight 600. Items: Shop all, African pantry, Produce, Meat & fish, Bakery, Our marketplace. |
| 4 | **Hero** | min-height `clamp(400px, 50vh, 520px)`, bg `#1e2c23`. Background **video** (autoplay, muted, loop, playsinline) with an Unsplash poster (new build: a self-hosted first-frame poster image, §2.6); `filter: blur(3px) brightness(.78) saturate(.92); transform: scale(1.06)`. Overlay gradient 90°: `rgba(14,26,19,.86) 0% → .62 48% → .3 100%`. Content padding 56px: **eyebrow** (13px/600, .16em, uppercase, gold, with a 32px × 1px rule before it, margin-bottom 26px) "Your neighborhood African market"; **h1** Newsreader `clamp(2.5rem, 5vw, 4.2rem)`/500, line-height 1.04, −.02em, max 14ch, balanced, `#fbf7ee`: "Authentic African groceries," then a block line `#dcc084` "right here in Houston."; **p** `clamp(1.0625rem, 1.5vw, 1.25rem)`, 90% cream: "Discover the flavors of Africa, all in one place."; **actions** (gap 14px, margin-top 32px): `.btn` 52px tall, padding 0 32px, **radius 2px**, 14px/600, .07em, uppercase. Primary: `--red` bg, hover `--red-deep`. Secondary: cream outline that fills cream on hover. Labels "Groceries" and "Our Restaurant". New build: "Groceries" links to the Store app and "Our Restaurant" to the Kitchen app (`getAppUrl`). |
| 5 | **Shop by category** `#categories` | Section padding 96px. Section head: h2 `--fs-h2`, line-height 1.1, −.015em; p 18px `--muted`, max 34em; "View all products" link (14px/600 green, 1px underline, hover red). Grid of 6 columns, gap 24px: circular framed photos (aspect 1, `--green-soft` bg, 1px line ring; hover 3px green ring, image scale 1.05 over .5s `cubic-bezier(.2,.7,.2,1)`), label 16px/600 (hover green). Categories: African pantry, Fresh produce, Meat & fish, Bakery, Drinks, Frozen & ready-made. Clicking one filters products and scrolls to them. Under each circle only its name: no Kitchen / Store tag (owner request, 2026-12-21); the tile still opens the category on its division's site. |
| 6 | **Market favorites** `#products` | bg `--green-soft`. Filter pills: padding 10px 20px, 1px `#c8cdbb`, radius 999px, 14px/500; active = green fill, `#f3ecd9` text. Grid of 4 columns, gap 28px. **Product card**: `--card` bg, radius 6px; hover lifts −3px with shadow `0 14px 32px -16px rgba(28,33,29,.35)`. Photo aspect 1.1, bg `#ebe6da`, image scale 1.04 on hover. Round 44px **add** button bottom-right (12px inset), card bg, green plus icon, shadow `0 4px 14px rgba(0,0,0,.18)`, hover fills green. Body padding 20px 22px 22px: type label (13px/600, .11em, uppercase, `--red`), h3 Newsreader 23px, bottom row (1px top line, padding-top 16px): price 600 `--ink` "Price in store" and unit 13px muted. Empty state text: "No matching items found. Try another category or search." |
| 7 | **Market banner** `#market` | bg `--paper`, padding 96px. Two-column card on `--green-deep`, radius 6px. Copy padding `clamp(40px, 6vw, 88px)`, text `#d3d6c8`: eyebrow "A little closer to home", h2 `clamp(2rem, 3.4vw, 2.875rem)` cream, max 15ch: "Discover the flavors of Africa, all in one place.", paragraph 18px/1.65, primary button "Explore the market". Image column `suya.jpg`, min-height 380px, cover. |
| 8 | **Footer** `#footer` / `#visit` | bg `--green-deep`, padding 64px 0 28px. Grid `1.5fr 1.2fr 1.2fr .8fr`, gap 48px. Brand column: logo with a **gold** mark (`--green-deep` text) and gold small caps; tagline "Authentic African groceries, right here in Houston." Column heads 13px/600, .14em, uppercase, gold. **Visit us**: map link "9051 West Bellfort Ave, Houston, TX 77031" (Google Maps search), phone. **Opening hours**: Monday to Saturday 9:00 AM – 9:00 PM; Sunday 11:00 AM – 9:00 PM. **Explore**: Shop, About Makola, Store hours & location. Copyright row (1px top `rgba(251,247,238,.16)`, 13px `#a3aa98`): "© {year} Makola Marketplace" · "Made for the love of good food." |
| 9 | **Toast** | Fixed bottom-right 24px, `--ink` bg, cream 14px/500, radius 6px, shadow `0 12px 30px rgba(0,0,0,.25)`. Fades and slides 10px over .2s and auto-hides after 2.6 s. |

### 2.3 Behaviour
- **Sticky header.** The header stays in normal flow until the utility bar has scrolled past. Then it becomes `position: fixed`, with a slot element keeping its height. Shadow when fixed: `0 1px 0 var(--line), 0 14px 28px -20px rgba(28,33,29,.4)`.
  - After a further 48px of scroll it becomes **condensed**: head min-height 68px, logo mark 36px, name 1.25rem, small caps hidden, search 42px, basket 40px. All of these animate over .3s.
  - Beyond 120px, scrolling down by more than 6px **tucks** the nav row away (`grid-template-rows: 1fr → 0fr`) and scrolling up brings it back.
  - At ≤1000px the condensed head gets 10px vertical padding, and the search is hidden while the nav is tucked.
  - Scroll is handled through `requestAnimationFrame`. The header is re-measured on resize, on load and when fonts are ready. `scroll-padding-top: 88px`.
- **Filtering and search.** Category tiles, nav links and filter pills share one active filter (`All` by default). Search matches the card name plus its text and updates live. The basket counter increments with a toast "{name} added to basket". Clicking the basket shows "N items in your basket. Checkout is not connected yet." or "Your basket is empty." (demo behaviour, ADR-018 / Q-06).
- **Video fallback.** If the video source errors, a poster image is shown when present. The new build always has one (§2.6).
- **Reduced motion.** All transitions and animations are disabled, and smooth scroll is off.

### 2.4 Responsive rules
- **≤1000px:** header becomes a two-column grid with the search on its own row; Contact is hidden; categories 3 columns; products 2 columns; section padding 72px; banner stacks with the image first (300px); footer 2 columns with the brand spanning both.
- **≤560px:** topline 40px; logo 38px; hero min-height 480px with a bottom-up gradient and content aligned to the bottom; buttons share the full width; section padding 56px; section head stacks; filters scroll horizontally edge to edge; product gaps 16×12px, body padding 14px, h3 19px, price and unit stacked; add button 40px; footer 1 column; toast full width.

### 2.5 Assets
`assets/`: `cat.jpg, cat2.jpg, cat3.jpg, chi2.jpg, chip1.jpg, chip2.jpg, chip3.jpg, chips.jpg, mak.jpg, mak2.jpg, mak3.jpg, mak4.jpg, suya.jpg` (0.7–4.1 MB each) and `test.MOV` (9.6 MB). These are copied and optimised per ADR-018 (accepted).

**Hero video (done 2026-12-19).** `test.MOV` (HEVC `hvc1` with AAC audio) was copied byte-for-byte as `apps/web/public/media/landing/test.mov` (SHA-256 `11a854d4ee3dbc999686a547c665fa40fcdffa629fa65d4d49cce989ccd15174`). The lowercase name means it no longer 404s on case-sensitive hosting. Firefox, and Chrome without hardware HEVC decoding, cannot play HEVC, so M1.6 added H.264 and VP9 encodes as the main sources (§2.6). Content and product-card labels are reproduced as they are (owner decision). Icons are inline 24×24 stroke SVGs (stroke 1.8–2, round caps) with the reference paths.

### 2.6 Implementation notes (M1.6, 2026-12-19)

**Where things are.** Route tree `apps/web/src/app/landing/`. Copy and card data in `content.ts`. Styles in `landing.module.css` (the reference values, with camelCase class names). Tokens and element defaults in `packages/ui/src/tokens/brand.css`, scoped with `:where(.theme-brand)` so they keep the original specificity. Media in `apps/web/public/media/landing/`, served at `/media/landing/…`. Photos go through `next/image` (AVIF/WebP, quality 75, responsive sizes). Fonts are self-hosted by `next/font` (Hanken Grotesk; Newsreader with the `opsz` axis), so there are no runtime requests to Google.

**Hero video.**

| File | Codec | Size | Used for |
|---|---|---|---|
| `hero-blurred-720.mp4` | H.264 High 3.1, 1280×720, no audio, faststart | 0.5 MB | Screens up to 1000px |
| `hero-blurred-720.webm` | VP9, 1280×720, no audio | 0.25 MB | Screens up to 1000px without H.264 |
| `hero-blurred-1080.mp4` | H.264 High 4.1, 1920×1080, no audio, faststart | 1.3 MB | Wider screens |
| `hero-blurred-1080.webm` | VP9, 1920×1080, no audio | 0.5 MB | Wider screens without H.264 |
| `test.mov` | HEVC original (owner's file) | 9.6 MB | Last fallback; gets the CSS filter |
| `hero-poster.webp` | First frame, 1280×720 | 66 KB | Poster image; gets the CSS filter |

- **The look is baked into the encodes (2026-12-20).** The reference applies `filter: blur(3px) brightness(.78) saturate(.92)` to the playing video. The browser recomputes that blur on the GPU for every frame, and while the sticky header animated, scrolling dropped frames: about 4% of frames over 25 ms on a 144 Hz display, the same in the reference. The encodes now carry the same treatment, done in BT.709 YUV, where CSS `saturate()` (Rec.709 weights) is exactly a chroma scale and `brightness()` scales everything above black. The Gaussian blur is σ 4.2 px at 1080p and 4.9 px at 720p, calibrated against browser screenshots. The `<video>` has no CSS filter, and an E2E test keeps it that way. Measured against the CSS-filtered original at 1920, 1440, 1000, 768 and 390px: mean difference under 2.2 levels of 255, the same overall brightness. Scrolling in a real Chrome window: no frame over 25 ms. The static poster keeps the CSS filter, because a static blur is computed once. The ffmpeg filter chain is: `[scale=-2:720,]gblur=sigma=σ:planes=1,gblur=sigma=σ/2:planes=6,lutyuv=y='16+(val-16)*0.78+0.5':u='128+(val-128)*0.7176+0.5':v='128+(val-128)*0.7176+0.5'`.

- **Source order.** H.264 comes first, with codec strings (`avc1.64001f`, `avc1.640029`, `vp9`). Every browser with an H.264 decoder plays it, and browsers without one (some Linux Firefox builds) report that honestly and fall through to VP9. With WebM first, Playwright's WebKit claimed VP9 support and then stalled.
- **Poster.** The poster is an `<img>` (`next/image`, preloaded at high priority) behind the `<video>`, not the `poster` attribute. It is the page's largest paint, Lighthouse can attribute it, and it stays visible if the video cannot play (§2.3). The reference used a remote Unsplash poster; the self-hosted first frame needs no third-party request and is not visible once the video plays.
- **Loading.** The video has `preload="none"` and starts after the window `load` event, so its bytes never compete with the poster, fonts or scripts.

**Store status.** The server renders the open/closed text, and the page is regenerated every 60 seconds (`revalidate = 60`). The browser then corrects it at once and every minute. Rendering a placeholder first caused a 0.19 layout shift on narrow phones, where the longer status wraps the utility bar.

**Non-visual changes from the reference** (accessibility; nothing on screen changes):
- The logo link has no `aria-label`, so its accessible name is its visible text (WCAG 2.5.3).
- The basket button's name is its visible text plus a hidden unit: "Basket 2 items".
- Category tile photos have empty `alt`, because the label beside each one names the tile.
- Footer column headings are `h3`, not `h4`, so heading levels do not skip.
- Every app has a tab icon (`/media/brand/icon.svg`, the "M" mark). The reference had none, which logged a 404.

**Unchanged on purpose.** `--muted #797a6d` fails AA contrast on paper and on green-soft (§7). It stays until the owner answers Q-12.

**Verification (2026-12-19, production build on this machine).**
- Visual: 16 screenshots (1440, 1000, 768 and 390px, each at rest plus three header scroll states) are within 0.5% of the reference baselines. The only differences are inside the photos, from re-encoding them. See `e2e/README.md`.
- Behaviour: the §2.3 checklist passes in Playwright (`pnpm test:landing`).
- Video: plays in Playwright Chromium, installed Chrome, installed Edge, Firefox and WebKit. Safari on macOS and iOS still needs a manual check.
- Lighthouse, mobile (three runs): performance 91, accessibility 96 (only the Q-12 contrast items), best practices 100, SEO 100; LCP 3.5 s simulated, CLS 0, TBT 30 ms. Desktop: performance 100.

### 2.7 Header, as built (owner request, 2026-12-20)

The header has two rows under the red utility bar, and runs wider than the page content (`.wide`: up to 1600px, 16–48px from each edge) so the brand stands apart at the left.

- **Row 1 (80px, 64px condensed):** logo (46px mark, name and tagline); search, centred, up to 720px wide, 48px tall; then the **Account** button (40px round icon, "Sign in" over "Account", chevron) and the global cart in its **rich** form (`CartButton rich`): a 48px red circle with a shopping-cart icon (lucide `ShoppingCart`, 23px) and a dark count badge on its top-right corner, ringed in white. The badge pops each time the count changes (no motion under reduced motion). On hover the circle darkens and lifts with a soft shadow. The accessible name is "Cart, n items". The Store header keeps the plain red cart pill.
- **Row 2 (56px, borders above and below):** a red **Browse** button; the links Restaurant, Groceries, Market favorites and Visit us; at the right a pale-red **Pickup · 9051 West Bellfort Ave** pill that opens the **map window** (owner request, 2026-12-22; `components/location/LocationMap.tsx`): a wide dialog over the same page with the address as its title, the city and the open status under it, Google's map from edge to edge with the shop pinned (it has its own satellite view and zoom), and **Copy address**, **Call** and a red **Directions**. A pin drops in while the map loads. On a phone it fills the screen. The footer's address, and the one on FAQ, Terms and Privacy, open the same window. The links keep their Google Maps `href` for a new tab.
- **Browse** drops a plain 240px list (owner request: categories live on each site's own pages): **Home** (House, the main site's home page), **Store** (ShoppingBasket, opens `store.`), **Kitchen** (ChefHat, opens `kitchen.`) and **Trending** (TrendingUp, jumps to Market favorites). Rows are 44px with an 18px grey line icon; on hover a row turns pale red and its icon brand red.
- **Account** opens a 300px panel. Signed out: "Your Makola account", "Get a Makola account", a red **Sign in** button that opens a **sign-in modal** over the dimmed page instead of going to another page (owner request, 2026-12-21: the shared small dialog, 400px, `--sf-overlay` backdrop; title "Sign in" with no description, the Email / Password form with errors shown inside, then Forgot your password? / Create an account links, and no mention of staff (owner request, 2026-12-22); a backdrop click does not close it, Escape and × do; success reloads the market signed in. The link keeps `href="/sign-in?next=/"`, so a new tab or a click before hydration still opens the full page), an outlined **Create account** button and a **My account** link, all on the main site (ADR-051, §2.9). Signed in: the round icon becomes the customer's initial on brand red, the button reads "Hi, {first name}" over "Account", and the panel shows the greeting, the email address, a red **My account** button and an outlined **Sign out** button. The page stays cached: the state comes from `/api/me` after load.
- Both panels are disclosures, not ARIA menus: the button has `aria-expanded`, and the panel closes on Escape (focus returns to the button), on a click outside or when focus leaves it.
- **Sticky behaviour (§2.3):** at every width, scrolling down slides row 2 up beneath row 1 (0.35s, with a fade) and scrolling up slides it back. Only the header moves; the page never reflows. At ≤1000px the search also tucks away.
- **Search field:** a grey pill (`background-clip: padding-box` inside a 2px transparent border) whose round red button fills its inner height, so no grey sliver shows around the button. Focus turns the 2px border brand red, with no glow. **Every other search field answers a click the same way (owner request, 2026-12-22):** a 2px red border (1px of it drawn inside, so nothing moves) and a red icon, on the till, Kitchen, Store, Admin and the terms and FAQ pages; outside Admin the field also lifts on a soft shadow. The till's customer name and phone fields do the same, without an icon. Only the landing search dims the page, because its results open over it.
- **≤1000px:** row 1 shows logo, an icon-only Account button and the cart, with the search on its own line under them. Row 2 scrolls sideways, and the pickup pill is hidden.
- **≤560px:** the category panel is one column; the account panel spans the header.

### 2.8 Motion (owner request, 2026-12-20)

The aim is a calm, graceful feel while scrolling and moving between pages. The browser's own scrolling is kept: no scroll-jacking library, and no parallax (it cost frames on the hero, §2.6).

- **Scroll reveal** (`_components/ScrollReveal.tsx`). Section heads, the market banner and the footer (`data-reveal="up"`) fade in and rise 28px over 0.8s (`cubic-bezier(.2,.7,.2,1)`) the first time they scroll into view. Category tiles and product cards (`data-reveal="stagger"`) rise one after another, 70ms apart, up to 490ms. Cards added by a filter rise in the same way. Several elements arriving together follow each other by 90ms.
- **No flash, no hidden content.** The hidden state exists only once the script has run and has already shown everything on screen at that moment. Without JavaScript, and under reduced motion, everything is simply visible.
- **Header.** It condenses over 0.3s (§2.3), and row 2 glides away beneath row 1 and back over 0.35s (§2.7). The dropdown panels fade and drop in over 0.16s.
- **Page cross-fade.** `storefront.css` turns on cross-document view transitions (`@view-transition { navigation: auto }`) when motion is allowed. A full page load within one customer site (for example from Kitchen sign-in back to the menu) cross-fades instead of flashing white. Browsers without support just load the page. Moving between sites (landing to `kitchen.`) is cross-origin, so it cannot cross-fade.
- **Reduced motion** turns all of this off (`brand.css` removes transitions and animations; the reveal and the cross-fade never start).

**Bold is for headings (owner, 2026-12-22).** On the landing page only the logo, the page and section headings, the footer column headings and the panel titles are bold (800). Everything else, including the menu, buttons, filters, badges, category names, dish names and prices, is 500. The cart panel follows the same rule, with its Kitchen and Store group titles bold.

### 2.9 Makola account pages on the main site (ADR-051, 2026-12-20)

`/sign-in`, `/sign-up`, `/forgot-password`, `/account`, `/account/password` and `/auth/confirm` on the main site use the shared customer account card (`components/customer-auth`) inside `AccountFrame` (`app/landing/_components`):
- **Bar:** white, 1px bottom border; the brand (38px red mark and "Makola Marketplace") linking home, and a grey **Back to the market** pill with a left arrow. On phones the pill becomes a 40px round icon button, and its label stays for screen readers.
- **Split:** a photo panel (`suya.jpg`, cover, bottom-up scrim) and the card pane, half and half on the warm section colour. The panel has a red "Makola account" pill, the heading "One account for all of Makola." and three points with glass icon tiles in gold: order from Makola Kitchen, shop at Makola Store, sign in once on every Makola site. The card is centred in its pane and rises in over 0.5s.
- **≤900px:** the photo panel is hidden and the card fills the width.
- **Continue with Google** (ADR-055), on sign-in and sign-up on every customer site, only when the server enables it: a full-width 6px-corner white button with the fields' soft grey outline and Google's four-colour mark, then an "or use your email" rule above the email form. A failed return shows a warn notice: "Google sign-in did not finish. Try again, or sign in with your email."
- The card's eyebrow reads "Makola Marketplace". The account page says "Your account works on Makola Kitchen and Makola Store." (Kitchen and Store pages name the other sites instead.)

---

### 2.10 FAQ, terms and privacy: the section reader (owner, 2026-12-22)

`/faq`, `/terms` and `/privacy` show one section at a time instead of a long page (`components/legal/Reader.tsx`, `ReaderFrame.tsx`). The frame is exactly as tall as the window (at least 560px, 500px on phones): the page never scrolls and the slim footer is always in view. The reader is a panel in the middle, at most 1080 by 500px (600px tall on phones), never the full height of a large screen (owner, 2026-12-22).

- **Bar:** brand, a switch (FAQ, Terms, Privacy), Back to the market.
- **Left:** the title, a search and a short list of sections: Terms 4, Privacy 3, FAQ 4. The legal texts keep their own headings as small headings inside a section; `LEGAL_GROUPS` in `content/reader.ts` gathers them, so `content/legal.ts` is not touched, and a heading nobody placed joins the last section. On phones (860px and less) the list opens over the text from the **Sections n/N** button.
- **Right:** the open section, a thin progress line, and Previous, the page number and Next. A section too long for the space is cut into pages to fit the window, in two columns from 720px; a list item is never split if it fits a page. Next (red), the arrow keys, the mouse wheel and a swipe all turn the pages, then move to the next section.
- **Search** narrows the list, opens the first match and marks the words. **Addresses:** each section has one (`/terms#payment-and-refunds`), and so has each small heading (`/terms#allergens`), which opens on its page.
- **FAQ** (`content/faq.ts`): four topics of four short questions each, one answer open at a time. Keep the answers in step with the terms and the opening hours.

**Landing header buttons (owner, 2026-12-22).** The cart is a twin of the account button: a 40px grey circle with the icon, then two lines ("Cart" and the subtotal). A small red count shows only when the cart holds something. Hover tints the circle red (`--sf-primary-tint`); neither button gets a box around it. This replaces the red cart circle of §2.7. The search keeps its icon at the right end, as a plain magnifier without the red circle; it turns red while the field is in use, and an × to clear appears beside it once something is typed.

**Landing search (owner, 2026-12-22; replaces live filtering of the favorites in §2.3).** Clicking into the bar lifts it (soft shadow) and dims the page. Typing pops a white panel (r16, 0.18s, no bounce) open under the bar with matches from everything sold online: 48px photo (or the first letter), name, Kitchen or Store, price. Names that start with the words come first; at most 40 rows show and the panel scrolls. No match reads "Nothing found. See the full menu". Enter goes to the first match, the arrow keys move, Escape or a press outside closes. The list comes once from `GET /api/search` when the search is first used, and the matching happens in the browser (`lib/catalogue/search.ts`).

**Account popup and modal (owner, 2026-12-22).** Signed out, the popup holds "Welcome to Makola", one line, **Sign in** and **Create account**; "My account" appears only when signed in. Sign in, Create your account and Reset your password are one modal (`components/customer-auth/SignIn.tsx`, on the main site and the Kitchen): its links change the form in place and the first field takes the focus. `/sign-in`, `/sign-up` and `/forgot-password` stay for direct addresses, email links and new tabs.

**Cart panel (owner, 2026-12-22).** In the style of the Admin side panel: a 440px white card, 24px from the edges, r12, over a dark backdrop (full screen under 640px). Head: "Your cart" and ×. Body: photo, name, choices, price, and a − n + pill whose minus becomes a bin at one; a quiet "Empty cart". Fixed foot: Subtotal and one red **Checkout**, which takes everything to the one checkout (ADR-085). Store and Kitchen are named only when both are in the cart or the Store is; a division whose site is not live says "Checkout opens soon". No other text. **The count badge** pops once (scale 1.35, 0.3s) when the number changes, also on coming back with more in the cart, never on a first visit. With reduced motion nothing moves.

## 3. Makola Flat POS: operations design system

The reference POS has layered tokens: DoorDash-style base → Makola Light → **"Flat POS" (owner brief 2026-11-23)**. The **effective** values, which are what the owner sees and likes, are the Flat POS layer below. Earlier layers are not reproduced.

### 3.1 Tokens: Makola Light (default)

```css
/* Surfaces */
--bg: #f7f7f7;               /* page (overridable "light background": ivory #f6f3ee, white, cool grey #f2f4f7, warm sand #f3efe6) */
--panel: #fff;  --field: #fff;  --foot: #fff;  --hover: #f8f9fa;
--rail: #e4e7eb;  --rail-line: #d3d7dc;  --rail-hover: #d6dadf;
--gray-1: #f1f3f5;  --gray-2: #f7f8fa;  --raise: #f1f3f5;
/* Text */
--text: #1f2328;  --muted: #6b737b;  --dim: #8a929a;  --ink-2: #3a4148;
/* New build: --muted is #656d75 (#6b737b measures 4.49:1 on #f7f7f7, just under AA). See §7. --dim (3.15:1 on white) is for disabled text and decoration only; placeholders use --muted (§7.1). */
/* Lines */
--line: #d5d9de;  --line-soft: #ebedf0;  --line-strong: #b9c0c8;  --btn-line: #b9c0c8;
/* Panel/tile borders use literal #dde1e5 (panels) and #e1e4e8 (tiles) */
/* Selection = slate */
--sel: #2d3339;  --on-sel: #fff;  --focus-ring: 0 0 0 3px rgb(45 51 57 / .12);
/* The ONE action colour: Checkout, Place Order, Add to Order, New Order */
--action: #b3261e;  --action-hover: #961f18;  --on-action: #fff;
--action-shadow: 0 1px 2px rgb(120 20 15 / .25), inset 0 -1px 0 rgb(0 0 0 / .12);
--btn-shadow: 0 1px 2px rgb(31 35 40 / .08);
/* Status */
--good: #1e7b45;  --good-soft: #e7f4ec;  --good-line: #b9dfc8;
--warn: #8a5a00;  --warn-soft: #fff4e0;  --warn-line: #f1d49b;
--bad:  #b3261e;  --bad-soft: #fff;      --bad-line: #b3261e;  --bad-hover: #fdf1f0;
/* Disabled */
--off-bg: #eef0f2;  --off-text: #8a929a;
/* Photos */
--photo-bg: #f6f3ef;  --photo-line: #e8e1d9;  --photo-strip: #ece7e1;  --photo-icon: #9b3b33;
--scrim: rgb(31 35 40 / .28);
/* Brand lockup */
--brand-red: #f51113;  --brand-green: #028700;  --brand-green-ink: #00832d;
/* Radii */
--r-sm: 4px; --r-md: 6px; --r-card: 8px; --r-panel: 10px; --r-lg: 12px;
/* Layout */
--rail-w: 184px;  --cart-w: clamp(390px, 33vw, 540px);
/* Type */
--font-ui: "Inter", -apple-system, "Segoe UI", Roboto, Arial, sans-serif;  /* 400 500 600 700 */
--logo-font: "Barlow Condensed", "Arial Narrow", system-ui, sans-serif;     /* 500 600 700 */
/* Elevation: cards and panels have borders, no shadow. Dialogs: 0 12px 32px rgb(31 35 40 / .18). Menus: 0 4px 16px rgba(25,25,25,.16) */
```

### 3.2 Tokens: Makola Dark (restaurant-wide option)
`--bg #111318; --rail #171a20; --panel #1d2128; --raise #262b33; --field #14171c; --line #323843; --line-soft #2a2f38; --line-strong #4a515d; --text #f1f3f6; --muted #aab1bc; --dim #8f97a3; --sel #dde1e6; --on-sel #111318; --gray-1 #262b33; --gray-2 #1a1e24; --rail-hover #222730; --action #b3261e; --action-hover #c9332a; --good #3ccb3a; --warn #fdb022; --bad #ff8a80; --photo-bg #262b33; --scrim rgb(0 0 0/.55)`. Soft status fills are 13% alpha of the ink. Shadows: sm `0 1px 2px rgb(0 0 0/.35)`, lg `0 30px 70px rgb(0 0 0/.6)`. `color-scheme: dark`.

### 3.3 Register layout (POS)

```
┌──────────┬───────────────────────────────────────────┬──────────────────────┐
│  RAIL    │  TOP BAR: [🔍 Search dishes… ] who/hours  │                      │
│  184px   │           [Held] [Kitchen Queue]           │   ORDER CART         │
│  logo    ├───────────────────────────────────────────┤   (raised panel)     │
│ ──────── │ ┌ MENU PANEL (white, r10, #dde1e5) ─────┐ │   head: Order Cart(n)│
│ All Items│ │ sticky chips: [All Items][★Popular]   │ │   lines …            │
│ Category │ │ ┌────┐┌────┐┌────┐┌────┐              │ │   totals (gray box)  │
│ Category │ │ │tile││tile││tile││tile│  auto-fill   │ │ ┌──────────────────┐ │
│ …        │ │ └────┘└────┘└────┘└────┘  min 170px   │ │ │Checkout    $24.50│ │
│ ──────── │ └───────────────────────────────────────┘ │ └──────────────────┘ │
│ [AV Name▲]                                           │  cart-w clamp(390,33vw,540)
└──────────┴───────────────────────────────────────────┴──────────────────────┘
```

CSS grid: `grid-template-columns: var(--rail-w) minmax(0,1fr) var(--cart-w); grid-template-areas: "rail top cart" "rail banner cart" "rail menu cart"; height: 100dvh; overflow: hidden`.

> **As built (owner request, 2026-12-22): the Kitchen site's sizes.** Rail **216px** (184px at 1100px and below; 104px at 900px and below, with the icon over its name) and cart **`clamp(280px, 22.5vw, 360px)`**, as in §5.4, so staff and customers see one layout. The rail is white with rounded 46px rows, 15px/500 names on one line and 22px icons (see "The rail" below). Cart lines are the Kitchen's: the name on its own line, then price, quantity and remove. Checkout covers the rail only at 1100px and below. This replaces the rail and cart sizes in the drawing above and in §3.4.

> **Nothing may shift (owner request, 2026-12-22).** On the till and the Kitchen and Store menus, switching division or category, searching, filling the cart and submitting move nothing around them. Only the list scrolls, under a fixed title or chip bar, and it keeps room for its scrollbar (`scrollbar-gutter: stable`). Scrollbars are **6px**, light (`--line`), rounded, without arrows (`tokens/pos.css`); do not set `scrollbar-width` on a till list, which brings the 10px system bar back. The search bar stays 48px with its clear button; a message about the order opens above the note, so the totals and Submit stay where they are.

> **Item cards and font (owner request, 2026-12-22): the Kitchen's.** The till's cards are the customer menu's (§5.4): a 1.03 lift on hover and focus with no outline, the round 34px red **+** beside the price, and two-line grocery names. The whole card is one button, so the + only shows it; there is no heart. The Kitchen / Store label stays on the photo in the All view. The till uses Figtree (`app/pos/layout.module.css`); Kitchen displays keep Inter.

> **The rail (owner request, 2026-12-22).** **All** and **five categories** at most (`topCategories`), in the order set in Admin. With both divisions showing they take turns (three Kitchen, two Store) under their headings; Kitchen or Store alone shows its own five. The other categories are found by typing their name in the search, which matches category names after item names. At the rail's foot, one **account card**: a 38px red avatar with the cashier's initials, their name, the till under it; it opens Lock register and Sign out. On the 104px rail it is the avatar alone. There is no Unpaid button: unpaid orders are the **Unpaid** tab of Orders.
>
> **The top of the till (owner requests, 2026-12-22, after the owner's OrderDesk app).** Two lines of 40px controls over the menu, in the order cashiers ask (`PosOrderDetails`): **Customer name · Phone**, equally wide, then **Pickup date · Pickup time · Walk-in / Phone** lined up under them. At the right: Orders, with Online / Offline under it. Placeholders, no labels. There is no separate top bar. The **search** is in the menu panel's head, beside the division switch, in place of the visible "All items" title.
> - *Customer:* typing a name or number lists saved customers; a whole number that belongs to one customer links them by itself (a green tick in the name field), under the name typed for this order. A name alone is enough for a walk-in and makes no customer record.
> - *Pickup:* Today · **Time** until one is chosen (ASAP is a choice in the window, not the button's text; an order with no choice still goes out as soon as possible); either field opens one compact window (`PosPickup`, 600px, one size for every month and day): the month between its arrows, bold two-letter weekdays (Su, Mo) over five weeks of 36px days with room between them (a sixth week, or the first, is left out when none of its days can be chosen), **Today** and **Tomorrow** under it, the day's times beside it in two columns (ASAP first, today only), then, under a hairline, **Cancel** and **Use time**. Nothing changes until Use time; another day clears the time. 14 days ahead. A walk-in sale of Store items alone says Today · Now.
> - *Keyboard:* Enter goes name → phone → search, and in the search it adds the first match and clears the box.
> - *Submit* (owner request, 2026-12-22, as in OrderDesk): there is no checkout step. A walk-in with groceries is the exception: the button reads **Checkout** and opens that side (ADR-096). The foot of the cart holds the order note (one 40px line) beside **Extras**, the totals, and one red **Submit · $total** that sends the order in one tap; an add-on says **Add to 1042**. *Extras* is a small window: promo code, points, and a new customer's email; its button is tinted while a code or points are in use and has a red dot when the customer has enough points. What stops an order is said above the note only once the cashier taps Submit, and the field is marked red. *Past the last-order time* the server gives no total, so the button reads **Manager approval**; after it, the total and Submit appear. Someone who may override is asked "Has the kitchen agreed?" instead. The cart does not change while an order is being sent. Clear, a sent order and "Stop adding" empty the row and the note. This replaces the checkout panel in §3.4.

### 3.4 Components (exact specifications)

| Component | Specification |
|---|---|
| **Rail** | bg `--rail`, 1px right `--line`, padding 16px 0 14px. **Logo lockup**: wordmark in Barlow Condensed 38px/700 `--brand-red`, letter-spacing .3px, with a small flame icon (22px, green ink, 35% green fill) top-right; sub-label 13px/700, 4px tracking, uppercase, green ink. **List**: a 1px top line; items min-height 52px, padding 0 16px, gap 12px, 14px/500, 20px muted icon (stroke 1.8), 1px bottom `--rail-line`, square corners. Hover `--rail-hover`. **Selected (`aria-pressed`) is a solid slate fill with white text and icon.** **Foot**: user card (min-height 56px, 1px `--btn-line`, r6, panel bg, btn-shadow) with a 40px slate avatar (initials, 14px/600), name 15px/600, role 13px muted and a chevron. It opens an upward menu (290px, r6, menu shadow, items 48px/15px/500). |
| **Top bar** | padding 14px 16px 6px 18px, gap 16px. **Search**: 48px, max 760px, field bg, 1px `--btn-line`, r6, 20px muted icon, 15px input, placeholder `--muted` (the reference's `--dim` fails 1.4.3, §7.1); focus as the landing page's search field; a 44px clear button. **Who/status**: "Cashier: **Name**" 14px muted with a bold name; hours status (8px dot plus 600 text, green/warn/bad); offline indicator. **Shortcuts**: 48px buttons, padding 0 14px, 1px `--btn-line`, r6, 13.5px/500, 18px slate icon, count badge (20px, r4, `--gray-1`). Active is a slate fill. |
| **Menu panel** | margin 6px 4px 14px 16px, padding 0 16px 16px, 1px `#dde1e5`, r10, white, own scroll. **Chip bar**: sticky top, padding 14px 16px 12px, 1px bottom `--line-soft`. **Chips**: 36px, padding 0 12px, 1px `--btn-line`, r6, 13.5px/500, btn-shadow, 16px icons; selected is slate. |
| **Product tile** | grid `repeat(auto-fill, minmax(170px,1fr))`, gap 14px. Tile: 1px `#e1e4e8`, r8, white, overflow hidden. Hover: slate border plus `0 2px 8px rgb(31 35 40/.08)`. Active: `scale(.98)`. **Photo** aspect 1 (or 4:3 option), bg `--photo-bg`, `object-fit: cover`. **No photo**: the category icon (30px, stroke 1.6, `--photo-icon`) in a white circle with 14px padding and a 1px `--photo-line` border. **Band**: padding 10px 12px 12px, 1px top `--photo-strip`; name 13.5px/500 with ellipsis; price 15px/700 tabular, with "from" in 12px muted and a struck regular price in 12px `#9aa2ab`. **Badges** (10.5px/600, .5px tracking, uppercase, r4, 3px 6px): "Popular" top-right in slate; "Sold out" top-left in white with a border. Disabled tiles: photo grayscale at 45% opacity, muted text. |
| **Cart panel** | margin 14px 14px 14px 4px, 1px `#dde1e5`, **r12**, white, shadow `0 1px 3px rgb(31 35 40/.06)`. **Head** min-height 60px: "Order Cart (n)" 17px/600, with a "Clear" button (36px, bordered; hover turns red). **Empty state**: 32px cart icon, "Tap a dish to start the order." **Line** grid `1fr auto auto auto`, gap 10px, padding 10px 10px 10px 16px, 1px bottom `--line-soft`, hover `--hover`: name 14px/600 (tap to edit, underline on hover), options 12.5px muted with ellipsis, note 12.5px italic in quotes, price 14px/600 tabular (with the struck original), **qty stepper** (28px tall, 1px border, r6, 28px buttons with an invisible 8px hit-area extension, centre count 13px/600), and a **trash** button (36px, dim; hover `--bad-hover` with bad colour). Unavailable lines are struck through with a reason. **Foot**: totals box (`--gray-2`, 1px `--line-soft`, r8, rows 34px 13.5px muted with values 600 text, savings in a green chip) and the **Checkout** button. |
| **Primary action** (`.pos-checkout`) | Full width, **min-height 62px**, r6, `--action` bg, white 17px/600, action-shadow. When the cart has items: "Submit" on the left and the total (28px/700 tabular) on the right. Hover `--action-hover`; active `scale(.99)`. Disabled `--off-bg`/`--off-text`. |
| **Buttons** | `.pos-btn`: 48px (sm 40px), padding 0 18px, 1px `--btn-line`, r6, white, 14px/500, btn-shadow, 18px slate icon; hover slate border. **Primary**: slate fill, white text; hover `#1f2328`. **Danger**: white with a red line and red text; hover red border on `--bad-hover`. **Icon buttons**: 40×40. Disabled: off colours, no shadow. |
| **Inputs** | `.pos-field` label 13px/500 `--ink-2`; required marker in red `<i>`, optional in `--dim` `<em>`. `.pos-input` 44px, padding 0 12px, 1px `--btn-line`, r6, 18px muted leading icon, 15px text; focus slate border plus ring; invalid border red with a 12.5px red message. Textarea min-height 64px, 14px. |
| **Segmented / pills** | `.pos-pills` buttons 40px, padding 0 14px, bordered r6, 13.5px/500, 16px icons. `aria-checked` gives a slate fill. |
| **Overlays** | Scrim `--scrim`; centred with 16px padding. **Modal**: `min(560px,100%)`, max-height `100dvh − 32px`, 1px line, r12, dialog shadow, padding 20px; h2 18px/600 with an optional warning icon; lead 14px/1.5 muted; actions right-aligned with gap 10px (secondary first, primary/danger last). **Confirmation copy pattern**: title asks a question ("Clear this order?"); the lead explains consequences; the safe action is auto-focused ("Keep Order"); the destructive action uses the danger style. |
| **Item options dialog** | `min(720px,100%)`, flex column. **Head**: 72px photo (r8), name 18px/600, description 13.5px muted clamped to 2 lines, 40px close button. **Groups**: h3 14px/600 with a status note right-aligned in 12px ("Required · Choose 1" red until satisfied, then green; "Optional · Up to 3"). **Option tiles**: grid `auto-fill minmax(200px,1fr)`, gap 8px; each 52px, padding 8px 12px, bordered r8; a 20px check box (round for radio) that fills slate with a white check when selected; selected tile uses a slate border, `--gray-1` bg and an inset 1px slate ring; price on the right ("+$1.50", "Included" muted, sizes show their full price). Locked required option: "Always included". **Notes**: "Special instructions *optional*", 240-char counter. **Foot**: Remove (danger, only when editing), a big qty stepper (52px tall, 48px buttons, 16px count), and the **Add to Order · $12.50** action (52px, action red, 16px/600). The action label changes to "Choose {group}" when required choices are missing, or "Sold out". |
| **Checkout panel** | *Removed 2026-12-22 for one-tap Submit (see "The top of the till"); kept here as the reference design.* Opens **beside** the cart, which stays visible and editable: absolute, top/bottom 14px, right = cart width + 22px, width `min(720px, …)`, r10, dialog shadow. **Head**: "Checkout" 20px/600, subline "Walk-in Order · 3 items", amount (Total 30px/700) and a close button. **Steps**, separated by 1px lines, each with a 15px/600 heading and an 18px muted icon: (1) **Customer** (collapsed by default, with a summary chip "Walk-in (No customer selected)"; expands to order type pills Walk-in/Phone, name, phone with **Find Customer**, match cards that use a 2px slate border when picked, and an "Add More Details" disclosure); (2) **Rewards & Discounts** (3 offer tiles, 64px, r8; unavailable ones at 55% opacity with "Future feature"; promo code input with Apply; an applied state on a green panel); (3) **Payment Method** (3 method tiles with a radio circle on the right; selected tile has a 2px slate border). **Foot**: "Hold order" (slate 1.5px outline) and **Place Order · $total** (action red, 56px). |
| **Order sent card** | Replaces the cart panel content. Close button top-right; 48px green check circle; "Order sent to kitchen" 18px/600; order number box (`--gray-2`, r8, label 11px/600 uppercase tracking .8px, code 28px/700 tabular); details list (Customer, Payment pill — green "Paid" or warn "Unpaid · Pay at Pickup" —, Order type, Estimated ready); total box (26px/700); two actions: **New Order** (action red) and View Order. |
| **Notices** | `.pos-notice` r6, 13.5px/500, 16px icon; bad = white with red line and red text; warn = warn-soft/line/text; good = good-soft/line/text. **Flash** (transient success): sticky bottom pill, `#1f2328` bg, white 14px, green check `#8fd3a8`. |
| **Status tags** | `.pos-chip-tag` 12px/500, r4, `--gray-1`; warn/good variants use soft fill plus an inset 1px line. Stage tags are tinted from the stage colour with `color-mix`: 12% fill, 78% text, 30% ring. |
| **Message screens** | Centred card, max 480px, padding 32px 26px, r12, with a 46px slate "M" mark, title 24px, muted body and actions (Reload / Sign out / Go to Admin). Used for no-access, misconfiguration and offline states. |
| **Sign-in card** | max 460px, padding 34px 32px 26px, r12. Brand row (52px mark plus wordmark 30px/700); h1 36px/700; lead 16px muted; inputs as above; submit 60px. Help footer has a 1px top line. |

### 3.5 Responsive behaviour (POS)

| Width | Changes |
|---|---|
| ≤1280px | Tiles min 150px. Shortcuts show their icon and count only; the till's place and name leave the top bar. |
| ≤1100px | `--rail-w: 184px`.  |
| ≤900px | `--rail-w: 104px`, rail items with the icon above the name (60px, 12px text, centred). The top bar wraps. |
| ≤640px (phones: usable, not a target) | Single column. The rail becomes a horizontal scroller at the top. The cart sits below the menu. Methods and offers are 1 column. Shortcuts collapse into one "Operations" menu. |

Restaurant-wide display options (Phase 6 settings): tiles per row (desktop 3–6, tablet 2–5, phone 1–3), photo shape square/landscape, spacing compact/standard/roomy (gap 8/14/20), category icons on/off, and light background choice. A custom light background must keep `#5d636c` and `#b30d12` text at ≥4.5:1 contrast.

> **Red instead of slate on the till (owner request, 2026-12-22; replaces "slate" for selection and primary buttons above, on `pos.` only).** `data-accent="red"` on the till's `<body>` points `--sel` at the action red; the KDS and the Kitchen site do not have it. Three strengths, so Submit stays the strongest thing on screen: **filled** for the one chosen value and its confirmation (pickup day, pickup time, Use time, Take payment); **tint** (`--sel-soft` with `--sel-ink`) for where you are (rail category, an open Orders or Unpaid button, Today / Tomorrow, Take payment beside New Order); **red text on white** for switches and the Popular badge. A hovered control gets a grey border, not a red one.
>
> **Switches (same request).** On the till every `SegmentedControl` has equal parts on a recessed 48px track with a hairline, and one raised white thumb that slides to the choice in 180ms; its label is red and bold, the others grey and regular. Every label keeps room for its bold form, so nothing moves. Bold on the till marks what is chosen (switch, rail category, pickup day and time), window titles and the confirming button; other choices stay regular, except All / Kitchen / Store, which are always bold. Reduced motion: no slide. Admin's switches are unchanged.

### 3.6 Interaction rules worth preserving
1. **Red is reserved** for the forward-moving primary action (Submit, Checkout, Place Order, Add to Order, New Order), and on the till for what is chosen (below). Selection on the KDS is slate. Destructive actions are a red outline, never a red fill.
2. Tapping a tile with no required options **adds immediately** and flashes confirmation. A tile with options opens the options dialog. An item sold by weight always opens it, with the focus in one 56px **Weight** box ("Weight · $8.99 / lb"); Enter adds it (ADR-088). In the cart its weight stands where the stepper goes ("1.35 lb"), and tapping it corrects it.
3. The cart stays visible while checking out, so the cashier can keep editing. A new order's first item shows "Working out the total…" until its own total arrives, never the last order's.
4. Every async action shows its own spinner state ("Sending…"). Retries reuse the idempotency key, and an unknown outcome locks the order until it is retried.
5. Price changes detected by the server show a "Prices changed" modal: "Tell the customer the new total before sending", with the action "Send at $X".
6. Offline: the banner reads "No connection. You can keep building the order; it can be sent when the connection is back." Sending is disabled.
7. Idle warning toast before lock (Phase 6 with PINs; v1 uses the idle re-auth from ADR-013).
8. All numbers use `font-variant-numeric: tabular-nums`.

> **Checkout (owner choice "D", 2026-12-23, ADR-096).** The till's second side, reached by the switch **Order | Checkout** (slate thumb; under the logo on the Order side, in the top bar here). One screen, nothing floats and nothing changes size.
> - *Top bar, 72px:* logo · switch · the scan box ("Scan or search an item", 48px, 2px dark border, always ready) · **Orders** with the unpaid count · cashier and Online.
> - *Left card, the sale:* tabs for up to six sales ("Sale 1 · 9 items", "Sale 2 · On hold") and **+**; Customer and Extras at the right. The last item touched is large on a grey band (84px photo, 22px name, big stepper); the others are 64px rows, newest first. Weighed lines show a weight box. Kitchen food says "Goes to the kitchen when paid". At the foot six quick items and **All**, which opens the menu in this card, as search results and Orders do.
> - *Right card, 440px (380px at ≤1240px):* subtotal, tax, a 44px total; the entry display; the keypad with **Exact** and the likely notes as its fourth column; one 56px line that is green for change and red for a problem; **Card** (white) and **Cash** (red). Cash with nothing typed means the exact amount. The keypad types cash unless a quantity or weight was tapped; then **Done** and **Cancel** replace the notes. After a change to the cart the old total is dimmed and nothing can be paid until the server gives the new one; the buttons keep their look, so they do not blink at every scan.
> - *After paying:* the left card turns green with the change as large as it fits; the right says what was sold and what the kitchen is making, with **Next customer** (red). Scanning the next item starts the next sale by itself.
> - *Sizes:* made for 1024 to 1920px wide. At ≤1240px Orders, Customer and Extras are icons (the count sits on the corner); below 700px tall the keys are shorter and quick items lose their photos; at ≤900px the two cards stack.
> - Tokens: `--slate`, `--slate-hover`, `--on-slate`, `--slate-ring` (`tokens/pos.css`).

### 3.7 New for the unified POS (not in the reference)
- **Division filter** at the top of the rail: segmented **All · Kitchen · Store**. It is selected by default to the cashier's only division if they have one. When it is "All", the rail groups categories under small division headings (12px/600 uppercase muted).
- **No division badge on the till's products (owner request, 2026-12-22):** the cart's groups and the All / Kitchen / Store switch are what name a division. This replaces the next line.
- ~~**Division badge on tiles and cart lines**~~: a 10.5px/600 uppercase tag, `Kitchen` or `Store`, using the same `.pos-tile-badge` styling at bottom-left of the photo. In cart lines it is a 12px `--gray-1` chip after the name. A product sold by both divisions appears as **two tiles** when the filter is "All", each with its own badge and price (ADR-023).
- **Cart grouping**: when the cart holds items from more than one division, lines are grouped under sticky subheads ("Kitchen · 3 items · Pickup", "Store · 2 items · Handed over") showing each group's fulfillment method. Totals stay combined.
- The sent card shows the display number (`1042`) and each fulfillment group's label (`1042-K`, `1042-S`). The full `order_ref` (`MK-261219-1042`) appears in small text for support.
- **Order history and detail** show each group's live status chip ("Kitchen · Preparing", "Store · Handed over") and print status (FR-P-12). The **Unpaid** list is a tab of Orders (FR-P-21). **Orders opens in the menu's place** (owner request, 2026-12-22), exactly its size: not a page of its own and nothing floating. The rail, the customer row and the cart stay and keep working. Its first row matches the menu's: search, then Mine / All / Unpaid (All for supervisors), then close. Below, the list and the open order; the newest order is open until another is chosen. **Orders** again, the X, or any category brings the menu back.

**As built (M2.7, ADR-058).** The rail is 128px (104px at ≤1280px, 88px at ≤900px) with the POS logo scaled to fit. It lists **All** and the categories; under All with two divisions, they sit under **Kitchen** and **Store** headings. The division filter (**All · Kitchen · Store**) is a segmented control in the menu's header row, not at the top of the rail, because the rail is too narrow for three segments. The top bar has the search, the account menu (cashier name, location and till; Lock register, Sign out), Online / Offline, and the **Orders** and **Unpaid** shortcuts (with the count; icons only at ≤1280px). Submit sends the order from the cart (since 2026-12-22); the sent card replaces the cart until the next item is added. The Orders panel covers the menu with the cart still visible. The lock and till screens are centred cards on the plain background. **Manager approval (M2.8, ADR-062):** a bordered block with a shield icon, "Manager approval", and Manager username / Manager password fields side by side. In the void dialog it sits under the reason and the danger button reads "Approve and void"; at checkout, past the last-order time, a "Manager approval" button beside the warning opens a small dialog with the same block; once approved, a green "Approved by <name>" line sits under the kitchen-confirmed switch. Refusals show in red under the block ("That username or password is not right.", "That person cannot approve this here.").

---

## 4. Back office (`admin.makolamarketplace.com`): Makola Admin (reference admin style, ADR-043)

**Owner decision (2026-12-19):** "I will also maintain this admin interface style", referring to the reference admin at `http://127.0.0.1:3310/admin`.

The back office reproduces the reference app's rendered admin style. Values were taken read-only from:
- `../makola/app/admin/admin.css`: section 13, "DoorDash components", lines 1406–1542, wins over earlier rules;
- `app/globals.css` (tokens, lines 33–179);
- `components/admin/*` and `lib/admin/navigation.ts`;
- the running login page.

The back office lives on the staff host (ADR-042): Kitchen management under `/kitchen`, the Store under `/store` (Phase 5), the platform console under `/platform`. The **POS keeps the Flat POS system** (§3). The **KDS keeps its own distance-reading design** (§4.5).

### 4.1 Tokens (`packages/ui/src/tokens/admin.css`, `.theme-admin`)

```css
/* Text */
--a-text: #191919;  --a-muted: #606060;  --a-faint: #8a8a8a;  /* faint: decoration and disabled only, never text (see §7) */
/* Surfaces */
--a-bg: #ffffff;  --a-subtle: #f7f7f7;  --a-chip: #f1f1f1;  --a-chip-hover: #e7e7e7;
--a-border: #e4e4e4;  --a-border-strong: #d6d6d6;
/* Brand: the storefront's red (§5.1) since 2026-12-21, when the owner asked the admin to match the storefront.
   Focus outlines are brand red too, as on the storefront. */
--a-primary: #b11111;  --a-primary-hover: #8e0e0e;
--a-primary-text: #a31010;  /* active nav, accent badges */
--a-primary-tint: #faeeee;
--a-shadow-card: 0 1px 2px rgb(25 25 25 / 5%);  /* resting white cards on the grey canvas */
/* Status (ink / tint) */
--a-positive: #00832d;  --a-positive-ink: #006b25;  --a-positive-tint: #e6f4ea;  /* ink on tints: #006b25 (fix) */
--a-warning: #b54708;   --a-warning-tint: #fdf2e1;
--a-danger: #b42318;    --a-danger-tint: #fdecec;  --a-danger-hover: #991e14;
--a-info: #1d4ed8;      --a-info-tint: #e8efff;
--a-overlay: rgb(25 25 25 / 55%);
/* Type: Figtree 400–800 via next/font, --font-sans: var(--font-figtree), -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif */
--a-type-section: 800 20px/24px;   /* page, section, dialog and drawer titles */
--a-type-card: 700 16px/22px;      /* panel and empty-state titles */
--a-type-label: 700 14px/20px;     /* buttons, labels, flash */
--a-type-body: 500 14px/20px;      /* body, nav, inputs, cells, menus */
--a-type-badge: 700 12px/18px;     /* badges, table headers */
/* stat value 800 24px/28px tabular; body letter-spacing -0.01px; h1–h3 line-height 1.25 */
/* Radii */
--a-r-sm: 8px;  --a-r-md: 12px;  --a-r-lg: 16px;  --a-r-search: 20px;  --a-r-pill: 9999px;
/* Shadows: panels none */
--a-shadow-pop: 0 4px 16px rgba(25,25,25,.16);   /* menus, dialogs, drawers, login card, mobile rail */
--a-shadow-seg: 0 1px 3px rgba(25,25,25,.15);    /* selected segment */
/* Focus everywhere: outline 2px solid #191919, offset 2px (inputs and search pill: offset 0) */
/* Sizes: controls 40px (small 32px); icons 24/20/16px (Lucide, stroke 2) */
/* z-index: sticky page header 20, top bar 30, menus 40, overlay 50, mobile rail 60 */
/* Motion: 0.15s chevrons and switches, 0.2s rail and drawer; none under prefers-reduced-motion */
/* Light theme only: color-scheme: light */
```

Spacing: 4, 8, 12, 16, 20, 24, 32px. Panels and grid items are 16px apart; dashboard rows are 32px apart.

### 4.2 Layout

| Element | Specification |
|---|---|
| Frame | A sticky **top bar** of 64px across the full width. Below it, a grid of `272px minmax(0,1fr)` (as built, ADR-050: wide enough for the group labels on one line) with a minimum height of `calc(100vh - 64px)` |
| Top bar | White, 1px `--a-border` bottom line, no shadow, padding 0 16px, gap 12px. Left to right: (1) **menu button**, a 40px round icon button shown only at ≤767px; (2) **brand**, 196px wide so the search lines up with the content column: a 32px square mark (r8, `--a-primary`, white "M" 20px/800), "Makola" 20px/22px/800, −0.4px, `--a-primary`, and a caps line 11px/14px/800, 1.2px tracking, `--a-text`, reading **KITCHEN ADMIN**, **STORE ADMIN** or **PLATFORM ADMIN** for the current division; (3) **search pill**: flexible width, 40px, no border, r20, fill `--a-subtle`, padding 0 14px 0 42px, 20px search icon at left 14px in `--a-muted`, placeholder "Search products…", shown only with `catalogue.view`; (4) **division pill**: a ghost pill (40px, padding 0 14px 0 8px, 14px/20px/700) with a 24px round mark and "Makola Kitchen". For a user with more than one division it opens a menu to switch (Kitchen · Store · Platform); otherwise it has no chevron; (5) **avatar**: a 40px `--a-chip` circle with an initial (14px/700; hover `--a-chip-hover`). It opens the **account menu** (260px, padding 8px, r12, pop shadow): a header with the staff name and role, then "Sign-in security", "View storefront", "Sign out" (40px items, 20px icons) |
| Rail | 272px as built (reference 220px), padding 12px, white, 1px right border, sticky at `top: 64px` with height `calc(100vh - 64px)`, scrolling on its own with a thin scrollbar |
| Nav items | Minimum height 40px, padding 0 10px, r8, gap 12px, 500 14px/20px `--a-text`, 2px apart. Icons 24px at the top level, 20px when nested. Hover `--a-subtle`. **Active** (`aria-current="page"`): `--a-primary-tint` background, `--a-primary-text` text and icon, weight 700 |
| Groups | Collapsible toggles that look like nav items: 24px group icon, label, 16px chevron in `--a-muted` that rotates −90° when closed (0.15s). The group holding the current page is bold and always open. Open groups are remembered per tab in `sessionStorage` (`mk-admin-open-groups`). Nested items are indented to 46px, with icons hidden on desktop. No uppercase section headings. A 1px divider with 8px margin sits above "Settings & Security" |
| Rail footer | Pinned to the bottom, 1px top border, 8px padding above: "View storefront" (opens `getAppUrl("kitchen")` in a new tab) and "Sign out", in `--a-muted` with 20px icons |
| "Soon" badge | 12px/18px/700, `--a-muted` on `--a-chip`, pill, padding 1px 8px |
| Content | Padding 20px 24px 40px (≤767px: 16px 16px 32px), white, **fluid, no max width** |
| Page header | A flex row (wrap, aligned to the bottom, space-between, gap 12×16px, margin-bottom 24px). **No back links** such as "← Products" anywhere in the project (owner request, 2026-12-21): the rail, Cancel and the return to the list after a save lead back. Title h1 800 20px/24px, −0.2px. Description 14px/20px/500 `--a-muted`, margin-top 4px. Actions on the right, gap 8px. No breadcrumbs. **Sticky variant** for long editors: sticky at `top: 64px`, z 20, white, margin −20px −24px 20px, padding 16px 24px 12px, so Save stays visible |
| Alert banner | Staff with `orders.view` see the live-order alert banner above page content (flash-error style, 16px bottom margin) when an order needs attention |

### 4.3 Navigation (Kitchen division)

> **As built (ADR-050, 2026-12-20).** Admin is one application for the whole business, so the top bar has no division pill: brand **MAKOLA ADMIN**, product search (with Kitchen access; **since 2026-12-21 on the Dashboard only**, owner request: working screens such as the Kitchen display and the order pages keep the bar quiet, and Products has its own search), then a compact **Switch app** icon button (LayoutGrid; only for staff with more than one application; current app ticked) and the avatar. The rail groups every management module in collapsible groups (the reference's look; the group holding the current page opens by itself; nested items indented to 44px). Order (**regrouped by job, ADR-059, owner request 2026-12-21**): **Dashboard** and **Orders** at the top level; **Catalogue** (BookOpen): Products, Categories, Modifiers; **Customers** (HeartHandshake; the CRM): Customers, Promotions, Rewards; **Inventory** (Boxes): Stock levels, Suppliers, Purchase orders, Receiving, Transfers, Adjustments, Stock counts; **Finance** (Landmark): Overview, Transactions, Refunds, Payouts, Reports; **Devices** (MonitorSmartphone): Kitchen displays, Printers and devices, POS terminals; **Location** (MapPin): Opening hours, Pickup settings; **Facilities** (Building2): Assets, Maintenance; **Administration** (Settings): Settings, Notifications, Staff, Roles and permissions, Approvals, Audit log. **No Kitchen / Store switch (ADR-093, 2026-12-23):** the sidebar is the same whichever side was used last. Lists of both have a filter All · Kitchen · Store; **Business, Ordering and Categories** have **Kitchen** and **Store** tabs under the title (`DivisionTabs`: a slim segmented control, `--a-chip` track, 3px padding, r10; items 32px, 14px/600, `--a-muted`; the current one white with the card shadow), only for staff who may open both, at the same place on both sides. Their sidebar link opens the side last used (a plain `mk-admin-division` preference cookie). A group with one module is a top-level link. Finance has no unlock screen or second sign-in. Working modules (except the Dashboard) appear only with their workspace; placeholders and modules not built yet carry the **Soon** badge, and the latter are greyed and not links (owner choice). **Navigation (ADR-071):** the top bar and the sidebar are drawn once for the whole console by `app/admin/(console)/layout.tsx` (`AdminFrame`), and the sidebar, brand, Kitchen and Store tabs, product names and order numbers are app links, so a click changes only the content: no page reload, and the sidebar keeps its open groups and scroll. The source of truth is `components/admin/admin-nav.ts`; the per-division table below is the earlier plan, kept for the module details.

The reference's groups and look, filled with this platform's modules. An item appears only if the user holds its permission (SECURITY §3). Items for later phases appear only once their milestone ships; they are never shown as dead links.

| # | Group (Lucide icon) | Items (icon) |
|---|---|---|
| 1 | *(top level)* | Dashboard (LayoutDashboard) |
| 2 | Menu Management (Store) | Products (Package) · Categories (Layers) · Options & Extras (ListChecks) |
| 3 | Order Management (ClipboardList) | Orders (ReceiptText) · Kitchen displays (MonitorPlay; screen setup only, ADR-059) · Hours (Clock) |
| 4 | Point of Sale (Tablet) | POS Terminals (MonitorSmartphone; if ADR-031) · POS Activity (History) |
| 5 | Marketing (HeartHandshake; renamed from Customers, owner request, 2026-12-22) | Customers (Users) · Promotions (BadgePercent; M3.5) · Rewards (Gift; M3.5) |
| 6 | Payments & Financials (Landmark) | Overview (LineChart) · Transactions (ArrowLeftRight) · Refunds (Undo2) · Reports (FileBarChart) |
| 7 | Location (MapPin; location managers) | Devices (MonitorSmartphone) · KDS Screens (MonitorPlay) · Printers (Printer; 3b) · Print Routes (Route; 3b) · Print Queue (ListOrdered; 3b) |
| — | *divider* | |
| 8 | Settings & Security (SlidersHorizontal) | Settings (Settings: ordering, fees, prep stations) · Notifications (Bell) · Staff (UserCog) · Roles & Permissions (KeyRound) · Sign-in security (ShieldCheck, always shown) |
| foot | | View storefront (ExternalLink) · Sign out (LogOut) |

> **As built (M5.1, ADR-083).** The Store has the Kitchen's pages under `/store/…`, with its own words (items and packs, not dishes and sizes). Options & extras is never listed for the Store (`kitchenOnly` in `admin-nav.ts`), and a Store manager has no Devices link (ADR-091); Rewards stays Soon there. Each page's body is written once in `app/admin/(console)/_division/`, with a thin route file per division.

The Store division adds Suppliers later. The platform console has Divisions, Locations, Tax, Roles and Audit.

> **As built (M3.7, ADR-080).** Inventory: **Stock levels** and **Stock history** (one page since ADR-092; it was Receiving, Adjustments and Stock counts) for the Kitchen (Suppliers, Purchase orders and Transfers stay Soon). Administration: **Audit log**, shown only with `admin.platform`. The sidebar marks only the most specific link under the current page, so Stock history does not also light up Stock levels.

### 4.4 Components (Makola Admin)

| Component | Specification |
|---|---|
| Buttons | 40px, padding 0 16px, **pill**, no border, gap 6px, 700 14px/20px. Default `--a-chip` / `--a-text`, hover `--a-chip-hover`. **Primary** `--a-primary` / white, hover `--a-primary-hover` (at most one per screen). **Ghost** transparent, hover `--a-chip`. **Danger** `--a-chip` / `--a-danger`, hover `--a-danger-tint`. **Danger solid** `--a-danger` / white, hover `--a-danger-hover`. **Small** 32px, padding 0 12px. **Icon** 40px circle (small 32px), transparent, hover `--a-chip`. Disabled or `aria-disabled`: opacity .5, `not-allowed`. Pending: the label changes ("Saving…", "Signing in…") and the button disables; no spinner |
| Fields | Field: column, gap 6px. Label 700 14px/20px; required mark " *" in red with "(required)" for screen readers. Input, select, textarea: 40px, white, **1px `--a-border-strong` outline**, r10 (owner request, 2026-12-22; the storefront theme has the same look at 46px), 500 14px/20px, padding 0 12px (textarea: padding 10px 12px, min-height 96px, vertical resize). Focus: 2px `--a-text` outline, offset 0. Disabled: `--a-chip` with `--a-muted` text. Invalid: `box-shadow: inset 0 0 0 2px var(--a-danger)`. Hint 500 12px/18px `--a-muted`. Error 12px/600 `--a-danger`, linked with `aria-describedby`. Money input: "$" prefix at left 12px, padding-left 24px. **Every field has a visible label** |
| Status select | 28px pill, 12px/18px/700, with an SVG chevron, coloured by status: active = positive tint with positive ink; sold out = danger tint with danger ink; inactive = `--a-chip` with `--a-muted` |
| Filter bar | Gap 8px, padding 12px 20px, bottom border. Selects look like chips: 40px pill, `--a-chip`, padding 0 14px, hover `--a-chip-hover` |
| Checkbox | Native, 16px (18px in tables), `accent-color: #191919` |
| Switch | `role="switch"` checkbox. Track 36×20px pill; off `--a-border-strong` **with a 1px inset `--a-faint` ring (fix: 3.45:1)**; on `--a-positive`. 16px white thumb with `0 1px 2px rgb(0 0 0/25%)`, moves 16px, 0.15s. Switch row: label (14px/600) and hint (12px `--a-muted`) on the left, switch on the right, padding 10px 0, 1px dividers |
| Panels | White, 1px `--a-border`, r12, no shadow, padding 20px; 16px between stacked panels. Panel head: h2 700 16px/22px, sub-line 500 14px/20px `--a-muted`, margin-bottom 14px. Flush variant (padding 0, overflow hidden) holds tables. Settings layout: a 240px description column beside the panel, gap 24px, top border between sections; one column at ≤1100px |
| Tables | Full width, collapsed borders, 500 14px/20px. `th`: transparent, `--a-muted`, 700 12px/18px, uppercase, .4px tracking, padding 10px 12px, bottom border, no wrap. `td`: padding 12px, bottom border (none on the last row), tabular figures. No zebra. Row hover `--a-subtle`; selected row `--a-primary-tint`. Checkbox column 40px. Thumbnail 40px circle. Cell title 14px/600 (hover `--a-primary-hover`, fix: 5.51:1 on the hover fill); cell sub-line 12px `--a-muted`, truncated at 320px. Actions column: a ghost icon button with MoreVertical 16px opening a menu. Bulk bar: tint background, padding 10px 16px, weight 600. Footer: padding 10px 16px, top border, 12px `--a-muted`. At ≤640px rows become labelled cards (`data-label`) |
| Stat tiles | Metric: flex row, gap 14px; a 42px tinted circle with a 20px icon (red: primary tint / primary; green: positive tint / positive ink; amber: warning tint / warning; blue: info tint / info, fixing the reference's stray violet); label 14px/500 `--a-muted`; value 800 24px/28px tabular; note 12px `--a-muted` |
| Dashboard rows | Section gap 12px, margin-bottom 32px; h2 800 20px/24px; optional "See all" ghost small button; ‹ › arrows as 32px `--a-chip` circles only when the row overflows; horizontal track of `minmax(200px,1fr)` columns, gap 16px, snap scrolling, no scrollbar; on phones cards take 72% width |
| Status pills | 20px pill, padding 0 8px, 700 12px/18px. Tones: **neutral** `--a-chip` / `--a-text` (cancelled invitation, pay in person, hidden, archived); **green** positive tint / `--a-positive-ink` (completed, paid, active, visible, online); **amber** warning tint / warning (awaiting payment, suspended, unsaved, upcoming); **blue** info tint / info (in progress, refunded, pending, today); **accent** primary tint / primary text (**new** order, required); **red** danger tint / danger (**cancelled**, failed, revoked, blocked). Fix: the reference rendered "new" and "cancelled" identically; here they differ |
| Tabs | Status filters: a row of chips with counts (row padding 12px 20px, gap 8px), each a 40px `--a-chip` pill at 500 14px/20px; selected `#191919` with white text, 700; count 700 12px/18px `--a-muted` (75% white when selected). Sub-page tabs and segmented controls: a `--a-chip` pill container with 4px padding; 32px segments at 700 14px/20px; selected white with the segment shadow. Chips: 32px pill, `--a-chip`, 500; selected `#191919` / white, 700 |
| Dialogs | Native `<dialog>` with `showModal()` (focus trap). Width `min(760px, 100vw - 32px)` (wide: 900px), max height `calc(100vh - 48px)`, no border, r16, pop shadow, backdrop `--a-overlay`. Head: padding 24px 24px 16px, bottom border, title 800 20px/24px, description 12px `--a-muted`, a 40px ghost close button with a 20px X. Body: padding 20px 24px 24px. Actions: sticky at the bottom, right-aligned, padding 16px 24px, top border; Cancel ghost, destructive confirm danger-solid. Edited forms ask "Discard unsaved changes?" before closing. Backdrop clicks close only when the press starts and ends on the backdrop. At ≤760px the dialog is full screen (100vw × 100dvh, r0) |
| Drawers | From the right, width `min(clamp(640px, 48vw, 780px), 100vw)`, height 100dvh, r16 on the left corners, pop shadow, enters by 24px with a 0.2s fade. Head padding 20px 24px 16px; body 20px 24px 24px; footer 16px 24px with a top border. At ≤760px full width, controls ≥ 44px, inputs at 16px |
| Side panel (Devices; owner request 2026-12-21, ADR-063) | Not a popup: the page splits into the list and a 440px panel on its right (white card, r12, card shadow, sticky 24px from the top, at most the viewport height less 112px), entering by 12px with a 0.2s fade. Behind it the whole screen darkens (`--a-overlay`, fading in over 0.2s) as behind a modal; a click on the dark area, Escape, × or Cancel closes it and focus returns to the opener. Head: the title (800 20/26), for a display a muted "Interactive · Online" line; the body scrolls; the footer holds Cancel and the primary action (Add display and get code, Save changes, Save settings) and stays fixed. Under 1100px the panel slides over the page from the right, full height, `min(440px, 100%)`. No explanation lines under fields or switches. **Add a display:** Display name (empty, "e.g. Grill station"), **What it can do** as a two-half toggle (Interactive · Display only), Screen orientation with the board pictures (three columns in `--a-info`, `--a-warning`, `--a-positive` on a dark frame: wide, tall or both for Auto), a folded **More options** (Layout, Start in full screen, Kiosk mode), then "You get a one-time code for <pair URL>." **Manage:** sections DISPLAY (name, what it can do, Serve orders from this screen when interactive) and SCREEN (layout, orientation, full screen, kiosk) with small uppercase muted names, a "Lock the tablet" link, Pairing, a folded Details, then Revoke access with a reason. **Kitchen settings:** Accepting orders, Ticket timers, On every screen (chime, show scheduled orders and, when on, how early, keep ready orders), Missed-order alert. |
| Devices page (ADR-091, 2026-12-22; replaces Kitchen displays and Printers and devices) | The Kitchen displays design (ADR-063) for every device: header "Devices" with **Kitchen settings** (secondary) and one red button: **Add device**, a menu of POS till, Kitchen display and "Printer (soon)"; a Kitchen manager has **Add display** instead. A white card whose first row holds the type filter (All, Tills, Kitchen displays, Printers with a "Soon" tag; only for those who manage every kind) and, at its right edge, "n of m online", so choosing a type moves nothing. Then one row per device (icon, the name as a button that opens Manage, "POS till" or "Kitchen display · Interactive · Board", a Kiosk on tag, the status badge and last seen, a ⋮ menu with Manage and, while unpaired, New code), and "Revoked devices (n)" as a link at the foot. **Add a POS till:** the name and the pairing address. **Manage a till:** the status row with Pair again, the name, Details, Revoke access. Bold only for titles and section names. |
| Pop-up confirmations (owner request 2026-12-21, ADR-063) | The Kitchen page's card, in Admin tokens (`useAdminFlash`): bottom centre, `min(380px, 100vw − 32px)`, white, r14, 1px border, pop shadow, a green check (red alert icon for a problem), the message 600 14px and a 28px × button; it rises 8px in over 0.22s, stays 3.2s and fades out; a new one replaces the old. Used for saves on Kitchen displays and Products; problems inside an open panel stay in the panel. |
| Admin account circle (owner request 2026-12-21) | Top bar, right: a 40px `--a-chip` circle with the initial (700). Its menu button is round and clear, so the shape never changes; hover and an open menu draw a 2px `--a-primary` ring around the circle; keyboard focus a dark ring. |
| Menus | White, no border, r12, pop shadow, padding 8px, min width 200px. Items 40px, padding 0 12px, gap 12px, 500 14px/20px, hover `--a-subtle`; destructive items `--a-danger`; `<hr>` dividers. Positioned `fixed` so tables never clip them; arrow keys, Esc and outside clicks work |
| Feedback | No toasts. Inline form message: 700 14px/20px, `--a-positive-ink` for success and `--a-danger` for errors, `aria-live`. Flash banners: padding 10px 14px, r12, margin 0 0 14px, 700 14px/20px, no border; success positive tint / positive ink, warn, error and info in their tints |
| Empty states | Centred, padding 44px 20px; a 46px `--a-chip` circle with a 20px `--a-text` icon; title h3 16px/700; text `--a-muted`, max width 440px. Empty chart: 210px tall with lines every 42px and a centred message |
| Products list (storefront style, owner request 2026-12-21) | **Both divisions since ADR-093** (`/products`): for staff with both, the All · Kitchen · Store filter opens the filter bar, a "Sold by" column follows Product (on a phone, a line under the name), the header counts both ("20 products on the Kitchen menu, 31 in the Store"), and **New product** opens a menu (Kitchen dish, Store product) unless the filter names one. Columns and selects have set widths, so no filter moves anything; from 768 to 1240px the selects take a second line. Narrower windows drop columns rather than squeeze the names: Prep time under 1366px (with both listed), Category under 1101px, and Sold by goes under the name under 1024px. `AdminShell canvas`: the content sits on the `--a-subtle` grey (padding-top 28px) like the storefront. Header line: "Products" 800 22px/28px with "{n} products on the Kitchen menu" (archived not counted) under it in `--a-muted`; at the right **New product** (primary) for staff with `catalogue.edit`, otherwise a grey "View only" tag with an eye icon. After a save the editor returns here (`?created=<id>` or `?saved=<id>`) and a green line names the product. Below, one white card (r12, 1px `--a-border`, `--a-shadow-card`), with the reference admin's slim sizes (owner request, 2026-12-21): header cells 12px/600 caps on `--a-subtle`, cells 14px/500 with 9px×12px padding, names 14px/600, sub-lines 12px. **Filter bar** (`role="search"`, padding 14px 16px): a wide white search (38px, r10, 1px `--a-border-strong`, brand red on hover and focus), an "All categories" select, an "All statuses (n)" select (Active, Hidden, Drafts, Archived with counts; "All" leaves archived out) and a grey **Clear** (disabled until something is filtered); the selects have no red hover or focus (owner request 2026-12-21: keyboard focus is a dark neutral ring). **Bulk bar** (light grey, over the filter bar, when rows are ticked): "n selected" and Clear selection at the left; Activate, Hide, Move to drafts, Mark sold out and Archive (red text, last, with `catalogue.archive`) at the right. Ticked rows are a neutral `--a-chip` grey (owner request 2026-12-21, no pink); the boxes are 18px in brand red (`accent-color`); the header row is white, as in the reference. **Columns** in the reference admin's order: select box (select-all in the header, indeterminate when some), **Image** (40px circle), **Product** (name 14/600, brand red on row hover; under it only what changes how it sells: sizes, "Not online" / "Not on POS"; no description, owner request 2026-12-21), **Category**, **Price**, **Status** (a regular inline select, owner request 2026-12-21: 32px, min 112px, white, 1px `--a-border-strong`, r8, 13px/500 text, grey 14px chevron; no tinted background and no red hover; archived and read-only rows show a badge; "Sold out" badge beside), **Featured** (a 36×20 switch, green when on; off is a plain `--a-switch-off` grey track with no outline, as are all Admin switches; no hover ring), **Prep time** ("12 min" or "—"; no Display order column: owner request, 2026-12-21), **Actions** (the ⋮ menu: Edit, status, sold out, Archive; Edit is not a separate button). A footer: "Showing x of y products" and "Changes appear on the storefront immediately." Phones: the selects share a line under the search, and only Image, Product, Price and ⋮ remain | **Selection bar** (owner request, 2026-12-21): picking rows never moves the table. The selection bar lies over the filter bar in the same slot (same height, light grey `--a-subtle`; picked rows `--a-chip`, no pink): "n selected", Clear selection, then the actions on the right; it fades in and settles 4px over 180 ms while the filters fade out and become inert (no motion with reduced motion). **Order and row changes** (owner request, 2026-12-21): rows are sorted by product name and never move when something changes (they were sorted by last change, so a toggled row jumped to the top and the next click hit another product). Status and Featured change on the click and save in the background; only that row waits, and a failed save puts the old value back with the error above the table.
| Options & extras (ADR-067) | The products list's frame: title "Options & extras", "n groups · choices customers make on a dish", **New group** (primary). Table: Group (600), Options (muted, "Shito +$1.50, Green pepper"; "(off)" for switched-off ones), Rule ("Pick 1", "Pick 1 (optional)", "Up to 3", "Pick 2 to 3"), Used on ("3 dishes"), ⋮ Edit / Archive… (red, confirmed). The group opens in the **Admin side panel** (`components/admin/SidePanel.tsx`, as on Kitchen displays, owner request 2026-12-21): a 460px white card on the right, 24px below the top bar and from the edges, over a dark backdrop that covers the page's content only (below the 64px top bar, right of the sidebar), so the top bar and the sidebar stay bright and usable (owner request 2026-12-21; Kitchen displays' backdrop follows the same rule); title and a muted line ("Pick 1 · used on 3 dishes"); sections with small uppercase names: **Group** (Name), **Customers pick** (One / Several with "Up to n", then a Required switch with one line on what it means), **Options** (column labels, rows of name, $ extra price with "Included" as placeholder, On switch and ×, then **Add option**); Cancel and Save group / Create group in the fixed footer; white fields, neutral focus. The product editor's **Options & extras** card lists every group as a tickable row (name 500, rule and options muted under it; a ticked row has a dark border) with "Manage groups" in the card head. |
| Categories (ADR-068) | The products list's frame: title "Categories", "n categories on the Kitchen menu", **New category** (primary). Rows in menu order: up and down arrow buttons (30px, muted; disabled at the ends), a 36px `--a-chip` icon tile and the name (600), the product count (muted), an **On the menu** switch that saves at once, ⋮ Edit / Archive… (red, confirmed). A category opens in the **Admin side panel**, like Options & extras (owner request 2026-12-21): title and "2 products · on the menu"; **Category** (Name, placeholder "e.g. Small chops", and under it the icon and name as the menu will show them), **Icon** (a grid of 44px tiles, the chosen one outlined in near-black), **Menu** (Show on the menu, with one line on what it means); Cancel and Save category / Create category in the fixed footer. The panel focuses its first field when it opens. |
| Product editor (owner request 2026-12-21) | One page for both divisions (`/products/<id>`, ADR-093): for staff with both, "Kitchen dish" or "Store product" in `--a-muted` under the title. Matches the products list: `AdminShell canvas`, the sticky header on the grey (title 800 22px/28px, Cancel and Save / Create product), white r12 cards with `--a-shadow-card` (titles 15/700), and white outlined fields (38px, r10, 1px `--a-border-strong`, labels 600, brand-red border on hover and focus) instead of the grey fills. The **photo** is a square tile at the top of the side column (owner request 2026-12-21), like the product's card on the menu: empty, a dashed border with a round icon, "Add a photo" and "Drop it here or click · JPG, PNG, WebP · 4 MB"; with a photo, the image fills it and "Replace photo" rises in on hover (always shown on touch screens); the hover border is grey, never red. **Layout** (owner request 2026-12-21): main column Details, Price, Organize (Category, Prep time (min), Tax side by side; stacked under 720px); side column Photo, Status, Sold on. Only card titles and the page title are bold: labels 500, switch text 400. With two or more sizes, each size row starts with a 38px photo square for that size (ADR-065): dashed with an image icon when empty, the photo when set; the Kitchen dish dialog shows the chosen size's photo. With one size, the Price card shows only the field (the card title says Price); with several, Size and Price label their columns. **Status** is a regular dropdown (Active, Draft, Hidden), not segments, and it and the **Featured** switch have no red on hover or focus; keyboard focus is a dark neutral ring, as in the table (owner request 2026-12-21). The "Popular" switch is labelled **Featured**, as the table's column |
| Orders list (owner request 2026-12-21) | The products list's frame: grey canvas, 1280px max width, "Orders" 800 22/28 with the Live indicator on the right, one white card, as little text as possible. Filter bar: a wide search ("Search number or name…"), a **Status** select with counts (New, In progress, Ready, Scheduled, Picked up, Cancelled, All statuses), the **date** (a 38px box with a calendar icon showing "Today" or "Mon, Dec 21"; it opens a 284px month calendar under it: month name with previous/next, S–S weekdays, 36px days, today outlined, the chosen day dark, future days greyed, a Today button at the bottom; Escape or a click away closes it; the calendar hangs over the card's edge rather than being cut off; when another day is chosen an × in the box goes back to Today), "All channels", a grey **Clear** (every status, every channel, no search, today; disabled when nothing is filtered) and an icon-only sound button. Clear has no red hover here or on Products. Table, one fact per column, every row 52px: **Order** (number in bold, a small blue "Mixed" tag when other divisions share the order), **Customer** (name or Walk-in; a small note icon when the customer left a note, the note on hover), **Items** (one line, cut with an ellipsis, full list on hover), **Pickup** (ASAP or day and time), **Channel**, **Total** (right), **Payment** (Paid / Unpaid badge; a dash when cancelled), **Status** (badge), then **Actions**: a ⋮ menu as on the products table, with the next step (Accept, Start preparing, Mark ready, Picked up…) and Open order. The whole row opens the order. New orders since the page opened are tinted `--a-info-tint`. 50 rows at first, then "Show more". |
| Order page (owner request 2026-12-21) | The product editor's frame: grey canvas, 1280px max width, the sticky header ("Order 1189-K", 800 22/28) with Live and an "All orders" text link on the right, then the main column (Items, History) and a 320px side column (status and actions, Customer, Pickup, Payment), all white r12 cards with the card shadow, 16px apart. | **Refined (owner request, 2026-12-21):** only the page title and card titles are bold (item names, quantities, facts and history lines are regular or medium; the total 600). **Change** on Pickup drops a small landscape calendar (the Orders date filter's look; the month on the left, the chosen day's times on the right in two columns) placed under the button where it fits, else moved up to stay whole below the top bar: only days with pickup times (opening hours, 14 days ahead) are active; the chosen time is dark; Cancel and Set pickup (red). The **phone** is edited in place: the phone icon opens a field with ✓ (Enter) and × (Escape); without a phone it reads "No phone number" and the icon adds one.
| Loading | Pages use `loading.tsx` with grey `--a-subtle` blocks shaped like the page header, filters and first rows, so navigation never shows a blank screen (the reference had none) |

### 4.5 Sign-in and message screens
- **One card for every staff sign-in screen** (`StaffCard`; owner request, 2026-12-22: as few words as possible). A grey page with one centred white card, 400px, r16, 1px border, pop shadow, 36px/32px padding, 24px between parts. In order: the red 36px "M" mark with "Makola" and the app's name in small caps (ADMIN or POS); one centred title (800 22/28); at most one short muted line; the form; one quiet way out at the foot (13px). White 46px fields, one red button. Only the title and the mark are bold; labels, buttons and links are 500.
  - *Errors* are one red line under their field. They take no room, so the card never grows. A wrong password keeps the username.
  - *Staff sign-in* (`/sign-in` on `admin.` and `pos.`): Username, Password, **Sign in**, "Forgot password? Ask a manager." (no email recovery, ADR-040; no sign-up). "Your session has ended." shows under the title only when it has. Already signed in: the name and **Continue**.
  - *Two-step sign-in* (`/mfa`): "Two-step sign-in", "Use an authenticator app on your phone." and one button; then the QR code and the code. "Cannot scan?" puts the key in the QR code's place, in the same box, so the card never changes size. On this screen the code and **Verify** share one row from 640px; on a phone, and at later sign-ins, the button is under the code. Later sign-ins show only "Enter your code". Codes are typed in one large centred field (its label is for screen readers); the hint is small words such as "6-digit code", never sample digits that look like a filled-in code.
  - *Choose your password* (`/change-password`): New password ("At least 10 characters") and New password again.
  - *Choose an app* (`/workspaces`): the apps as rows with an arrow. *No access* (403) and *no app assigned* use the same card. *No access* names who is signed in on that site (name and username), with **Sign in as someone else** and **Choose an app** (ADR-087).
  - *Till:* "This device is not a till" and "Pair this till" (one large code field). *Register locked:* the cashier's name, "Register locked", Password and **Unlock**.
- *Kitchen screen* (`/kds`, `/kds/pair`): the same few words on the larger POS card: "Pair this screen", "Ask a manager for a display code."; then only the screen's name and **Tap to start** (a display-only screen adds "Display only"). The button waits until the page's scripts are ready, so an early tap is never lost.

### 4.6 Responsive behaviour

| Max width | Change |
|---|---|
| 1240px | Dashboard grids 2 columns |
| 1100px | Metrics 2 columns; editor side column 280px; settings sections one column |
| **1023px** | **Rail becomes a 72px icon rail.** Labels and badges are visually hidden (kept for screen readers, with `title` tooltips), chevrons hidden, links centred; nested items show 20px icons; an open group's items sit in a `--a-subtle` block (r8). Brand width auto. Editors and dashboard one column |
| **767px** | **Rail becomes a slide-in drawer**: fixed, z 60, `min(280px, 84vw)`, from `translateX(-100%)` over 0.2s, r16 on the right corners, pop shadow, overlay `--a-overlay` at z 50. The menu button appears; full labels return; the caps line and division pill hide; content padding 16px. Closes on Esc (focus returns to the menu button), on navigation and on an overlay click |
| 760px | Dialogs full screen; drawers full width |
| 640px | Metrics and 2- or 3-column grids become one column; tables become cards; filter selects wrap |
| 400px | Top bar gap 8px, padding 0 12px; the "Makola" word hides, leaving the mark |

### 4.6a Orders (M2.5; one list since ADR-093)

- **List** (`/orders`, both divisions since ADR-093): for staff with both, a segmented filter All · Kitchen · Store first in the bar and a "Sold by" column, and no switch in the top bar; day picker, status tabs (Scheduled, New, Preparing, Ready, Done, Cancelled), a live dot and a chime toggle. Each row shows the number, customer, an item summary ("2× Chilled Sobolo"; a "Mixed" note when another division shares the order), the pickup time, a status badge, the total with a **Paid** (good) or **Unpaid** (warn) badge, and one quick action.
- **Detail** (`/orders/<group>`; the division's name under the order number): a main column (Items with options, notes and totals; "Also in this order: N item(s) from another division, picked up separately."; History) and a side column (status with the next actions; Customer with a phone link; Pickup with Change; Payment with Take payment: cash with the amount received and the change, or card). Ready pickup orders show "Collect by {time}. After that it is cancelled as not collected." (ADR-052). A stale action shows "Already updated".
- Payment and order status are separate: the payment line reads Paid, Nothing to pay, "Unpaid · $X due at pickup", or, on a mixed order, that the POS takes the payment.

**Staff (ADR-073, M3.3).** Admin → Administration → Staff, at `/staff`: one page for the location, shown under both the Kitchen and the Store (2026-12-22). *List:* the customers table's card: for staff who see both divisions' people, All · Kitchen · Store first (ADR-093; `?show=`), then search (name or username), a role select, a status select and Clear; set column widths, so a filter moves nothing; columns Name ("(you)" on your own row), Username, Roles, Status badge (Invited info, Active good, Suspended warn, Deactivated neutral), Last sign-in. The red **Invite staff** button opens a dialog with two fields a row (First name, Last name, Email and Phone (optional), Username, Role, Division and Location as the role's scope allows; a role that needs a division starts at "Choose a division" and offers **Both divisions**, which gives the role once in each; no descriptions, and the window keeps its size: the Division box is greyed out rather than removed, and errors are one red line under the field). *Temporary password:* a dialog that cannot be dismissed by the backdrop, with the username, the password in large tabular figures and Copy; Done forgets it. *Employee page:* the customer page's two columns: Roles (list with a remove icon, then Role / Division / Location and Add role) and Extra permissions (Add permission dialog: permission, division, location, reason with a 300 counter, optional end date) on the left; Details (email, phone, job title, employment, start date, staff number; only what is filled in) with **Edit details** for the admin, Personal (admin only: emergency contact, date of birth, home address, private notes; ADR-086), Account (username, last sign-in, two-step state), Opens after sign-in, and Access (status sentence, Reset password, Suspend or Reactivate, Deactivate in danger tone, each confirmed) on the right. *Edit details:* the Admin side panel: name and contact, Work, Emergency contact (admin only), Personal (admin only). Kitchen managers see the same without controls or personal details, and a "View only" marker. *Choose your password:* the staff sign-in card with New password, New password again and Save password.

**Access and roles (ADR-082, 2026-12-22).** *Employee page:* under Extra permissions, a **What they can do** card: areas in two columns (area name, "3 of 5"), each permission with a green tick and, in grey under it, the role or "Extra permission" it comes from (with the division only when the employee's access differs by place); an amber triangle and "Cannot use it yet: needs …" when its screen is missing. **Show all** adds the others in grey with a dash. The Add a permission dialog lists permissions by area in plain words, starts at the employee's own division and shows "Also gives: Open Admin, See stock" under the choice; the saved entry says "With Open Admin, See stock". *Roles and permissions* (`/roles`): the staff table's card with Role (and "Ready-made"), Description, Permissions ("7 of 38") and People; the red **New role**. *A role:* two columns of area cards with checkboxes, and a side column that stays in view: Role (Name, Description, the red Save or Create role, Delete) and People. Ready-made roles show ticks and dashes instead of checkboxes, and **Copy role**. *Sidebar:* only the modules the person may use; "Soon" modules only for those who see the settings.

**Customers (ADR-072, M3.2).** Admin → Marketing → Customers, at `/customers`: one list for the business, shown under both the Kitchen and the Store (2026-12-22). *List:* the products table's card: a search box (name, email or phone; searched on the server after a pause in typing), an All / Blocked select and Clear; one fact per column (Customer, Email, Phone, Type: Account, Guest or Till, Orders, Last order, Status with a red Blocked badge); long names and emails are cut with an ellipsis; Previous / Next under the table, 50 a page; staff without `customers.manage` see the View only marker. *Customer page:* the order page's frame (sticky header with the name, a Blocked online badge and All customers), a main column with **Kitchen orders** (number linking to the order, placed, channel, status badge or Not collected, total) and **Staff notes** (author and time under each note, a bin button, Add a note), and a 320px side column with **Contact**, **Summary** (Orders, Spent, Not collected in red when above 0) and **Online ordering** (Allowed, or the reason with who blocked and when; **Block online orders** opens a dialog that needs a reason; **Unblock** asks first). No red forward action on the page: blocking is not a step forward.

**Customers Type filter (owner request, 2026-12-21).** Beside the search, before the Blocked filter: a **Type** select (All types, Account, Guest, Till, Partner) using the same labels as the Type column. It runs on the server (`api.staff_customers(p_kind)`, migration 0047), keeps the search and paging, and lives in the URL as `?type=`.

**Opening hours and Ordering (ADR-066, M3.1).** Admin → Location, one column of cards (max 880px) and one red action in the header (**Save hours**, **Save changes**), enabled only when something changed and is valid. *Opening hours:* a status line under the title (dot, "Open now · Today 9:00 AM – 9:00 PM"); **Every week**, Monday first: day name, an Open switch, the times as two time fields with "to", × to remove a second or third time, **Add hours**, and a ⋮ menu (Copy to every day, Copy to Monday to Friday); a problem shows in red under the day. **Special days:** a list (date, Closed or the times, the note) with a ⋮ menu (Edit, Remove) and **Add a special day**, a dialog with Date, a Closed / Different hours segmented control, the times and an optional note. *Ordering:* a first card with the state ("Taking online orders", "Paused until 4:52 PM", "Paused until you reopen", "Online ordering is off") and **Pause online orders** (a menu: 15 minutes, 30 minutes, 1 hour, 2 hours, Until I reopen) or **Reopen now**, which act at once; then **Where the Kitchen sells** (switches), **Timing** (number fields; "Customers see 15–30 min."), **Payment and handover** (a switch and the till's methods as option tiles), a **Delivery** card (ADR-070: a badge "Off until online payment"; "Deliveries start from" as latitude, longitude; rows "Up to [3] miles costs $[2.99]" with × and **Add a distance**, then "Beyond the longest distance, there is no delivery."; Minimum order and Free delivery from), and two quiet lines pointing to Kitchen settings and Opening hours. Without `settings.edit`: an info notice "View only…" and no actions. **Ordering layout (owner request, 2026-12-21):** the online-orders status spans the top; below it, Where the Kitchen sells, Timing and **Delivery** on the left, and **Payment and handover** (with card payment) in a 360px aside on the right (stacked under 1100px). Same frame as Orders: the grey canvas, the compact title row (1280px). Text kept to a minimum: labels only, no descriptions or cross-links; only headings are bold (labels medium); till options Pickup and Counter on one row. **Business details (owner request, 2026-12-21; ADR-075):** the Opening hours page became **Business details** (Admin → Location): Opening hours, Special days, and Time zone and currency (the two side by side on one row) on the left (one compact row per day: name, switch, times, **+**; no "Open" label or descriptions), and Contact and Address in a 360px aside, one **Save changes**, the Orders frame (grey canvas, compact title with "Open now · Today …" under it).

**Launch readiness additions (M3.8, ADR-077).**
- *Ordering:* an **Accepting orders** card after Where the Kitchen sells: two switches, "Accept online orders automatically" and "Accept POS orders automatically", and one hint, "Otherwise new orders wait in Pending until the Kitchen accepts them." (moved here from Kitchen settings, which no longer has them). In **Payment and handover**, under the till's methods, the switch **Registered tills only** with a hint that follows it ("Only tills paired in Admin → Devices can take orders." / "Any signed-in cashier's device can take orders.") and "Shared with the Store."; it is disabled for anyone who cannot edit every outlet at the location. Both save with the page's one **Save changes**.
- *Customer detail:* **Edit contact** (a small default button at the foot of the Contact card, for `customers.manage`) opens a small dialog: Name (required), Phone, Email, and **Save**. For an account the email field is disabled with the hint "Their sign-in address. Only they can change it, in their account." An error shows inside the dialog as a red notice above the fields, not behind it.
- *Legal pages* (`/privacy`, `/terms` on the main site): the account pages' white bar (brand, "Back to the market"), then one article (max 720px, 16px body, H1 clamp 28–36px, H2 20px) on the subtle grey canvas, "Last updated …" under the title, and a link to the other page at the foot. While the text is a placeholder: an info notice "This page is being written. The final text will appear here before launch." The main site's footer copyright row gains **Privacy notice** and **Terms of service** links.
- *Agree lines:* one centred 12px muted line with underlined links, under **Place order** at checkout and under the sign-up form: "By placing your order you agree to our terms and privacy notice." / "By creating an account you agree to our terms and privacy notice."
- *Accessibility fixes from the axe audit:* the landing account button's name starts with its visible words ("Sign in, Account" / "Hi, Ama, Account"); the Kitchen logo's name matches "Makola Deli"; the dish heart is a 24px button around its 20px circle (44px tap area unchanged). A failed customer sign-in keeps the email in its field.

**Reports (M3.4, ADR-078).** Admin → Finance → Reports, in the Orders frame (1280px, grey canvas, white cards).
- *Header:* the title, with "Kitchen and Store sales, counted when an order is handed over" under it (only the person's own division when they have one).
- *Range row:* one row that scopes everything below it. First **All, Kitchen, Store** for someone with both (ADR-093), then the **Range** select (Today, Yesterday, Last 7 days, Last 30 days, This month, Last month, Custom; Custom adds From and To date fields and **Show**), then the range in words with the location.
- *Key figures:* four tiles: Net sales, Orders, Average order, Average prep. Values are 26px and bold, with proportional figures.
- *Net sales by day:* columns at most 24px wide with a 4px rounded top, a hairline grid, rounded axis values and one label on the best day. Hover or the arrow keys show a day's net sales, date and orders in a small card. The series colour is `--a-series-1` blue, checked with the data-viz palette validator, so brand red stays for actions.
- *Money card* (320px, beside the chart): Gross sales, Discounts, **Net sales**, Tax, Fees, Tips, **Total taken**, Refunds, **After refunds**. A muted line under it gives refunds on cancelled orders and the cancelled count; with both divisions, two lines are kept free for it, so a note only one side has moves nothing.
- *Tables:* one card of tabs: By day, By item, By channel, Payments, Refunds, Cashiers, Prep time, Cancellations. The selected tab has a dark 2px underline, and the arrow keys move between tabs. **Export CSV** sits at the right. A muted note line explains a table where needed. Tables use the products table's header style, with numbers right-aligned and tabular. Columns have set widths, so another range or division moves nothing; long names wrap. By item, Refunds and Cancellations say who **Sold by** when both divisions are open to the person.
- *Loading:* while a new range loads, the old figures stay in place, dimmed.
- *At 390px:* the tiles sit in two columns, the chart and Money stack, and the tabs and tables scroll sideways.

**Promotions and rewards (M3.5, ADR-079).** Few settings, one red action per screen.
- *Admin → Marketing → Promotions* (Orders frame): the title and **New offer / New code / New banner** (red, one width) for the open tab, or "View only". No explanatory line (owner request, 2026-12-22: less text, nothing moving).
  - One card of tabs with counts: **Offers**, **Promo codes**, **Banners** ("n/3"; with both divisions, just the count). The Kitchen's and the Store's are one list without a filter (`/promotions`, ADR-093), the Kitchen's first, with a **Where** column (96px; on phones "Kitchen · 20% off" under the name). The arrow keys move between tabs, and the tab is kept in the URL (`?tab=`). Phones hide the counts so the three tabs fit.
  - *Nothing moves between tabs:* all three share one fixed set of columns (name 36%, detail, When 160px, Status 168px, menu), the card is at least 260px tall under its tabs, the selected tab keeps its weight, and the page keeps room for its scrollbar.
  - Each row: the name with the saving under it in muted text, what it is for or its limits, when, an on/off switch with a state badge beside it (Live green, Scheduled, Ended, Off, Used up), and a row menu (Edit, Archive with a confirm; banners add Move up and Move down). The detail column hides when the card is under 740px, and at ≤760px only the name, status and menu show.
  - Empty states say in one short line what the thing does.
- *Side panels* (create and edit): the title only, then sections; the first has no visible name. A new one starts with **Kitchen** or **Store** for someone who manages both; an existing one says whose it is under its title and keeps it. **Schedule** has Starts and Ends (optional) side by side, with the **On** switch beside its name. The section that grows comes last. **Offer**: Name, the amount with % off or $ off beside it, Schedule, Applies to (All dishes, Categories, Dishes, with a searchable check list of one height). **Promo code**: Code (upper case, monospace), the amount, Limits in one row (Minimum order, Total uses, Per customer), Schedule. A used code shows a lock notice and keeps its code and saving. **Banner**: a live preview at the menu's shape (16:5) with Add a photo under it (at least 800 × 250), Headline, Text, Schedule, Button (No button, A dish, A category; then the choice and its label side by side).
  - *Problems* show in red under their own field after a try to save, and leave when fixed; a refusal from the server shows beside the buttons. Neither makes the panel grow.
- *Admin → Marketing → Rewards:* one card: **Rewards on**, then Points per $1, Points for a reward and Reward ($) in a row, one line that says what they give ("Spend $100.00, get $5.00 off", "5.0% back"), and a foot with Members, Points held and **Save**. A number out of range says so under its field.
- *All Admin side panels:* a segmented choice is as wide as its buttons and in regular text; the body keeps room for a thin scrollbar; the page behind does not shift when a panel opens.
- *Customer page:* a **Points** card under the summary: the balance, when it resets, the latest activity, and **Adjust points** (a dialog: add or take away, points, reason) for managers.
- *Menu:* on All items with no search, up to three banners above the dishes. Each is full width and at least 168px tall (150px on phones), with the photo (cropped to 16:5) under a left-to-right shade, a white headline and line, and a white pill button. They turn every 7 seconds and pause on hover, on focus and with the pause button; with reduced motion they do not turn. Dots choose a slide. Hidden slides are inert.
- *Offer prices:* tiles and the cart show the price after the offer with the regular price struck through, and a small green badge with the offer's name on the photo (POPULAR stays top right). The dish sheet adds a green chip "Lunch deal · $3.40 off".
- *Checkout:* above the totals, a quiet **Add a promo code** link that opens a field with **Apply**; once applied, a green row "WELCOME5 applied" with **Remove**. For a signed-in customer with enough points, a check box "Use 100 points for $5.00 off"; otherwise a hint with the balance. The totals show Subtotal (after offers), then "Code WELCOME5" or "100 points" as a green minus line. When the offers save more, an info line says so and the code is not kept.
- *Till checkout:* a **Savings** step between Fulfillment and Payment: Promo code with **Apply** (or the applied code and **Remove**), and, for a found customer with an account, the switch "Use 100 points for $5.00 off" with their balance. The cart's totals show the code or points as their own line.
- *Account:* **Your points**: the balance, what a reward is worth, and the date the points reset unless the customer orders again.

**Stock, add-ons and the audit log (M3.7, ADR-080).** Same frame as Orders; one red action per panel.
- *Store product editor (M5.1):* **Packs** in place of sizes, one row each: photo, pack, price, barcode, SKU, remove (stacked on a phone). No prep time and no options. Stock starts as Track · sold out at zero. A scanner's Enter moves on instead of saving, and a refused barcode or SKU shows under the packs with everything typed kept.
- *Product editor:* a **Stock** card before "Sold on" with one select: Don't track stock, Track · sold out at zero, Track · keep selling at zero, and one line saying what it does.
- *Inventory → Stock levels* (`/stock`, both divisions since ADR-093: the All · Kitchen · Store filter at the right of the tabs and a "Sold by" column, for staff with both; the panel then says "on hand in the Store"): the title, one line, and **Stock history** (secondary) on the right. One card: tabs All, Low, None left with counts (arrow keys), then a table: Item (a button), On hand (18px, tabular), Status badge (In stock green, Low amber, None left amber, Sold out red, Below zero red), Low at, At zero (Sold out / Keeps selling). Empty: "No items track stock yet" and how to turn it on.
  - *Item panel:* the on-hand figure and badge; **Change stock** with a segmented Receive · Adjust · Count (by permission). Receive: Quantity received, Cost of one (optional, "customers never see it"), Note. Adjust: Waste · Add · Take away, How many, Reason (required). Count: Counted on the shelf, and a live line "1 fewer than on hand." **Low-stock line** with Save line. **Latest changes** (20): kind, signed change (green when added), when, who and note. Footer: Cancel and the one red action (Receive, Save adjustment, Save count).
- *Inventory → Stock history (ADR-092):* one page (`/stock/history`, `?kind=received`, `adjustments`, `counts`, `sold`; both divisions with the same filter, `?show=`, since ADR-093) with link tabs All · Received · Adjustments · Counts · Sales, all the same weight so choosing one moves nothing, a table When, Item, Change, Kind, Details (note, order, cost each), By, newest first, and **Show more**.
- *Administration → Audit log:* one card: Area and Person selects, From and To dates and Clear in one row; then When, Who (and "on <device>"), What (the action in plain words, a button), Area (division below), newest first, **Show more**. The side panel: Details (area, division, record, id and action in monospace) and **What changed**, a Field · Before · After table of only the fields that changed (— for none).
- *At 390px:* the secondary columns fold under the item or the action as a muted line (Low at and At zero; Kind, Details and By; Who and Area), and the audit filters sit in two columns.
- *Till:* an open order's detail has **Add items**. The register then shows a banner "Adding to order 1042 · Ama. It goes to the kitchen as its own ticket and is paid on its own." with **Stop adding**; the cart's action reads **Add to 1042**. The checkout is titled "Add to order 1042" and its first step is **Add-on** (one sentence) instead of Customer. The sent card says "Add-on to 1042 sent" and "Add-on number". The order list shows "Add-on to 1042" under the customer, and an order's detail lists its add-ons.
- *Admin order page:* a note in the Items card, "Add-on to order 1042, added at the till. Make it with that order; it is paid on its own."
- *Kitchen staff* see a warning notice instead of the report.

**Business page and the special-day dialog (owner request, 2026-12-21).** The page is titled "Business" (sidebar, heading and tab). Adding or editing a special day opens a landscape dialog (720px): a month calendar on the left (S–S weekday initials, round day buttons, today ringed, the chosen day dark, existing special days dotted, past days and earlier months disabled; editing locks the date), and on the right the chosen date as a heading ("Thursday, December 24"), Closed / Different hours, the hours, and an optional note. It stacks under 640px.

**Sales tax card (ADR-081, 2026-12-22).** On the Business page, for the admin only (it is absent for everyone else): one row per tax category with the rate as a percent, "Since" and a badge (Confirmed, Not confirmed or Not set), and an **Edit** button. Edit opens a dialog with the rate in percent, a "Confirmed by our accountant" checkbox, an optional note and one primary action, **Save rate**.

### 4.7 Devices and printing screens (in Makola Admin components)
- **Devices:** a flush-panel table with name, kind, outlet, status pill (green Active · amber Pending pairing · red Revoked), health (Online · seen 12 s ago / Offline · 4 min), version and a ⋯ menu (Rename, Capabilities, Rotate token, Revoke).
  - **Add device** opens a dialog with kind, name and outlet, then shows the pairing code in 32px tabular monospace with a 10-minute countdown and a QR code.
  - **Revoke** uses a danger-solid confirm dialog, "Disconnect Kitchen pass screen?", with Cancel focused.
- **Printers:** panels with a status pill (Online, Paper out, Cover open, Offline), the connection summary and a **Test print** button.
- **Print routes:** a table of document · trigger · match criteria (chips) · printer → fallback · copies. Validation warnings appear above it as a warn flash.
- **Print queue:** status tabs with counts (Failed · Unknown · Expired · Queued · Printed today); row actions Retry, Reprint, Mark as printed, Cancel, Dismiss. "Unknown" rows explain: "This ticket may or may not have printed. Check the printer, then choose."

### 4.8 Kitchen Display System (KDS)

> **The Store's packing display (ADR-095, 2026-12-23).** The same screen at the Store outlet: columns **New · Packing · Packed**; the items box starts with "n of m picked" (13px/700 muted), then the lines grouped under the shop's category names (12px/700 uppercase, 0.04em tracking, muted; no names when nothing has a category), each line a 44px-tall row with a 24px checkbox in `--good` and the item text (a ticked line is struck through and muted). Buttons: **Start packing** (main), **Packed** (go), **Hand over**, Undo. Packed with lines not ticked shows, above the buttons, a bordered `--field` band "n lines not ticked." with **Back**, and the go button becomes **Packed anyway**. Under the items a mixed order shows "Kitchen part: Preparing · ready about 12:40" in the muted 13px line. History is "Collected history".
Paired displays use `admin.makolamarketplace.com/kds`; ~~staff mode uses `/kitchen/kds` inside the Makola Admin shell (ADR-028)~~ Admin only sets screens up, under Kitchen displays (ADR-059). The KDS is **not** restyled with the admin tokens: it is designed for distance reading, based on the Flat POS language. The reference POS kitchen-queue tile (`.pos-kq-tile`) and its detail pop-over are the starting point.

| Element | Specification |
|---|---|
| Theme | **Makola Dark** (§3.2) by default on paired displays (glare and contrast in kitchens); light available per screen |
| Layout | Full-screen, no rail. A top bar of 56px: outlet name ("Makola Kitchen · Pass"), connection status dot, clock, counts per lane, filter chips (All · Online · POS · Phone), settings (staff mode only). Lanes in columns: **New · Preparing · Ready**, plus optional **Upcoming**. Each lane scrolls vertically. At ≤1100px wide, lanes become tabs. |
| Ticket | A white (dark: `--panel`) card, r10, 1px line. **Header:** display number at 32px/700 tabular; channel badge (ONLINE / POS / PHONE / partner) as a 12px/700 uppercase tag; customer "Ama B." 16px/600; collection line ("PICKUP · ASAP", "PICKUP · 12:30", "DELIVERY · due 12:45", "COUNTER") 14px/600; elapsed timer at top-right, 20px/700 tabular. **Body:** item lines at 18px/600 (`2× JOLLOF L`); modifiers indented at 16px/500 muted; notes in a warn-soft box with a note icon; the order note at the top in the same style. **Footer:** placed time, payment tag ("PAID · ONLINE" good, "UNPAID · PAY AT PICKUP" warn), print-status icon, "Also in this order: Store (2)" chip, and one primary action button (56px, full width). |
| Actions | New: **Accept** (slate primary). Accepted: **Start**. Preparing: **Ready** (action red, the one red action on the ticket). Ready: **Complete** (if allowed) and **Undo** (secondary, with a countdown "Undo · 4:12"). Reprint is in the ticket's ⋯ menu. Every button is at least 56px tall. |
| Late states | Warning at 80% of the prep estimate: amber header band and amber timer. Late at 100%: red header band, white timer and a "LATE" tag. Not colour alone: the tags carry text. |
| New arrivals | 2 s pulse outline plus the chime. A ticket stays "NEW" (badge) until accepted. |
| Cancelled | A red "CANCELLED" band across the ticket, contents struck through, removed after 2 minutes |
| Add-on | As built (ADR-080): a slate pill "Add-on to 1039" (`--sel` on `--on-sel`) under the order line; the list view adds "· Add-on to 1039" to the order line (FR-K-17) |
| Connection | Degraded: an amber 32px bar under the top bar, "Live updates paused, refreshing every 15 s". Offline: a red 48px bar, "No connection. Showing orders as of 12:41. Actions are disabled until the connection returns." Action buttons are disabled with `aria-disabled` and an explanation tooltip. |
| Start screen | Full-screen card: "Makola Kitchen · Pass", **Tap to start** (action red, 64px). It enables sound and Wake Lock. |
| Pairing screen | A code entry with 8 large character boxes (48px), or a QR scan, plus help text "Ask a manager for a pairing code in Admin → Devices." |
| Typography | Minimums: 28px for numbers, 18px for items, 14px for meta. Readable at 2 m. All numbers tabular. |
| Accessibility | Touch targets ≥ 56px; `aria-live="polite"` announcement for new tickets in staff mode; colour plus text for every state; no flashing faster than 3 Hz. |

**Reworked (2026-12-21, ADR-059; supersedes the table above where they differ).** The owner asked for a much simpler screen. Top bar (60px, white): a small M mark and "Makola Kitchen · Pass", a Board / List switch, Sync (Ns) in green (amber when live updates pause, red Offline), Mute, Served history, full screen (or "Hold 3 s to leave full screen" in kiosk mode) and the clock. The board is the rail grey with three lighter column panels, **Pending · Preparing · Ready**, each titled in caps with a count badge (amber for Preparing, green for Ready); scheduled orders fold under "Scheduled later (n)" at the bottom of Pending. A card is white, r10: the ticket label ("1081-K", 20px/800) with a time badge ("Just now", "12 min ago"; amber and red borders from the Kitchen settings), "Order 1081 · John D.", one meta line (Online · Pickup · ASAP · Unpaid · pay at pickup), the items in one bordered box (notes in amber), the "Also in this order" note and small 44px buttons: Accept and Start (slate), Ready (green), Serve, Undo (outlined). Display-only screens have no buttons. The List view is one table: Ticket, Items, Status, Time, Action. Portrait (or auto on a tall screen) stacks the columns; narrow landscape uses tabs. Kiosk mode adds a full-width "Tap to return to full screen" bar when the screen has left full screen. Admin → Kitchen displays (Makola Admin tokens; tabs since ADR-061): the page header holds a ⋯ menu (Revoked displays, kiosk guide) and **Add display** (primary; disabled with a one-line "View only" note without `devices.manage`). Tabs **Displays · Queue · Groups · Settings** with count chips (red for orders not accepted). Displays: "N of M online", Select, rows by group (icon, name with mode and layout, Kiosk tag, status badge, Manage). Queue: a segmented filter (On screens · Not accepted · Ready · Hidden), columns Ticket (with the customer below), Stage, Waiting ("12 min", "2 h 5 min"), action. Groups: add, rename, delete. Settings: blocks Accepting orders, Ticket timers and Missed-order alert (switch, minutes, recipients as checkbox tiles; staff without an email are disabled). Add display and Manage open as right-side panels.

**As built (M2.6, ADR-056).** ~~Dark theme only (no light option per screen yet).~~ **Light since 2026-12-21 (owner request: the dark board was too heavy and the late tickets' salmon headers looked bad):** Makola Light on the POS rail grey (`--rail` #e4e7eb, the reference POS sidebar), white tickets with a soft shadow, lane titles in `--rail-muted` over a 2px line. Timing is a 6px left edge and the timer's colour (amber when due soon, red when late) plus an outlined LATE tag, never a filled header. NEW is a slate tag and the new-ticket pulse is slate, so red stays for Ready and for late. At ≤1100px the lane title is hidden under the tabs. The pairing screen is one large code field (`XXXX-XXXX`), not eight boxes, and has no QR scan. No print-status icon and no ⋯ menu until printing exists. Staff mode has a sound toggle instead of the Tap-to-start screen. The Devices page (`admin./location`) lists screens with status badges Waiting to pair, Online (seen within 90 s), Offline and Revoked.

## 5. Kitchen customer storefront (`kitchen.`) — reference storefront style (ADR-041)

**Owner decision (2026-12-19):** the Kitchen customer site uses the reference app's storefront style ("the old style"), including its sidebar and account panel.

This section specifies what the running reference renders (its final "DoorDash components" CSS layer with the live brand colour). It is written from inspection; no source code is copied (ADR-001). Changes made in the new build are marked **[new build]**. They fix behaviour or accessibility without changing the look.

### 5.1 Tokens (`packages/ui/src/tokens/storefront.css`, `.theme-storefront`)

| Token | Value | Use |
|---|---|---|
| `--sf-brand` | `#b11111` (Q-25 to confirm; the reference stylesheet default was `#eb1700`, but the live seed renders `#b11111`) | Primary buttons, cart pill, wordmark, active accents |
| `--sf-brand-hover` | `#8e0e0e` | Hover and pressed |
| `--sf-primary-text` | `#a31010` (brand 92% + black) | Active nav text, sale price, deal badge text |
| `--sf-primary-tint` | `#faeeee` (brand 7% on white) | Active nav background, deal badge background |
| `--sf-text` | `#191919` | Body, headings, selected chips |
| `--sf-text-subdued` | `#606060` | Secondary text, sidebar heading, icons (6.29:1 on white) |
| `--sf-text-muted` | **[new build]** `#707070` instead of the reference `#8a8a8a` (3.45:1, fails AA) | Disabled options, tracker step names: 4.95:1 on white |
| `--sf-text-subtle` | `#767676` | Struck-through prices, cart option extras (4.54:1) |
| `--sf-bg` / `--sf-bg-subtle` | `#ffffff` / `#f7f7f7` | Page / search, inputs, hover, cart and checkout backgrounds |
| `--sf-chip` / `--sf-chip-hover` | `#f1f1f1` / `#e7e7e7` | Chips, secondary buttons, image placeholder, steppers |
| `--sf-border` / `--sf-border-strong` | `#e4e4e4` / `#d6d6d6` | Header, rail and divider lines / dialog footer |
| `--sf-positive` / tint | `#00832d` / `#e6f4ea`. **[new build]** Text on the tint uses `#006b25` (5.9:1) instead of `#00832d` (4.32:1, fails) | Success, "Added" |
| `--sf-warning` / tint | `#b54708` / `#fdf2e1` | Warnings |
| `--sf-info` / tint | `#1d4ed8` / `#e8efff` | "In progress" order status |
| `--sf-danger` / tint | `#b42318` / `#fdecec` | Closed-status dot, errors |
| `--sf-overlay` | `rgb(25 25 25 / 40%)` | Dialog backdrop |
| Banner | bg `#fff3e8`, text `#191919`, accent `#b11111` | Home banner |
| Footer | bg `#ffffff`, text `#494949`, headings `#191919` | Site footer |

**Type:**
- Figtree 400–800 (self-hosted, `next/font`), letter-spacing −0.01px.
- Body 14/20/500. Section heading 20/24/800. Card title 16/22/700. Labels, buttons and prices 14/20/700, tabular figures. Badges 12/18/700. Main buttons 16px/700 at 48px tall.
- Banner title `clamp(30px, 3.4vw, 46px)`/1.05/800 with −1px tracking. Dialog title 20/24/800. Checkout has no visible title; its section titles are 18/24/500. Account page titles 24/28/800. Eyebrow 12px/600 uppercase, 0.6px tracking.

**Shape and depth:**
- Radii: 8, 12, 16; search pill 20; full pill. Cart and checkout panels are 12px.
- Shadows: float `0 2px 8px rgba(25,25,25,.2)`; pop `0 4px 16px rgba(25,25,25,.16)`; segment `0 1px 3px rgba(25,25,25,.15)`; card `--sf-shadow-card` `0 1px 2px rgb(25 25 25/5%)` (checkout cards); dock `--sf-shadow-dock` `0 -6px 24px rgb(25 25 25/10%)` (the docked order bar).
- Spacing scale: 4, 8, 12, 16, 20, 24, 32. Page side padding 24px (16px on phones); 32px between sections.
- Z-order: sidebar 10, header 20, phone tab bar 30, popover 40, drawer 50, dialog 55.

**Sizes:** header 64px; rail 220px (collapsed 72px; 12px padding); nav rows 40px; controls 40/32px; icons 24/20/16px (Lucide).

### 5.2 Brand mark and wordmark
- **Mark:** the letter "M" (24px, white, 800) in a 36px brand-red badge with radius `11px 11px 11px 3px`.
- **Wordmark:** the business name split at the first word. "Makola" at 20px/800, −0.4px tracking, in `--sf-primary-text`. Below it, "KITCHEN" at 11px/800, uppercase, 1.6px tracking, in `#191919` (the reference showed "DELI").
- No flame and no Barlow Condensed on the storefront; those belong to the POS.

### 5.3 Header (64px, sticky, white, 1px bottom border, 16px padding, 12px gaps)
Left to right:
1. **Brand button** (rail width − 24px).
2. **Search pill**: fills the space; 40px, `--sf-bg-subtle`, r20, Search icon 20px, placeholder "Search jollof, waakye, goat stew...", clear ✕.
3. **Delivery | Pickup switch**: grey pill with 4px padding, 32px segments with Truck / ShoppingBag icons (16px); the selected segment is white with the segment shadow. It is plain text when only one mode is enabled.
4. **Cart pill**: brand red, 40px, ShoppingCart 20px plus the count, linking to `/cart`.

There is no location picker, bell or avatar in the header. The delivery fee or pickup address appears in the banner subtitle with a MapPin.

### 5.4 Sidebar (the owner's requested navigation)
At ≥1024px the sidebar is fixed at 220px, from 64px below the top to the bottom, scrolls independently, and has a right border. Content gets a 220px left margin. Items, top to bottom:

| # | Item | Icon (Lucide, 24px) | Action |
|---|---|---|---|
| 1 | Heading **MENU** (12px/700 uppercase, `--sf-text-subdued`) | — | — |
| 2 | **Home**, with a 5px brand-red dot when active | `House` | Menu home |
| 3 | One row per Kitchen category | Icon chosen per category (e.g. `CookingPot` for Jollof Rice and Fried Rice, `Bean` Waakye, `Drumstick` Chicken, `Beef` Beef, `Ham` Goat Meat, `Fish` Fish, `Soup` Soups, `Salad` Sides, `CupSoda` Drinks, `Users` Family Meals) | Shows the category |
| 4 | 1px divider | — | — |
| 5 | **Orders** | `Package` | `/account/orders` (sign-in first for guests) |
| 6 | **Favorites** | `Heart` | `/account/favorites` (sign-in first for guests) |
| 7 | **Account** | `UserRound` | Opens the account panel (`aria-expanded`) |
| 8 | Status line: 7px green dot + "Open until 9 PM", or red dot + "Closed · opens 9 AM" | — | — |

- **Active row:** `--sf-primary-tint` background, `--sf-primary-text` text, weight 700.
- **[new build]** `aria-current="page"` on the active row, which the reference omitted.
- **761–1023px:** a 72px icon rail. Only Home, Orders, Favorites and Account remain, with tooltips and visually hidden labels (not `font-size: 0`). The account panel opens at the rail's edge + 8px, 360px wide.
- **≤760px:** no sidebar. A fixed 63px **bottom tab bar**: Home, Search (focuses search), Cart (count badge), Account (opens the panel); labels 11/14/600 **[new build: 12px minimum]**. The header wraps, with search on its own 42px row, the brand text hidden and a 36px cart button. A 52px red "View cart · N items $x" bar floats above the tab bar.

### 5.5 Account panel (the owner's "account profile")
- **Panel:** opened from the sidebar's Account row or the tab bar. Positions:
  - desktop: at the rail edge + 8px, 360px wide;
  - phone: above the tab bar, left 8px, width `min(376px, 100vw − 16px)`.

  White, r16, pop shadow, no backdrop.
- **Title:** "Account" (20/24/800).
- **Profile card** (links to `/account`): a 48px `--sf-chip` circle with a UserRound icon, plus two lines of text:
  - **Guest:** "Your account" (16px/700), then "Sign in or create an account. You can always check out as a guest." (14px, `--sf-text-subdued`).
  - **[new build] Signed in:** the customer's first name (16px/700, "Hi, Ama"), then their email (14px subdued). The state comes from `/api/me`, because the menu page is cached for everyone. The reference always showed the guest copy, which was a defect.
- **Links:** 48px rows below a top border, with 20px icons and 16px/500 text:
  1. **Menu** (`House`): closes the panel and shows the menu home;
  2. **Orders** (`Package`);
  3. **Favorites** (`Heart`);
  4. **Rewards** (`Award`): **hidden until a rewards programme exists** (Q-23). Since ADR-079 the points live in the account page (**Your points**), and the sidebar entry stays hidden;
  5. When delivery and pickup are both enabled, **Switch to pickup** (`ShoppingBag`) or **Switch to delivery** (`Truck`), with a small line "Currently ordering for {mode}";
  6. **[new build] Sign out** (`LogOut`, subdued text), when signed in;
  7. **[new build] Sign in / Create account** buttons, when signed out (secondary grey and brand red).
- **Behaviour** **[new build]**: the panel is a non-modal dialog. Focus moves into it on open and returns to the trigger on close. It closes on Escape and on a click outside.

### 5.6 Account area (`/account`, signed in)
- **Header:** the "M" mark plus the name, and a right pill "Order Food" (signed in) or "Menu" (guest).
- **Left rail** (220px; stacked tabs at ≤767px): "SIGNED IN AS" (12px/700 uppercase subdued), then the email (14px/700). Rows with 24px icons:
  1. Overview (`LayoutGrid`)
  2. Orders (`ReceiptText`)
  3. Favorites (`Heart`)
  4. Rewards (`Award`, when live)
  5. Profile (`UserRound`)
  6. Sign out (`LogOut`, grey)

  The active row is tinted, with `aria-current="page"`.
- **Overview:** "Hi, {first name}" and "Welcome back to Makola Kitchen."; Recent orders (up to 3 in progress + 3 finished, "See all (n)"); tiles for Favorites ("n saved" / "None yet") and Profile (name or "Add your name", plus email). A Rewards tile appears when Rewards is live.
- **Profile:** "Your details" (first name, last name, phone optional), "Email address" (change), "Password", **[new build]** "Saved addresses" (when delivery is enabled).
- **Sign in, sign up, reset:** email + password. Links "Create an account" and "Forgot password?". Customers sign in once for `kitchen.` and `store.` (ADR-040). Copy that mentions rewards appears only when Rewards is live.

### 5.7 Menu home and browsing
> **Superseded for the Kitchen home by ADR-049 §7 (owner request, 2026-12-20).** `kitchen.` now opens on the register layout of §3.3 (search bar, All Items / Popular chips, tile grid, "Order Cart (n)" panel) next to the §5.4 sidebar, built from the `@makola/ui/pos` components the cashier register also uses. As built: the sidebar is 216px and full height with the owner's "Makola DELI" wordmark (the POS logo of §3.3, green flame) centred at its top under 26px of space (there is no separate 64px header). **The top bar (search, Groceries, Marketplace) runs the full width, from the sidebar's edge to the right edge of the page (owner request, 2026-12-20):** it is its own row over both columns, and the cart column starts under it, level with the dishes panel. **Drawn in the storefront style (owner request, 2026-12-20):** a white 48px search pill (1px `--sf-border-strong`, `--sf-shadow-card`, brand-red border on focus) and two white 48px shortcut pills (Groceries, Marketplace; 14px/700, inset border, brand red on hover and focus, like the dish tiles), like the checkout's Sign in. The shortcuts always sit right after the search; on the other Kitchen pages (checkout, orders, account) the search (at most 560px) and the shortcuts are centred together as one group on the bar's own width (the sidebar left out). **Account moved from the sidebar to the bar's right end (owner request, 2026-12-21):** a plain 48px white circle with the person icon (accessible name "Account"), 12px in from the page's edge, red outline on hover and focus, tinted red with a red ring on the account pages; hidden on phones, where the tab bar has Account. The sidebar keeps Orders and Favorites under the categories. The cart column is `clamp(280px, 22.5vw, 360px)`; its **Clear cart** is a quiet grey text button (trash icon, red on hover and focus) above the subtotal, not in the cart header, so it never sits beside the top bar's Account circle (owner request, 2026-12-21); its confirmation ("Clear your cart?", one line: "All items will be removed.") uses the small dialog size every confirmation uses (400px, small 40px buttons; a centred card, not a full screen, on phones); modal backdrops are darker (55% storefront and back office, 50% register; owner request, 2026-12-21); there is no pickup/tax note above Checkout (owner request, 2026-12-21); in it a line puts the dish name on its own row, with price, quantity and remove under it. The sidebar never scrolls at laptop heights: its rows share the height under the logo (42px on tall screens, down to 32px) and it scrolls only below 640px tall. The whole page uses the storefront font (Figtree), including the register area. The open/closed status sits at the right end of the chip row (All Items, Popular, Favorites). Tiles: hover and focus outline in brand red; a 20px heart in the photo's top-left corner; a 34px red + at the right of the name and price strip (never over the photo), each with a 44px hit area. One "Added to your order" card (photo, name, options, price, close) at the bottom centre: a new one replaces it and the old one fades; category rows are buttons with `aria-pressed`, since they filter the page rather than navigate; below 1100px the cart moves under the menu with a floating "View cart" button. On phones (≤760px) the logo is centred above a scrolling row of category pills (the Orders and Favorites rows are hidden); search has its own row with Groceries and Marketplace sharing the next; the status line sits above the chips and "All Items" reads "All"; tiles run two to a row; and the §5.4 bottom tab bar (Home, Search, Cart with a count badge, Account; 60px, active tab in brand red) replaces the floating View cart button. The other Kitchen pages (sign-in, sign-up, password reset, account) keep the whole frame (sidebar, top bar, cart and the phone tab bar) with the page's card in the centre panel where the dishes are on the menu; on phones the cart is left to the Cart tab. There the sidebar rows are links back into the menu (`/#<category>`, `/#favorites`), the Search tab opens the menu's search (`/#search`); the search field stays on the page when clicked and, on Enter, opens the menu filtered by what was typed (`/#search=<text>`), the Cart tab opens its cart (`/#cart`), and the top bar's Account circle is current. The Store keeps the standalone account pages. The banner, section rows and dish cards below are kept for reference.
>
> **Kitchen displays panel tidied (owner request, 2026-12-22):** only the panel title and section names are bold; segmented choices and the status actions are medium. The display's status is one bordered row at the top of the panel: a coloured dot, the state and one muted detail line (code expiry or last seen) on the left, and its one action on the right (New code / Get a code, Delete for a never-paired display, Pair new screen… once paired). Rotate token moved into Details. Neither panel changes size when a choice is switched: both orientation pictures are always drawn (the one not chosen dimmed), and "Serve orders from this screen" stays in place, disabled, under Display only. Revoke access is one dashed row like checkout's "Add a coupon"; clicking it turns the row into the reason input with a small red Revoke button and a close button on the same line, then the usual confirmation.
>
> **Special day dialog is steady (owner request, 2026-12-22):** the dialog never changes size while it is used, so it never moves. The calendar always draws six weeks; the hours area always has room for three opening times (Closed shows one muted line there instead); the note is one input with its label as placeholder; an hours problem shows in red at the left of the footer. Closed / Different hours is a full-width two-half toggle.
>
> **Side panel backdrop (owner request, 2026-12-22):** on every Admin page, the backdrop behind a side panel covers and dims the sidebar along with the page; only the top bar stays light and usable. Tried first on Options & extras, then made the rule everywhere (`SidePanel` and the Kitchen displays panel).
>
> **Form errors never resize a form (owner request, 2026-12-22, all forms):** a field's error is red 12px text just under its input (`Field` in `@makola/ui`, `role="alert"`), positioned so it takes no room: the form and any dialog keep their size. Forms leave at least 16px between fields (customer forms 24px) and keep error messages to one short line. The customer sign-in, sign-up and password forms show each error under the input it concerns (`CustomerFormState.field`; a wrong password or a throttle under Password), not as a box above the form; only success messages ("we sent a link") remain a notice.
>
> **Kitchen sign-in modal (owner request, 2026-12-22):** signed out, the sidebar's **Account** and **Orders**, the phone tab bar's **Account** and checkout's **Sign in** open the same sign-in modal as the main site (§ header Account), over the dimmed page, instead of the sign-in page. One shared component (`components/customer-auth/SignIn.tsx`: `SignInProvider`, `SignInLink`) serves both sites: it reads `/api/me` once per page and owns one dialog. The links keep their real addresses (`/account`, `/sign-in?next=…`), so they work before hydration, in a new tab and with a modifier key; signed in, Account is a plain link. When the server has Google sign-in on (ADR-055), the modal starts with **Continue with Google** and the "or use your email" line, as the sign-in page does (`GoogleButtonView`, with the flag read on the server and passed to the provider). A wrong password is shown in the modal; a successful sign-in goes to the account (or back to checkout). The `/sign-in` page stays for direct visits.
>
> **Kitchen frame (owner request, 2026-12-22):** on wide screens (over 1100px) the top bar (search, Groceries, Marketplace) covers the page column only, and the Order Cart runs the full height beside it, its top level with the search and buttons. **Account** is no longer in the top bar: it sits at the foot of the sidebar under a rule (a 36px circle with the person icon, then "Account"; red ring and tint on the account pages). Phones keep the tab bar's Account.
>
> **Kitchen menu tiles (owner request, 2026-12-21):** no outline at all. Hover and keyboard focus scale the tile to 1.03 (heart and + with it) over 160ms; the till tile's hover border, shadow and focus ring are switched off on `kitchen.`; no scale with reduced motion.

- **Banner:** min 170px, r16, bg `#fff3e8`. A text block with a label pill, the title and a subtitle with MapPin (delivery fee or pickup address). An optional photo on the right 62% with a fade. **[new build]** The decorative script-font badge uses Figtree italic, not a Comic Sans fallback.
- **Category chips:** 40px grey pills, each with a 28px white circle holding a 16px icon or a dish photo. The selected chip is `#191919` with white text. "All" comes first.
- **Section rows:** a heading, ‹ › arrows (32px grey circles, shown only on overflow, hidden on phones) and "See All ›". Rows scroll sideways with snap: 5 cards (4 at ≤1100px, 3 at ≤900px, 172px fixed cards on phones), with a 16px gap. Category and search results use a grid of 5/4/3/2 columns with gaps of 24 × 16px.
- **Dish card:**
  - **Container:** no border or shadow. A photo with aspect ratio 1.45, r12, on `#f1f1f1`.
  - **Heart:** top-right at 8px, a 32px circle of 92% white with a 16px icon, filled dark red when saved.
  - **Add button:** a round white "+" at bottom-right, 8px from the edges, 32px with the float shadow; hidden when sold out.
  - **Below the photo:** name (16/22/700, one line, ellipsis); price (14/700; on sale, the sale price in `--sf-primary-text` and then the struck-through price); deal badge; "Sold out" badge.
  - **[new build]** Each card has one tab stop (the card button). Heart and "+" are separate controls with 44px invisible hit areas.

### 5.8 Item dialog, added-to-cart, cart and checkout
- **Item dialog** (built: `components/kitchen/ItemDialog.tsx`, `item-dialog.module.css`; the cashier register keeps the shared `Dialog`):
  - **Frame:** the native `<dialog>` with `showModal()`, so the page behind is inert and does not scroll. Named by the dish's title. With a photo: `min(940px, 100vw − 48px)` wide, at most `min(720px, 100dvh − 48px)` tall, r18, `--sf-shadow-dialog`; without one, 600px. Backdrop `--sf-overlay` (no blur: blurring the page behind made opening feel slow). It appears in 140ms (a 6px rise and fade); on phones the sheet slides up in 200ms.
  - **Layout:** the photo fills the left column (0.9fr, cover); the right column scrolls on its own. A 40px round white close button sits top-right.
  - **Header:** the title (26px/800, kitchen font), the price in red ("From $x" when sizes differ), and the description (15px subdued).
  - **Since ADR-066:** no price under the dish name; size and short single choices are one-line cards (name left, price right, nothing shown for no extra charge; one per row under 560px); a switched-off option shows "Sold out", disabled; the dialog is 940 × 520 at most (sizes and other choices), 840 × 440 with one short choice, 760 × 380 with none.
  - **Refined (owner request, 2026-12-21):** the largest dish window is Beef Stew's: 760px wide with a photo, at least 380px tall, taller only when the choices need it (the 840 and 940px sizes are gone). Choices look like checkout's Order timing: a native radio or checkbox in the brand colour, the name, and the price beside it; sizes and short single choices (up to four) stay on one row, never wrapping (scrolling sideways if ever too long), longer lists stack; no cards, borders or ticks. The description under the dish name is one line at 13px, cut with an ellipsis (full text on hover). The photo column is 0.8 of the details column, so three choices with prices fit on one row.
  - **Choice groups** (redesigned 2026-12-21, owner request: clean, simple and powerful): the group name (17px/700) and, on the right, one quiet state: "Required" in brand text until chosen, then a green tick that pops in; "Optional"; or a count for multi-choice ("Up to 3", "2 of 3"). **Size** and short single choices (up to 4 options of 18 characters) are **cards side by side** (2, 3 or 4 columns; 4 become 2×2 under 560px): name 15/600 and the price or "+$1.00" / "Included" under it in muted text; chosen = a near-black 2px outline and a small black tick top right; a tap presses the card slightly. Longer or multi-choice groups are **rows** (54px): label 500 (600 when chosen), price on the right, then the round or square mark, near-black when chosen. No tinted backgrounds: red is kept for Add to Order. The header price shows the chosen size's price ("From" only before a size is chosen). *Superseded wording:* **Choice groups:** a 16px heading with a hint under it ("Choose 1", "Choose up to 3", "2 of 3 chosen") and a status pill on the right: red "Required" until met, then green "✓ Done"; grey "Optional". The options form one bordered list (r14) of 56px rows: a custom 22px radio (round) or checkbox (r6) that fills red with a white check, the name, and "+$x" on the right. A chosen row is tinted `--sf-primary-tint`. Sizes show their full price and "Sold out" when unavailable. A full multi-choice group disables its other rows.
  - **Guided flow:** completing a single-choice group scrolls the dialog (never the page) to the next required group that is still open. Pressing the button while a choice is missing does not fail: it scrolls to that group, focuses its first option and gives it a short shake with a red halo.
  - **Footer** (always visible, above a hairline): a − n + stepper pill (1 to 20) and a red 52px pill "Add to Order" with the live total on the right. While a required choice is missing it turns slate and reads "Choose {group}". Errors from the server show above it. Items sold by weight show the counter notice instead of the footer.
  - **Closing:** Escape, the close button or a press on the backdrop; focus returns to the dish. Adding closes it and shows the added card.
  - **Narrow windows (≤760px):** one column; the photo (16:10, at most 40dvh) scrolls with the details. **Phones (≤640px):** a sheet that rises from the bottom (r18 top corners, up to `100dvh − 24px`), with the footer clear of the home indicator.
  - **Reduced motion:** no rise, shake or smooth scrolling.
  - **Not built yet:** the "Special instructions" note (240 characters) and the "Sold out"/"Ordering paused" button states.
- **Added-to-cart card:** centred, no backdrop, 400px, r16. A green check, "Added to your cart!", a 64px thumbnail, then "View cart" (red) and "Continue shopping" (grey). It closes by itself after 5 s.
- **Cart (full page, `/cart`):**
  - **Header:** a grey page with a white 64px header with the brand (no "← Back" text link: owner request, 2026-12-21).
  - **Items panel:** 96px thumbnails, a grey quantity pill, underlined "Customize" and "Remove" links, "Add More Items", and a suggestions row.
  - **Side column** (380px, sticky): the pickup/delivery switch and details; promo code (input plus a dark "Apply"); totals (Subtotal, savings, promo in green, delivery fee, estimated tax, Estimated total) from `api.quote_cart`; and a red "Continue to Checkout $x".
- **Checkout:**
  - **Header:** back arrow, brand, and on the right ShieldCheck with "Guest checkout" or "Signed in".
  - **Title:** a "CHECKOUT" eyebrow over "Complete your order".
  - **Step cards:**
    - **Checkout as:** Continue as Guest / Sign In-Create Account; the chosen one is dark.
    - **Delivery or pickup:** address fields and details box; ASAP or Schedule with day chips and a time picker.
    - **Contact:** two columns of 46px inputs.
    - **Tip:** delivery only; percentage pills and "No tip".
    - **Payment:** methods, or "No payment is taken online".
  - **Side column** (sticky): "Your order" and a red "Place {mode} Order · $x" (or "Continue to Payment · $x" when card payment is live).
  - **Narrow screens:** a single column at ≤900px.
- **[built, M2.4; joint since M5.3; redesigned 2026-12-20 at the owner's request]** The checkout at `/checkout` on the main site (`components/checkout`; moved from `kitchen.` in M5.3, ADR-085), on a grey canvas in the **order frame** (`OrderShell`): one white sticky bar (72px, 64px on phones) with the M mark and "Makola Marketplace", the account menu and the cart; no sidebar and no tab bar. Red is used only for Place Order and the chosen marks.
  - **No page header** (owner request, 2026-12-20): no back link, visible title, subtitle or progress line. The page opens on the Pickup / Delivery switch, level with the side card; the `h1` "Checkout" is visually hidden.
  - **Pickup / Delivery switch** (owner request, 2026-12-20): one slim segmented control above the sections, not option tiles: a grey pill track (`--sf-chip`, 4px padding, at most 340px; full width on phones) with two 40px segments, each an icon and a word (ShoppingBag "Pickup", Bike "Delivery"); the chosen one is white, bold and raised (`--sf-shadow-seg`). Delivery is dimmed with a small "Soon" chip until FR-C-15 is approved (Q-03).
  - **Sections:** four white cards (r16, 1px `--sf-border`, `--sf-shadow-card`), each with one header row (min 72px: a 32px icon circle, the title at 18/24/500 (**owner request, 2026-12-22:** nothing in the sections is bold, titles, field labels and small buttons included; the summary card on the right keeps its weights) and, at the right end, the section's action) above a hairline; no description line. The circle holds the section's own icon (Store for Pickup, UserRound for Guest checkout, Wallet for Payment, ShoppingBag for Your order; no numbers or checks): dark while the section needs something, green when it is complete. Pickup and Payment are complete on arrival, so the eye goes to Your details.
    1. **Pickup** (owner request, 2026-12-21: no large tiles): a grey r12 box of label / value rows (labels 140px, 15px subdued; values 16px/500): **Pickup from** the address; **Ready in** "About 15–30 min" with "Approximate" under it (the outlet's prep range); and, when a time is scheduled, **Pickup at** "Today, 9:00 AM" with "Scheduled" (or "The Kitchen is closed now" / "Ordering is paused now") and a red underlined **Change** that opens the picker. Under a hairline, one line: **Order timing** (16/500) and two plain radios, **ASAP** and **Schedule** (20px, brand red `accent-color`; ASAP disabled while the Kitchen is closed or paused). Choosing Schedule opens the pickup-time popover (desktop) or bottom sheet (phones) below the line; choosing it again toggles it. On phones the rows stack and the two radios share the line under "Order timing".
    2. **Guest checkout** (signed in: **Your details**): the header row alone says who is ordering, with a "Sign in" pill at its right end (to `/sign-in?next=/checkout`), or "Signed in as {name}" in subdued text. The separate "Checkout as" step was folded in here. Then first and last name, phone (hint: only used if we need to reach you) and email (hint: receipt and pickup updates) in two columns.
    3. **Payment** (owner request, 2026-12-21): the same slim radio row as Order timing: **Pay with** and two radios, **Pay at pickup** (chosen) and **Pay online** (disabled, a grey "Soon" chip); under it "Cash or card when you collect your order." (13px muted). When the outlet has card payment on (M3.6, ADR-074) the second radio is **Pay now** (disabled under $0.50, with "Paying online starts at $0.50."); choosing it changes the note to the time to pay and Place Order to **Continue to payment**. Pay at pickup stays the default.
    - **Pay page** (`/orders/<ref>/pay`, M3.6): the checkout's frame and cards. A **Payment** card holds Stripe's Payment Element (tabs: card, Apple Pay, Google Pay; Figtree, the storefront's radius, border and red focus), a "Pay by 7:42 PM" chip in its header and one line under it ("Paid securely through Stripe. Your card details never reach Makola…"); an **Order {number}** card lists the lines. A decline shows Stripe's message in a red notice above the cards; the customer tries again on the same page. The side card shows the totals with one red **Pay $X** button and a quiet "Not now: see your order" link. When the time to pay runs out the button is disabled and a notice says nothing was charged.
    - **Order page while unpaid:** the headline "Waiting for payment", the time left and a red **Pay $X** link; once paid, "Paid by Visa •••• 4242" (or the wallet), and refunds as "Refunded" or "Partly refunded".
    4. **Your order** (owner request, 2026-12-21: a simplified list): plain lines with hairlines between them: the quantity ("2×", 14.5/700 subdued), the name (14.5/600) with options under it (13px subdued), and the price (14.5/600, tabular). No photos. Orders with more than four lines show the first four and a red "Show all n items ⌄" that expands the rest ("Show fewer ⌃" folds them). Then the note button or field and the Store note, as before. Header action: Edit (back to the cart).
  - **Dishes and groceries together** (M5.3): Your order has a small grey heading per division (**Kitchen**, **Groceries**; 14/500) with its subtotal, only when there are both; each part folds after four lines. Ready in says "Everything together". When one part cannot start now, the reason names it ("The Store is closed now"). Items that cannot be ordered online stay in the cart, and a grey note says so. **Edit** opens the cart panel over the page; a change there prices the page again and keeps what was typed.
  - **Side card** (right column at ≥1180px, `clamp(300px, 24vw, 340px)`, 48px from the sections): it starts level with the Pickup card (64px down: the switch plus the gap under it) and rides up with the page until it sticks 20px under the bar. As little text as possible. First an optional, quiet **"Add a coupon"** row (dashed like "Add a note", TicketPercent icon), dimmed with a "Soon" chip until promo codes arrive (FR-C-23, M3.5; `api.place_order` refuses coupon codes until then), where it will open a code field. Then only the totals (subtotal, savings in green, fees, estimated tax, then Total at 26/800 above a rule) and the red 56px pill **Place Order · $total** (the dish dialog's Add button shape). No heading on screen ("Order summary" for screen readers), no pickup or payment facts, no "Add your …" hint and no fine print: the sections already say these, and a refused submit points at the field to fix.
  - **Errors:** a refused submit scrolls to the first field with an error and focuses it; each field's error clears as soon as it is edited. Errors are short ("Enter your phone number.", "Enter a valid email.") and replace the field's hint while shown; an invalid field has one red outline (`--ui-bad-ink` is the storefront red, and the focus outline turns red on an invalid field instead of drawing black over red). Order-level errors show in a notice under the header. "Prices changed" stays a confirmation dialog.
  - **Narrow screens (<1180px):** one column (at most 760px): the switch, the sections, then the side card. A white bar docked at the bottom (full width, `--sf-shadow-dock`) carries Place Order and slides away while the side card's own button is on screen. On phones the name fields stack and the open-state pill drops under the address; Sign in stays on the header row.
  - **Order confirmation and tracking** (`/orders/<ref>`, `/track/<token>`; restyled to match at the owner's request, 2026-12-20): the same frame. **With both divisions** (M5.3) the headline follows the slowest part, the line under it says "Everything ready about 6:22 PM", and each part has its own rail under its name and state (the Store: Placed, Accepted, Packing, Ready, Picked up). On the left, on arrival from checkout, a white "Thank you, {name}!" card like the others (a white check on a green circle and one line; no green background, owner request 2026-12-21), then the **tracker** and the section cards with quiet grey icon badges. **Only the order number and the total amount are bold; headings are not (owner request, 2026-12-22):** weight 500 everywhere else; size and colour carry the rest. The **tracker** (redrawn 2026-12-22) has no header strip: a large light headline (26/500: "Being prepared", "Ready for pickup"), one line under it ("Ready about 4:40 PM", "Pickup Wed, Dec 23, 12:12 PM", "At {address}" or "Enjoy your meal."), a green "Live" pill while the page refreshes every 15 s, then five 32px icon circles (28px on phones) on one hairline 2px rail: done is light green with a check, the current step solid green with its icon, the rest grey. While the Kitchen has the order (pending, accepted, preparing) the current circle pulses and a light runs along the rail to the next step; when a step changes, the green slides on without a reload. Scheduled, ready and picked up are still, and reduced motion stops all of it. Cancelled shows a light red badge and one line instead. Then **Pickup** (the checkout's grey facts box, 2026-12-21: **Pickup from** the full address, then **Pickup at** with "Scheduled", **Ready** "Since 9:12 AM", or **Ready by** "About 9:30 AM" with "Approximate") and **Your order** (the checkout's plain lines: "2×", name and options, price; more than four fold behind a red "Show all n items" disclosure; then the note). On the right, sticky: the order number (34/800), the totals, the payment ("Pay $x at pickup" on a light red band) and an outlined red-text **Cancel order** with its deadline under it; under the card a grey "Back to the market" button (the reference and time placed under it were removed, owner request 2026-12-22). One column below 1180px.
  - **Nothing to check out:** a centred card with a bag icon on a tinted circle, the reason and a red "Back to the market" pill (or "Open your cart" when the fix is in the cart).
  - Delivery, tips and saved addresses are not built (Q-03). The order pages (`orders/<ref>`, `track/<token>`) keep the register look in `order.module.css`.
- **Confirmation and tracking:** the order number (display number in large tabular text), status per group, items, total, and estimated ready time, in storefront tokens.

### 5.9 What differs from the reference, and why

| Reference | New build | Reason |
|---|---|---|
| The account panel always shows the guest prompt | Shows the signed-in customer; adds Sign out | Defect: misleading for signed-in customers |
| No Sign out in the panel | Sign out in the panel and the account rail | Usability |
| `#8a8a8a` muted text; green text on green tint | `#707070`; `#006b25` | WCAG AA, no visible change in style |
| Dialogs without focus management; the panel without Escape or outside click | Focus trap and return, Escape, outside click | WCAG 2.2 |
| 32px controls | Same visual size, 44px hit areas | Touch target guidance |
| Rewards visible | No sidebar entry; **Your points** in the account while a programme is on (ADR-079) | Avoid promoting an unbuilt feature (Q-23) |
| Email + password for customers | Same, with one sign-in across `kitchen.` and `store.` | ADR-040 |
| "Makola Deli" wordmark | "Makola" + "KITCHEN" | Division name |

### 5.10 The Store's site (`store.`, M5.2, ADR-084)

The Kitchen's frame (§5.4 to §5.8) with the Store's own products and words, so a customer moves between the two without learning anything new. The components are the Kitchen's (`components/kitchen/`, `division="store"`); the words are in `lib/catalogue/shop.ts`.

- **Differences:** "Makola STORE" wordmark; sidebar heading Shop; "Search groceries…", which always searches the whole shop; the shortcut beside Marketplace is Restaurant; the choice in the item dialog is Pack, and its button Add to Cart; the fallback category icon is a basket; names take two lines on a tile.
- **Home.** Up to 24 products: one grid. From 25: one shelf per category (17px/600 heading, four tiles, a grey **See all N**), products in no category last under More. A category, a search or a chip shows 60 tiles, then a grey **Show more**.
- **Pack.** A product's only pack is named under its name ("5 lb bag") unless it is "Regular".
- **Sold by weight:** a white In store only badge, the price "/ lb", no round +, and no button in the dialog ("$8.99 / lb. Weighed at the counter, in store only."). A product with packs and loose weight shows its packs.
- **Low stock:** a white Only N left badge on the photo and a line in the dialog; the quantity stops there. **Sold out** is a white badge at the bottom left of the photo on both customer sites, clear of the heart.
- **Links:** `/#<category>` opens a category and `/products/<slug>` opens a product; an unknown product is the 404 page. The account pages keep the frame.
- **Checkout:** the red Checkout takes dishes and groceries to the one checkout on the main site (§5.8).
- The sidebar's category list scrolls when it is long, so Account stays in reach (both sites).
- In production `store.` shows the holding page until M5.7 (ADR-048).

## 6. Token implementation (`packages/ui`)

```
packages/ui/src/tokens/
  base.css         reset (replaces Tailwind preflight), focus-visible, reduced motion, .sr-only
  brand.css        :where(.theme-brand) { --green… --l-… }   (§2.1, landing)
  storefront.css   :where(.theme-storefront) { --sf-… }      (§5.1, Kitchen and later Store storefronts)
  admin.css        :where(.theme-admin) { --a-… }            (§4.1, back office)
  pos.css          :where(.theme-pos) { … }  :where(.theme-pos[data-theme="dark"]) { … }   (§3.1–3.2, POS and KDS)
  placeholder.css  :where(.theme-placeholder) { --ph-… }     (holding pages until each app is built)
  contrast.test.ts the §7.1 contrast pairs, checked against the token files
```

- Each app's root layout sets the theme class. Themes nest: the gallery puts all four on one page.
- **Only token files hold colour literals.** `pnpm lint:css` (stylelint, part of `pnpm check`) rejects hex colours, named colours and colour functions (`rgb()`, `hsl()`, `oklch()` …) everywhere else. The landing module's 35 supporting colours moved into `brand.css` as `--l-*` in M1.7, with unchanged values; the visual baselines still match.
- Icons are `lucide-react` (ISC), the icon set the reference apps use. Icons are always `aria-hidden`; the control carries the name.

### 6.1 The `--ui-*` contract

One set of primitives serves every app. A primitive never reads a theme's raw tokens (`--a-*`, `--sf-*`, `--text` …); it reads the `--ui-*` contract, which each theme maps onto its own tokens:

| Group | Variables |
|---|---|
| Type and text | `--ui-font`, `--ui-letter-spacing`, `--ui-text`, `--ui-text-muted`, `--ui-text-placeholder`, `--ui-label-color`, `--ui-label-font` |
| Surfaces and lines | `--ui-bg`, `--ui-surface`, `--ui-surface-subtle`, `--ui-surface-raised`, `--ui-border`, `--ui-border-strong`, `--ui-decoration`, `--ui-overlay`, `--ui-radius-sm/md/lg`, `--ui-shadow-pop/dialog/segment/thumb`, `--ui-focus-color` |
| Controls | `--ui-control-h` (`-sm`, `-lg`), `--ui-control-radius`, `--ui-control-pad`, `--ui-control-font`, `--ui-control-border`, `--ui-control-shadow`; `--ui-btn-*`, `--ui-primary-*`, `--ui-action-*`, `--ui-danger-*`, `--ui-danger-solid-*`, `--ui-ghost-hover`, `--ui-sel-bg/fg`, `--ui-disabled-opacity` |
| Fields | `--ui-field-h`, `--ui-field-bg`, `--ui-field-border`, `--ui-field-radius`, `--ui-field-font`, `--ui-field-disabled-bg` |
| Chips and badges | `--ui-chip-bg/hover`, `--ui-badge-h/radius/font/transform` |
| Status | `--ui-{good,warn,bad,info}-ink/soft/line`, `--ui-good`, `--ui-accent-ink/soft`, `--ui-neutral-ink/soft` |
| Feedback | `--ui-toast-bg/fg`, `--ui-switch-off/on/thumb` |
| POS only | `--ui-off-bg`, `--ui-off-fg` (flat disabled fill instead of opacity), `--ui-field-focus-ring`, `--ui-toast-icon`. Other themes reset these to `initial` so a nested theme never inherits them. |

Differences between themes live in the mapping, not in components. Examples: admin and storefront controls are 40px pills on a grey fill; POS controls are 48px, radius 6, bordered. On the POS, `danger-solid` is an outline, because destructive actions are never a red fill there (§3.6).

### 6.2 Primitives and shells

- **Primitives (M1.7, `@makola/ui`)**:
  - `Button` (variants `default | primary | action | danger | danger-solid | ghost`; sizes `sm | md | lg`; `pending` sets `disabled` and `aria-busy`) and `IconButton` (its `label` is required and becomes the name).
  - `Field` with `Input` (leading icon or prefix), `Textarea` (counter) and `Select`. Field wires the label, hint, error, `aria-describedby`, `aria-invalid` and `aria-required`.
  - Choices: `OptionGroup` (fieldset and legend), `OptionTile` (a native radio or checkbox), `Switch` (`role="switch"`), `SegmentedControl` (radiogroup with roving focus) and `Chip` (`aria-pressed`).
  - Overlays: `Dialog` (native modal `<dialog>`: traps focus, closes on Escape, restores focus) and `ConfirmDialog` (Cancel has focus). `Menu` is the menu-button pattern: arrows, Home/End, Escape returns focus.
  - Feedback: `Notice` (live only when asked), `ToastProvider`/`useToast` (a permanent `role="status"` region), `EmptyState`, `Spinner`.
  - Display: `Badge`/`Tag`, `Panel`, `Table` (caption required), `Money` (struck prices read "Regular price") and `QuantityStepper` (named buttons and a live `<output>`).
- **POS shell (M1.7, `@makola/ui/pos`)**: PosLogo, Rail, RailItem, RailHeading, RailUser, TopBar, SearchField, ProductTile, CartPanel, CartLine, TotalsBox, ActionButton (the red one).
- **Gallery**: `admin.localtest.me:3000/_gallery` (route folder `app/admin/%5Fgallery`) shows every primitive in all four design languages, plus a register demo in POS light and dark. It is rendered per request and answers 404 when `MAKOLA_APP_ENV=production`; other hosts never reach it. `pnpm test:ui` runs axe (WCAG 2.2 A/AA) on each design language and checks each primitive's keyboard and screen-reader contract.
- Storefront components (M2.3): StorefrontHeader, SearchPill, OrderTypeSwitch, CartPill, SidebarRail, AccountPanel, BottomTabBar, HomeBanner, CategoryChips, SectionRow, DishCard, ItemDialog, AddedToCart, CartPage parts, CheckoutCard.
- Admin shell components (M2.1): AdminTopBar, AdminRail, RailGroup, RailLink, AccountMenu, DivisionPill, PageHeader, Panel, DataTable, StatusPill, FilterBar, StatusTabs, Metric, DashboardRow, Drawer, FlashBanner, EmptyState.
- KDS components (M2.6): KdsTopBar, Lane, Ticket, TicketActions, ConnectionBar, StartScreen, PairingScreen.

### 6.3 Page not found (404)

One page for every host (`components/not-found/NotFound.tsx`), used by `app/global-not-found.tsx` for unmatched URLs and by the `not-found.tsx` of the Kitchen and Admin apps for `notFound()`. Warm background (`#fff8f1`) with a faint red glow; the brand mark and the host's app name top left; a large **4 ● 4** in Figtree 800 (112–200px) whose zero is a red plate that settles in (no motion with `prefers-reduced-motion`); an 800-weight heading, one line of muted text, then buttons (48px, 6px corners, ADR-054). The heading suits the host ("That's not on the menu." on Kitchen, "We couldn't find that page." elsewhere). The primary button goes back to the host's home. Public and customer hosts also link to the Kitchen and the landing page; staff hosts link only back to their own app. The page shows no app data. Buttons stack on screens up to 480px wide.

## 7. Accessibility requirements

**The page stays still behind a window (owner request, 2026-12-22).** While any dialog, side panel, cart panel, phone menu or phone sheet is open, the page under it does not scroll; it stays where it was and scrolls again on close. The scrollbar's room is kept, so nothing shifts sideways. Shared `Dialog` and `SidePanel` do this by themselves; a new overlay of another kind calls `useHoldPageScroll(open)` from `@makola/ui` (`packages/ui/src/lib/page-scroll.ts`), with a media query if it covers the page only at some widths. Small menus and the desktop pickup popover are not windows: the page still scrolls with them.
- WCAG 2.2 AA contrast. Measured on 2026-12-19 with the WCAG relative-luminance formula:

  | Pair | Ratio | Result |
  |---|---|---|
  | Action red `#b3261e` on white | 6.54 | Pass |
  | Brick `#9c3b2e` on card `#fffdf8` | 6.71 | Pass |
  | Cream `#fbf7ee` on brick button | 6.38 | Pass |
  | Gold `#cdaa62` on `--green-deep` | 6.89 | Pass |
  | POS `--muted` `#6b737b` on `#f7f7f7` | 4.49 | **Just fails 4.5** |
  | Landing `--muted` `#797a6d` on paper `#f7f3ea` | 3.94 | **Fails for body text** (section intros, units) |
  | Landing `--muted` on `--green-soft` `#e7eadf` | 3.58 | **Fails** (product unit labels) |
  | Storefront white on brand `#b11111` | 7.10 | Pass |
  | Storefront active nav `#a31010` on tint `#faeeee` | 7.02 | Pass |
  | Storefront subdued `#606060` on white / `#f7f7f7` | 6.29 / 5.87 | Pass |
  | Reference storefront muted `#8a8a8a` on white | 3.45 | **Fails** → new build uses `#707070` (4.95) |
  | Reference green `#00832d` on tint `#e6f4ea` | 4.32 | **Fails** → new build uses `#006b25` on the tint |
  | Admin white on `#eb1700` | 4.51 | Pass (barely; the admin red must not get lighter) |
  | Admin muted `#606060` on white / `#f7f7f7` / `#f1f1f1` | 6.29 / 5.87 / 5.57 | Pass |
  | Admin faint `#8a8a8a` on white | 3.45 | **Fails** → never used for text; small notes use `#606060` |
  | Admin `#eb1700` text on tint `#feefed` | 4.04 | **Fails** → accent text uses `#d81500` (4.66) |
  | Admin cell-title hover `#eb1700` on `#f7f7f7` | 4.21 | **Fails** → hover uses `#c81400` (5.51) |
  | Admin switch off-track `#d6d6d6` on white | 1.45 | **Fails 3:1** → adds a 1px `#8a8a8a` ring (3.45) |

  The reference designs contain these failures. Because the owner asked for the landing page to be reproduced exactly, the reproduction keeps the original values. Q-12 asks whether to darken `--muted` slightly to `#66675b`: 5.19:1 on paper, 4.71:1 on green-soft, 5.65:1 on card. It passes everywhere and the shift is barely visible. The POS and storefront use corrected muted greys from the start, because they are new builds. The POS uses `#656d75`: 4.90:1 on `#f7f7f7`, 4.75:1 on ivory `#f6f3ee`, 5.25:1 on white. The Kitchen storefront follows §5.1 (reference values, with the two failing pairs corrected).
- Touch targets ≥44px (POS ≥48px for primary controls), using invisible hit-area extensions on compact controls as the reference does.
- Every icon-only button has an `aria-label`. Toggles use `aria-pressed` and radios use `role="radio"` with `aria-checked`, mirroring the reference.
- Live regions for cart changes and toasts. Dialogs trap focus, restore focus on close, and close on Escape.
- No information is conveyed by colour alone. Status tags always include text.

### 7.1 Contrast pairs of the app themes (checked in code)

`packages/ui/src/tokens/contrast.test.ts` reads the token files, resolves each `--ui-*` pair to colours and fails `pnpm test` when a pair drops below its minimum. It composites translucent colours over the backdrop, as the browser does. The minimums are 4.5 for text (SC 1.4.3) and 3 for focus outlines and the parts that show a control's state (SC 1.4.11). Backgrounds sit on `--ui-surface`. To regenerate this table, run `MAKOLA_CONTRAST_TABLE=1 pnpm vitest run packages/ui/src/tokens/contrast.test.ts --silent=false`. axe checks the rendered gallery as well (§6.2).

| Pair | Use | Min | Admin | Storefront | POS light | POS dark |
|---|---|---|---|---|---|---|
| `--ui-text` on `--ui-bg` | body text on the page | 4.5 | 17.58 | 17.58 | 14.75 | 16.72 |
| `--ui-text` on `--ui-surface` | body text on a panel | 4.5 | 17.58 | 17.58 | 15.80 | 14.53 |
| `--ui-text-muted` on `--ui-bg` | secondary text on the page | 4.5 | 6.29 | 6.29 | 4.90 | 8.60 |
| `--ui-text-muted` on `--ui-surface` | secondary text on a panel | 4.5 | 6.29 | 6.29 | 5.25 | 7.48 |
| `--ui-text-muted` on `--ui-surface-subtle` | secondary text on a subtle fill | 4.5 | 5.87 | 5.87 | 4.98 | 6.59 |
| `--ui-text-placeholder` on `--ui-field-bg` | placeholder in a field | 4.5 | 6.29 | 4.95 | 5.25 | 8.32 |
| `--ui-text` on `--ui-field-bg` | value in a field | 4.5 | 17.58 | 17.58 | 15.80 | 16.16 |
| `--ui-label-color` on `--ui-surface` | field label | 4.5 | 17.58 | 17.58 | 10.35 | 12.29 |
| `--ui-btn-fg` on `--ui-btn-bg` | default button | 4.5 | 15.57 | 15.57 | 15.80 | 14.53 |
| `--ui-btn-fg` on `--ui-btn-hover-bg` | default button, hover | 4.5 | 14.22 | 14.22 | 15.80 | 14.53 |
| `--ui-primary-fg` on `--ui-primary-bg` | primary button | 4.5 | 4.51 | 7.10 | 12.77 | 14.15 |
| `--ui-primary-fg` on `--ui-primary-hover` | primary button, hover | 4.5 | 5.91 | 9.46 | 15.80 | 16.72 |
| `--ui-action-fg` on `--ui-action-bg` | action button | 4.5 | 4.51 | 7.10 | 6.54 | 6.54 |
| `--ui-action-fg` on `--ui-action-hover` | action button, hover | 4.5 | 5.91 | 9.46 | 8.38 | 5.26 |
| `--ui-danger-fg` on `--ui-danger-bg` | danger button | 4.5 | 5.82 | 5.82 | 6.54 | 7.07 |
| `--ui-danger-fg` on `--ui-danger-hover-bg` | danger button, hover | 4.5 | 5.76 | 5.76 | 5.92 | 5.64 |
| `--ui-danger-solid-fg` on `--ui-danger-solid-bg` | destructive confirm | 4.5 | 6.57 | 6.57 | 6.54 | 7.07 |
| `--ui-danger-solid-fg` on `--ui-danger-solid-hover` | destructive confirm, hover | 4.5 | 8.23 | 8.23 | 5.92 | 5.64 |
| `--ui-sel-fg` on `--ui-sel-bg` | selected chip, segment, rail item | 4.5 | 17.58 | 17.58 | 12.77 | 14.15 |
| `--ui-text` on `--ui-chip-bg` | chip | 4.5 | 15.57 | 15.57 | 15.80 | 14.53 |
| `--ui-good-ink` on `--ui-good-soft` | good badge and notice | 4.5 | 5.91 | 5.91 | 4.67 | 5.95 |
| `--ui-warn-ink` on `--ui-warn-soft` | warning badge and notice | 4.5 | 4.90 | 4.90 | 5.44 | 6.73 |
| `--ui-bad-ink` on `--ui-bad-soft` | error badge and notice | 4.5 | 5.76 | 5.76 | 6.54 | 5.64 |
| `--ui-bad-ink` on `--ui-surface` | field error text | 4.5 | 6.57 | 6.57 | 6.54 | 7.07 |
| `--ui-info-ink` on `--ui-info-soft` | info badge and notice | 4.5 | 5.82 | 5.82 | 14.20 | 12.80 |
| `--ui-accent-ink` on `--ui-accent-soft` | accent badge | 4.5 | 4.66 | 7.02 | 12.77 | 14.15 |
| `--ui-neutral-ink` on `--ui-neutral-soft` | neutral badge | 4.5 | 15.57 | 15.57 | 14.20 | 12.80 |
| `--ui-toast-fg` on `--ui-toast-bg` | toast | 4.5 | 17.58 | 17.58 | 15.80 | 16.72 |
| `--ui-focus-color` on `--ui-bg` | focus outline on the page | 3 | 17.58 | 17.58 | 11.92 | 14.15 |
| `--ui-focus-color` on `--ui-surface` | focus outline on a panel | 3 | 17.58 | 17.58 | 12.77 | 12.29 |
| `--ui-switch-on` on `--ui-surface` | switch track, on | 3 | 4.90 | 4.90 | 5.28 | 7.53 |
| `--ui-decoration` on `--ui-surface` | switch track ring, off | 3 | 3.45 | 4.54 | 3.15 | 5.48 |
| `--ui-good` on `--ui-surface` | good status icon | 3 | 4.90 | 4.90 | 5.28 | 7.53 |
| `--ui-control-border` on `--ui-surface` | button outline (text carries the meaning) | 1 | – | – | 1.84 | 2.02 |
| `--ui-danger-solid-border` on `--ui-surface` | outlined destructive button | 3 | – | – | 6.54 | 7.07 |
| `--ui-toast-icon` on `--ui-toast-bg` | toast check icon | 3 | – | – | 9.07 | 4.75 |
| `--ui-text` on `--rail` | rail item | 4.5 | – | – | 12.73 | 15.68 |
| `--rail-muted` on `--rail` | rail group heading | 4.5 | – | – | 5.91 | 8.07 |
| `--brand-green-ink` on `--rail` | logo sub-label on the rail | 4.5 | – | – | 5.41 | 8.13 |
| `--ui-text-muted` on `--ui-surface-raised` | totals rows | 4.5 | – | – | 4.94 | 7.75 |

Fixes made while building M1.7, all found by these checks:
- **POS placeholder**: `--dim` on white is 3.15, so placeholders use `--muted` (5.25). `--dim` stays for disabled text and decoration.
- **POS rail**: `--muted` on `--rail` `#e4e7eb` is 4.1. Rail group headings use the new `--rail-muted` `#50575e` (5.91).
- **POS logo sub-label**: `#00832d` on the rail is 4.0. `--brand-green-ink` becomes `#006b25` (5.41). The dark theme uses `#3ccb3a` (8.13).
- The POS button outline (`--btn-line`, 1.84) is not a state indicator: the button's text and fill identify it. It is listed for completeness.

## 8. What not to carry over from the reference app
- The reference admin's leftovers from older style layers (38px inputs, red focus rings on toggle groups, the violet metric icon) and its contrast failures (§7). Its final style **is** carried over (ADR-043, §4), as is the customer storefront style (ADR-041, §5).
- The reference storefront's stale or defective details listed in §5.9.
- The layered token overrides (three generations in one file). The new token files hold only the final values.
- Tailwind (used only for its reset).
- Per-feature appearance editors (homepage display, banners, footer editor) until the owner asks for them.
