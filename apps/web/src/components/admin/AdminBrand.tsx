"use client";

import Link from "next/link";
import type { DivisionCode } from "@makola/config";
import { LogoMark } from "@/components/brand/LogoMark";
import { adminHome, type DivisionPermissions } from "./admin-nav";
import { useCurrentDivision } from "./current-division";
import styles from "./admin.module.css";

/** The mark in the top bar: leads to the first module the person may open. */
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
      <LogoMark className={styles.mark} />
      <span className={styles.brandText}>
        <span className={styles.brandName}>Makola</span>
        <span className={styles.brandCaps}>Admin</span>
      </span>
    </Link>
  );
}
