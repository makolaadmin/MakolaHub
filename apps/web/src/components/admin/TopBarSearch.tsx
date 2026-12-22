"use client";

import { usePathname } from "next/navigation";
import { Search } from "lucide-react";
import styles from "./admin.module.css";

/** The top bar's product search, on the dashboard only: working screens keep the bar quiet. */
export function TopBarSearch() {
  if (usePathname() !== "/") return null;
  return (
    <form className={styles.search} action="/kitchen/products" role="search">
      <Search aria-hidden="true" />
      <input type="search" name="q" placeholder="Search products…" aria-label="Search products" />
    </form>
  );
}
