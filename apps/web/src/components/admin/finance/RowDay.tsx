import { formatDay } from "@/lib/admin/assets";
import styles from "./finance.module.css";

/** A list row's day, "Dec 24, 2026"; phones drop the year to keep the amount in view. */
export function RowDay({ day }: { day: string | null | undefined }) {
  const words = formatDay(day);
  const cut = words.lastIndexOf(", ");
  if (cut < 0) return <>{words}</>;
  return (
    <>
      {words.slice(0, cut)}
      <span className={styles.narrow}>{words.slice(cut)}</span>
    </>
  );
}
