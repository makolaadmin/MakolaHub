import type { ComponentType } from "react";
import {
  ArrowLeftRight,
  BadgeCheck,
  BadgePercent,
  Bell,
  BookOpen,
  Building2,
  Boxes,
  Clock,
  ClipboardList,
  FileBarChart,
  FolderTree,
  Gift,
  HandCoins,
  HeartHandshake,
  KeyRound,
  Landmark,
  LayoutDashboard,
  LineChart,
  ListChecks,
  ListOrdered,
  MapPin,
  MonitorSmartphone,
  Package,
  PackageCheck,
  Printer,
  ReceiptText,
  ScrollText,
  Settings,
  SlidersHorizontal,
  Store,
  Tags,
  Truck,
  Undo2,
  UserCog,
  Users,
  Warehouse,
  Wrench,
} from "lucide-react";
import type { DivisionCode, WorkspaceKey } from "@makola/config";

/**
 * The modules of Makola Admin, in sidebar order (ADR-050, regrouped by ADR-060).
 * Groups follow the job, not the division: Dashboard and Orders at the top, then
 * Catalogue, Customers, Inventory,
 * Finance, Devices, Location, Facilities, Administration. The division (Kitchen or Store) is a
 * switch in the top bar; a module that belongs to a division names its page per
 * division in `byDivision` and is authorized by that division's workspace
 * (`admin.kitchen`, `admin.store`). A division without the page yet shows the
 * module as "Soon". A module shared by every division (`everyDivision`) has one
 * page, opened with whichever division workspace the caller holds. Other modules
 * name one `href` and `workspace`. `soon` without
 * a page marks a module not built yet. Navigation only: every page checks access
 * on the server (requireWorkspace) and the database checks every row.
 */

export type Icon = ComponentType<{ "aria-hidden"?: boolean | "true" }>;

export interface AdminModule {
  readonly label: string;
  readonly icon: Icon;
  readonly href?: string;
  readonly workspace?: WorkspaceKey;
  /** The page of this module for each division; the division's workspace authorizes it. */
  readonly byDivision?: Partial<Record<DivisionCode, string>>;
  /** Never for the Store (dish options, kitchen screens), so it is not listed there. */
  readonly kitchenOnly?: boolean;
  /** One page for every division (`href`), shown under whichever division is chosen. */
  readonly everyDivision?: boolean;
  readonly soon?: boolean;
  /** Any one of these opens the page (ADR-082); without it, the workspace alone decides. */
  readonly permission?: readonly string[];
}

/** What the caller may do in each division, from `api.my_access`. */
export type DivisionPermissions = Partial<Record<DivisionCode, readonly string[]>>;

export interface AdminSection {
  /** A collapsible group in the sidebar; without one, the modules sit at the top level. */
  readonly group: { readonly label: string; readonly icon: Icon } | null;
  readonly modules: readonly AdminModule[];
}

export const ADMIN_SECTIONS: readonly AdminSection[] = [
  {
    group: null,
    modules: [
      { label: "Dashboard", icon: LayoutDashboard, href: "/", soon: true },
      {
        label: "Orders",
        icon: ReceiptText,
        byDivision: { kitchen: "/kitchen/orders", store: "/store/orders" },
        permission: ["orders.view"],
      },
    ],
  },
  {
    group: { label: "Catalogue", icon: BookOpen },
    modules: [
      {
        label: "Products",
        icon: Package,
        byDivision: { kitchen: "/kitchen/products", store: "/store/products" },
        permission: ["catalogue.view"],
      },
      {
        label: "Categories",
        icon: FolderTree,
        byDivision: { kitchen: "/kitchen/categories", store: "/store/categories" },
        permission: ["catalogue.view"],
      },
      {
        label: "Options & extras",
        icon: Tags,
        byDivision: { kitchen: "/kitchen/options" },
        kitchenOnly: true,
        permission: ["catalogue.view"],
      },
    ],
  },
  {
    group: { label: "Customers", icon: HeartHandshake },
    modules: [
      // Every customer, one list for both divisions; order history is the caller's
      // own outlets' (M3.2, ADR-072).
      { label: "Customers", icon: Users, href: "/customers", everyDivision: true, permission: ["customers.view"] },
      // Offers, promo codes and menu banners; points (M3.5, ADR-079).
      {
        label: "Promotions",
        icon: BadgePercent,
        byDivision: { kitchen: "/kitchen/promotions", store: "/store/promotions" },
        permission: ["promotions.view"],
      },
      { label: "Rewards", icon: Gift, byDivision: { kitchen: "/kitchen/rewards" }, permission: ["promotions.view"] },
    ],
  },
  {
    group: { label: "Inventory", icon: Boxes },
    modules: [
      // Simple stock for the items that track it (M3.7, ADR-080). Suppliers, purchase
      // orders and transfers come later.
      {
        label: "Stock levels",
        icon: Boxes,
        byDivision: { kitchen: "/kitchen/stock", store: "/store/stock" },
        permission: ["inventory.view"],
      },
      { label: "Suppliers", icon: Truck, soon: true },
      { label: "Purchase orders", icon: ClipboardList, soon: true },
      {
        label: "Receiving",
        icon: PackageCheck,
        byDivision: { kitchen: "/kitchen/stock/received", store: "/store/stock/received" },
        permission: ["inventory.view"],
      },
      { label: "Transfers", icon: ArrowLeftRight, soon: true },
      {
        label: "Adjustments",
        icon: SlidersHorizontal,
        byDivision: { kitchen: "/kitchen/stock/adjustments", store: "/store/stock/adjustments" },
        permission: ["inventory.view"],
      },
      {
        label: "Stock counts",
        icon: ListChecks,
        byDivision: { kitchen: "/kitchen/stock/counts", store: "/store/stock/counts" },
        permission: ["inventory.view"],
      },
    ],
  },
  {
    group: { label: "Finance", icon: Landmark },
    modules: [
      { label: "Overview", icon: LineChart, soon: true },
      { label: "Transactions", icon: ArrowLeftRight, soon: true },
      { label: "Refunds", icon: Undo2, soon: true },
      { label: "Payouts", icon: HandCoins, soon: true },
      // Sales for a range of local days; managers and admins (M3.4, ADR-078).
      {
        label: "Reports",
        icon: FileBarChart,
        byDivision: { kitchen: "/kitchen/reports", store: "/store/reports" },
        permission: ["reports.view"],
      },
    ],
  },
  {
    group: { label: "Devices", icon: MonitorSmartphone },
    modules: [
      {
        label: "Kitchen displays",
        icon: ListOrdered,
        href: "/kitchen/displays",
        workspace: "admin.location",
        kitchenOnly: true,
      },
      { label: "Printers and devices", icon: Printer, href: "/location", workspace: "admin.location" },
    ],
  },
  {
    group: { label: "Location", icon: MapPin },
    modules: [
      // Each division's outlet settings (M3.1, ADR-066; the Store since M5.1).
      {
        label: "Business",
        icon: Clock,
        byDivision: { kitchen: "/kitchen/hours", store: "/store/hours" },
        permission: ["settings.view", "orders.view"],
      },
      {
        label: "Ordering",
        icon: Store,
        byDivision: { kitchen: "/kitchen/ordering", store: "/store/ordering" },
        permission: ["settings.view", "orders.view"],
      },
    ],
  },
  {
    group: { label: "Facilities", icon: Building2 },
    modules: [
      { label: "Assets", icon: Warehouse, soon: true },
      { label: "Maintenance", icon: Wrench, soon: true },
    ],
  },
  {
    group: { label: "Administration", icon: Settings },
    modules: [
      { label: "Settings", icon: Settings, href: "/platform", workspace: "admin.platform", soon: true },
      { label: "Notifications", icon: Bell, soon: true },
      // People are not per division: one list for the location. The admin manages;
      // managers see their outlets' staff (M3.3, ADR-073).
      { label: "Staff", icon: UserCog, href: "/staff", everyDivision: true, permission: ["staff.view"] },
      // The admin's own roles (ADR-082).
      { label: "Roles and permissions", icon: KeyRound, href: "/roles", workspace: "admin.platform" },
      { label: "Approvals", icon: BadgeCheck, soon: true },
      // Who changed what, for the admin only, with the authenticator code (M3.7, ADR-080).
      { label: "Audit log", icon: ScrollText, href: "/audit", workspace: "admin.platform" },
    ],
  },
];

/** The divisions in switch order, and the workspace that opens each one's pages. */
export const ADMIN_DIVISIONS: readonly {
  readonly code: DivisionCode;
  readonly label: string;
  readonly home: string;
}[] = [
  { code: "kitchen", label: "Kitchen", home: "/kitchen" },
  { code: "store", label: "Store", home: "/store" },
];

export const divisionWorkspace = (code: DivisionCode): WorkspaceKey => `admin.${code}`;

/** The cookie that remembers the division chosen in the switch (a preference, not a session). */
export const DIVISION_COOKIE = "mk-admin-division";

/** The divisions the caller may manage, from their Admin workspaces. */
export function allowedDivisions(allowed: readonly string[]): DivisionCode[] {
  return ADMIN_DIVISIONS.filter((d) => allowed.includes(divisionWorkspace(d.code))).map((d) => d.code);
}

/** The division a path belongs to (`/kitchen/...`, `/store`), if any. */
export function divisionOfPath(pathname: string): DivisionCode | null {
  const first = pathname.split("/")[1];
  return ADMIN_DIVISIONS.find((d) => d.code === first)?.code ?? null;
}

/**
 * The division the Admin is showing: the one in the path, else the remembered
 * choice, else the first the caller may manage. Null for staff with no division.
 */
export function currentDivision(
  pathname: string,
  remembered: string | null | undefined,
  divisions: readonly DivisionCode[],
): DivisionCode | null {
  const fromPath = divisionOfPath(pathname);
  if (fromPath && divisions.includes(fromPath)) return fromPath;
  const kept = divisions.find((d) => d === remembered);
  return kept ?? divisions[0] ?? null;
}

/** A module as shown for the current division: its page (if any), its guard and whether it is "Soon". */
export interface ResolvedModule {
  readonly label: string;
  readonly icon: Icon;
  readonly href: string | null;
  readonly workspace: WorkspaceKey | null;
  readonly soon: boolean;
}

export function resolveModule(m: AdminModule, division: DivisionCode | null): ResolvedModule | null {
  if (m.kitchenOnly && division === "store") return null;
  if (m.byDivision) {
    // A division module needs a division the caller manages.
    if (!division) return null;
    const href = m.byDivision[division] ?? null;
    return { label: m.label, icon: m.icon, href, workspace: divisionWorkspace(division), soon: href === null };
  }
  if (m.everyDivision) {
    if (!division) return null;
    return { label: m.label, icon: m.icon, href: m.href ?? null, workspace: divisionWorkspace(division), soon: false };
  }
  return { label: m.label, icon: m.icon, href: m.href ?? null, workspace: m.workspace ?? null, soon: m.soon === true };
}

/**
 * The sections the caller sees: modules they may not open are left out, empty groups too.
 * Modules still to come ("Soon", no page) are for those who see the settings: other staff
 * see only what they can use (ADR-082).
 */
export function visibleSections(
  allowed: readonly string[],
  division: DivisionCode | null,
  permissions: DivisionPermissions,
) {
  const mine = new Set(division ? permissions[division] : Object.values(permissions).flat());
  return ADMIN_SECTIONS.map((section) => ({
    group: section.group,
    modules: section.modules
      .filter((m) => {
        const page = division && m.byDivision ? m.byDivision[division] : m.href;
        if (!page) return mine.has("settings.view");
        return !m.permission || m.permission.some((p) => mine.has(p));
      })
      .map((m) => resolveModule(m, division))
      .filter((m): m is ResolvedModule => m !== null && (!m.workspace || allowed.includes(m.workspace))),
  })).filter((section) => section.modules.length > 0);
}

/**
 * Where the division switch goes: the same page when every division shares it,
 * the same module in the other division when it has that page, otherwise the
 * division's home.
 */
export function switchTarget(pathname: string, to: DivisionCode): string {
  for (const section of ADMIN_SECTIONS) {
    for (const m of section.modules) {
      if (m.everyDivision && m.href && (pathname === m.href || pathname.startsWith(`${m.href}/`))) return pathname;
    }
  }
  const from = divisionOfPath(pathname);
  if (from) {
    // The most specific page: /kitchen/stock/counts is Stock counts, not Stock levels.
    const here = ADMIN_SECTIONS.flatMap((s) => s.modules)
      .map((m) => m.byDivision)
      .filter((pages) => {
        const page = pages?.[from];
        return page && (pathname === page || pathname.startsWith(`${page}/`));
      })
      .sort((a, b) => b![from]!.length - a![from]!.length)[0];
    if (here?.[to]) return here[to];
  }
  return ADMIN_DIVISIONS.find((d) => d.code === to)!.home;
}

/** The first module the caller may open (the brand mark leads there). */
export function adminHome(
  allowed: readonly string[],
  division: DivisionCode | null,
  permissions: DivisionPermissions,
): string {
  for (const section of visibleSections(allowed, division, permissions)) {
    for (const m of section.modules) if (m.href && m.workspace) return m.href;
  }
  return "/workspaces";
}
