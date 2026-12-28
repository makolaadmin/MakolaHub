import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import styles from "./tablet.module.css";

/** Back, above a page's title. The tablet is one page, so it is a button. */
export function BackLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={styles.back} onClick={onClick}>
      <ArrowLeft aria-hidden="true" />
      {children}
    </button>
  );
}
