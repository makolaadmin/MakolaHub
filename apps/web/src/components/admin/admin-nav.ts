import type { ComponentType } from "react";
import {
  ArrowLeftRight,
  Award,
  BadgePercent,
  Banknote,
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
  MapPin,
  MonitorSmartphone,
  Package,
  PanelsTopLeft,
  ReceiptText,
  ScanBarcode,
  ScanLine,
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
import { mayOpenDevices } from "./devices/scope";

/**
 * The modules of Makola Admin, in sidebar order (ADR-050, regrouped by ADR-060).
 * Groups follow the job, not the division: Dashboard and Orders at the top, then
 * Catalogue, Marketing, Inventory,
 * Finance, Devices, Location, Facilities, Administration. The sidebar is the same
 * whichever division the person works on (ADR-093): a page that reads both together
 * filters them itself and names one `href` with `opens`; a page whose settings are each
 * division's own names one per division in `byDivision`, joined by Kitchen and Store
 * tabs, and its link opens the division last used. Other modules name one `href` and
 * `workspace`. `soon` without a page marks a module not built yet. Navigation only:
 * every page checks access on the server (requireWorkspace) and the database checks
 * every row.
 */

export type Icon = ComponentType<{ "aria-hidden"?: boolean | "true" }>;

export interface AdminModule {
  readonly label: string;
  readonly icon: Icon;
  readonly href?: string;
  readonly workspace?: WorkspaceKey;
  /** A divisions' page that this workspace opens too, with `opens` held anywhere (ADR-110). */
  readonly alsoFrom?: WorkspaceKey;
  /** The page of this module for each division, with its permission; the division's workspace authorizes it. */
  readonly byDivision?: Partial<Record<DivisionCode, string>>;
  /** Never for the Store (dish options), so it is not "Soon" for its staff. */
  readonly kitchenOnly?: boolean;
  readonly soon?: boolean;
  /** Any one of these opens a division's page (ADR-082). */
  readonly permission?: readonly string[];
  /** Who may open a page of every division, from the permissions held in each. */
  readonly opens?: (permissions: DivisionPermissions) => boolean;
}

/** What the caller may do in each division, from `api.my_access`. */
export type DivisionPermissions = Partial<Record<DivisionCode, readonly string[]>>;

export interface AdminSection {
  /** A collapsible group in the sidebar; without one, the modules sit at the top level. */
  readonly group: { readonly label: string; readonly icon: Icon } | null;
  readonly modules: readonly AdminModule[];
}

/** Held in any division: a page of both lists whichever the person sees. */
const anywhere = (key: string) => (permissions: DivisionPermissions) =>
  Object.values(permissions).some((held) => held.includes(key));

export const ADMIN_SECTIONS: readonly AdminSection[] = [
  {
    group: null,
    modules: [
      { label: "Dashboard", icon: LayoutDashboard, href: "/" },
      {
        label: "Orders",
        icon: ReceiptText,
        // Both divisions in one list with its own filter (ADR-093).
        href: "/orders",
        opens: anywhere("orders.view"),
      },
    ],
  },
  {
    group: { label: "Catalogue", icon: BookOpen },
    modules: [
      {
        label: "Products",
        icon: Package,
        href: "/products",
        opens: anywhere("catalogue.view"),
      },
      {
        label: "Categories",
        icon: FolderTree,
        href: "/categories",
        opens: anywhere("catalogue.view"),
      },
      {
        // The makers of the Store's groceries (ADR-150); a dish has none.
        label: "Brands",
        icon: Award,
        href: "/brands",
        opens: (permissions) => permissions.store?.includes("catalogue.view") === true,
      },
      {
        // Scan a pack, choose what it is (ADR-153).
        label: "Barcodes",
        icon: ScanBarcode,
        href: "/barcodes",
        opens: (permissions) => permissions.store?.includes("catalogue.edit") === true,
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
    group: { label: "Marketing", icon: HeartHandshake },
    modules: [
      // Every customer, one list for both divisions; order history is the caller's
      // own outlets' (M3.2, ADR-072).
      { label: "Customers", icon: Users, href: "/customers", opens: anywhere("customers.view") },
      // Offers, promo codes and banners, each made for the Kitchen or the Store, in one
      // list (ADR-093); points, one programme for both divisions (M3.5, ADR-079, ADR-135).
      { label: "Promotions", icon: BadgePercent, href: "/promotions", opens: anywhere("promotions.view") },
      { label: "Rewards", icon: Gift, href: "/rewards", opens: anywhere("promotions.view") },
    ],
  },
  {
    group: { label: "Inventory", icon: Boxes },
    modules: [
      // What is on hand, with its history and Receive items on the page (ADR-080, ADR-112).
      { label: "Stock", icon: Boxes, href: "/stock", opens: anywhere("inventory.view") },
      // Everyone the business buys from, for its stock and its equipment (ADR-110): for those
      // who work with stock, and those who keep the assets.
      {
        label: "Suppliers",
        icon: Truck,
        href: "/suppliers",
        alsoFrom: "admin.assets",
        opens: (permissions) =>
          ["inventory.view", "inventory.receive", "assets.edit"].some((key) => anywhere(key)(permissions)),
      },
      // The week's paying: what is owed, invoices that never came, checks waiting for their
      // supplier (ADR-134). For those who pay, and those who take deliveries in.
      {
        label: "Pay run",
        icon: Banknote,
        href: "/pay-run",
        opens: (permissions) => ["inventory.receive", "inventory.pay"].some((key) => anywhere(key)(permissions)),
      },
      // What was asked of a supplier, before it arrives; receiving works without one (ADR-115).
      { label: "Purchase orders", icon: ClipboardList, href: "/purchase-orders", opens: anywhere("inventory.view") },
      // Stock moved between the Kitchen and the Store without being sold (ADR-119).
      { label: "Transfers", icon: ArrowLeftRight, href: "/transfers", opens: anywhere("inventory.view") },
    ],
  },
  {
    group: { label: "Finance", icon: Landmark },
    modules: [
      // Finance at a glance: each figure opens the page it comes from; the admin only (ADR-117).
      { label: "Overview", icon: LineChart, href: "/finance", workspace: "admin.platform" },
      { label: "Transactions", icon: ArrowLeftRight, href: "/transactions", workspace: "admin.platform" },
      { label: "Refunds", icon: Undo2, href: "/refunds", workspace: "admin.platform" },
      // Money into the bank, set against what the till took; the admin only (ADR-113).
      { label: "Payouts", icon: HandCoins, href: "/payouts", workspace: "admin.platform" },
      // Sales for a range of local days; managers and admins (M3.4, ADR-078).
      {
        label: "Reports",
        icon: FileBarChart,
        href: "/reports",
        opens: anywhere("reports.view"),
      },
    ],
  },
  {
    // One page for every device, so a link of its own, not a group (ADR-091).
    group: null,
    modules: [
      {
        label: "Devices",
        icon: MonitorSmartphone,
        href: "/devices",
        workspace: "admin.location",
        opens: mayOpenDevices,
      },
    ],
  },
  {
    group: { label: "Location", icon: MapPin },
    modules: [
      // Each division's outlet settings (M3.1, ADR-066; the Store since M5.1).
      {
        label: "Opening hours",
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
      // The equipment and property of the location, for everyone with assets.view there:
      // the admin, managers, division staff and viewers (ADR-108).
      { label: "Assets", icon: Warehouse, href: "/assets", workspace: "admin.assets" },
      // Service due, assets in repair and the log of repairs and services (ADR-108 A2).
      { label: "Maintenance", icon: Wrench, href: "/maintenance", workspace: "admin.assets" },
      // Walk a room with a phone and scan the labels: what is there, missing or extra (ADR-128).
      { label: "Room checks", icon: ScanLine, href: "/assets/checks", workspace: "admin.assets" },
      // Places and categories: what the register is organised by (ADR-108).
      { label: "Setup", icon: SlidersHorizontal, href: "/assets/setup", workspace: "admin.assets" },
    ],
  },
  {
    group: { label: "Administration", icon: Settings },
    modules: [
      { label: "Settings", icon: Settings, href: "/platform", workspace: "admin.platform" },
      // The main site's words, pictures, links and order (ADR-149).
      { label: "Landing page", icon: PanelsTopLeft, href: "/landing-page", workspace: "admin.platform" },
      // People are not per division: one list for the location. The admin manages;
      // managers see their outlets' staff (M3.3, ADR-073).
      { label: "Staff", icon: UserCog, href: "/staff", opens: anywhere("staff.view") },
      // The admin's own roles (ADR-082).
      { label: "Roles and permissions", icon: KeyRound, href: "/roles", workspace: "admin.platform" },
      // Who changed what, for the admin only, with the authenticator code (M3.7, ADR-080).
      { label: "Audit log", icon: ScrollText, href: "/audit", workspace: "admin.platform" },
    ],
  },
];

const DIVISIONS: readonly DivisionCode[] = ["kitchen", "store"];

/** The cookie that remembers the division last used (a preference, not a session). */
export const DIVISION_COOKIE = "mk-admin-division";

/** The divisions the caller may manage, from their Admin workspaces. */
export function allowedDivisions(allowed: readonly string[]): DivisionCode[] {
  return DIVISIONS.filter((d) => allowed.includes(`admin.${d}`));
}

/** The division a path belongs to (`/kitchen/...`, `/store`), if any. */
export function divisionOfPath(pathname: string): DivisionCode | null {
  const first = pathname.split("/")[1];
  return DIVISIONS.find((d) => d === first) ?? null;
}

/**
 * The division last used: the one in the path, else the remembered one, else the first
 * the caller may manage. Null for staff with no division.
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

/** A module as the caller sees it: its page (if any) and whether it is "Soon". */
export interface ResolvedModule {
  readonly label: string;
  readonly icon: Icon;
  readonly href: string | null;
  /** Every address of the module: each division's page marks the same link. */
  readonly pages: readonly string[];
  readonly soon: boolean;
}

/**
 * The sections the caller sees: modules they may not open are left out, empty groups too.
 * A page of each division opens on `last`, the division last used, where they may open it.
 * Modules still to come ("Soon", no page) are for those who see the settings: other staff
 * see only what they can use (ADR-082).
 */
export function visibleSections(
  allowed: readonly string[],
  last: DivisionCode | null,
  permissions: DivisionPermissions,
) {
  const divisions = allowedDivisions(allowed);
  const held = (d: DivisionCode) => permissions[d] ?? [];
  const seesSettings = Object.values(permissions).some((mine) => mine.includes("settings.view"));
  const toCome = (m: AdminModule): ResolvedModule | null =>
    seesSettings ? { label: m.label, icon: m.icon, href: null, pages: [], soon: true } : null;
  const resolve = (m: AdminModule): ResolvedModule | null => {
    const { label, icon, byDivision, href } = m;
    if (byDivision) {
      const built = divisions.filter((d) => byDivision[d]);
      if (built.length === 0) return divisions.length > 0 && !m.kitchenOnly ? toCome(m) : null;
      const open = built.filter((d) => m.permission?.some((p) => held(d).includes(p)));
      const to = open.find((d) => d === last) ?? open[0];
      if (!to) return null;
      return { label, icon, href: byDivision[to]!, pages: open.map((d) => byDivision[d]!), soon: false };
    }
    if (!href) return toCome(m);
    if (m.workspace && !allowed.includes(m.workspace)) return null;
    // Without a workspace of its own, a page is the divisions': only theirs count.
    const everywhere = m.workspace ?? (m.alsoFrom && allowed.includes(m.alsoFrom));
    const counted = everywhere ? permissions : Object.fromEntries(divisions.map((d) => [d, held(d)]));
    if (m.opens && !m.opens(counted)) return null;
    return { label, icon, href, pages: [href], soon: m.soon === true };
  };
  return ADMIN_SECTIONS.map((section) => ({
    group: section.group,
    modules: section.modules.map(resolve).filter((m) => m !== null),
  })).filter((section) => section.modules.length > 0);
}

/** The first module the caller may open: the Dashboard since ADR-125 (the brand mark leads there). */
export function adminHome(
  allowed: readonly string[],
  last: DivisionCode | null,
  permissions: DivisionPermissions,
): string {
  if (allowed.length === 0) return "/workspaces";
  for (const section of visibleSections(allowed, last, permissions)) {
    for (const m of section.modules) if (m.href && !m.soon) return m.href;
  }
  return "/workspaces";
}
