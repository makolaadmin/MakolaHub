/**
 * Shapes returned by the POS functions of migration 0020 (api.pos_register,
 * api.pos_catalogue, api.pos_orders). Prices are cents from the database; the
 * browser never sends one back (ADR-005).
 */

export type DivisionCode = "kitchen" | "store";
export type PosMethod = "pickup" | "counter_handover" | "delivery";

export interface PosOutlet {
  readonly id: string;
  readonly division_id: string;
  readonly division_code: DivisionCode;
  readonly division_name: string;
  readonly short_label: string;
  readonly methods: readonly PosMethod[];
  readonly prep_minutes_min: number;
  readonly prep_minutes_max: number;
  readonly open: boolean;
  readonly can_override_cutoff: boolean;
  readonly can_record_payment: boolean;
  readonly can_void: boolean;
  /** The outlet takes EBT SNAP (Admin → Store → Ordering, ADR-109). */
  readonly ebt_snap: boolean;
  /** ISO times for a later pickup (the next 14 days, every 15 minutes). */
  readonly slots: readonly string[];
}

export type TerminalState = "none" | "unknown" | "revoked" | "active";

export interface PosRegisterInfo {
  readonly server_now: string;
  readonly idle_minutes: number;
  readonly locked: boolean;
  readonly staff: { readonly id: string; readonly name: string; readonly username: string };
  readonly location: {
    readonly id: string;
    readonly name: string;
    readonly timezone: string;
    readonly terminal_required: boolean;
  } | null;
  readonly terminal_state: TerminalState;
  readonly terminal: {
    readonly id: string;
    readonly name: string;
    /** The side it opens on after sign-in (Admin → Devices, ADR-097). */
    readonly opens_on: "order" | "checkout";
  } | null;
  readonly can_find_customers: boolean;
  readonly can_create_customers: boolean;
  readonly can_view_all: boolean;
  readonly outlets: readonly PosOutlet[];
}

export interface PosVariant {
  readonly variant_id: string;
  readonly name: string;
  readonly is_default: boolean;
  readonly sold_by: "unit" | "weight" | "volume";
  readonly unit: string;
  readonly price_cents: number;
  readonly compare_at_cents: number | null;
  /** The best offer on this size (ADR-079): its label and its saving on one unit. */
  readonly offer_label: string | null;
  readonly offer_unit_discount_cents: number | null;
  readonly is_available: boolean;
  /** 8 to 14 digits, or null for what has none (ADR-096). */
  readonly barcode: string | null;
  /** The shop's own code or PLU, which a cashier can type (ADR-153). */
  readonly code?: string | null;
  /** On hand minus reserved, for tracked stock; null when untracked. */
  readonly stock: number | null;
  /** Pieces in one (ADR-146); null when it is not counted in pieces. */
  readonly pieces?: number | null;
}

export interface PosModifierOption {
  readonly id: string;
  readonly name: string;
  readonly price_delta_cents: number;
  readonly is_default: boolean;
}

export interface PosModifierGroup {
  readonly id: string;
  readonly name: string;
  readonly min_select: number;
  readonly max_select: number;
  readonly options: readonly PosModifierOption[];
}

export interface PosItem {
  readonly offering_id: string;
  readonly division_location_id: string;
  readonly division_id: string;
  readonly division_code: DivisionCode;
  readonly product_id: string;
  readonly name: string;
  readonly image_path: string | null;
  readonly category_ids: readonly string[];
  readonly is_featured: boolean;
  readonly sort_order: number;
  readonly variants: readonly PosVariant[];
  readonly modifier_groups: readonly PosModifierGroup[];
}

export interface PosCategory {
  readonly id: string;
  readonly division_code: DivisionCode;
  readonly name: string;
  readonly icon: string | null;
}

export interface PosCatalogue {
  readonly items: readonly PosItem[];
  readonly categories: readonly PosCategory[];
}

export type GroupStatus =
  "held" | "pending" | "accepted" | "preparing" | "ready" | "out_for_delivery" | "completed" | "cancelled";

export interface PosOrderGroup {
  readonly id: string;
  readonly label: string;
  readonly division: string;
  readonly division_code: DivisionCode;
  readonly method: PosMethod;
  readonly status: GroupStatus;
  readonly hold_reason: string | null;
  readonly scheduled_for: string | null;
  readonly ready_at: string | null;
  readonly cancel_reason: string | null;
  readonly division_location_id: string;
  readonly items: ReadonlyArray<{
    readonly name: string;
    readonly variant: string;
    /** Pieces in one of that size when it was ordered (ADR-146); null when not counted. */
    readonly pieces?: number | null;
    readonly quantity: number;
    /** "each", or what the quantity weighs in ("lb"). */
    readonly unit: string;
    /** Units staff took out of the order (ADR-090); a weighed line is taken out whole. */
    readonly removed_quantity: number;
    /** The line as ordered, before anything was taken out. */
    readonly line_total_cents: number;
    readonly note: string | null;
    readonly modifiers: readonly string[];
  }>;
}

export type PaymentStatus =
  "unpaid" | "pending" | "partially_paid" | "paid" | "partially_refunded" | "refunded" | "voided";

export interface PosOrder {
  readonly id: string;
  readonly number: string;
  readonly order_ref: string;
  readonly channel: "pos" | "phone";
  readonly status: string;
  readonly payment_status: PaymentStatus;
  readonly placed_at: string;
  readonly customer: string | null;
  readonly phone: string | null;
  readonly note: string | null;
  readonly placed_by: string | null;
  readonly placed_by_me: boolean;
  readonly terminal: string | null;
  readonly subtotal_cents: number;
  readonly discount_cents: number;
  readonly tax_cents: number;
  readonly total_cents: number;
  /** What the order costs now: cancelled parts and items taken out are not paid for (ADR-090). */
  readonly owed_cents: number;
  /** Still to pay: owed less what was paid and not refunded. The till takes exactly this. */
  readonly due_cents: number;
  readonly paid_cents: number;
  readonly payments: ReadonlyArray<{
    readonly method: string;
    readonly amount_cents: number;
    readonly change_cents: number | null;
    /** A check's number, or a direct payment's reference number. */
    readonly reference: string | null;
    readonly sent_with: string | null;
    readonly receipt_number: string | null;
    readonly payer_phone: string | null;
    readonly at: string;
  }>;
  readonly groups: readonly PosOrderGroup[];
  /** An add-on's first order number (ADR-034, ADR-080), or null. */
  readonly addon_to: string | null;
  /** The numbers of this order's add-ons, oldest first. */
  readonly addons: readonly string[];
}

/** The open order the cashier is adding items to (FR-C-35, ADR-080). */
export interface PosAddon {
  readonly orderId: string;
  readonly number: string;
  readonly customer: string | null;
  /** Per division id: the original's pickup time, kept for the add-on when still offered. */
  readonly pickupAt: Readonly<Record<string, string>>;
}

export interface PosCustomer {
  readonly id: string;
  readonly name: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly blocked: boolean;
  /** What the search matched (ADR-151). */
  readonly found_by?: "name" | "phone" | "email";
}

export interface PosQuote {
  readonly subtotal_cents: number;
  /** Every saving: the offers plus a code or a reward. */
  readonly discount_cents: number;
  /** The offers' part of discount_cents (already in the line prices the cashier sees). */
  readonly offers_cents: number;
  /** A promo code: applied, or not used because the offers save more (ADR-079). */
  readonly code: { readonly code: string; readonly applied: boolean; readonly amount_cents: number } | null;
  readonly reward: { readonly points: number; readonly amount_cents: number } | null;
  readonly tax_cents: number;
  readonly fee_cents: number;
  readonly total_cents: number;
  /** The most EBT SNAP can pay of it; 0 where it is off (ADR-109). */
  readonly snap_eligible_cents: number;
}
