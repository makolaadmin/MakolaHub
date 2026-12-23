"use client";

import Link from "next/link";
import type { DivisionCode } from "@makola/config";
import { adminHome, type DivisionPermissions } from "./admin-nav";
import { useCurrentDivision } from "./current-division";
import styles from "./admin.module.css";

/** The mark in the top bar: leads to the first module of the current division. */
export function AdminBrand({
  allowed,
  divisions,
  remembered,
  permissions,
}: {
  allowed: readonly string[];
  divisions: readonly DivisionCode[];
  remembered: string | null;
  permissions: DivisionPermissions;
}) {
  const division = useCurrentDivision(divisions, remembered);
  return (
    <Link className={styles.brand} href={adminHome(allowed, division, permissions)}>
      <span className={styles.mark} aria-hidden="true">
        M
      </span>
      <span className={styles.brandText}>
        <span className={styles.brandName}>Makola</span>
        <span className={styles.brandCaps}>Admin</span>
      </span>
    </Link>
  );
}
