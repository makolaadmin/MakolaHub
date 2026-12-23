import "server-only";
import type { ApiClient } from "@makola/auth/server";
import type { DivisionCode } from "@makola/config";

/**
 * Order management in Admin, for the Kitchen and the Store (roadmap M2.5, M5.1, FR-S-01…03, FR-S-07, FR-S-08). Reads go
 * through `api.division_orders` and `api.outlet_order`, which return only what the
 * caller's outlets may see (ADR-036): their own groups, allocated amounts, the
 * customer's name and phone, and for mixed orders a count of the other items.
 */

export type GroupStatus =
  "held" | "pending" | "accepted" | "preparing" | "ready" | "out_for_delivery" | "completed" | "cancelled";

export interface OrderItem {
  readonly name: string;
  readonly variant_name: string | null;
  readonly kitchen_name?: string | null;
  readonly quantity: number;
  readonly line_subtotal_cents: number;
  readonly line_total_cents: number;
  readonly notes?: string | null;
  readonly modifiers: ReadonlyArray<{ group: string; option: string; kitchen_name?: string }>;
}

/** One division's group in the list (api.division_orders). */
export interface OrderRow {
  readonly id: string;
  readonly label: string;
  readonly division_code: string;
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
  readonly contact_phone: string | null;
  readonly timezone: string;
  readonly other_items: number;
  readonly can_take_payment: boolean;
  /** A ready pickup order is cancelled as not collected after this (ADR-052). */
  readonly collect_by: string | null;
  readonly amount_due_cents: number | null;
  readonly require_payment_before_handover: boolean;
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
    readonly created_at: string;
    readonly succeeded_at: string | null;
    readonly collected_by: string | null;
  }>;
  readonly refunds: ReadonlyArray<{
    readonly id: string;
    readonly kind: "late_payment" | "staff" | "provider";
    readonly status: "requested" | "sent" | "succeeded" | "failed" | "canceled";
    readonly amount_cents: number;
    readonly reason: string | null;
    readonly failure_message: string | null;
    readonly requested_by: string | null;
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

/** The division's groups placed since `since`, plus every one still open (newest first). */
export async function listDivisionOrders(client: ApiClient, division: DivisionCode, since: Date): Promise<OrderRow[]> {
  const { data, error } = await client.rpc("division_orders", { p: { since: since.toISOString(), limit: 200 } });
  if (error) throw new Error(`orders: ${error.message}`);
  return ((data ?? []) as unknown as OrderRow[])
    .filter((row) => row.division_code === division)
    .sort((a, b) => b.placed_at.localeCompare(a.placed_at));
}

export async function getOutletOrder(
  client: ApiClient,
  division: DivisionCode,
  groupId: string,
): Promise<OrderDetail | null> {
  const { data, error } = await client.rpc("outlet_order", { p_group_id: groupId });
  if (error) return null;
  const detail = data as unknown as Omit<OrderDetail, "collect_by">;
  if (detail.division_code !== division) return null;
  return { ...detail, collect_by: await collectBy(client, detail) };
}

/** The later of ready and the chosen pickup time, plus the outlet's collection deadline. */
async function collectBy(
  client: ApiClient,
  group: Pick<OrderRow, "status" | "method" | "ready_at" | "scheduled_for" | "division_location_id">,
): Promise<string | null> {
  if (group.status !== "ready" || group.method !== "pickup" || !group.ready_at) return null;
  const { data } = await client
    .schema("public")
    .from("division_locations")
    .select("collection_deadline_minutes")
    .eq("id", group.division_location_id)
    .maybeSingle();
  if (!data) return null;
  const from = Math.max(Date.parse(group.ready_at), group.scheduled_for ? Date.parse(group.scheduled_for) : 0);
  return new Date(from + data.collection_deadline_minutes * 60_000).toISOString();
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
