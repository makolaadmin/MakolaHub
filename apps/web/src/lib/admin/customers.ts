/**
 * Admin → Customers (M3.2, ADR-072): the shapes `api.staff_customers` and
 * `api.staff_customer` return, and pure wording helpers (unit-tested).
 */

import type { DivisionCode } from "@makola/config";

export type CreatedVia = "online_signup" | "guest_checkout" | "pos" | "integration";

export interface CustomerRow {
  readonly id: string;
  readonly name: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly has_account: boolean;
  readonly created_via: CreatedVia;
  readonly created_at: string;
  readonly blocked: boolean;
  /** Orders at the caller's own outlets (ADR-036). */
  readonly orders: number;
  readonly last_order_at: string | null;
}

export interface CustomerList {
  readonly customers: readonly CustomerRow[];
  /** How many match the search and filters, on every page. */
  readonly total: number;
  readonly can_manage: boolean;
  /**
   * Below manager (owner decision D-9, I-2; 0160): a search of at least SEARCH_MIN_LETTERS,
   * the first 50 matches and no paging. `narrow` says more matched than were returned.
   */
  readonly search_only?: boolean;
  readonly narrow?: boolean;
}

export interface CustomerOrder {
  readonly group_id: string;
  readonly number: string;
  readonly order_ref: string;
  readonly placed_at: string;
  readonly channel: string;
  readonly division: string;
  readonly division_code: DivisionCode;
  readonly status: string;
  readonly total_cents: number;
  readonly payment_status: string;
  readonly cancel_reason: string | null;
}

export interface CustomerNote {
  readonly id: string;
  readonly body: string;
  readonly author: string;
  readonly created_at: string;
  readonly mine: boolean;
}

export interface CustomerDetail {
  readonly id: string;
  readonly name: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly has_account: boolean;
  readonly created_via: CreatedVia;
  readonly created_at: string;
  /** Guest records that joined this account (FR-C-43). */
  readonly guest_records: number;
  readonly blocked_at: string | null;
  readonly blocked_reason: string | null;
  readonly blocked_by: string | null;
  readonly can_manage: boolean;
  readonly stats: {
    readonly orders: number;
    readonly spent_cents: number;
    readonly not_collected: number;
    readonly first_order_at: string | null;
  };
  readonly orders: readonly CustomerOrder[];
  readonly notes: readonly CustomerNote[];
}

/** "+17135550142" → "(713) 555-0142"; other countries stay in E.164. */
export function displayPhone(e164: string | null): string {
  if (!e164) return "";
  const us = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return us ? `(${us[1]}) ${us[2]}-${us[3]}` : e164;
}

/** How the customer is known: an account, or a record from a guest order or the till. */
export function customerKind(c: { has_account: boolean; created_via: CreatedVia }): string {
  if (c.has_account) return "Account";
  if (c.created_via === "pos") return "Till";
  if (c.created_via === "integration") return "Partner";
  return "Guest";
}

/** The name to show; a record without one is named by its email or phone. */
export function customerName(c: { name: string | null; email: string | null; phone: string | null }): string {
  return c.name?.trim() || c.email || displayPhone(c.phone) || "No name";
}

/** Customers a page, as `api.staff_customers` returns them. */
export const CUSTOMERS_PER_PAGE = 50;

/** Below manager, the letters a search needs before it lists anyone (0160). */
export const SEARCH_MIN_LETTERS = 3;

/** The letters of a search as the database counts them: the like wildcards do not count. */
export function searchLetters(query: string): number {
  return query.trim().replace(/[\\%_]/g, "").length;
}

/** A search query as the database accepts it (trimmed, at most 80 characters). */
export function listQuery(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().slice(0, 80) : "";
}

/** The Type filter: the types Admin shows (customerKind), as the database names them. */
export type CustomerType = "account" | "guest" | "till" | "partner";
export const customerTypes: readonly { value: CustomerType; label: string }[] = [
  { value: "account", label: "Account" },
  { value: "guest", label: "Guest" },
  { value: "till", label: "Till" },
  { value: "partner", label: "Partner" },
];

/** A type from a search parameter; anything else means every type. */
export function listType(raw: unknown): CustomerType | null {
  return customerTypes.find((t) => t.value === raw)?.value ?? null;
}

/** The list URL for a query, filters and page; defaults are left out. */
export function listHref(q: string, blocked: boolean, page: number, type: CustomerType | null = null): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (type) params.set("type", type);
  if (blocked) params.set("filter", "blocked");
  if (page > 1) params.set("page", String(page));
  const s = params.toString();
  return s ? `/customers?${s}` : "/customers";
}
