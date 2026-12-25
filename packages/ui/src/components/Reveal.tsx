import type { ReactNode } from "react";
import styles from "./Reveal.module.css";

/**
 * A part that folds and unfolds (UI_UX §2.8): its height, its fade and a small slide run
 * together, so what stands under it glides. Folded, it cannot be reached or read.
 */
export function Reveal({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div className={styles.fold} data-open={open ? "" : undefined} inert={!open}>
      <div className={styles.inner}>{children}</div>
    </div>
  );
}
