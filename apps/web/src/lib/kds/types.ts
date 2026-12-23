/** The board a Kitchen display shows (api.kds_board; LOCAL_HARDWARE §7.2). No amounts, phone or email. */

export type KdsStatus = "held" | "pending" | "accepted" | "preparing" | "ready" | "completed" | "cancelled";

export interface KdsItem {
  readonly id: string;
  /** What is left to make or pack: units taken out are not counted (ADR-090). */
  readonly quantity: number;
  readonly name: string;
  readonly variant: string | null;
  readonly notes: string | null;
  readonly requires_preparation: boolean;
  readonly modifiers: readonly string[];
}

export interface KdsTicket {
  readonly id: string;
  readonly version: number;
  readonly label: string;
  readonly number: string;
  readonly status: KdsStatus;
  readonly hold_reason: string | null;
  readonly method: "pickup" | "delivery" | "counter_handover";
  readonly channel: "online" | "pos" | "phone" | "integration";
  readonly external_source: string | null;
  readonly customer: string | null;
  readonly order_note: string | null;
  /** An add-on's first order number (ADR-034, ADR-080): make it with that order. */
  readonly addon_to: string | null;
  readonly placed_at: string;
  readonly released_at: string | null;
  readonly release_at: string | null;
  readonly scheduled_for: string | null;
  readonly ready_at: string | null;
  readonly cancelled_at: string | null;
  readonly cancel_reason: string | null;
  readonly prep_minutes: number | null;
  readonly payment: {
    readonly status: string;
    readonly methods: readonly string[];
    readonly due_method: string | null;
  };
  readonly items: readonly KdsItem[];
  /** Taken out of the order (ADR-090): shown so nobody makes or packs them. */
  readonly removed?: readonly { readonly name: string; readonly variant: string | null; readonly quantity: number }[];
  readonly other_station_items: number;
  readonly requires_preparation: boolean;
  readonly other_groups: readonly { readonly division: string; readonly items: number }[];
}

export interface KdsRecall {
  readonly id: string;
  readonly version: number;
  readonly label: string;
  readonly number: string;
  readonly status: KdsStatus;
  readonly customer: string | null;
  readonly ready_at: string | null;
  readonly at: string | null;
  readonly cancel_reason: string | null;
}

export interface KdsBoard {
  readonly board_version: string;
  readonly server_now: string;
  readonly outlet: {
    readonly id: string;
    readonly division: string;
    readonly location: string;
    readonly timezone: string;
    readonly require_payment_before_handover: boolean;
  };
  readonly screen: {
    readonly name: string;
    readonly allow_complete: boolean;
    readonly show_held_scheduled: boolean;
    readonly sound_on_new: boolean;
    readonly ready_visible_minutes: number;
    readonly late_warn_percent: number;
    readonly late_alert_percent: number;
    /** Kitchen settings (0025): amber and red this many minutes after the ticket reached the kitchen. */
    readonly warning_minutes: number;
    readonly late_minutes: number;
    readonly scheduled_lead_minutes: number;
  };
  readonly groups: readonly KdsTicket[];
  readonly recall: readonly KdsRecall[];
  /** Paired displays only. */
  readonly device?: {
    readonly id: string;
    readonly name: string;
    readonly signal_topic: string;
    /** Interactive screens move orders; display-only screens (a wall TV) have no buttons. */
    readonly can_act: boolean;
    readonly can_complete: boolean;
    readonly mode: "interactive" | "display";
    readonly layout: "board" | "list";
    readonly orientation: "auto" | "landscape" | "portrait";
    readonly start_fullscreen: boolean;
    /** Kiosk mode: full screen on a tap, no long-press menu or pull-to-refresh, a hold-to-exit button. */
    readonly kiosk: boolean;
  };
}

/** A fetch result: a new board, "nothing changed", or why the screen cannot show one. */
export type BoardResult =
  | { readonly kind: "board"; readonly board: KdsBoard }
  | { readonly kind: "not_modified"; readonly server_now: string }
  | { readonly kind: "revoked" }
  | { readonly kind: "unpaired" }
  | { readonly kind: "error" };

export interface MoveResult {
  readonly ok: boolean;
  readonly error?: string;
  /** Someone else moved the group first; the screen refetches. */
  readonly stale?: boolean;
  readonly revoked?: boolean;
}
