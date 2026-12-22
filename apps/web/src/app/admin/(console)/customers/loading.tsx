import styles from "@/components/admin/admin.module.css";

/** Grey blocks shaped like the customer list, so navigation never shows a blank screen (UI_UX §4.4). */
export default function Loading() {
  return (
    <div className={styles.skeleton} aria-busy="true" aria-label="Loading">
      <span style={{ width: 160, height: 24 }} />
      <span style={{ width: "100%", height: 64 }} />
      <span style={{ width: "100%", height: 320 }} />
    </div>
  );
}
