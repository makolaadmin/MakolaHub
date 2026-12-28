import "server-only";
import type { ApiClient } from "@makola/auth/server";
import type { DivisionCode } from "@makola/config";
import { readAllPages } from "./order-pages";

/**
 * Order management in Admin, for the Kitchen and the Store (roadmap M2.5, M5.1, FR-S-01…03, FR-S-07, FR-S-08). Reads go
 * through `api.division_orders` and `api.outlet_order`, which return only what the
 * caller's outlets may see (ADR-036): their own groups, allocated amounts, the
 * customer's name and phone, and for mixed orders a count of the other items.
 */

export type GroupStatus =
  "held" | "pending" | "accepted" | "preparing" | "ready" | "out_for_delivery" | "completed" | "cancelled";

export interface OrderItem {
  /** Present in a group's full view (api.outlet_order), for taking an item out. */
  readonly id?: string;
  readonly name: string;
  readonly variant_name: string | null;
  /** Pieces in one of that size when it was ordered (ADR-146). */
  readonly pieces?: number | null;
  readonly kitchen_name?: string | null;
  readonly quantity: number;
  readonly unit_of_measure?: string;
  readonly line_subtotal_cents: number;
  readonly line_total_cents: number;
  readonly notes?: string | null;
  readonly modifiers: ReadonlyArray<{ group: string; option: string; kitchen_name?: string }>;
  /** What was taken out of the line (ADR-090): quantity 0 when nothing. */
  readonly removed?: { readonly quantity: number; readonly total_cents: number; readonly reason: string | null };
}

/** One division's group in the list (api.division_orders). */
export interface OrderRow {
  readonly id: string;
  readonly label: string;
  readonly division_code: DivisionCode;
  readonly division_location_id: string;
  readonly method: string;
  readonly status: GroupStatus;
  readonly hold_reason: string | null;
  readonly scheduled_for: string | null;
  readonly version: number;
  readonly total_cents: number;
  readonly prep_estimate_minutes: number | null;
  readonly accepted_at: string | null;
  readonly ready_at: string | null;
  readonly items: readonly OrderItem[];
  readonly order_id: string;
  readonly order_ref: string;
  readonly display_number: string;
  readonly channel: "online" | "pos" | "phone";
  readonly placed_at: string;
  readonly contact_name: string | null;
  readonly customer_note: string | null;
  readonly other_groups: number;
  /** The order's, kept apart from the group's status (pending, authorized, paid, …). */
  readonly payment_status: string;
  /** Ready and not marked collected an hour after pickup, where orders move by themselves (ADR-103): a manager decides. */
  readonly unknown_at?: string | null;
}

/** One group in full (api.outlet_order). */
export interface OrderDetail extends OrderRow {
  readonly origin_app: string;
  /** An add-on's first order number (ADR-034, ADR-080), or null. */
  readonly addon_to: string | null;
  readonly released_at: string | null;
  readonly started_at: string | null;
  readonly completed_at: string | null;
  readonly cancelled_at: string | null;
  readonly cancel_reason: string | null;
  readonly subtotal_cents: number;
  readonly discount_cents: number;
  readonly tax_cents: number;
  /** What this part costs now: its total less what was taken out; 0 once cancelled (ADR-090). */
  readonly owed_cents: number;
  /** Paid at the counter already: nothing can be taken out any more. */
  readonly paid_at_counter: boolean;
  readonly contact_phone: string | null;
  readonly timezone: string;
  readonly other_items: number;
  readonly can_take_payment: boolean;
  /** A ready pickup order is cancelled as not collected after this: one deadline per order (ADR-052, ADR-090). */
  readonly collect_by: string | null;
  readonly amount_due_cents: number | null;
  readonly require_payment_before_handover: boolean;
  /** The outlet moves orders along by itself (ADR-103): no Collect-by deadline, see unknown_at. */
  readonly auto_progress?: boolean;
  readonly can: { readonly fulfill: boolean; readonly cancel: boolean; readonly cancel_after_accept: boolean };
  readonly events: ReadonlyArray<{
    at: string;
    type: string;
    from: string | null;
    to: string | null;
    note: string | null;
    actor: string;
  }>;
}

/** The order's payments, refunds and chargebacks (api.order_payments, ADR-074). */
export interface OrderPayments {
  readonly order_id: string;
  readonly pay_online: boolean;
  readonly payment_status: string;
  readonly total_cents: number;
  /** What the order costs now (ADR-090). */
  readonly owed_cents: number;
  readonly payments: ReadonlyArray<{
    readonly id: string;
    readonly method: "cash" | "card_present" | "card_online" | string;
    readonly status: string;
    readonly amount_cents: number;
    readonly currency: string;
    readonly card_brand: string | null;
    readonly card_last4: string | null;
    readonly wallet: string | null;
    readonly provider_state: string | null;
    readonly livemode: boolean | null;
    readonly expires_at: string | null;
    readonly failure_message: string | null;
    readonly reference: string | null;
    readonly sent_with: string | null;
    readonly receipt_number: string | null;
    readonly payer_phone: string | null;
    readonly created_at: string;
    readonly succeeded_at: string | null;
    readonly collected_by: string | null;
  }>;
  readonly refunds: ReadonlyArray<{
    readonly id: string;
    readonly kind: "late_payment" | "staff" | "provider" | "order_change";
    readonly status: "requested" | "sent" | "succeeded" | "failed" | "canceled";
    readonly amount_cents: number;
    readonly reason: string | null;
    readonly failure_message: string | null;
    readonly requested_by: string | null;
    /** The part it was for, by division name; null for the whole order. */
    readonly part: string | null;
    readonly created_at: string;
    readonly settled_at: string | null;
    readonly attempts: number | null;
    readonly last_error: string | null;
    /** Failed, or still unsent after three tries: a person must look (defect A). */
    readonly stuck: boolean;
  }>;
  readonly disputes: ReadonlyArray<{
    readonly id: string;
    readonly status: string;
    readonly reason: string | null;
    readonly amount_cents: number;
    readonly opened_at: string;
  }>;
  /** What a staff refund would return: the card payment less every refund not failed. */
  readonly refundable_cents: number;
  readonly can_refund: boolean;
  /** Parts this person may refund on their own (payments.refund at that part's outlet), ADR-090. */
  readonly refundable_parts: ReadonlyArray<{
    readonly group_id: string;
    readonly division: string;
    readonly refundable_cents: number;
  }>;
}

export async function getOrderPayments(client: ApiClient, orderId: string): Promise<OrderPayments | null> {
  const { data, error } = await client.rpc("order_payments", { p_order_id: orderId });
  return error ? null : (data as unknown as OrderPayments);
}

/** What needs a person at the outlet: stuck refunds, open chargebacks, a stopped payments job. */
export interface PaymentsAttention {
  readonly card_payments_enabled: boolean;
  readonly job_stalled: boolean;
  readonly job_last_run_at: string | null;
  readonly items: ReadonlyArray<{
    readonly kind: "refund" | "dispute";
    readonly order_id: string;
    readonly order_ref: string;
    readonly display_number: string;
    readonly group_id: string | null;
    readonly amount_cents: number;
    readonly status: string;
    readonly detail: string | null;
  }>;
}

export async function getPaymentsAttention(client: ApiClient, outletId: string): Promise<PaymentsAttention | null> {
  const { data, error } = await client.rpc("payments_attention", { p_division_location_id: outletId });
  return error ? null : (data as unknown as PaymentsAttention);
}

const ORDER_PAGE = 1000;
/** 20,000 parts: far beyond a day at one shop; past it the page says the list is cut. */
const ORDER_PAGES = 20;

/**
 * Every group the caller may see placed in [since, until), plus every one still open
 * placed before `until` (newest first, a mixed order's parts together). All pages are
 * read (audit MAK-005, ADR-139); `complete` is false only past 20,000 parts.
 */
export async function listOrderWindow(
  client: ApiClient,
  since: Date,
  until?: Date,
): Promise<{ rows: OrderRow[]; complete: boolean }> {
  const { rows, complete } = await readAllPages<OrderRow>(
    async (offset, limit) => {
      const { data, error } = await client.rpc("division_orders", {
        p: { since: since.toISOString(), ...(until ? { until: until.toISOString() } : {}), limit, offset },
      });
      if (error) throw new Error(`orders: ${error.message}`);
      return (data ?? []) as unknown as OrderRow[];
    },
    ORDER_PAGE,
    ORDER_PAGES,
  );
  rows.sort((a, b) => b.placed_at.localeCompare(a.placed_at) || a.label.localeCompare(b.label));
  return { rows, complete };
}

/** Every group the caller may see placed since `since`, plus every one still open. */
export async function listOrders(client: ApiClient, since: Date): Promise<OrderRow[]> {
  return (await listOrderWindow(client, since)).rows;
}

/** Null for an order that is not there, or that belongs to an outlet the caller may not see. */
export async function getOutletOrder(client: ApiClient, groupId: string): Promise<OrderDetail | null> {
  const { data, error } = await client.rpc("outlet_order", { p_group_id: groupId });
  return error ? null : (data as unknown as OrderDetail);
}

/** A change asked of the shop that holds the order, still waiting or not made (ADR-157). */
export interface OrderRequest {
  readonly id: string;
  readonly kind: string;
  readonly to: string | null;
  readonly by: string | null;
  readonly created_at: string;
  readonly state: "waiting" | "refused" | "unanswered";
  readonly error: string | null;
}

export async function getOrderRequests(client: ApiClient, orderId: string): Promise<OrderRequest[]> {
  const { data } = await client.rpc("order_requests", { p_order_id: orderId });
  return (data as unknown as OrderRequest[] | null) ?? [];
}

/** The division's outlets at the caller's locations, for the realtime topics `outlet:<id>`. */
export async function divisionOutletIds(
  client: ApiClient,
  divisionId: string,
  locationIds: string[],
): Promise<string[]> {
  const { data } = await client
    .schema("public")
    .from("division_locations")
    .select("id")
    .eq("division_id", divisionId)
    .in("location_id", locationIds);
  return (data ?? []).map((row) => row.id);
}
