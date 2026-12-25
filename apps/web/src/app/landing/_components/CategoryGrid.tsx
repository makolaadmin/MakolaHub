import Image from "next/image";
import { getAppUrl } from "@makola/config";
import { categoriesSection, MEDIA } from "../content";
import styles from "../landing.module.css";

/** Category tiles: each opens that category on its division's site (ADR-049); a Store one opens its category page (ADR-104 §4). */
export function CategoryGrid() {
  return (
    <div className={styles.categories} data-reveal="stagger">
      {categoriesSection.items.map((item) => (
        <a
          key={item.label}
          className={styles.category}
          href={getAppUrl(item.division, item.division === "store" ? `/category/${item.anchor}` : `/#${item.anchor}`)}
          data-division={item.division}
        >
          <span className={styles.frame}>
            <Image src={`${MEDIA}/${item.image}`} alt="" fill sizes="(max-width: 1000px) 30vw, 190px" />
          </span>
          <span className={styles.categoryLabel}>{item.label}</span>
        </a>
      ))}
    </div>
  );
}
