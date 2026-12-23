"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { DivisionCode } from "@makola/config";
import { ADMIN_DIVISIONS, divisionOfPath, switchTarget } from "./admin-nav";
import { rememberDivision, useCurrentDivision } from "./current-division";
import styles from "./admin.module.css";

/**
 * The Kitchen / Store switch in the Admin top bar (ADR-060). It decides which
 * division Orders and Catalogue show; it is not shown to staff who manage one
 * division. The division last used, by this switch or by opening one of its pages, is
 * remembered so pages outside a division (Devices, the dashboard) keep it. Navigation only: each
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
  const current = useCurrentDivision(divisions, remembered);
  const here = divisionOfPath(pathname);
  useEffect(() => {
    if (here && divisions.includes(here)) rememberDivision(here);
  }, [here, divisions]);
  if (divisions.length < 2) return null;
  return (
    <nav className={styles.divisionSwitch} aria-label="Division">
      {ADMIN_DIVISIONS.filter((d) => divisions.includes(d.code)).map((d) => (
        <Link
          key={d.code}
          href={switchTarget(pathname, d.code)}
          aria-current={d.code === current ? "true" : undefined}
          onClick={() => rememberDivision(d.code)}
        >
          {d.label}
        </Link>
      ))}
    </nav>
  );
}
