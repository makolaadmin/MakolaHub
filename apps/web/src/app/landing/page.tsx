import type { Metadata } from "next";
import { LocationMapProvider } from "@/components/location/LocationMap";
import { shopSchedule } from "@/lib/shop/shop";
import { getShop } from "@/lib/shop/shop-server";
import { shownMiddle } from "@/lib/landing/landing";
import { getLanding, landingCategories, landingPlaces } from "@/lib/landing/landing-server";
import { AdvertFlyers, AdvertPopup } from "@/components/adverts/Adverts";
import { listLiveAdverts } from "@/lib/adverts/adverts-server";
import { heroVideo } from "./content";
import { HeroVideo } from "./_components/HeroVideo";
import { Hero, MiddlePart } from "./_components/LandingBody";
import { MarketFooter, MarketHeader } from "./_components/MarketChrome";
import { ScrollReveal } from "./_components/ScrollReveal";
import styles from "./landing.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const { title, description } = (await getLanding()).sections.search;
  return { title, description };
}

/** The main site's page: its words, pictures, links and order are set in Admin → Landing page (ADR-149). */
export default async function LandingPage() {
  const [landing, categories, shop, adverts] = await Promise.all([
    getLanding(),
    landingCategories(),
    getShop(),
    listLiveAdverts("landing"),
  ]);
  const props = { landing, categories, places: landingPlaces() };

  return (
    <LocationMapProvider shop={shop} schedule={shopSchedule(shop)}>
      <MarketHeader />

      <main>
        <Hero
          {...props}
          video={
            <HeroVideo className={styles.heroVideo!} rawClassName={styles.isRawVideo!} sources={heroVideo.sources} />
          }
        />

        {/* Flyers (ADR-136): nothing at all when none is on. */}
        {adverts.flyers.length > 0 ? (
          <div className={`${styles.container} ${styles.advertFlyers}`}>
            <AdvertFlyers flyers={adverts.flyers} />
          </div>
        ) : null}

        {shownMiddle(landing.sections).map((part) => (
          <MiddlePart key={part} part={part} {...props} />
        ))}
      </main>

      <MarketFooter />
      <ScrollReveal />
      <AdvertPopup advert={adverts.popup} />
    </LocationMapProvider>
  );
}
