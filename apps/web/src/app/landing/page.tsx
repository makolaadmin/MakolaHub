import Image from "next/image";
import { getAppUrl } from "@makola/config";
import { categoriesSection, hero, marketSection, MEDIA, productsSection } from "./content";
import { CategoryGrid } from "./_components/CategoryGrid";
import { LocationMapProvider } from "@/components/location/LocationMap";
import { shopSchedule } from "@/lib/shop/shop";
import { getShop } from "@/lib/shop/shop-server";
import { listOnlineCatalogue, type CatalogueItem } from "@/lib/catalogue/catalogue";
import { HeroVideo } from "./_components/HeroVideo";
import { LandingProvider } from "./_components/LandingProvider";
import { MarketFooter, MarketHeader } from "./_components/MarketChrome";
import { ProductFilters, ProductGrid } from "./_components/ProductGrid";
import { ResetLink } from "./_components/ResetLink";
import { ScrollReveal } from "./_components/ScrollReveal";
import styles from "./landing.module.css";

/** Market favorites show a short pick per division; the full menus live on kitchen. and store. */
const PER_DIVISION = 4;

function favorites(items: CatalogueItem[]): CatalogueItem[] {
  // Stable sort: items with a photo first, otherwise the catalogue's own order.
  const withPhotosFirst = [...items].sort((a, b) => Number(!a.imageUrl) - Number(!b.imageUrl));
  const kitchen = withPhotosFirst.filter((i) => i.division === "kitchen").slice(0, PER_DIVISION);
  const store = withPhotosFirst.filter((i) => i.division === "store").slice(0, PER_DIVISION);
  return [...kitchen, ...store];
}

/** The catalogue, or nothing if it cannot be read: the page must still render. */
async function catalogue(): Promise<CatalogueItem[]> {
  try {
    return favorites(await listOnlineCatalogue());
  } catch (error) {
    console.error("landing: catalogue unavailable", error);
    return [];
  }
}

export default async function LandingPage() {
  const [items, shop] = await Promise.all([catalogue(), getShop()]);
  const restaurantUrl = getAppUrl("kitchen");
  const groceriesUrl = getAppUrl("store");

  return (
    <LandingProvider>
      <LocationMapProvider shop={shop} schedule={shopSchedule(shop)}>
        <MarketHeader />

        <main>
          <section className={styles.hero}>
            {/* The poster is the largest paint, so it is preloaded at high priority. */}
            <Image
              className={styles.heroPoster}
              src={hero.video.poster}
              alt=""
              fill
              preload
              fetchPriority="high"
              sizes="100vw"
              data-hero-poster=""
            />
            <HeroVideo className={styles.heroVideo!} rawClassName={styles.isRawVideo!} sources={hero.video.sources} />
            <div className={`${styles.container} ${styles.heroContent}`}>
              <div className={styles.eyebrow}>{hero.eyebrow}</div>
              <h1>
                {hero.titleLead}
                <span>{hero.titleAccent}</span>
              </h1>
              <p>{hero.body}</p>
              <div className={styles.actions}>
                <a className={`${styles.btn} ${styles.btnPrimary}`} href={groceriesUrl}>
                  {hero.primaryLabel}
                </a>
                <a className={`${styles.btn} ${styles.btnSecondary}`} href={restaurantUrl}>
                  {hero.secondaryLabel}
                </a>
              </div>
            </div>
          </section>

          <section className={styles.section} id="categories">
            <div className={styles.container}>
              <div className={styles.sectionHead} data-reveal="up">
                <div>
                  <h2>{categoriesSection.title}</h2>
                </div>
                <ResetLink href="#products">{categoriesSection.viewAll}</ResetLink>
              </div>
              <CategoryGrid />
            </div>
          </section>

          <section className={`${styles.section} ${styles.featured}`} id="products">
            <div className={styles.container}>
              <div className={styles.sectionHead} data-reveal="up">
                <div>
                  <h2>{productsSection.title}</h2>
                </div>
                <ResetLink href="#products">{productsSection.viewAll}</ResetLink>
              </div>
              <ProductFilters />
              <ProductGrid items={items} />
            </div>
          </section>

          <section className={styles.marketWrap} id="market">
            <div className={styles.container}>
              <div className={styles.marketBanner} data-reveal="up">
                <div className={styles.marketCopy}>
                  <div className={styles.eyebrow}>{marketSection.eyebrow}</div>
                  <h2>{marketSection.title}</h2>
                  <p>{marketSection.body}</p>
                  <a className={`${styles.btn} ${styles.btnPrimary}`} href={marketSection.cta.href}>
                    {marketSection.cta.label}
                  </a>
                </div>
                <div className={styles.marketImage}>
                  <Image
                    src={`${MEDIA}/${marketSection.image}`}
                    alt={marketSection.alt}
                    fill
                    sizes="(max-width: 1000px) 100vw, 620px"
                  />
                </div>
              </div>
            </div>
          </section>
        </main>

        <MarketFooter />
        <ScrollReveal />
      </LocationMapProvider>
    </LandingProvider>
  );
}
