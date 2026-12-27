import Image from "next/image";
import type { ReactNode } from "react";
import { Check, ChefHat, ShoppingBasket, Star } from "lucide-react";
import {
  cardViews,
  pictureSrc,
  resolveLinks,
  type CardView,
  type Landing,
  type LandingCategory,
  type MiddleKey,
  type Places,
  type ResolvedLink,
} from "@/lib/landing/landing";
import { favoritesWords, heroVideo } from "../content";
import { Photo } from "./Photo";
import { Slideshow } from "./Slideshow";
import styles from "../landing.module.css";

/**
 * The landing page's own parts, as set in Admin (ADR-149). Used by the page and, with `preview`,
 * by the editor's miniature: the same markup and styles, so what the admin sees is the page.
 */
export interface PartProps {
  readonly landing: Landing;
  /** Null while the catalogue cannot be read: the page still renders. */
  readonly categories: readonly LandingCategory[] | null;
  readonly places: Places;
  /** In Admin: no ids that could meet the page's own, and nothing loaded ahead of it. */
  readonly preview?: boolean;
}

function Buttons({ links, second }: { links: readonly ResolvedLink[]; second?: boolean }) {
  return links.map(({ label, href }, i) => (
    <a
      key={`${i}-${href}`}
      className={`${styles.btn} ${second && i > 0 ? styles.btnSecondary : styles.btnPrimary}`}
      href={href}
    >
      {label}
    </a>
  ));
}

/** The top of the page. `video` plays over the poster, unless photos were chosen instead. */
export function Hero({ landing, places, preview, video }: PartProps & { video?: ReactNode }) {
  const { hero } = landing.sections;
  const buttons = resolveLinks(hero.buttons, landing, places);
  return (
    <section className={styles.hero}>
      {hero.background === "photos" && hero.photos.length > 0 ? (
        <Slideshow
          photos={hero.photos.map((photo) => pictureSrc(photo, places))}
          transition={hero.transition}
          seconds={hero.seconds}
          sizes="100vw"
          first={!preview}
        />
      ) : (
        <>
          {/* The poster is the largest paint, so it is preloaded at high priority. */}
          <Image
            className={styles.heroPoster}
            src={heroVideo.poster}
            alt=""
            fill
            preload={!preview}
            fetchPriority={preview ? undefined : "high"}
            sizes="100vw"
            data-hero-poster=""
          />
          {video}
        </>
      )}
      <div className={`${styles.container} ${styles.heroContent}`}>
        {hero.label ? <div className={styles.eyebrow}>{hero.label}</div> : null}
        <h1>
          {hero.title}
          {hero.accent ? <span> {hero.accent}</span> : null}
        </h1>
        {hero.line ? <p>{hero.line}</p> : null}
        {buttons.length > 0 ? (
          <div className={styles.actions}>
            <Buttons links={buttons} second />
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** Category tiles: each opens that category on its division's site (ADR-049). Nothing at all when none is on show. */
function Categories({ landing, categories, places, preview }: PartProps) {
  const { title, items } = landing.sections.categories;
  const cards = cardViews(items, categories, places);
  if (cards.length === 0) return null;
  return (
    <section className={styles.section} id={preview ? undefined : "categories"}>
      <div className={styles.container}>
        <div className={styles.sectionHead} data-reveal="up">
          <div>
            <h2>{title}</h2>
          </div>
        </div>
        <div className={styles.categories} data-reveal="stagger">
          {cards.map((card) => (
            <a key={card.key} className={styles.category} href={card.href} data-division={card.division}>
              <span className={styles.frame} data-crop={card.zoom ? "close" : undefined}>
                {card.src ? <Photo src={card.src} sizes="(max-width: 560px) 40vw, 288px" /> : null}
              </span>
              <span className={styles.categoryLabel}>{card.name}</span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

/**
 * Market favorites (owner's decision, 2026-12-24): categories, not single products. Tall photos
 * with the name on them; each opens its category on the Kitchen's menu or in the Store.
 */
function Favorites({ landing, categories, places, preview }: PartProps) {
  const { title, line, items } = landing.sections.favorites;
  // Without the catalogue the page says so here, once, instead of showing cards without photos.
  const cards = categories ? cardViews(items, categories, places) : [];
  return (
    <section className={`${styles.section} ${styles.featured}`} id={preview ? undefined : "products"}>
      <div className={styles.container}>
        <div className={styles.favoritesHead} data-reveal="up">
          <span className={styles.favoritesIcon}>
            <Star aria-hidden="true" />
          </span>
          <div>
            <h2>{title}</h2>
            {line ? <p>{line}</p> : null}
          </div>
        </div>
        {cards.length === 0 ? (
          <p className={styles.empty}>{favoritesWords.unavailable}</p>
        ) : (
          <div className={styles.favorites} data-reveal="stagger">
            {cards.map((card) => (
              <Favorite key={card.key} card={card} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function Favorite({ card: { division, name, href, src, zoom } }: { card: CardView }) {
  const Icon = division === "kitchen" ? ChefHat : ShoppingBasket;
  return (
    <a className={styles.favorite} href={href} data-division={division} data-crop={zoom ? "close" : undefined}>
      {/* Cropped to a tall card, so a wide photo is asked for wider than the card. */}
      {src ? <Photo src={src} sizes="(max-width: 1000px) 75vw, 480px" /> : null}
      <span className={styles.favoriteText}>
        <span className={styles.favoriteIcon}>
          <Icon aria-hidden="true" />
        </span>
        <span className={styles.favoriteWords}>
          <span className={styles.favoriteName}>{name}</span>
          <span className={styles.favoritePlace}>{favoritesWords.places[division]}</span>
        </span>
      </span>
    </a>
  );
}

function Banner({ landing, places, preview }: PartProps) {
  const { title, points, buttons, photos, transition, seconds, alt } = landing.sections.banner;
  return (
    <section className={styles.marketWrap} id={preview ? undefined : "market"}>
      <div className={styles.container}>
        <div className={styles.marketBanner} data-reveal="up">
          <div className={styles.marketCopy}>
            <h2>{title}</h2>
            <ul className={styles.marketPoints}>
              {points.map((point, i) => (
                <li key={`${i}-${point}`}>
                  <Check aria-hidden="true" />
                  {point}
                </li>
              ))}
            </ul>
            <Buttons links={resolveLinks(buttons, landing, places)} />
          </div>
          <div className={styles.marketImage}>
            <Slideshow
              photos={photos.map((photo) => pictureSrc(photo, places))}
              transition={transition}
              seconds={seconds}
              alt={alt}
              sizes="(max-width: 1000px) 100vw, 690px"
            />
          </div>
        </div>
      </div>
    </section>
  );
}

const PARTS = { categories: Categories, favorites: Favorites, banner: Banner };

/** One of the parts in the middle, which move and switch off. */
export function MiddlePart({ part, ...props }: PartProps & { part: MiddleKey }) {
  const Part = PARTS[part];
  return <Part {...props} />;
}
