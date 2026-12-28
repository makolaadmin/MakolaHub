export type TillSide = "order" | "checkout";

/** One device of a location, as `api.list_devices` returns it. */
export interface DeviceRow {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly status: "pending_pairing" | "active" | "revoked";
  readonly division_location_id: string | null;
  readonly outlet: string | null;
  readonly last_seen_at: string | null;
  readonly paired_at: string | null;
  readonly revoked_at: string | null;
  readonly revoke_reason: string | null;
  readonly user_agent: string | null;
  readonly pairing_expires_at: string | null;
  readonly rotate_requested_at: string | null;
  readonly created_at: string;
  /** Tills only: the side it opens on after sign-in (ADR-097). */
  readonly opens_on: TillSide | null;
  readonly screen: {
    readonly kiosk: boolean;
    readonly mode: "interactive" | "display";
    readonly layout: "board" | "list";
    readonly orientation: "auto" | "landscape" | "portrait";
    readonly start_fullscreen: boolean;
    readonly allow_complete: boolean;
    readonly show_held_scheduled: boolean;
    readonly sound_on_new: boolean;
    readonly ready_visible_minutes: number;
  } | null;
}

/** The shared tablet employees receive and count stock on (ADR-156). */
export const isTablet = (d: Pick<DeviceRow, "kind">) => d.kind === "stock_tablet";

export const isTill = (d: Pick<DeviceRow, "kind">) => d.kind === "pos_terminal";

export interface KitchenSettings {
  readonly division_location_id: string;
  readonly auto_accept_online: boolean;
  readonly auto_accept_pos: boolean;
  readonly warning_minutes: number;
  readonly late_minutes: number;
  readonly scheduled_lead_minutes: number;
  /** On every screen of the Kitchen (0032). */
  readonly sound_on_new: boolean;
  readonly show_upcoming: boolean;
  readonly ready_visible_minutes: number;
  readonly alert_minutes: number | null;
  readonly recipients: readonly { readonly id: string; readonly name: string; readonly has_email: boolean }[];
  /** Only for those who can edit (staff email addresses). */
  readonly candidates: readonly { readonly id: string; readonly name: string; readonly email: string | null }[] | null;
  readonly can_edit: boolean;
}
