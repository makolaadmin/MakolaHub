"use client";

import { Plus } from "lucide-react";
import { ProductTile } from "@makola/ui/pos";
import type { PosCategory, PosItem } from "@/lib/pos/types";
import { CategoryIcon } from "@/components/kitchen/CategoryIcon";
import { displayPrice, soldOut } from "./catalogue";
import styles from "./register.module.css";

export interface PosTileItem extends PosItem {
  /** The public Storage URL, mapped on the server. */
  readonly image_url: string | null;
}

/** The menu's cards, on the Order side and in Checkout's full menu. */
export function PosMenuGrid({
  items,
  categories,
  onTap,
}: {
  items: readonly PosTileItem[];
  categories: readonly PosCategory[];
  onTap: (item: PosTileItem) => void;
}) {
  return (
    <div className={styles.grid}>
      {items.map((item) => {
        const price = displayPrice(item);
        const only = item.variants.length === 1 ? item.variants[0] : undefined;
        return (
          <div key={item.offering_id} className={styles.tileWrap} data-division={item.division_code}>
            <ProductTile
              name={item.name}
              priceCents={price.cents}
              fromPrice={price.from}
              compareAtCents={price.compareAt ?? undefined}
              offer={price.offer ?? undefined}
              unit={price.unit ?? undefined}
              detail={
                only && !price.unit && item.division_code === "store" && only.name !== "Regular" ? only.name : undefined
              }
              popular={item.is_featured}
              soldOut={soldOut(item)}
              photo={
                item.image_url ? (
                  // Storage images are already sized (900px WebP).
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.image_url}
                    alt=""
                    loading="lazy"
                    width={450}
                    height={450}
                    className={styles.tilePhoto}
                  />
                ) : undefined
              }
              placeholderIcon={
                <CategoryIcon name={categories.find((c) => item.category_ids.includes(c.id))?.icon ?? null} />
              }
              onSelect={() => onTap(item)}
            />
            {/* The Kitchen's round +: the whole card is the button, so this only shows it. */}
            {soldOut(item) ? null : (
              <span className={styles.plus} aria-hidden="true">
                <Plus />
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
