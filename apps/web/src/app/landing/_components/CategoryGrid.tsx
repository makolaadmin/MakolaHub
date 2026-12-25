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
          <span className={styles.frame} data-crop={"crop" in item ? item.crop : undefined}>
            <Image src={`${MEDIA}/${item.image}`} alt="" fill sizes="(max-width: 560px) 40vw, 288px" />
          </span>
          <span className={styles.categoryLabel}>{item.label}</span>
        </a>
      ))}
    </div>
  );
}
