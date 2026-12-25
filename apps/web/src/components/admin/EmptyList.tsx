import type { ReactNode } from "react";
import styles from "./admin.module.css";

/** A list with nothing in it: its icon and one plain line, never a heading (owner, 2026-12-23). */
export function EmptyList({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className={styles.empty}>
      <span className={styles.emptyIcon} aria-hidden="true">
        {icon}
      </span>
      <p className={styles.emptyText}>{children}</p>
    </div>
  );
}
