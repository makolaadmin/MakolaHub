"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Heart, LayoutGrid, Plus, Star } from "lucide-react";
import { Chip } from "@makola/ui";
import { ProductTile } from "@makola/ui/pos";
import type { CatalogueCategory, CatalogueItem, MenuBanner, ModifierGroup } from "@/lib/catalogue/catalogue";
import type { OpenStatus } from "@/app/landing/open-status";
import { searchItems } from "@/lib/catalogue/search";
import { SHOP_WORDS, shopSections, variantLabel } from "@/lib/catalogue/shop";
import { cartRequest } from "@/components/storefront/cart-client";
import { CategoryIcon } from "./CategoryIcon";
import { favoritesServerSnapshot, favoritesSnapshot, subscribeFavorites, toggleFavorite } from "./favorites";
import { ItemDialog } from "./ItemDialog";
import { MenuBanners } from "./MenuBanners";
import { KitchenCart, useKitchenCart } from "./KitchenCart";
import { SignInProvider } from "@/components/customer-auth/SignIn";
import { KitchenSidebar } from "./KitchenSidebar";
import { KitchenTabBar } from "./KitchenTabBar";
import { KitchenTopBar, type KitchenLinks } from "./KitchenTopBar";
import { useFlash } from "./AddedFlash";
import styles from "./kitchen.module.css";
import { safeDecode } from "@/lib/safe-decode";

interface Props {
  items: CatalogueItem[];
  categories: CatalogueCategory[];
  groups: Record<string, ModifierGroup[]>;
  banners: MenuBanner[];
  openSlug: string | null;
  status: OpenStatus;
  links: KitchenLinks;
}

/** Tiles drawn at a time, and how many each category shows on a big shop's home. */
const PAGE = 60;
const PICK = 4;

/** The menu of the Kitchen's site and of the Store's (`links.division`, ADR-084). */
export function KitchenRegister(props: Props) {
  return <Register {...props} />;
}

/** A dish with one unit-priced option and nothing to choose is added in one tap (UI_UX §3.6). */
function addsDirectly(item: CatalogueItem, groups: ModifierGroup[]): boolean {
  return item.orderableOnline && item.variants.length === 1 && groups.length === 0;
}

function subscribeHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}
const readHash = () => window.location.hash;
const serverHash = () => "";

function Register({ items, categories, groups, banners, openSlug, status, links }: Props) {
  const { flash, region } = useFlash();
  // null follows the URL hash (#<category-slug>); a tap in the sidebar overrides it.
  const [picked, setCategory] = useState<string | null>(null);
  // null follows the hash too: #favorites arrives from the other Kitchen pages.
  const [pickedView, setView] = useState<"all" | "popular" | "favorites" | null>(null);
  const favorites = useSyncExternalStore(subscribeFavorites, favoritesSnapshot, favoritesServerSnapshot);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<CatalogueItem | null>(() => items.find((i) => i.slug === openSlug) ?? null);
  const cart = useKitchenCart();
  const { division } = links;
  const words = SHOP_WORDS[division];
  /** How many tiles are drawn; "Show more" adds a page. */
  const [shown, setShown] = useState(PAGE);
  const panelRef = useRef<HTMLDivElement>(null);
  const cartRef = useRef<HTMLDivElement>(null);
  const registerRef = useRef<HTMLDivElement>(null);

  const iconByCategory = useMemo(() => new Map(categories.map((c) => [c.id, c.icon])), [categories]);
  const iconFor = (item: CatalogueItem) =>
    iconByCategory.get(item.categoryIds.find((id) => iconByCategory.has(id)) ?? "");

  // Category links from the landing page arrive as #<slug>.
  const hash = useSyncExternalStore(subscribeHash, readHash, serverHash);
  const hashSlug = safeDecode(hash.slice(1));
  const category = picked ?? categories.find((c) => c.slug === hashSlug)?.id ?? "all";
  const view = pickedView ?? (hashSlug === "favorites" ? "favorites" : "all");

  // The other pages link here as /#search (tab bar), /#search=<text> (their
  // search field, on Enter) and /#cart.
  useEffect(() => {
    const target = window.location.hash;
    const searched = target.startsWith("#search=") ? safeDecode(target.slice(8)) : null;
    if (target !== "#search" && target !== "#cart" && searched === null) return;
    window.history.replaceState(null, "", "/");
    // After the first paint, like the focus: the typed text then filters the menu.
    if (searched) requestAnimationFrame(() => setQuery(searched));
    if (target.startsWith("#search")) focusSearch();
    else cartRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  function focusSearch() {
    // The search field is the first input in the register area.
    const input = registerRef.current?.querySelector("input");
    input?.scrollIntoView({ behavior: "smooth", block: "center" });
    input?.focus({ preventScroll: true });
  }

  const selectCategory = (id: string) => {
    setCategory(id);
    setView("all");
    setShown(PAGE);
    panelRef.current?.scrollTo({ top: 0 });
    const slug = categories.find((c) => c.id === id)?.slug;
    window.history.replaceState(null, "", slug ? `/#${slug}` : "/");
  };

  const search = (text: string) => {
    // A grocery search looks through the whole shop, not only the open category.
    if (division === "store" && text.trim() && category !== "all") selectCategory("all");
    setShown(PAGE);
    setQuery(text);
  };

  const term = query.trim().toLowerCase();
  const listed = items.filter(
    (item) =>
      (category === "all" || item.categoryIds.includes(category)) &&
      (view !== "popular" || item.isFeatured) &&
      (view !== "favorites" || favorites.includes(item.offeringId)),
  );
  const visible = term ? searchItems(listed, term) : listed;
  // The Store's home, once it is big: a short pick from each category.
  const sections =
    division === "store" && category === "all" && view === "all" && !term
      ? shopSections(items, categories, PICK)
      : null;

  /** A banner's button: its dish, or its category (when it still has dishes on the menu). */
  const bannerTarget = (banner: MenuBanner) =>
    banner.offeringId
      ? { item: items.find((i) => i.offeringId === banner.offeringId) }
      : { category: categories.find((c) => c.slug === banner.categorySlug) };
  const openBanner = (banner: MenuBanner) => {
    const target = bannerTarget(banner);
    if (target.item) setOpen(target.item);
    else if (target.category) selectCategory(target.category.id);
  };
  const showBanners = banners.length > 0 && category === "all" && view === "all" && !term;

  const showFavorites = () => {
    setCategory("all");
    setView("favorites");
    window.history.replaceState(null, "", "/");
  };

  const favorite = (item: CatalogueItem) => {
    // The filled heart is the confirmation; no pop-up.
    toggleFavorite(item.offeringId);
  };

  /** The round + button: adds in one tap, or opens the options when there is a choice to make. */
  const add = async (item: CatalogueItem) => {
    const itemGroups = groups[item.offeringId] ?? [];
    if (!addsDirectly(item, itemGroups)) {
      setOpen(item);
      return;
    }
    const result = await cartRequest({
      action: "add",
      offeringId: item.offeringId,
      variantId: item.variants[0]!.variantId,
      quantity: 1,
      modifierIds: [],
    });
    flash(
      result.ok
        ? {
            kind: "added",
            name: item.name,
            detail: variantLabel(item, item.variants[0]!.variantId) ?? undefined,
            quantity: 1,
            cents: item.fromPriceCents,
            imageUrl: item.imageUrl,
          }
        : { kind: "problem", message: result.message },
    );
  };

  const closeDialog = () => {
    setOpen(null);
    // /menu/<slug> and /products/<slug> become the menu once the item is closed.
    if (window.location.pathname !== "/") window.history.replaceState(null, "", "/");
  };

  const count = cart?.count ?? 0;

  const tile = (item: CatalogueItem) => {
    const soldOut = !item.variants.some((v) => v.isAvailable);
    const saved = favorites.includes(item.offeringId);
    const only = item.variants.length === 1 ? item.variants[0] : undefined;
    return (
      <div key={item.offeringId} className={styles.tileWrap} data-division={item.division}>
        <ProductTile
          name={item.name}
          priceCents={item.fromPriceCents}
          compareAtCents={item.fromWasCents ?? undefined}
          offer={soldOut ? undefined : (item.offerLabel ?? undefined)}
          fromPrice={item.variants.length > 1}
          detail={only && item.orderableOnline ? (variantLabel(item, only.variantId) ?? undefined) : undefined}
          unit={item.orderableOnline ? undefined : only?.unit}
          note={item.orderableOnline ? (only?.left ? `Only ${only.left} left` : undefined) : "In store only"}
          popular={item.isFeatured}
          soldOut={soldOut}
          photo={
            item.imageUrl ? (
              // Storage images are already sized (900px WebP).
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.imageUrl} alt="" loading="lazy" width={450} height={450} />
            ) : undefined
          }
          placeholderIcon={<CategoryIcon name={iconFor(item)} division={item.division} />}
          onSelect={() => setOpen(item)}
        />
        <button
          type="button"
          className={styles.heart}
          aria-pressed={saved}
          aria-label={`Save ${item.name} to Favorites`}
          onClick={() => favorite(item)}
        >
          <Heart aria-hidden="true" />
        </button>
        {soldOut || !item.orderableOnline ? null : (
          <button type="button" className={styles.add} aria-label={`Add ${item.name}`} onClick={() => void add(item)}>
            <Plus aria-hidden="true" />
          </button>
        )}
      </div>
    );
  };

  return (
    <SignInProvider google={links.googleSignIn} turnstileSiteKey={links.turnstileSiteKey} marketUrl={links.marketplace}>
      <div className={styles.page}>
        <KitchenSidebar
          division={division}
          categories={categories}
          selected={view === "favorites" ? "favorites" : category === "all" ? "home" : category}
          onCategory={selectCategory}
          onFavorites={showFavorites}
        />

        <div ref={registerRef} className={`theme-pos ${styles.register}`}>
          {/* The top bar runs the full width, over the dishes and the cart (ADR-049 §7). */}
          <KitchenTopBar links={links} query={query} onQuery={search} />
          <div className={styles.main}>
            <section className={styles.menuPanel} aria-label={words.region}>
              <h1 className="sr-only">{words.title}</h1>
              <div className={styles.chipBar}>
                <Chip icon={<LayoutGrid />} pressed={view === "all"} onClick={() => setView("all")}>
                  All<span className={styles.wideOnly}> Items</span>
                </Chip>
                <Chip icon={<Star />} pressed={view === "popular"} onClick={() => setView("popular")}>
                  Popular
                </Chip>
                <Chip icon={<Heart />} pressed={view === "favorites"} onClick={showFavorites}>
                  Favorites
                </Chip>
                <p className={styles.status} data-state={status.state}>
                  <span aria-hidden="true" />
                  {status.text}
                </p>
              </div>
              <div ref={panelRef} className={styles.menuScroll}>
                {showBanners ? (
                  <MenuBanners
                    banners={banners}
                    onOpen={openBanner}
                    canOpen={(banner) => {
                      const target = bannerTarget(banner);
                      return Boolean(target.item ?? target.category);
                    }}
                  />
                ) : null}
                {sections ? (
                  sections.map((section) => (
                    <section
                      key={section.id ?? "more"}
                      className={styles.shelf}
                      aria-labelledby={`shelf-${section.id}`}
                    >
                      <h2 id={`shelf-${section.id}`}>{section.name}</h2>
                      {section.id && section.total > section.items.length ? (
                        <button
                          type="button"
                          aria-label={`See all ${section.name}`}
                          onClick={() => selectCategory(section.id!)}
                        >
                          See all {section.total}
                        </button>
                      ) : null}
                      <div className={styles.tiles}>{section.items.map(tile)}</div>
                    </section>
                  ))
                ) : visible.length === 0 ? (
                  <p className={styles.empty}>
                    {items.length === 0
                      ? words.unavailable
                      : view === "favorites" && !term
                        ? words.noFavorites
                        : words.noMatch}
                  </p>
                ) : (
                  <div className={styles.tiles}>{visible.slice(0, shown).map(tile)}</div>
                )}
                {!sections && visible.length > shown ? (
                  <button type="button" className={styles.showMore} onClick={() => setShown(shown + PAGE)}>
                    Show more
                  </button>
                ) : null}
              </div>
            </section>
          </div>

          <KitchenCart
            ref={cartRef}
            division={division}
            cart={cart}
            onProblem={(message) => flash({ kind: "problem", message })}
          />
        </div>

        {/* Phones: the app-style tab bar (UI_UX §5.4) replaces the sidebar links. */}
        <KitchenTabBar
          active={category === "all" && view === "all" && !term ? "home" : null}
          count={count}
          onHome={() => {
            selectCategory("all");
            setQuery("");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          onSearch={focusSearch}
          onCart={() => cartRef.current?.scrollIntoView({ behavior: "smooth" })}
        />

        {count > 0 ? (
          <button
            type="button"
            className={styles.viewCart}
            onClick={() => cartRef.current?.scrollIntoView({ behavior: "smooth" })}
          >
            View cart · {count} {count === 1 ? "item" : "items"}
          </button>
        ) : null}

        <ItemDialog
          item={open}
          groups={open ? (groups[open.offeringId] ?? []) : []}
          onClose={closeDialog}
          onAdded={(added) => {
            if (open) flash({ kind: "added", name: open.name, imageUrl: open.imageUrl, ...added });
            closeDialog();
          }}
        />
        {region}
      </div>
    </SignInProvider>
  );
}
