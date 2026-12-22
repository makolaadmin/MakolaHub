import styles from "./staff.module.css";

/** The 403 page of the staff hosts: the workspace exists, the caller may not open it. */
export function StaffForbidden() {
  return (
    <main className={styles.centered}>
      <div className={styles.card}>
        <div className={styles.brand}>
          <p className={styles.eyebrow}>403</p>
          <h1 className={styles.title}>You do not have access to this workspace</h1>
          <p className={styles.lead}>Ask your manager if you need it. Your other apps are still available.</p>
        </div>
        <p className={styles.footer}>
          <a href="/workspaces">Choose an app</a>
        </p>
      </div>
    </main>
  );
}
