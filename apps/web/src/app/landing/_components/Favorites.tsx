import Image from "next/image";
import { ChefHat, ShoppingBasket } from "lucide-react";
import { getAppUrl } from "@makola/config";
import { MEDIA, productsSection } from "../content";
import styles from "../landing.module.css";

export interface FavoriteCategory {
  readonly division: "kitchen" | "store";
  readonly slug: string;
  readonly name: string;
  /** The category's own photo, set in Admin, or one of its items'. */
  readonly imageUrl: string | null;
  /** The landing photo that stands in for it. */
  readonly image: string | null;
}

/**
 * Market favorites (owner's decision, 2026-12-24): categories, not single products. Tall photos
 * with the name on them; each opens its category on the Kitchen's menu or in the Store.
 */
export function Favorites({ categories }: { categories: readonly FavoriteCategory[] }) {
  if (categories.length === 0) return <p className={styles.empty}>{productsSection.unavailable}</p>;
  return (
    <div className={styles.favorites} data-reveal="stagger">
      {categories.map((category) => (
        <Favorite key={`${category.division}/${category.slug}`} category={category} />
      ))}
    </div>
  );
}

function Favorite({ category }: { category: FavoriteCategory }) {
  const { division, slug, name, imageUrl, image } = category;
  const Icon = division === "kitchen" ? ChefHat : ShoppingBasket;
  return (
    <a
      className={styles.favorite}
      href={getAppUrl(division, division === "store" ? `/category/${slug}` : `/#${slug}`)}
      data-division={division}
    >
      {imageUrl ? (
        // Storage images are already sized (900px WebP).
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="" loading="lazy" width={450} height={600} />
      ) : image ? (
        // Cropped to a tall card, so a wide photo is asked for wider than the card.
        <Image src={`${MEDIA}/${image}`} alt="" fill sizes="(max-width: 1000px) 75vw, 480px" />
      ) : null}
      <span className={styles.favoriteText}>
        <span className={styles.favoriteIcon}>
          <Icon aria-hidden="true" />
        </span>
        <span className={styles.favoriteWords}>
          <span className={styles.favoriteName}>{name}</span>
          <span className={styles.favoritePlace}>{productsSection.places[division]}</span>
        </span>
      </span>
    </a>
  );
}
