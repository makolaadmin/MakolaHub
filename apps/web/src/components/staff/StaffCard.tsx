import type { ReactNode } from "react";
import { LogoMark } from "@/components/brand/LogoMark";
import styles from "./staff.module.css";

/**
 * The card of every staff sign-in screen (UI_UX §4.5; owner request, 2026-12-22: as few
 * words as possible): the Makola mark with the app's name, one title, at most one short
 * line, then the form. `foot` holds the quiet way out.
 */
export function StaffCard({
  appLabel,
  title,
  titleId,
  lead,
  foot,
  children,
}: {
  /** "Makola Admin" or "Makola POS". */
  appLabel: string;
  title: ReactNode;
  titleId?: string;
  lead?: ReactNode;
  foot?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={styles.card}>
      <p className={styles.logo}>
        <LogoMark className={styles.mark} />
        <span className={styles.logoText}>
          <span className={styles.logoName}>Makola</span>{" "}
          <span className={styles.logoApp}>{appLabel.replace(/^Makola /, "")}</span>
        </span>
      </p>
      <div className={styles.brand}>
        <h1 id={titleId} className={styles.title}>
          {title}
        </h1>
        {lead ? <p className={styles.lead}>{lead}</p> : null}
      </div>
      {children}
      {foot ? <div className={styles.foot}>{foot}</div> : null}
    </div>
  );
}
