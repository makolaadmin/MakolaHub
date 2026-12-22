import type { ReactNode } from "react";
import styles from "./admin.module.css";

/** Page title row (UI_UX §4.2): optional back link, title, actions; sticky for editors. */
export function PageHeader({
  title,
  actions,
  sticky = false,
  children,
}: {
  title: ReactNode;
  actions?: ReactNode;
  sticky?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={sticky ? `${styles.pageHeader} ${styles.sticky}` : styles.pageHeader}>
      <div className={styles.pageTitleBlock}>
        <h1 className={styles.pageTitle}>{title}</h1>
        {children}
      </div>
      {actions ? <div className={styles.pageActions}>{actions}</div> : null}
    </div>
  );
}
