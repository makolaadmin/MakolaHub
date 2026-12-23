"use client";

import { useRef } from "react";
import type { DivisionCode } from "@makola/config";
import { Menu, type MenuEntry } from "@makola/ui";
import { signOutStaff } from "@/lib/auth/staff-actions";
import { useCurrentDivision } from "./current-division";
import styles from "./admin.module.css";

/** The avatar and account menu (UI_UX §4.2). */
export function AccountMenu({
  name,
  username,
  storefronts,
  divisions,
  remembered,
}: {
  name: string;
  username: string;
  storefronts: Record<DivisionCode, string>;
  divisions: readonly DivisionCode[];
  remembered: string | null;
}) {
  const storefront = storefronts[useCurrentDivision(divisions, remembered) ?? "kitchen"];
  const signOut = useRef<HTMLFormElement>(null);
  const items: MenuEntry[] = [
    { label: "View storefront", onSelect: () => window.open(storefront, "_blank", "noopener") },
    { separator: true },
    { label: "Sign out", tone: "danger", onSelect: () => signOut.current?.requestSubmit() },
  ];
  return (
    <form ref={signOut} action={signOutStaff} className={styles.account}>
      <Menu
        className={styles.accountMenu}
        label={`Account: ${name} (${username})`}
        iconOnly
        trigger={<span className={styles.avatar}>{name.trim().charAt(0).toUpperCase() || "?"}</span>}
        items={items}
      />
    </form>
  );
}
