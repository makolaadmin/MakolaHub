"use client";

import { useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Heart, Plus, Star } from "lucide-react";
import { ProductTile } from "@makola/ui/pos";
import type { CatalogueCategory, CatalogueItem, MenuBanner, ModifierGroup } from "@/lib/catalogue/catalogue";
import { variantLabel } from "@/lib/catalogue/shop";
import { safeDecode } from "@/lib/safe-decode";
import { useFlash } from "@/components/storefront/AddedFlash";
import { cartRequest } from "@/components/storefront/cart-client";
import { CategoryIcon } from "./CategoryIcon";
import { favoritesServerSnapshot, favoritesSnapshot, subscribeFavorites, toggleFavorite } from "./favorites";
import { addsDirectly, pairsFor } from "@/lib/catalogue/pairs";
import { ItemDialog } from "./ItemDialog";
import { KitchenSidebar } from "./KitchenSidebar";
import { MenuBanners } from "./MenuBanners";
import { AdvertFlyers } from "@/components/adverts/Adverts";
import type { LiveAdvert } from "@/lib/adverts/adverts";
import styles from "./kitchen.module.css";

interface Props {
  items: CatalogueItem[];
  categories: CatalogueCategory[];
  groups: Record<string, ModifierGroup[]>;
  banners: MenuBanner[];
  /** Flyers on the Kitchen menu (ADR-136), above the dishes with the banners. */
  flyers: readonly LiveAdvert[];
  openSlug: string | null;
}

/** Tiles drawn at a time. */
const PAGE = 60;

function subscribeHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}
const readHash = () => window.location.hash;
const serverHash = () => "";

/** The Kitchen's menu: its categories, the dishes, and the window of the one that is open. */
export function KitchenRegister({ items, categories, groups, banners, flyers, openSlug }: Props) {
  const { flash, region } = useFlash("Added to your order");
  // null follows the URL hash (#<category-slug>); a tap in the sidebar overrides it.
  const [picked, setCategory] = useState<string | null>(null);
  const [pickedView, setView] = useState<"all" | "popular" | "favorites" | null>(null);
  const favorites = useSyncExternalStore(subscribeFavorites, favoritesSnapshot, favoritesServerSnapshot);
  const [open, setOpen] = useState<CatalogueItem | null>(() => items.find((i) => i.slug === openSlug) ?? null);
  /** How many tiles are drawn; "Show more" adds a page. */
  const [shown, setShown] = useState(PAGE);
  const top = useRef<HTMLDivElement>(null);
  const pairs = useMemo(() => (open ? pairsFor(open, items, groups) : []), [open, items, groups]);

  const iconByCategory = useMemo(() => new Map(categories.map((c) => [c.id, c.icon])), [categories]);
  const iconFor = (item: CatalogueItem) =>
    iconByCategory.get(item.categoryIds.find((id) => iconByCategory.has(id)) ?? "");

  // Category links from the landing page arrive as #<slug>.
  const hash = useSyncExternalStore(subscribeHash, readHash, serverHash);
  const hashSlug = safeDecode(hash.slice(1));
  const category = picked ?? categories.find((c) => c.slug === hashSlug)?.id ?? "all";
  const view = pickedView ?? (hashSlug === "favorites" ? "favorites" : "all");

  /** Shows another part of the menu, from its start. */
  const show = (nextCategory: string, nextView: "all" | "popular" | "favorites") => {
    setCategory(nextCategory);
    setView(nextView);
    setShown(PAGE);
    const slug = nextView === "favorites" ? "favorites" : categories.find((c) => c.id === nextCategory)?.slug;
    window.history.replaceState(null, "", slug ? `/#${slug}` : "/");
    // Further down the page, the new dishes would start out of sight above.
    if ((top.current?.getBoundingClientRect().top ?? 0) < 0) {
      top.current?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  };

  const visible = items.filter(
    (item) =>
      (category === "all" || item.categoryIds.includes(category)) &&
      (view !== "popular" || item.isFeatured) &&
      (view !== "favorites" || favorites.includes(item.offeringId)),
  );
  const title =
    view === "favorites"
      ? "Favorites"
      : (categories.find((c) => c.id === category)?.name ?? (view === "popular" ? "Popular dishes" : "All dishes"));

  /** A banner's button: its dish, or its category (when it still has dishes on the menu). */
  const bannerTarget = (banner: MenuBanner) =>
    banner.offeringId
      ? { item: items.find((i) => i.offeringId === banner.offeringId) }
      : { category: categories.find((c) => c.slug === banner.categorySlug) };
  const openBanner = (banner: MenuBanner) => {
    const target = bannerTarget(banner);
    if (target.item) setOpen(target.item);
    else if (target.category) show(target.category.id, "all");
  };
  const showBanners = banners.length > 0 && category === "all" && view === "all";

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
            imageUrl: item.imageUrl,
          }
        : { kind: "problem", message: result.message },
    );
  };

  const closeDialog = () => {
    setOpen(null);
    // /menu/<slug> becomes the menu once the dish is closed.
    if (window.location.pathname !== "/") window.history.replaceState(null, "", "/");
  };

  const tile = (item: CatalogueItem) => {
    const soldOut = !item.variants.some((v) => v.isAvailable);
    const saved = favorites.includes(item.offeringId);
    const only = item.variants.length === 1 ? item.variants[0] : undefined;
    return (
      <div key={item.offeringId} className={styles.tileWrap}>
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
          placeholderIcon={<CategoryIcon name={iconFor(item)} division="kitchen" />}
          onSelect={() => setOpen(item)}
        />
        <button
          type="button"
          className={styles.heart}
          aria-pressed={saved}
          aria-label={`Save ${item.name} to Favorites`}
          // The filled heart is the confirmation; no pop-up.
          onClick={() => toggleFavorite(item.offeringId)}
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

  const chip = (of: "popular" | "favorites", label: string, icon: ReactNode) => (
    <button
      type="button"
      className={styles.chip}
      aria-pressed={view === of}
      // A second press goes back to every dish.
      onClick={() => show(of === "favorites" ? "all" : category, view === of ? "all" : of)}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div className={styles.page} ref={top}>
      <div className={styles.head}>
        <h1>{title}</h1>
        <div className={styles.chips}>
          {chip("popular", "Popular", <Star aria-hidden="true" />)}
          {chip("favorites", "Favorites", <Heart aria-hidden="true" />)}
        </div>
      </div>

      <KitchenSidebar
        categories={categories}
        selected={view === "all" ? category : category === "all" ? null : category}
        onSelect={(id) => show(id, "all")}
      />

      <section className={`theme-pos ${styles.dishes}`} aria-label="Dishes">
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
        {category === "all" && view === "all" ? <AdvertFlyers flyers={flyers} className={styles.flyers} /> : null}
        {visible.length === 0 ? (
          <p className={styles.empty}>
            {items.length === 0
              ? "The menu is not available right now. Please check back soon."
              : view === "favorites"
                ? "No favorites yet. Tap the heart on a dish to save it here."
                : "No popular dishes here."}
          </p>
        ) : (
          <div className={styles.tiles}>{visible.slice(0, shown).map(tile)}</div>
        )}
        {visible.length > shown ? (
          <button type="button" className={styles.showMore} onClick={() => setShown(shown + PAGE)}>
            Show more
          </button>
        ) : null}
      </section>

      <ItemDialog
        item={open}
        groups={open ? (groups[open.offeringId] ?? []) : []}
        pairs={pairs}
        onClose={closeDialog}
        onAdded={(added) => {
          if (open) flash({ kind: "added", name: open.name, imageUrl: open.imageUrl, ...added });
          closeDialog();
        }}
      />
      {region}
    </div>
  );
}
