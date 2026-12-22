import type { ReactNode } from "react";
import styles from "./customer.module.css";

export function AuthCard({ site, title, children }: { site: string; title: string; children: ReactNode }) {
  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <div>
          <p className={styles.eyebrow}>{site}</p>
          <h1 className={styles.title}>{title}</h1>
        </div>
        {children}
      </div>
    </main>
  );
}
