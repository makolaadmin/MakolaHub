/**
 * The audit log (M3.7, FR-M-14, ADR-080): who changed what, for the admin only. The
 * database (api.audit_log) checks audit.view with the authenticator code and filters;
 * this file only names actions and areas in plain words and lays out before and after.
 */

export interface AuditEntry {
  id: string;
  at: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorKind: "staff" | "customer" | "device" | "system";
  who: string;
  device: string | null;
  division: string | null;
  before: unknown;
  after: unknown;
}

export interface AuditPerson {
  id: string;
  name: string;
}

export interface AuditLog {
  entries: AuditEntry[];
  /** How many match the filters, on every page. */
  total: number;
  timeZone: string;
  people: AuditPerson[];
}

export interface AuditFilters {
  area: string | null;
  staffId: string | null;
  from: string | null;
  to: string | null;
}

/** The areas of the log: the first part of each action. */
export const AUDIT_AREAS: ReadonlyArray<{ key: string; label: string }> = [
  { key: "order", label: "Orders" },
  { key: "payment", label: "Payments" },
  { key: "catalogue", label: "Catalogue" },
  { key: "inventory", label: "Stock" },
  { key: "supplier", label: "Suppliers" },
  { key: "export", label: "Exports" },
  { key: "promotion", label: "Promotions" },
  { key: "rewards", label: "Rewards" },
  { key: "landing", label: "Landing page" },
  { key: "customer", label: "Customers" },
  { key: "staff", label: "Staff" },
  { key: "role", label: "Roles" },
  { key: "approval", label: "Approvals" },
  { key: "outlet", label: "Ordering settings" },
  { key: "location", label: "Location" },
  { key: "tax", label: "Sales tax" },
  { key: "device", label: "Devices" },
  { key: "kds", label: "Kitchen display" },
  { key: "kds_group", label: "Kitchen display groups" },
];

const ACTION_LABEL: Record<string, string> = {
  "export.products": "Products exported",
  "export.stock": "Stock exported",
  "export.customers": "Customers exported",
  "export.orders": "Orders exported",
  "export.assets": "Assets exported",
  "export.transactions": "Transactions exported",
  "export.reports": "Report exported",
  "approval.granted": "Manager approval given",
  "catalogue.availability_changed": "Availability changed",
  "catalogue.brand_created": "Brand added",
  "catalogue.brand_deleted": "Brand deleted",
  "catalogue.brand_logo_set": "Brand logo changed",
  "catalogue.brand_saved": "Brand saved",
  "catalogue.categories_reordered": "Categories reordered",
  "catalogue.category_archived": "Category archived",
  "catalogue.category_created": "Category added",
  "catalogue.category_saved": "Category saved",
  "catalogue.image_added": "Photo added",
  "catalogue.offering_created": "Product added",
  "catalogue.offering_updated": "Product saved",
  "catalogue.option_availability": "Option availability changed",
  "catalogue.snap_marked": "Groceries marked for EBT",
  "catalogue.option_group_archived": "Option group archived",
  "catalogue.option_group_created": "Option group added",
  "catalogue.option_group_saved": "Option group saved",
  "catalogue.price_changed": "Price changed",
  "catalogue.product_deleted": "Product deleted",
  "catalogue.product_updated": "Product details saved",
  "customer.blocked": "Customer blocked",
  "customer.contact_updated": "Customer contact changed",
  "customer.guest_history_linked": "Guest orders linked",
  "customer.note_added": "Customer note added",
  "customer.note_deleted": "Customer note deleted",
  "customer.unblocked": "Customer unblocked",
  "device.created": "Device added",
  "device.deleted": "Device deleted",
  "device.kiosk_set": "Kiosk setting changed",
  "device.paired": "Device paired",
  "device.pairing_code_issued": "Pairing code issued",
  "device.renamed": "Device renamed",
  "device.till_side_changed": "Till's starting side changed",
  "device.revoked": "Device revoked",
  "device.rotation_requested": "Device key rotation requested",
  "device.screen_saved": "Screen saved",
  "device.token_rotated": "Device key rotated",
  "finance.deposit_recorded": "Deposit recorded",
  "finance.deposit_voided": "Deposit voided",
  "finance.refund_recorded": "Refund given at the counter",
  "finance.refund_settled": "Refused refund given back at the counter",
  "finance.refund_retried": "Refund tried again",
  "inventory.adjusted": "Stock adjusted",
  "inventory.count_approved": "Stock count approved",
  "inventory.count_discarded": "Stock count discarded",
  "inventory.count_finished": "Stock count finished",
  "inventory.count_given_up": "Stock count given up",
  "inventory.count_started": "Stock count started",
  "inventory.counted": "Stock counted",
  "inventory.delivery_cancelled": "Delivery taken back",
  "inventory.delivery_checked": "Invoice details entered",
  "inventory.delivery_paid": "Supplier paid",
  "inventory.delivery_received": "Delivery received",
  "inventory.low_stock_set": "Low-stock line set",
  "inventory.order_cancelled": "Purchase order cancelled",
  "inventory.order_changed": "Purchase order changed",
  "inventory.order_closed": "Purchase order closed",
  "inventory.order_placed": "Purchase order placed",
  "inventory.order_reopened": "Purchase order opened again",
  "inventory.payment_removed": "Supplier payment removed",
  "inventory.received": "Stock received",
  "inventory.transfer_undone": "Transfer undone",
  "inventory.transferred": "Stock transferred",
  "kds.ticket_hidden": "Ticket hidden",
  "kds.ticket_restored": "Ticket restored",
  "kds_group.created": "Display group added",
  "kds_group.deleted": "Display group deleted",
  "kds_group.renamed": "Display group renamed",
  "kds_group.screens_moved": "Screens moved",
  "landing.banner_saved": "Landing page: banner saved",
  "landing.categories_saved": "Landing page: categories saved",
  "landing.favorites_saved": "Landing page: favorites saved",
  "landing.footer_saved": "Landing page: footer saved",
  "landing.header_saved": "Landing page: header saved",
  "landing.hero_saved": "Landing page: top saved",
  "landing.layout_saved": "Landing page: order changed",
  "landing.search_saved": "Landing page: search result saved",
  "location.details_saved": "Location details saved",
  "location.pay_code_removed": "Payment code removed",
  "location.pay_code_saved": "Payment code saved",
  "platform.color_changed": "Admin color changed",
  "location.stock_count_approval_saved": "Approval of stock counts changed",
  "location.till_registration_saved": "Till registration saved",
  "order.contact_phone_changed": "Order phone number changed",
  "order.item_removed": "Item taken out",
  "order.not_collected": "Marked not collected",
  "order.collected_later": "Marked collected later",
  "order.payment_not_completed": "Payment not completed",
  "order.pickup_time_changed": "Pickup time changed",
  "order.voided": "Order voided",
  "outlet.auto_accept_saved": "Auto-accept saved",
  "outlet.auto_progress_saved": "Automatic status saved",
  "outlet.card_payments_saved": "Card payments saved",
  "outlet.ebt_snap_saved": "EBT SNAP saved",
  "outlet.delivery_saved": "Delivery saved",
  "outlet.hours_saved": "Opening hours saved",
  "outlet.kitchen_settings_saved": "Kitchen settings saved",
  "outlet.ordering_paused": "Online ordering paused",
  "outlet.ordering_resumed": "Online ordering resumed",
  "outlet.ordering_saved": "Ordering settings saved",
  "outlet.special_day_removed": "Special day removed",
  "outlet.special_day_saved": "Special day saved",
  "payment.dispute_opened": "Card dispute opened",
  "payment.event_rejected": "Payment message rejected",
  "payment.late_refund_queued": "Late payment refunded",
  "payment.record": "Payment recorded",
  "payment.refund_requested": "Refund requested",
  "promotion.rewards.update": "Rewards settings saved",
  "rewards.adjust": "Points adjusted",
  "role.archived": "Role deleted",
  "role.created": "Role added",
  "role.updated": "Role changed",
  "staff.default_workspace_set": "Default workspace set",
  "staff.details_changed": "Staff details changed",
  "staff.invited": "Staff member invited",
  "staff.mfa_reset": "Two-step sign-in reset",
  "staff.password_changed": "Password changed",
  "staff.password_reset": "Password reset",
  "staff.permission_granted": "Permission given",
  "staff.permission_revoked": "Permission taken away",
  "staff.reactivated": "Staff member reactivated",
  "staff.renamed": "Staff member renamed",
  "staff.role_assigned": "Role given",
  "staff.role_revoked": "Role taken away",
  "staff.signed_in": "Signed in",
  "staff.signed_out": "Signed out",
  "staff.suspended": "Staff member suspended",
  "staff.deactivated": "Staff member deactivated",
  "staff.tablet_opened": "Opened the stock tablet",
  "staff.tablet_pin_locked": "Tablet PIN locked after wrong tries",
  "staff.tablet_pin_set": "Tablet PIN set",
  "staff.workspace_handoff": "Opened another workspace",
  "supplier.saved": "Supplier saved",
  "tax.rate_changed": "Tax rate changed",
  "tax.rate_confirmed": "Tax rate confirmation or note saved",
};

const PROMOTION_KIND: Record<string, string> = { offer: "Offer", code: "Promo code", banner: "Banner" };
const PROMOTION_VERB: Record<string, string> = {
  update: "saved",
  create: "added",
  archive: "archived",
  on: "turned on",
  off: "turned off",
  move: "moved",
};

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** An action in plain words: a known label, the promotion pattern, or the action's own words. */
export function actionLabel(action: string): string {
  const known = ACTION_LABEL[action];
  if (known) return known;
  const parts = action.split(".");
  if (parts[0] === "promotion" && parts.length === 3 && PROMOTION_KIND[parts[1]!] && PROMOTION_VERB[parts[2]!]) {
    return `${PROMOTION_KIND[parts[1]!]} ${PROMOTION_VERB[parts[2]!]}`;
  }
  return sentence(parts.slice(1).join(" ").split("_").join(" ") || action);
}

export function areaOf(action: string): string {
  return action.split(".")[0] ?? action;
}

export function areaLabel(action: string): string {
  const key = areaOf(action);
  return AUDIT_AREAS.find((a) => a.key === key)?.label ?? sentence(key.split("_").join(" "));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The filters from the page address; anything unknown is dropped. */
export function auditFilters(params: Record<string, string | string[] | undefined>): AuditFilters {
  const one = (k: string) => {
    const v = params[k];
    return typeof v === "string" ? v : null;
  };
  const area = one("area");
  const staff = one("staff");
  const from = one("from");
  const to = one("to");
  return {
    area: area && AUDIT_AREAS.some((a) => a.key === area) ? area : null,
    staffId: staff && UUID.test(staff) ? staff : null,
    from: from && DAY.test(from) ? from : null,
    to: to && DAY.test(to) ? to : null,
  };
}

export interface FieldChange {
  field: string;
  before: string | null;
  after: string | null;
}

function show(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  // A few plain values (an export's filters): "Search: ama · Type: guest", or "None".
  if (isRecord(value) && Object.values(value).every((v) => v === null || typeof v !== "object")) {
    const parts = Object.entries(value).map(([k, v]) => `${fieldLabel(k)}: ${String(v)}`);
    return parts.length ? parts.join(" · ") : "None";
  }
  return JSON.stringify(value);
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Before and after, field by field: only the fields that changed when both sides are
 * records; every field of the one side when only one is (an addition or a removal).
 */
export function fieldChanges(before: unknown, after: unknown): FieldChange[] {
  const b = isRecord(before) ? before : null;
  const a = isRecord(after) ? after : null;
  if (!b && !a) {
    if (before === null && after === null) return [];
    return [{ field: "value", before: show(before), after: show(after) }];
  }
  const keys = [...new Set([...Object.keys(b ?? {}), ...Object.keys(a ?? {})])].sort();
  const changes: FieldChange[] = [];
  for (const key of keys) {
    const was = show(b?.[key]);
    const now = show(a?.[key]);
    if (b && a && was === now) continue;
    changes.push({ field: key, before: was, after: now });
  }
  return changes;
}

/** A field name in plain words: unit_cost_cents → Unit cost cents. */
export function fieldLabel(field: string): string {
  return sentence(field.split("_").join(" "));
}

type Json = Record<string, unknown>;
const text = (v: unknown) => (typeof v === "string" ? v : null);

export function toAuditLog(raw: Json): AuditLog {
  const entries = Array.isArray(raw.entries) ? (raw.entries as Json[]) : [];
  const people = Array.isArray(raw.people) ? (raw.people as Json[]) : [];
  return {
    entries: entries.map((e) => ({
      id: String(e.id),
      at: String(e.at),
      action: String(e.action),
      entityType: String(e.entity_type),
      entityId: text(e.entity_id),
      actorKind: (["staff", "customer", "device", "system"] as const).find((k) => k === e.actor_kind) ?? "system",
      who: text(e.who) ?? "System",
      device: text(e.device),
      division: text(e.division),
      before: e.before ?? null,
      after: e.after ?? null,
    })),
    total: Number(raw.total ?? 0),
    timeZone: text(raw.timezone) ?? "UTC",
    people: people.map((p) => ({ id: String(p.id), name: String(p.name) })),
  };
}

/** Entries a page, as api.audit_log returns them. */
export const AUDIT_PER_PAGE = 50;

/** The log's address for its filters and page; what is not chosen is left out. */
export function auditHref(filters: AuditFilters, page = 1): string {
  const params = new URLSearchParams();
  if (filters.area) params.set("area", filters.area);
  if (filters.staffId) params.set("staff", filters.staffId);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/audit?${query}` : "/audit";
}
