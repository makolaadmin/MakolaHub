import Image from "next/image";
import { getAppUrl } from "@makola/config";
import { googleSignInEnabled } from "@/lib/auth/google-callback";
import { turnstileSiteKey } from "@/lib/security/turnstile";
import {
  business,
  categoriesSection,
  browseMenu,
  footer,
  hero,
  hoursDisplay,
  marketSection,
  MEDIA,
  pickupNote,
  productsSection,
} from "./content";
import { CategoryGrid } from "./_components/CategoryGrid";
import { CurrentYear } from "./_components/CurrentYear";
import { SearchForm } from "./_components/HeaderControls";
import { LocationMapProvider, MapLink } from "@/components/location/LocationMap";
import { CartButton } from "@/components/storefront/CartButton";
import { listOnlineCatalogue, type CatalogueItem } from "@/lib/catalogue/catalogue";
import { HeroVideo } from "./_components/HeroVideo";
import { AccountMenu, BrowseMenu } from "./_components/HeaderMenus";
import { PhoneIcon, PinIcon } from "./_components/icons";
import { LandingProvider } from "./_components/LandingProvider";
import { MainNav } from "./_components/MainNav";
import { OpenStatus } from "./_components/OpenStatus";
import { computeOpenStatus, zonedDayAndMinutes } from "./open-status";
import { ProductFilters, ProductGrid } from "./_components/ProductGrid";
import { ResetLink } from "./_components/ResetLink";
import { ScrollReveal } from "./_components/ScrollReveal";
import { StickyHeader } from "./_components/StickyHeader";
import styles from "./landing.module.css";

function Logo() {
  // No aria-label: the visible name is the accessible name (WCAG 2.5.3).
  return (
    <a className={styles.logo} href="#">
      <span className={styles.logoMark} aria-hidden="true">
        M
      </span>
      <span className={styles.logoName}>
        {business.name}
        <small>{business.tagline}</small>
      </span>
    </a>
  );
}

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
  const items = await catalogue();
  const restaurantUrl = getAppUrl("kitchen");
  const groceriesUrl = getAppUrl("store");
  const { day, minutes } = zonedDayAndMinutes(new Date(), business.timeZone);
  const status = computeOpenStatus(day, minutes);
  const browseItems = browseMenu.items.map((item) => ({
    label: item.label,
    icon: item.icon,
    href: typeof item.href === "string" ? item.href : getAppUrl(item.href.app),
  }));

  return (
    <LandingProvider>
      <LocationMapProvider>
        <div className={styles.topline}>
          <div className={`${styles.wide} ${styles.toplineInner}`}>
            <a href={business.phoneHref}>
              <PhoneIcon />
              Call us {business.phoneDisplay}
            </a>
            <OpenStatus initial={status} />
          </div>
        </div>

        <StickyHeader>
          <header className={styles.header}>
            <div className={styles.headRow}>
              <div className={`${styles.wide} ${styles.head}`}>
                <Logo />
                <SearchForm menuUrl={restaurantUrl} />
                <div className={styles.headActions}>
                  <AccountMenu google={googleSignInEnabled()} turnstileSiteKey={turnstileSiteKey()} />
                  <CartButton className={styles.cart} rich />
                </div>
              </div>
            </div>
            <div className={styles.navRow}>
              <div className={`${styles.wide} ${styles.navInner}`}>
                <BrowseMenu label={browseMenu.label} items={browseItems} />
                <MainNav restaurantUrl={restaurantUrl} groceriesUrl={groceriesUrl} />
                <MapLink className={styles.pickup}>
                  <PinIcon />
                  <span>
                    <strong>{pickupNote.lead}</strong> · {pickupNote.place}
                  </span>
                </MapLink>
              </div>
            </div>
          </header>
        </StickyHeader>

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

        <footer className={styles.footer} id="footer">
          <div className={styles.container}>
            <div className={styles.footerMain} id="visit" data-reveal="up">
              <div className={styles.footerBrand}>
                <Logo />
                <p>{business.footerTagline}</p>
              </div>
              <div className={styles.footerCol}>
                <h3>{footer.visitTitle}</h3>
                <ul className={styles.footerList}>
                  <li>
                    <MapLink>
                      <PinIcon />
                      <span>
                        {business.addressLines[0]}
                        <br />
                        {business.addressLines[1]}
                      </span>
                    </MapLink>
                  </li>
                  <li>
                    <a href={business.phoneHref}>
                      <PhoneIcon />
                      <span>{business.phoneDisplay}</span>
                    </a>
                  </li>
                </ul>
              </div>
              <div className={styles.footerCol}>
                <h3>{footer.hoursTitle}</h3>
                <dl className={styles.hours}>
                  {hoursDisplay.map((row) => (
                    <div key={row.days}>
                      <dt>{row.days}</dt>
                      <dd>{row.hours}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <div className={styles.footerCol}>
                <h3>{footer.exploreTitle}</h3>
                <div className={styles.footerLinks}>
                  <a href={restaurantUrl}>Makola Kitchen</a>
                  <a href={groceriesUrl}>Makola Store</a>
                  {footer.explore.map((link) => (
                    <a key={link.label} href={link.href}>
                      {link.label}
                    </a>
                  ))}
                </div>
              </div>
            </div>
            <div className={styles.copyright}>
              <span>
                &copy; <CurrentYear initial={new Date().getFullYear()} /> {business.name}
              </span>
              <span className={styles.legal}>
                <a href="/faq">FAQ</a>
                <a href="/privacy">Privacy notice</a>
                <a href="/terms">Terms of service</a>
              </span>
              <span>{footer.madeWith}</span>
            </div>
          </div>
        </footer>
        <ScrollReveal />
      </LocationMapProvider>
    </LandingProvider>
  );
}
