"use client";

import { useLanding } from "./LandingProvider";
import styles from "../landing.module.css";

/** "View all products" / "Shop all": clears the filter and search, then follows the anchor. */
export function ResetLink({ href, children }: { href: string; children: string }) {
  const { reset } = useLanding();
  return (
    <a className={styles.viewLink} href={href} onClick={reset}>
      {children}
    </a>
  );
}
