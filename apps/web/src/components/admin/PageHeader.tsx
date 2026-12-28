import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import styles from "./admin.module.css";

/** The list a page belongs to: a page of its own, or the view it was opened from. */
export type PageParent = { readonly label: string } & ({ readonly href: string } | { readonly onBack: () => void });

/**
 * Page title row (UI_UX §4.2): title and actions; sticky for editors. A page opened from a list
 * has the list before its name, as one title: "Assets › Labels" (owner's pick, 2026-12-27).
 */
export function PageHeader({
  title,
  parent,
  note,
  badge,
  actions,
  sticky = false,
  children,
}: {
  title: ReactNode;
  parent?: PageParent;
  /** A few words after the title, in a grey pill. */
  note?: string | null;
  badge?: ReactNode;
  actions?: ReactNode;
  sticky?: boolean;
  children?: ReactNode;
}) {
  const heading = <h1 className={styles.pageTitle}>{title}</h1>;
  return (
    <div className={sticky ? `${styles.pageHeader} ${styles.sticky}` : styles.pageHeader}>
      <div className={styles.pageTitleBlock} data-path={parent ? "" : undefined}>
        {parent ? (
          <div className={styles.pagePath}>
            <span className={styles.pageParent}>
              {"href" in parent ? (
                <Link href={parent.href}>{parent.label}</Link>
              ) : (
                <button type="button" onClick={parent.onBack}>
                  {parent.label}
                </button>
              )}
              <ChevronRight aria-hidden="true" />
            </span>
            {heading}
            {badge}
            {note ? <span className={styles.pageNote}>{note}</span> : null}
          </div>
        ) : (
          heading
        )}
        {children}
      </div>
      {actions ? <div className={styles.pageActions}>{actions}</div> : null}
    </div>
  );
}
