import type { DivisionCode } from "./apps";

/**
 * The workspace registry (ADR-047, ADR-050, SECURITY §12.2). A workspace is a
 * destination: a staff application plus a path. Staff see applications, not
 * workspaces: Makola Admin (every management module, in one sidebar) and Makola
 * POS. The Kitchen and Store sites are customer-only (ADR-042). The database holds the same rows in
 * `public.workspaces` and decides who may open which instance
 * (`api.my_workspaces()`); `workspaces.test.ts` keeps the two identical.
 *
 * A workspace list is navigation only. Every destination checks authorization
 * again on the server and in the database.
 */

export type StaffAppId = "admin" | "pos";

/** The staff applications, in switcher and landing order (ADR-050). */
export const STAFF_APPS: readonly { readonly id: StaffAppId; readonly label: string; readonly description: string }[] =
  [
    { id: "admin", label: "Makola Admin", description: "Manage the business" },
    { id: "pos", label: "Makola POS", description: "Take counter orders" },
  ];
export type WorkspaceInstanceScope = "none" | "location" | "outlet";
export type WorkspaceAvailability = "live" | "planned";

export interface WorkspaceDefinition {
  readonly key: string;
  readonly app: StaffAppId;
  readonly path: string;
  readonly label: string;
  readonly description: string;
  readonly instanceScope: WorkspaceInstanceScope;
  readonly division: DivisionCode | null;
  readonly requiredAll: readonly string[];
  readonly requiredAny: readonly string[];
  readonly availability: WorkspaceAvailability;
  readonly sortOrder: number;
}

export const WORKSPACES = [
  {
    key: "pos.register",
    app: "pos",
    path: "/",
    label: "POS register",
    description: "Take counter orders and record payments",
    instanceScope: "outlet",
    division: null,
    requiredAll: ["pos.access", "pos.order.create"],
    requiredAny: [],
    availability: "live",
    sortOrder: 10,
  },
  {
    key: "admin.dashboard",
    app: "admin",
    path: "/",
    label: "Location dashboard",
    description: "Whole transactions across divisions",
    instanceScope: "location",
    division: null,
    requiredAll: ["admin.access", "orders.view.all"],
    requiredAny: [],
    availability: "live",
    sortOrder: 20,
  },
  {
    key: "admin.kitchen",
    app: "admin",
    path: "/kitchen",
    label: "Kitchen management",
    description: "Menu, orders, customers and settings of the Kitchen",
    instanceScope: "outlet",
    division: "kitchen",
    requiredAll: ["admin.access"],
    requiredAny: [
      "catalogue.view",
      "customers.view",
      "inventory.view",
      "orders.view",
      "promotions.view",
      "reports.view",
      "settings.view",
      "staff.view",
    ],
    availability: "live",
    sortOrder: 30,
  },
  {
    key: "admin.store",
    app: "admin",
    path: "/store",
    label: "Store management",
    description: "Products, orders, customers and settings of the Store",
    instanceScope: "outlet",
    division: "store",
    requiredAll: ["admin.access"],
    requiredAny: [
      "catalogue.view",
      "customers.view",
      "inventory.view",
      "orders.view",
      "promotions.view",
      "reports.view",
      "settings.view",
      "staff.view",
    ],
    availability: "live",
    sortOrder: 50,
  },
  {
    key: "admin.location",
    app: "admin",
    path: "/location",
    label: "Devices and printing",
    description: "Devices, Kitchen displays, printers and the print queue of a location",
    instanceScope: "location",
    division: null,
    requiredAll: ["admin.access"],
    requiredAny: ["devices.view", "print.view"],
    availability: "live",
    sortOrder: 60,
  },
  {
    key: "admin.assets",
    app: "admin",
    path: "/assets",
    label: "Assets and maintenance",
    description: "Equipment and property of a location, its service and room checks",
    instanceScope: "location",
    division: null,
    requiredAll: ["admin.access"],
    requiredAny: ["assets.view"],
    availability: "live",
    sortOrder: 65,
  },
  {
    key: "admin.platform",
    app: "admin",
    path: "/platform",
    label: "Platform settings",
    description: "Divisions, locations, taxes and platform settings",
    instanceScope: "none",
    division: null,
    requiredAll: ["admin.access", "platform.manage"],
    requiredAny: [],
    availability: "live",
    sortOrder: 70,
  },
] as const satisfies readonly WorkspaceDefinition[];

export type WorkspaceKey = (typeof WORKSPACES)[number]["key"];

const byKey = new Map<string, WorkspaceDefinition>(WORKSPACES.map((w) => [w.key, w]));

export function isWorkspaceKey(value: string): value is WorkspaceKey {
  return byKey.has(value);
}

export function getWorkspace(key: WorkspaceKey): WorkspaceDefinition {
  return byKey.get(key)!;
}

/** One authorized instance, as `api.my_workspaces()` returns it. */
export interface WorkspaceInstance {
  readonly key: WorkspaceKey;
  readonly app: StaffAppId;
  readonly path: string;
  readonly label: string;
  readonly description: string;
  readonly division_id: string | null;
  readonly division_code: DivisionCode | null;
  readonly division_name: string | null;
  readonly location_id: string | null;
  readonly location_name: string | null;
  readonly status: "available" | "planned" | "app_unavailable" | "offline_unavailable";
  readonly is_default: boolean;
  /**
   * True when the caller's roles alone open this instance (migration 0027). Access
   * that comes only from an individual grant is false: it shows in the app
   * switcher but never decides where the caller lands (ADR-060).
   */
  readonly via_role?: boolean;
}

/**
 * The path that opens an instance. A register instance carries its division as a
 * filter (`/?division=kitchen`); management workspaces already name their division.
 */
export function workspaceHref(instance: Pick<WorkspaceInstance, "key" | "path" | "division_code">): string {
  if (instance.key === "pos.register" && instance.division_code) {
    return `${instance.path}?division=${instance.division_code}`;
  }
  return instance.path;
}

/** A stable id for one instance (React keys, form values). */
export function workspaceInstanceId(instance: Pick<WorkspaceInstance, "key" | "division_id" | "location_id">): string {
  return [instance.key, instance.division_id ?? "-", instance.location_id ?? "-"].join("|");
}

/** One application the caller may open, and the workspace instance that opens it. */
export interface AppEntry {
  readonly app: StaffAppId;
  readonly label: string;
  readonly description: string;
  readonly instance: WorkspaceInstance;
}

const registryOrder = new Map<string, number>(WORKSPACES.map((w) => [w.key, w.sortOrder]));

/**
 * The applications the caller may open, in STAFF_APPS order. Each opens on the
 * caller's default workspace if it belongs to that application, otherwise on its
 * first available workspace in registry order (Admin: the dashboard, then the
 * modules). Navigation only: the destination checks access again.
 */
export function appEntries(instances: readonly WorkspaceInstance[]): AppEntry[] {
  const available = instances.filter((i) => i.status === "available");
  const entries: AppEntry[] = [];
  for (const app of STAFF_APPS) {
    const own = available
      .filter((i) => i.app === app.id)
      .sort((a, b) => (registryOrder.get(a.key) ?? 0) - (registryOrder.get(b.key) ?? 0));
    const instance = own.find((i) => i.is_default) ?? own[0];
    if (instance) entries.push({ app: app.id, label: app.label, description: app.description, instance });
  }
  return entries;
}

export type LandingDecision =
  | { readonly kind: "next"; readonly path: string }
  | { readonly kind: "workspace"; readonly instance: WorkspaceInstance }
  | { readonly kind: "selector" }
  | { readonly kind: "none" };

/**
 * Where a staff member lands after sign-in (SECURITY §12.3, ADR-050):
 * 1. a safe `next` on this host, 2. the default workspace if still available,
 * 3. the first application their roles open (Admin before POS), on its entry
 * workspace; access from an individual grant alone never decides it (ADR-060),
 * so a cashier with a receiving grant lands on the register; 4. otherwise the
 * first application they may open at all; 5. with workspaces but none available yet, the app chooser; with
 * none at all, the "none assigned" screen. Navigation only: the destination
 * re-checks access.
 */
export function chooseLanding(
  instances: readonly WorkspaceInstance[],
  safeNextPath: string | null,
  onTill = false,
): LandingDecision {
  if (safeNextPath && safeNextPath !== "/") return { kind: "next", path: safeNextPath };
  if (instances.length === 0) return { kind: "none" };
  const available = instances.filter((i) => i.status === "available");
  // A paired till opens the register for whoever may use it, a manager included (ADR-087).
  const register = onTill ? available.find((i) => i.key === "pos.register") : undefined;
  if (register) return { kind: "workspace", instance: register };
  const preferred = available.find((i) => i.is_default);
  if (preferred) return { kind: "workspace", instance: preferred };
  // The application of the caller's roles first (ADR-060): a cashier with a
  // receiving grant still lands on the register.
  const [byRole] = appEntries(available.filter((i) => i.via_role !== false));
  if (byRole) return { kind: "workspace", instance: byRole.instance };
  const [first] = appEntries(available);
  if (first) return { kind: "workspace", instance: first.instance };
  return { kind: "selector" };
}
