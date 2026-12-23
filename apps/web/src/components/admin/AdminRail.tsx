"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { ChevronDown, ExternalLink, LogOut, Menu as MenuIcon } from "lucide-react";
import { useHoldPageScroll } from "@makola/ui";
import { signOutStaff } from "@/lib/auth/staff-actions";
import type { DivisionCode } from "@makola/config";
import { visibleSections, type DivisionPermissions, type ResolvedModule } from "./admin-nav";
import { useCurrentDivision, useRememberDivision } from "./current-division";
import { DIVISION_WORDS } from "@/lib/admin/division";
import styles from "./admin.module.css";

/**
 * The Admin sidebar (ADR-050, UI_UX §4.2–4.3): every management module of the
 * one Admin application, grouped in collapsible sections like the reference
 * admin (admin-nav.ts). The group holding the current page opens by itself. A
 * working module is a link, shown only to staff whose workspaces include it; a
 * placeholder says "Soon"; a module not built yet is listed greyed, with "Soon"
 * and no link. Hiding a link is never the protection: every page checks access
 * on the server. Below 768px it becomes a drawer opened by the top-bar menu button.
 */

let drawerOpen = false;
const listeners = new Set<() => void>();
function setDrawer(open: boolean) {
  drawerOpen = open;
  listeners.forEach((l) => l());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const useDrawer = () =>
  useSyncExternalStore(
    subscribe,
    () => drawerOpen,
    () => false,
  );

function isCurrent(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  // The link's own section only: /kitchen/categories must not also mark /kitchen/hours
  // (and open the Finance group) just because both sit under /kitchen.
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The most specific module the page sits under: /stock/history marks Stock history, not Stock levels too. */
function currentHref(pathname: string, sections: readonly { modules: readonly ResolvedModule[] }[]): string | null {
  let best = { page: "", href: null as string | null };
  for (const section of sections) {
    for (const m of section.modules) {
      for (const page of m.pages) {
        if (isCurrent(pathname, page) && page.length > best.page.length) best = { page, href: m.href };
      }
    }
  }
  return best.href;
}

function ModuleItem({ module: m, current }: { module: ResolvedModule; current: string | null }) {
  const ModuleIcon = m.icon;
  const soon = m.soon ? <span className={styles.soon}>Soon</span> : null;
  return (
    <li>
      {m.href ? (
        <Link
          className={styles.railItem}
          href={m.href}
          aria-current={m.href === current ? "page" : undefined}
          title={m.label}
        >
          <ModuleIcon aria-hidden="true" />
          <span className={styles.railLabel}>{m.label}</span>
          {soon}
        </Link>
      ) : (
        <span className={styles.railItem} aria-disabled="true" title={`${m.label} (coming soon)`}>
          <ModuleIcon aria-hidden="true" />
          <span className={styles.railLabel}>{m.label}</span>
          {soon}
        </span>
      )}
    </li>
  );
}

export function AdminRail({
  storefronts,
  allowed,
  divisions,
  remembered,
  permissions,
}: {
  storefronts: Record<DivisionCode, string>;
  allowed: readonly string[];
  /** The divisions the caller manages. */
  divisions: readonly DivisionCode[];
  /** The division last used, as the cookie had it when the frame was drawn. */
  remembered: string | null;
  permissions: DivisionPermissions;
}) {
  const pathname = usePathname();
  const open = useDrawer();
  // Only there is it a drawer over the page.
  useHoldPageScroll(open, "(max-width: 767px)");
  // Groups the person opened or closed; the others follow the current page.
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(new Map());

  // Navigation closes the drawer.
  useEffect(() => setDrawer(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setDrawer(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useRememberDivision(divisions);
  const division = useCurrentDivision(divisions, remembered);
  const sections = visibleSections(allowed, division, permissions);
  const current = currentHref(pathname, sections);

  return (
    <>
      {open ? <div className={styles.overlay} onClick={() => setDrawer(false)} aria-hidden="true" /> : null}
      <nav className={styles.rail} data-open={open || undefined} aria-label="Admin">
        <ul className={styles.railList}>
          {sections.map((section) => {
            if (!section.group) {
              return section.modules.map((m) => <ModuleItem key={m.label} module={m} current={current} />);
            }
            const { label, icon: GroupIcon } = section.group;
            const inGroup = current !== null && section.modules.some((m) => m.href === current);
            const expanded = toggled.get(label) ?? inGroup;
            return (
              <li key={label}>
                <button
                  type="button"
                  className={styles.railItem}
                  data-current-group={inGroup || undefined}
                  aria-expanded={expanded}
                  title={label}
                  onClick={() => setToggled((map) => new Map(map).set(label, !expanded))}
                >
                  <GroupIcon aria-hidden="true" />
                  <span className={styles.railLabel}>{label}</span>
                  <ChevronDown className={styles.chevron} aria-hidden="true" />
                </button>
                {expanded ? (
                  <ul className={styles.railNested}>
                    {section.modules.map((m) => (
                      <ModuleItem key={m.label} module={m} current={current} />
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
        <div className={styles.railFoot}>
          {(divisions.length ? divisions : (["kitchen"] as const)).map((d) => {
            const label = divisions.length > 1 ? `View ${DIVISION_WORDS[d].name} site` : "View storefront";
            return (
              <a
                key={d}
                className={styles.railItem}
                href={storefronts[d]}
                target="_blank"
                rel="noreferrer"
                title={label}
              >
                <ExternalLink aria-hidden="true" />
                <span className={styles.railLabel}>{label}</span>
              </a>
            );
          })}
          <form action={signOutStaff}>
            <button type="submit" className={styles.railItem} title="Sign out">
              <LogOut aria-hidden="true" />
              <span className={styles.railLabel}>Sign out</span>
            </button>
          </form>
        </div>
      </nav>
    </>
  );
}

export function AdminMenuButton() {
  const open = useDrawer();
  return (
    <button
      type="button"
      className={styles.menuButton}
      aria-label="Open navigation"
      aria-expanded={open}
      onClick={() => setDrawer(!open)}
    >
      <MenuIcon aria-hidden="true" />
    </button>
  );
}
