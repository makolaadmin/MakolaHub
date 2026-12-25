import Image from "next/image";
import { MEDIA } from "@/app/landing/content";
import type { CatalogueItem, MenuBanner } from "@/lib/catalogue/catalogue";
import { productPath } from "@/lib/catalogue/paths";
import { isOnOffer } from "@/lib/catalogue/store-shop";
import { inCategory, loadStore, type StoreCategory } from "@/components/store/load";
import { Shelf } from "@/components/store/Shelf";
import { StoreFrame } from "@/components/store/StoreFrame";
import { PageBody } from "@/components/store/StorePage";
import styles from "@/components/store/store.module.css";

/** Products on a home shelf; View all opens the rest. */
const ON_SHELF = 10;

/** Where a banner's button goes, when its product or category is still in the shop. */
function bannerHref(banner: MenuBanner, items: readonly CatalogueItem[], categories: readonly StoreCategory[]) {
  const item = banner.offeringId ? items.find((i) => i.offeringId === banner.offeringId) : undefined;
  if (item) return productPath("store", item.slug);
  const category = banner.categorySlug ? categories.find((c) => c.slug === banner.categorySlug) : undefined;
  return category ? `/category/${category.slug}` : null;
}

function Hero({ banners, items, categories }: Awaited<ReturnType<typeof loadStore>>) {
  const [lead, ...side] = banners;
  if (!lead) {
    return (
      <section className={styles.hero} aria-labelledby="store-hero">
        <div className={styles.heroCopy}>
          <h1 id="store-hero">African groceries, ready for pickup</h1>
          <p>Order online and collect at 9051 West Bellfort Ave.</p>
          <a className={styles.primaryButton} href="/shop">
            Shop all groceries
          </a>
        </div>
        <div className={styles.heroPhoto}>
          <Image src={`${MEDIA}/chips.jpg`} alt="" fill sizes="(max-width: 900px) 100vw, 50vw" preload />
        </div>
      </section>
    );
  }
  const href = bannerHref(lead, items, categories);
  return (
    <section className={styles.banners} aria-label="Offers">
      <h1 className={styles.srOnly}>Makola Store</h1>
      <div className={styles.bannerLead}>
        {lead.imageUrl ? (
          // Storage images are already sized (WebP).
          // eslint-disable-next-line @next/next/no-img-element
          <img src={lead.imageUrl} alt="" />
        ) : null}
        <div className={styles.bannerCopy}>
          <h2>{lead.title}</h2>
          {lead.body ? <p>{lead.body}</p> : null}
          {href && lead.buttonLabel ? (
            <a className={styles.primaryButton} href={href}>
              {lead.buttonLabel}
            </a>
          ) : null}
        </div>
      </div>
      {side.length > 0 ? (
        <div className={styles.bannerSide}>
          {side.map((banner) => {
            const to = bannerHref(banner, items, categories);
            return (
              <div key={banner.id} className={styles.bannerSmall}>
                {banner.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={banner.imageUrl} alt="" />
                ) : null}
                <div className={styles.bannerCopy}>
                  <h2>{banner.title}</h2>
                  {banner.body ? <p>{banner.body}</p> : null}
                  {to && banner.buttonLabel ? (
                    <a className={styles.bannerLink} href={to}>
                      {banner.buttonLabel}
                    </a>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

/**
 * The Store's first home (ADR-101): banners, the categories, and a shelf for each.
 * Not routed since ADR-104 §4, when `/` became the whole shop; kept for when the
 * Store's home is built again inside the marketplace's frame.
 */
export async function StoreHome() {
  const data = await loadStore();
  const { items, categories } = data;
  const offers = items.filter(isOnOffer);
  const known = new Set(categories.map((c) => c.id));
  const loose = items.filter((i) => !i.categoryIds.some((id) => known.has(id)));
  return (
    <StoreFrame>
      <PageBody>
        <Hero {...data} />

        {categories.length > 0 ? (
          <section className={styles.tilesSection} aria-labelledby="store-categories">
            <div className={styles.rowHead}>
              <h2 id="store-categories">Shop by category</h2>
              <a className={styles.viewAll} href="/shop">
                All groceries
              </a>
            </div>
            <ul className={styles.tiles}>
              {categories.map((category) => (
                <li key={category.id}>
                  <a className={styles.tile} href={`/category/${category.slug}`}>
                    <span className={styles.tilePhoto} aria-hidden="true">
                      {category.tileUrl ? (
                        // Storage images are already sized (900px WebP).
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={category.tileUrl} alt="" width={240} height={240} loading="lazy" />
                      ) : (
                        category.name.charAt(0)
                      )}
                    </span>
                    <span className={styles.tileName}>{category.name}</span>
                    <span className={styles.tileCount}>
                      {category.count} {category.count === 1 ? "product" : "products"}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {items.length === 0 ? (
          <p className={styles.emptyShelf}>Nothing is available online right now. Please check back soon.</p>
        ) : null}

        {offers.length > 0 ? (
          <Shelf title="On offer" href="/shop?offer=1" items={offers.slice(0, ON_SHELF)} total={offers.length} />
        ) : null}
        {categories.map((category) => {
          const own = inCategory(items, category.id);
          return (
            <Shelf
              key={category.id}
              id={category.slug}
              title={category.name}
              href={`/category/${category.slug}`}
              items={own.slice(0, ON_SHELF)}
              total={own.length}
            />
          );
        })}
        {loose.length > 0 ? (
          <Shelf
            title={categories.length > 0 ? "More groceries" : "Groceries"}
            href="/shop"
            items={loose.slice(0, ON_SHELF)}
            total={loose.length}
          />
        ) : null}
      </PageBody>
    </StoreFrame>
  );
}
