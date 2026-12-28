import { StoreFrame } from "./StoreFrame";
import { Breadcrumbs, PageBody } from "./StorePage";
import styles from "./store.module.css";

export interface Tile {
  readonly id: string;
  readonly href: string;
  readonly name: string;
  readonly count: number;
  readonly picture: string | null;
  /** The picture is a logo: shown whole, with room around it. */
  readonly logo?: boolean;
}

/** A page of tiles: every brand (ADR-150) or every category, each opening its own shelf. */
export function TilesPage({
  title,
  one,
  many,
  tiles,
  small = false,
}: {
  title: string;
  one: string;
  many: string;
  tiles: readonly Tile[];
  /** More, smaller cards to a row: for a long list. */
  small?: boolean;
}) {
  return (
    <StoreFrame>
      <PageBody>
        <Breadcrumbs trail={[{ label: title }]} />
        <div className={`${styles.shelfHead} ${styles.brandsHead}`}>
          <h1>{title}</h1>
          <p className={styles.count}>
            {tiles.length} {tiles.length === 1 ? one : many}
          </p>
        </div>
        {tiles.length === 0 ? (
          <p className={styles.emptyShelf}>No {many} right now.</p>
        ) : (
          <ul className={styles.tiles} data-small={small ? "" : undefined} aria-label={title}>
            {tiles.map((tile, i) => (
              <li key={tile.id}>
                <a className={styles.tile} href={tile.href}>
                  <span className={styles.tilePhoto} data-logo={tile.logo ? "" : undefined}>
                    {tile.picture ? (
                      // Storage images are already sized.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={tile.picture} alt="" loading={i < 14 ? "eager" : "lazy"} width={400} height={400} />
                    ) : (
                      <span aria-hidden="true">{tile.name.charAt(0)}</span>
                    )}
                  </span>
                  <span className={styles.tileName}>{tile.name}</span>
                  <span className={styles.tileCount}>
                    {tile.count} {tile.count === 1 ? "product" : "products"}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </PageBody>
    </StoreFrame>
  );
}
