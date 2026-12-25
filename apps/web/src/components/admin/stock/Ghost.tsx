import styles from "./stock.module.css";

/** Grey lines where stock changes will be, while they load. */
export function GhostChanges({ count }: { count: number }) {
  return (
    <ul className={styles.ghost} aria-busy="true" aria-label="Loading the changes">
      {Array.from({ length: count }, (_, n) => (
        <li key={n}>
          <span />
          <span />
        </li>
      ))}
    </ul>
  );
}
