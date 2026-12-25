/**
 * Permissions in plain words (ADR-082). The database says what each one is called, what it
 * is useless without (`needs`) and which app it is used in (`apps`, any one is enough);
 * this file groups them for the screens and keeps a role's ticks consistent, as
 * `private.with_needed_permissions` does when the role is saved. Unit-tested.
 */

export interface PermissionInfo {
  readonly key: string;
  readonly module: string;
  readonly label: string;
  readonly requires_mfa: boolean;
  readonly cross_division: boolean;
  readonly needs: readonly string[];
  readonly apps: readonly string[];
  /** Held only through the admin role. */
  readonly admin_only: boolean;
  /** False while no screen uses it yet. */
  readonly is_live: boolean;
}

const GROUPS: readonly { readonly label: string; readonly modules: readonly string[] }[] = [
  { label: "Till", modules: ["pos"] },
  { label: "Orders and payments", modules: ["orders", "payments"] },
  { label: "Products", modules: ["catalogue"] },
  { label: "Stock", modules: ["inventory"] },
  { label: "Customers and promotions", modules: ["customers", "promotions"] },
  { label: "Reports and settings", modules: ["reports", "settings"] },
  { label: "Devices and printing", modules: ["devices", "print"] },
  { label: "Assets and maintenance", modules: ["assets"] },
  { label: "Administration", modules: ["admin", "staff", "platform", "audit", "finance"] },
];

export interface PermissionGroup<T> {
  readonly label: string;
  readonly items: readonly T[];
}

/** The basics of a group first: what others in it need, then "See …", then the rest. */
const rank = (key: string) => (/\.access$/.test(key) ? 0 : /\.view(\.|$)/.test(key) ? 1 : 2);

export function permissionGroups<T extends { key: string; module: string; label: string }>(
  items: readonly T[],
): PermissionGroup<T>[] {
  const known = new Set(GROUPS.flatMap((g) => g.modules));
  return [...GROUPS, { label: "Other", modules: [] }]
    .map((g) => ({
      label: g.label,
      items: items
        .filter((p) => (g.modules.length ? g.modules.includes(p.module) : !known.has(p.module)))
        .sort((a, b) => rank(a.key) - rank(b.key) || a.label.localeCompare(b.label)),
    }))
    .filter((g) => g.items.length > 0);
}

/** The keys with everything they need. */
export function withNeeded(all: readonly PermissionInfo[], keys: Iterable<string>): Set<string> {
  const byKey = new Map(all.map((p) => [p.key, p]));
  const set = new Set(keys);
  // A Set keeps visiting what is added while it is walked.
  for (const key of set) for (const need of byKey.get(key)?.needs ?? []) set.add(need);
  // The single-app permissions first: they settle the app for those used in either.
  const apps = [...set]
    .map((key) => byKey.get(key))
    .filter((p): p is PermissionInfo => p !== undefined && p.apps.length > 0)
    .sort((a, b) => a.apps.length - b.apps.length || a.key.localeCompare(b.key));
  for (const p of apps) if (!p.apps.some((app) => set.has(app))) set.add(p.apps[0]!);
  return set;
}

/** Ticks or unticks one permission: on brings what it needs, off drops what needed it. */
export function toggled(
  all: readonly PermissionInfo[],
  current: ReadonlySet<string>,
  key: string,
  on: boolean,
): Set<string> {
  if (on) return withNeeded(all, [...current, key]);
  const set = new Set(current);
  set.delete(key);
  for (let changed = true; changed;) {
    changed = false;
    for (const p of all) {
      if (!set.has(p.key)) continue;
      const usable = p.needs.every((n) => set.has(n)) && (p.apps.length === 0 || p.apps.some((a) => set.has(a)));
      if (!usable) {
        set.delete(p.key);
        changed = true;
      }
    }
  }
  return set;
}

export interface AccessSource {
  readonly kind: "role" | "extra";
  readonly name: string | null;
  readonly division: string | null;
  readonly location: string | null;
  readonly expires_at: string | null;
}

/** One permission on an employee's page: where it comes from, and what is missing to use it. */
export interface AccessItem {
  readonly key: string;
  readonly module: string;
  readonly label: string;
  readonly requires_mfa: boolean;
  readonly is_live: boolean;
  readonly sources: readonly AccessSource[];
  readonly missing: readonly string[];
}

/** Whether the employee's access differs by place, so each source must say where. */
export function differsByPlace(access: readonly AccessItem[]): boolean {
  const places = new Set(access.flatMap((a) => a.sources.map((s) => `${s.division ?? ""}|${s.location ?? ""}`)));
  return places.size > 1;
}

/** "Cashier", "Cashier (Makola Kitchen), extra permission". */
export function sourceText(sources: readonly AccessSource[], withPlace: boolean): string {
  const names = sources.map((s) => {
    const name = s.kind === "role" ? (s.name ?? "Role") : "Extra permission";
    const where = [s.division, s.location].filter(Boolean).join(", ");
    return withPlace && where ? `${name} (${where})` : name;
  });
  return [...new Set(names)].join(", ");
}

export interface RoleInfo {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly description: string | null;
  readonly is_system: boolean;
  readonly permissions: readonly string[];
  readonly people: readonly {
    readonly id: string;
    readonly name: string;
    readonly is_me: boolean;
    readonly division: string | null;
    readonly location: string | null;
  }[];
}

/** How many different people have the role (one may have it in two divisions). */
export const peopleCount = (role: RoleInfo) => new Set(role.people.map((p) => p.id)).size;
