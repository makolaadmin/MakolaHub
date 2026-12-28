import "server-only";
import type { DivisionCode, WorkspaceInstance } from "@makola/config";
import { isTablet, type DeviceRow } from "@/components/admin/devices/types";
import { deviceScope, devicesInScope, type AccessOutlet } from "@/components/admin/devices/scope";
import { mergeAttention } from "@/components/admin/orders/orders-view";
import type { StaffContext } from "@/lib/auth/staff";
import { formatCents, parseMaintenanceQuery } from "./assets";
import { assetLocation, loadMaintenanceList } from "./assets-server";
import {
  attentionItems,
  bestSellers,
  changeOf,
  comingUp,
  daysBetween,
  outletLine,
  periodOf,
  soFarBefore,
  soFarLastWeek,
  stockCounts,
  toOrderFigures,
  wallClock,
  type AttentionItem,
  type BestSeller,
  type Change,
  type OrderFigures,
  type OutletLine,
} from "./dashboard";
import { divisionsWith } from "./division-server";
import { loadFinanceOverview } from "./finance-server";
import { financeLock } from "./finance-lock-server";
import { getPaymentsAttention, listOrders, type OrderRow } from "./orders";
import { localToday, startOfLocalDay } from "./order-dates";
import { divisionOutletSettings } from "./outlet-settings-server";
import { addDays, type ReportDay, type ReportHour } from "./reports";
import { loadPayRun } from "./pay-run-server";
import { divisionOutlets, loadSalesReport } from "./reports-server";
import { toStockCounts } from "./stock-counts";
import { loadStockLevels, stockOutlets } from "./stock-server";

type Client = StaffContext["client"];

/** A device counts as online when it was seen in the last 90 seconds, as Devices judges it. */
const ONLINE_MS = 90_000;

/** Net sales over a run of days, and how they stand against the same days last time. */
export interface PeriodSales {
  readonly from: string;
  readonly cents: number;
  readonly change: Change;
}

export interface DashboardSales {
  readonly currency: string;
  readonly todayCents: number;
  /** Against the same day last week, up to this moment. */
  readonly change: Change;
  /** Monday to today, and the 1st to today; null when it could not be read. */
  readonly week: PeriodSales | null;
  readonly month: PeriodSales | null;
  readonly days: readonly ReportDay[];
  readonly from: string;
  readonly best: readonly BestSeller[];
}

export interface DashboardData {
  readonly name: string;
  readonly location: string | null;
  readonly today: string;
  readonly minute: number;
  readonly timeZone: string;
  /** The divisions whose orders the person sees: a tag beside each order when there are two. */
  readonly divisions: readonly DivisionCode[];
  readonly outlets: readonly OutletLine[];
  /** Null without reports.view. */
  readonly sales: DashboardSales | null;
  /** Null without orders.view. */
  readonly orders: OrderFigures | null;
  readonly upcoming: readonly OrderRow[];
  readonly attention: readonly AttentionItem[];
  /** Whether anything Needs attention looks at could be read: without it the card is left out. */
  readonly watching: boolean;
  /** The outlets' private topics, so the page refreshes when an order moves (ADR-038). */
  readonly topics: readonly string[];
}

/** A part that cannot be read leaves its section out; the rest of the dashboard still shows. */
async function quietly<T>(work: () => Promise<T>): Promise<T | null> {
  try {
    return await work();
  } catch {
    return null;
  }
}

const has = (instances: readonly WorkspaceInstance[], key: string) => instances.filter((i) => i.key === key);

async function loadDevices(client: Client, instances: readonly WorkspaceInstance[], now: number) {
  const locationId = has(instances, "admin.location")[0]?.location_id;
  if (!locationId) return null;
  const [access, outlets, devices] = await Promise.all([
    client.rpc("my_access"),
    client.schema("public").from("division_locations").select("id").eq("location_id", locationId).eq("is_active", true),
    client.rpc("list_devices", { p_location_id: locationId }),
  ]);
  if (devices.error) return null;
  const scope = deviceScope(
    ((access.data as { outlets?: AccessOutlet[] } | null)?.outlets ?? []) as AccessOutlet[],
    locationId,
    (outlets.data ?? []).map((o) => o.id),
  );
  if (!scope.all && scope.displayOutlets.size === 0) return null;
  const mine = devicesInScope((devices.data as unknown as DeviceRow[] | null) ?? [], scope);
  // A stock tablet sleeps between tasks: silence from it is no fault.
  const offline = mine.filter(
    (d) =>
      !isTablet(d) &&
      d.status === "active" &&
      (d.last_seen_at === null || now - Date.parse(d.last_seen_at) >= ONLINE_MS),
  ).length;
  return { offline };
}

/** Today's order figures, counted in the database with no row limit (ADR-132). */
async function orderCounts(client: Client, dayStart: Date): Promise<OrderFigures> {
  const { data, error } = await client.rpc("division_order_counts", { p: { since: dayStart.toISOString() } });
  if (error) throw new Error(`order counts: ${error.message}`);
  return toOrderFigures(data);
}

/** Net sales for a run of days, as Reports counts them (api.sales_report_together). */
async function netOf(client: Client, ids: string[], from: string, to: string): Promise<number> {
  const { data, error } = await client.rpc("sales_report_together", { p_outlet_ids: ids, p_from: from, p_to: to });
  if (error) throw new Error(error.message);
  return (data as unknown as { summary: { net_cents: number } }).summary.net_cents;
}

async function hoursOf(client: Client, ids: string[], day: string): Promise<ReportHour[]> {
  const { data, error } = await client.rpc("sales_hours_together", { p_outlet_ids: ids, p_day: day });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as ReportHour[];
}

/**
 * This week or this month, against the same days last time: its whole days before today's
 * match, and the day that matches today up to this moment, so a morning is not set against a
 * whole day.
 */
async function periodSales(
  client: Client,
  ids: string[],
  kind: "week" | "month",
  today: string,
  now: Date,
): Promise<PeriodSales> {
  const { from, to, before } = periodOf(kind, today);
  const [cents, full, partial] = await Promise.all([
    netOf(client, ids, from, to),
    before.fullTo >= before.from ? netOf(client, ids, before.from, before.fullTo) : 0,
    before.partial
      ? hoursOf(client, ids, before.partial).then((h) => soFarBefore(h, now, daysBetween(before.partial!, today)))
      : 0,
  ]);
  return { from, cents, change: changeOf(cents, full + partial) };
}

/** The shop's clock: the first outlet the person sees, else the first location's. */
async function shopTimeZone(client: Client, instances: readonly WorkspaceInstance[], outletZone: string | null) {
  if (outletZone) return outletZone;
  const locationId = instances.find((i) => i.location_id)?.location_id;
  const { data } = locationId
    ? await client.schema("public").from("locations").select("timezone").eq("id", locationId).maybeSingle()
    : { data: null };
  return data?.timezone ?? "UTC";
}

/**
 * What Needs attention looks at besides today's orders: payments, refunds, stock, devices,
 * service and invoices never scanned. Each part is null when the person may not read it.
 */
async function attentionParts(
  client: Client,
  instances: readonly WorkspaceInstance[],
  orderOutlets: readonly { id: string }[],
  now: Date,
) {
  const assets = has(instances, "admin.assets");
  const [payments, stock, devices, maintenance, refunds, invoices, counts, shopServer] = await Promise.all([
    orderOutlets.length
      ? quietly(async () => {
          const read = await Promise.all(orderOutlets.map((o) => getPaymentsAttention(client, o.id)));
          const merged = mergeAttention(read.filter((a) => a !== null));
          return { items: merged.items.length, stalled: merged.job_stalled };
        })
      : null,
    quietly(async () => {
      const outlets = await stockOutlets(client, instances);
      if (outlets.length === 0) return null;
      const levels = await Promise.all(outlets.map((o) => loadStockLevels(client, o.id)));
      const items = levels.flatMap((l) => (l.ok ? l.levels.items : []));
      return levels.some((l) => l.ok) ? stockCounts(items) : null;
    }),
    quietly(() => loadDevices(client, instances, now.getTime())),
    assets.length
      ? quietly(async () => {
          const locationId = assetLocation(assets);
          if (!locationId) return null;
          const list = await loadMaintenanceList(client, locationId, parseMaintenanceQuery({}));
          return list.ok ? list.value.counts : null;
        })
      : null,
    // Finance's figures only when Finance itself would open (ADR-121): never around its code.
    has(instances, "admin.platform").length
      ? quietly(async () => {
          const lock = await financeLock(client);
          if (lock.locked) return null;
          const overview = await loadFinanceOverview(client);
          if (!overview.ok) return null;
          const { attention, attentionCents } = overview.value;
          return { count: attention, note: attention > 0 ? formatCents(attentionCents) : undefined };
        })
      : null,
    // Deliveries with no invoice (ADR-134), for those who take deliveries in or pay them.
    has(instances, "admin.kitchen").length || has(instances, "admin.store").length
      ? quietly(async () => {
          const run = await loadPayRun(client);
          return run.ok ? { missing: run.value.counts.missing } : null;
        })
      : null,
    // Counts from the stock tablet, for those who see stock; the database refuses the rest.
    has(instances, "admin.kitchen").length || has(instances, "admin.store").length
      ? quietly(async () => {
          const { data, error } = await client.rpc("stock_counts");
          return error ? null : { waiting: toStockCounts(data).waiting.length };
        })
      : null,
    // The shop servers the person manages (none for anyone else, and none on a shop server itself).
    has(instances, "admin.location").length
      ? quietly(async () => {
          const { data, error } = await client.rpc("list_sites");
          const sites = (data ?? []) as unknown as { flags: number; failures: number }[];
          return error ? null : { flags: sites.reduce((sum, site) => sum + site.flags + site.failures, 0) };
        })
      : null,
  ]);
  return { payments, stock, devices, maintenance, refunds, invoices, counts, shopServer };
}

export interface Notifications {
  readonly items: readonly AttentionItem[];
  /** Whether anything could be read: without it the bell says so rather than "All clear". */
  readonly watching: boolean;
  /** The outlets' private topics, so a new order shows at once (ADR-038). */
  readonly topics: readonly string[];
}

/**
 * The bell (ADR-131): the Dashboard's Needs attention, read the same way with the person's own
 * session, so both always agree.
 */
export async function loadNotifications(
  context: StaffContext,
  instances: readonly WorkspaceInstance[],
  now = new Date(),
): Promise<Notifications> {
  const client = context.client;
  const [orderDivisions, orderOutlets] = await Promise.all([
    divisionsWith(instances, "orders.view"),
    divisionOutlets(client, instances, "orders.view"),
  ]);
  const timeZone = await shopTimeZone(client, instances, orderOutlets[0]?.timeZone ?? null);
  const dayStart = startOfLocalDay(localToday(timeZone, now), timeZone);
  const [orders, parts] = await Promise.all([
    orderDivisions.length ? quietly(() => orderCounts(client, dayStart)) : null,
    attentionParts(client, instances, orderOutlets, now),
  ]);
  return {
    items: attentionItems({ orders, ...parts }),
    watching: [orders, ...Object.values(parts)].some((part) => part !== null),
    topics: orderOutlets.map((o) => `outlet:${o.id}`),
  };
}

/**
 * Everything the Dashboard shows, each part read through the same function as the page it
 * opens, with the person's own session: the database decides what they may see, and a part
 * it refuses is simply left out.
 */
export async function loadDashboard(
  context: StaffContext,
  instances: readonly WorkspaceInstance[],
  now = new Date(),
): Promise<DashboardData> {
  const client = context.client;
  const [orderDivisions, orderOutlets, reportOutlets] = await Promise.all([
    divisionsWith(instances, "orders.view"),
    divisionOutlets(client, instances, "orders.view"),
    divisionOutlets(client, instances, "reports.view"),
  ]);
  const settingsDivisions = [
    ...new Set([...orderDivisions, ...(await divisionsWith(instances, "settings.view"))]),
  ].sort();

  const timeZone = await shopTimeZone(
    client,
    instances,
    orderOutlets[0]?.timeZone ?? reportOutlets[0]?.timeZone ?? null,
  );
  const today = localToday(timeZone, now);
  const dayStart = startOfLocalDay(today, timeZone);
  const reportIds = reportOutlets.map((o) => o.id);
  const lastWeekDate = addDays(today, -7);
  const from = addDays(today, -13);

  const [settings, rows, orders, todayReport, daysReport, lastWeekHours, week, month, parts] = await Promise.all([
    Promise.all(
      settingsDivisions.map(async (division) => {
        const s = await quietly(() =>
          divisionOutletSettings(
            client,
            instances.filter((i) => i.division_code === division),
          ),
        );
        return s ? outletLine(division, s, now) : null;
      }),
    ),
    orderDivisions.length ? quietly(() => listOrders(client, dayStart)) : null,
    orderDivisions.length ? quietly(() => orderCounts(client, dayStart)) : null,
    reportIds.length ? quietly(() => loadSalesReport(client, reportIds, today, today)) : null,
    reportIds.length ? quietly(() => loadSalesReport(client, reportIds, from, today)) : null,
    reportIds.length ? quietly(() => hoursOf(client, reportIds, lastWeekDate)) : null,
    reportIds.length ? quietly(() => periodSales(client, reportIds, "week", today, now)) : null,
    reportIds.length ? quietly(() => periodSales(client, reportIds, "month", today, now)) : null,
    attentionParts(client, instances, orderOutlets, now),
  ]);

  const sales =
    todayReport?.ok && daysReport?.ok
      ? (() => {
          const todayCents = todayReport.report.summary.net_cents;
          const lastWeekCents = lastWeekHours ? soFarLastWeek(lastWeekHours, now) : 0;
          return {
            currency: todayReport.report.outlet.currency,
            todayCents,
            change: changeOf(todayCents, lastWeekCents),
            week,
            month,
            days: daysReport.report.days,
            from,
            best: bestSellers(daysReport.report.items),
          } satisfies DashboardSales;
        })()
      : null;
  const watching = [orders, ...Object.values(parts)].some((part) => part !== null);

  return {
    name: context.session.display_name,
    location: instances.find((i) => i.location_name)?.location_name ?? null,
    today,
    minute: wallClock(now, timeZone).minute,
    timeZone,
    divisions: orderDivisions,
    outlets: settings.filter((line) => line !== null),
    sales,
    orders,
    upcoming: rows ? comingUp(rows) : [],
    attention: attentionItems({ orders, ...parts }),
    watching,
    topics: orderOutlets.map((o) => `outlet:${o.id}`),
  };
}
