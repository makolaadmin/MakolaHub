import type { ReactNode } from "react";
import type { StaffContext } from "@/lib/auth/staff";
import styles from "./admin.module.css";

/**
 * A page's content inside the Admin frame (ADR-071). The frame (top bar and sidebar)
 * is drawn once by the section's layout (`AdminFrame`), so it stays put while pages
 * change. `canvas` gives the page the storefront's grey background behind white cards.
 * `context` and `search` are kept for the pages' existing calls.
 */
export function AdminShell({
  canvas = false,
  children,
}: {
  context?: StaffContext;
  search?: boolean;
  canvas?: boolean;
  children: ReactNode;
}) {
  return <div className={canvas ? styles.canvasPage : styles.plainPage}>{children}</div>;
}
