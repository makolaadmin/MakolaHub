"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { DivisionCode } from "@makola/config";
import { ADMIN_DIVISIONS, DIVISION_COOKIE, currentDivision, switchTarget } from "./admin-nav";
import styles from "./admin.module.css";

/**
 * The Kitchen / Store switch in the Admin top bar (ADR-060). It decides which
 * division Orders and Catalogue show; it is not shown to staff who manage one
 * division. The choice is remembered in a plain preference cookie so pages
 * outside a division (Devices, the dashboard) keep it. Navigation only: each
 * division's pages check access again (requireWorkspace).
 */
export function DivisionSwitch({
  divisions,
  remembered,
}: {
  divisions: readonly DivisionCode[];
  remembered: string | null;
}) {
  const pathname = usePathname();
  if (divisions.length < 2) return null;
  const current = currentDivision(pathname, remembered, divisions);
  return (
    <nav className={styles.divisionSwitch} aria-label="Division">
      {ADMIN_DIVISIONS.filter((d) => divisions.includes(d.code)).map((d) => (
        <Link
          key={d.code}
          href={switchTarget(pathname, d.code)}
          aria-current={d.code === current ? "true" : undefined}
          onClick={() => {
            document.cookie = `${DIVISION_COOKIE}=${d.code}; Path=/; Max-Age=31536000; SameSite=Lax`;
          }}
        >
          {d.label}
        </Link>
      ))}
    </nav>
  );
}
