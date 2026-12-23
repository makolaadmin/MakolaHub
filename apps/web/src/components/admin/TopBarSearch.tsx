"use client";

import { usePathname } from "next/navigation";
import { Search } from "lucide-react";
import type { DivisionPermissions } from "./admin-nav";
import styles from "./admin.module.css";

/** The top bar's product search, on the dashboard only: working screens keep the bar quiet. */
export function TopBarSearch({ permissions }: { permissions: DivisionPermissions }) {
  const mayView = Object.values(permissions).some((held) => held.includes("catalogue.view"));
  if (usePathname() !== "/" || !mayView) return null;
  return (
    <form className={styles.search} action="/products" role="search">
      <Search aria-hidden="true" />
      <input type="search" name="q" placeholder="Search products…" aria-label="Search products" />
    </form>
  );
}
