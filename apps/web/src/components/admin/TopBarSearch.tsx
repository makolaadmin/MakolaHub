"use client";

import { usePathname } from "next/navigation";
import { Search } from "lucide-react";
import type { DivisionCode } from "@makola/config";
import type { DivisionPermissions } from "./admin-nav";
import { useCurrentDivision } from "./current-division";
import styles from "./admin.module.css";

/** The top bar's product search, on the dashboard only: working screens keep the bar quiet. */
export function TopBarSearch({
  divisions,
  remembered,
  permissions,
}: {
  divisions: readonly DivisionCode[];
  remembered: string | null;
  permissions: DivisionPermissions;
}) {
  const division = useCurrentDivision(divisions, remembered);
  if (usePathname() !== "/" || !division || !permissions[division]?.includes("catalogue.view")) return null;
  return (
    <form className={styles.search} action={`/${division}/products`} role="search">
      <Search aria-hidden="true" />
      <input type="search" name="q" placeholder="Search products…" aria-label="Search products" />
    </form>
  );
}
