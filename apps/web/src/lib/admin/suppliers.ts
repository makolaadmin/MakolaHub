import type { DivisionCode } from "@makola/config";
import { isDivision } from "./division";

/**
 * Suppliers (ADR-110): the business's one list, for what it sells and for its equipment. The
 * shapes `api.suppliers` and `api.supplier` return; the database decides who sees and changes
 * them, and leaves out what other outlets received.
 */

export interface SupplierRow {
  readonly id: string;
  readonly name: string;
  readonly contactName: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly isActive: boolean;
  readonly lastReceivedAt: string | null;
  /** What is owed for its deliveries, and how many of them have no total yet (ADR-112). */
  readonly owingCents: number;
  readonly withoutTotal: number;
}

export interface SupplierList {
  readonly canEdit: boolean;
  /** Whether the person sees stock anywhere: without it, nothing about receipts is shown. */
  readonly seesStock: boolean;
  /** Whether the person pays suppliers anywhere: without it, nothing about money is shown. */
  readonly canPay: boolean;
  readonly suppliers: readonly SupplierRow[];
}

/** An item received from the supplier at one division's outlet. */
export interface SupplierItem {
  readonly variantId: string;
  readonly division: DivisionCode;
  readonly name: string;
  readonly size: string | null;
  readonly unit: string;
  readonly lastQuantity: number;
  readonly lastReceivedAt: string;
  readonly lastCostCents: number | null;
}

export interface SupplierDetail {
  readonly id: string;
  readonly name: string;
  readonly contactName: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly accountNumber: string | null;
  readonly notes: string | null;
  readonly isActive: boolean;
  readonly canEdit: boolean;
  readonly seesStock: boolean;
  readonly canPay: boolean;
  /** Equipment bought from it, at the locations whose assets the person sees. */
  readonly assets: number;
  readonly items: readonly SupplierItem[];
}

/** What the panel edits. */
export type SupplierFields = Pick<
  SupplierDetail,
  "id" | "name" | "contactName" | "phone" | "email" | "accountNumber" | "notes" | "isActive"
>;

/** A supplier to choose when stock comes in. */
export interface SupplierChoice {
  readonly id: string;
  readonly name: string;
}

export type SupplierShow = "all" | "pay" | "on" | "off";

/** Something is owed, or a delivery still waits for its total. */
export const isOwed = (s: Pick<SupplierRow, "owingCents" | "withoutTotal">) => s.owingCents > 0 || s.withoutTotal > 0;

type Raw = Record<string, unknown>;
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : []);
const str = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

export function toSupplierList(raw: Raw): SupplierList {
  return {
    canEdit: raw.can_edit === true,
    seesStock: raw.sees_stock === true,
    canPay: raw.can_pay === true,
    suppliers: list(raw.suppliers).map((s) => ({
      id: String(s.id),
      name: String(s.name),
      contactName: str(s.contact_name),
      phone: str(s.phone),
      email: str(s.email),
      isActive: s.is_active !== false,
      lastReceivedAt: str(s.last_received_at),
      owingCents: Number(s.owing_cents ?? 0),
      withoutTotal: Number(s.without_total ?? 0),
    })),
  };
}

export function toSupplier(raw: Raw): SupplierDetail {
  return {
    id: String(raw.id),
    name: String(raw.name),
    contactName: str(raw.contact_name),
    phone: str(raw.phone),
    email: str(raw.email),
    accountNumber: str(raw.account_number),
    notes: str(raw.notes),
    isActive: raw.is_active !== false,
    canEdit: raw.can_edit === true,
    seesStock: raw.sees_stock === true,
    canPay: raw.can_pay === true,
    assets: Number(raw.assets ?? 0),
    items: list(raw.items).flatMap((i) =>
      isDivision(i.division)
        ? [
            {
              variantId: String(i.variant_id),
              division: i.division,
              name: String(i.name),
              size: str(i.size),
              unit: String(i.unit ?? "each"),
              lastQuantity: Number(i.last_quantity ?? 0),
              lastReceivedAt: String(i.last_received_at),
              lastCostCents:
                i.last_cost_cents === null || i.last_cost_cents === undefined ? null : Number(i.last_cost_cents),
            },
          ]
        : [],
    ),
  };
}

/** The suppliers to list: every word typed is found in the name, the contact, the phone or the email. */
export function findSuppliers(
  suppliers: readonly SupplierRow[],
  query: string,
  show: SupplierShow,
): readonly SupplierRow[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return suppliers.filter((s) => {
    if (show === "pay" && !isOwed(s)) return false;
    if ((show === "on" || show === "off") && s.isActive !== (show === "on")) return false;
    const text = [s.name, s.contactName, s.phone, s.email].filter(Boolean).join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
