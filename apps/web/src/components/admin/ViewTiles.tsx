"use client";

import type { ReactNode } from "react";
import { SegmentedControl } from "@makola/ui";
import styles from "./view-tiles.module.css";

export interface ViewTile<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly icon: ReactNode;
  /** How many it lists ("1/3" when there is a limit); without one it is not there yet, and says Soon. */
  readonly count: number | string | null;
}

/**
 * Chooses what a page lists, above its card: a tile for each list, with its icon and how many
 * are in it. `aside` sits at the right end and never moves. A choice inside a form is a plain
 * `SegmentedControl`.
 */
export function ViewTiles<T extends string>(props: {
  label: string;
  tiles: ReadonlyArray<ViewTile<T>>;
  value: T;
  onChange: (value: T) => void;
  aside?: ReactNode;
}) {
  return (
    <div className={styles.row}>
      <SegmentedControl
        className={styles.tiles}
        label={props.label}
        value={props.value}
        onChange={props.onChange}
        options={props.tiles.map((tile) => ({
          value: tile.value,
          icon: tile.icon,
          label: (
            <>
              {tile.label}{" "}
              {tile.count === null ? (
                <span className={styles.soon}>Soon</span>
              ) : (
                <span className={styles.count}>{tile.count}</span>
              )}
            </>
          ),
        }))}
      />
      {props.aside}
    </div>
  );
}
