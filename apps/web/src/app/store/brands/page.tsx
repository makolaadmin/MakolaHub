import type { Metadata } from "next";
import { loadStore } from "@/components/store/load";
import { StoreFrame } from "@/components/store/StoreFrame";
import { Breadcrumbs, PageBody } from "@/components/store/StorePage";
import styles from "@/components/store/store.module.css";

export const metadata: Metadata = { title: "Brands | Makola Store" };

/** Every brand with something in the Store, A to Z (ADR-150): its logo, or one of its products until it has one. */
export default async function BrandsPage() {
  const { brands } = await loadStore();
  return (
    <StoreFrame>
      <PageBody>
        <Breadcrumbs trail={[{ label: "Brands" }]} />
        <div className={`${styles.shelfHead} ${styles.brandsHead}`}>
          <h1>Brands</h1>
          <p className={styles.count}>
            {brands.length} {brands.length === 1 ? "brand" : "brands"}
          </p>
        </div>
        {brands.length === 0 ? (
          <p className={styles.emptyShelf}>No brands right now.</p>
        ) : (
          <ul className={styles.tiles} aria-label="Brands">
            {brands.map((brand, i) => {
              const picture = brand.logoUrl ?? brand.photoUrl;
              return (
                <li key={brand.id}>
                  <a className={styles.tile} href={`/brand/${brand.slug}`}>
                    <span className={styles.tilePhoto} data-logo={brand.logoUrl ? "" : undefined}>
                      {picture ? (
                        // Storage images are already sized.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={picture} alt="" loading={i < 14 ? "eager" : "lazy"} width={200} height={200} />
                      ) : (
                        <span aria-hidden="true">{brand.name.charAt(0)}</span>
                      )}
                    </span>
                    <span className={styles.tileName}>{brand.name}</span>
                    <span className={styles.tileCount}>
                      {brand.count} {brand.count === 1 ? "product" : "products"}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </PageBody>
    </StoreFrame>
  );
}
