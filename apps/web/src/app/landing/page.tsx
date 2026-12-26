import Image from "next/image";
import { Check, Star } from "lucide-react";
import { getAppUrl } from "@makola/config";
import { categoriesSection, hero, marketSection, MEDIA, productsSection } from "./content";
import { CategoryGrid } from "./_components/CategoryGrid";
import { Favorites, type FavoriteCategory } from "./_components/Favorites";
import { LocationMapProvider } from "@/components/location/LocationMap";
import { shopSchedule } from "@/lib/shop/shop";
import { getShop } from "@/lib/shop/shop-server";
import { listCategories, listOnlineCatalogue } from "@/lib/catalogue/catalogue";
import { AdvertFlyers, AdvertPopup } from "@/components/adverts/Adverts";
import { listLiveAdverts } from "@/lib/adverts/adverts-server";
import { HeroVideo } from "./_components/HeroVideo";
import { MarketFooter, MarketHeader } from "./_components/MarketChrome";
import { ScrollReveal } from "./_components/ScrollReveal";
import styles from "./landing.module.css";

/** The favorite categories that are on show and have something in them, or none if they cannot be read: the page must still render. */
async function favorites(): Promise<FavoriteCategory[]> {
  try {
    const [items, kitchen, store] = await Promise.all([
      listOnlineCatalogue(),
      listCategories("kitchen"),
      listCategories("store"),
    ]);
    return productsSection.items.flatMap(({ division, slug, image }) => {
      const category = [...kitchen, ...store].find((c) => c.division === division && c.slug === slug);
      const own = category ? items.filter((i) => i.categoryIds.includes(category.id)) : [];
      if (!category || own.length === 0) return [];
      const itemPhoto = image ? null : (own.find((i) => i.imageUrl)?.imageUrl ?? null);
      return [{ division, slug, image, name: category.name, imageUrl: category.imageUrl ?? itemPhoto }];
    });
  } catch (error) {
    console.error("landing: catalogue unavailable", error);
    return [];
  }
}

export default async function LandingPage() {
  const [categories, shop, adverts] = await Promise.all([favorites(), getShop(), listLiveAdverts("landing")]);
  const restaurantUrl = getAppUrl("kitchen");
  const groceriesUrl = getAppUrl("store");

  return (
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

        {/* Flyers (ADR-136): nothing at all when none is on. */}
        {adverts.flyers.length > 0 ? (
          <div className={`${styles.container} ${styles.advertFlyers}`}>
            <AdvertFlyers flyers={adverts.flyers} />
          </div>
        ) : null}

        <section className={styles.section} id="categories">
          <div className={styles.container}>
            <div className={styles.sectionHead} data-reveal="up">
              <div>
                <h2>{categoriesSection.title}</h2>
              </div>
            </div>
            <CategoryGrid />
          </div>
        </section>

        <section className={`${styles.section} ${styles.featured}`} id="products">
          <div className={styles.container}>
            <div className={styles.favoritesHead} data-reveal="up">
              <span className={styles.favoritesIcon}>
                <Star aria-hidden="true" />
              </span>
              <div>
                <h2>{productsSection.title}</h2>
                <p>{productsSection.line}</p>
              </div>
            </div>
            <Favorites categories={categories} />
          </div>
        </section>

        <section className={styles.marketWrap} id="market">
          <div className={styles.container}>
            <div className={styles.marketBanner} data-reveal="up">
              <div className={styles.marketCopy}>
                <h2>{marketSection.title}</h2>
                <ul className={styles.marketPoints}>
                  {marketSection.points.map((point) => (
                    <li key={point}>
                      <Check aria-hidden="true" />
                      {point}
                    </li>
                  ))}
                </ul>
                <a
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  href={getAppUrl("kitchen", `/#${marketSection.cta.anchor}`)}
                >
                  {marketSection.cta.label}
                </a>
              </div>
              <div className={styles.marketImage}>
                <Image
                  src={`${MEDIA}/${marketSection.image}`}
                  alt={marketSection.alt}
                  fill
                  sizes="(max-width: 1000px) 100vw, 690px"
                />
              </div>
            </div>
          </div>
        </section>
      </main>

      <MarketFooter />
      <ScrollReveal />
      <AdvertPopup advert={adverts.popup} />
    </LocationMapProvider>
  );
}
