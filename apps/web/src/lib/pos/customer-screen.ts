import { paymentLabel } from "../payments";
import { countedSize } from "../catalogue/pieces";
import { formatWeight, lineCents, lineSize, type PosCartLine } from "./cart";
import type { PosItem, PosOrder } from "./types";

/**
 * The customer's screen (ADR-111): a second window of the till, on the monitor that faces the
 * customer. The till sends it what this customer may see and nothing else: no staff name, no note,
 * no other order. The window itself knows nothing: it has no session and asks no server.
 */

export const CUSTOMER_SCREEN_PATH = "/customer-screen";
const CHANNEL = "makola-customer-screen";
/** "Thank you" and the change stay this long, or until the next item. */
const THANKS_MS = 60_000;

export interface ScreenLine {
  readonly key: string;
  readonly name: string;
  readonly detail: string | null;
  readonly quantity: number;
  readonly cents: number;
  readonly photo: string | null;
}

export interface ScreenRow {
  readonly label: string;
  /** Null while the server works it out. */
  readonly cents: number | null;
  readonly kind?: string;
}

interface Totals {
  readonly rows: readonly ScreenRow[];
  readonly totalCents: number | null;
}

/** What the payment window says while it is open. */
interface Paying {
  /** The parts of a split taken so far. */
  readonly taken: readonly ScreenRow[];
  /** The app chosen for a direct payment, and what to send with it. */
  readonly app: string | null;
  readonly cents: number;
}

interface Thanks extends Totals {
  readonly changeCents: number | null;
}

/** What each part of the till says; null when it has nothing to say. */
export interface TillParts {
  readonly locked: boolean | null;
  /** The sale on the till, the newest line first. */
  readonly lines: readonly ScreenLine[] | null;
  readonly totals: Totals | null;
  /** An order sent earlier, while it is paid for. */
  readonly earlier: (Totals & { readonly lines: readonly ScreenLine[] }) | null;
  readonly paying: Paying | null;
  readonly thanks: Thanks | null;
  /** The shop's code for each app, as a picture (data URL). */
  readonly codes: Readonly<Record<string, string>> | null;
}

export type ScreenView =
  | { readonly show: "waiting" }
  | (Totals & {
      readonly show: "sale";
      readonly lines: readonly ScreenLine[];
      readonly code: { readonly cents: number; readonly image: string | null } | null;
    })
  | (Thanks & { readonly show: "thanks" });

export const NOTHING: TillParts = {
  locked: null,
  lines: null,
  totals: null,
  earlier: null,
  paying: null,
  thanks: null,
  codes: null,
};

/** What the customer sees. */
export function viewOf(till: TillParts): ScreenView {
  if (till.locked) return { show: "waiting" };
  if (till.thanks) return { show: "thanks", ...till.thanks };
  const lines = till.earlier?.lines ?? till.lines ?? [];
  if (!lines.length) return { show: "waiting" };
  const totals = till.earlier ??
    till.totals ?? {
      rows: [
        { label: "Subtotal", cents: lines.reduce((sum, line) => sum + line.cents, 0) },
        { label: "Tax", cents: null },
      ],
      totalCents: null,
    };
  const { paying } = till;
  return {
    show: "sale",
    lines,
    rows: [...totals.rows, ...(paying?.taken ?? [])],
    totalCents: totals.totalCents,
    code:
      paying?.app === "Zelle" && paying.cents > 0 ? { cents: paying.cents, image: till.codes?.Zelle ?? null } : null,
  };
}

interface Photographed extends PosItem {
  readonly image_url: string | null;
}

/** The sale's lines for the customer. The note is for the kitchen, so it is left out. */
export function saleLines(lines: readonly PosCartLine[], items: readonly Photographed[]): ScreenLine[] {
  return [...lines].reverse().map((line) => {
    const item = items.find((i) => i.offering_id === line.offeringId);
    const only = item?.variants.length === 1 ? item.variants[0]!.name : null;
    const size = line.unit ? formatWeight(line.quantity, line.unit) : (lineSize(line) ?? only);
    return {
      key: line.key,
      name: line.name,
      detail: [size === "Regular" ? null : size, ...line.modifierNames].filter(Boolean).join(" · ") || null,
      quantity: line.unit ? 1 : line.quantity,
      cents: lineCents(line),
      photo: item?.image_url ?? null,
    };
  });
}

/** The lines of an order sent earlier, without what was taken out of it. */
export function orderLines(order: PosOrder): ScreenLine[] {
  return order.groups
    .filter((group) => group.status !== "cancelled")
    .flatMap((group) =>
      group.items.map((item, index) => {
        const ordered = Number(item.quantity);
        const left = ordered - Number(item.removed_quantity ?? 0);
        const size =
          item.unit === "each"
            ? (countedSize(left, item.variant, item.pieces) ?? (item.variant === "Regular" ? null : item.variant))
            : formatWeight(left, item.unit);
        return {
          key: `${group.id}-${index}`,
          name: item.name,
          detail: [size, ...item.modifiers].filter(Boolean).join(" · ") || null,
          quantity: item.unit === "each" ? left : 1,
          cents: left > 0 ? Math.round((item.line_total_cents * left) / ordered) : 0,
          photo: null,
        };
      }),
    )
    .filter((line) => line.quantity > 0 && line.cents > 0);
}

type Payment = Pick<PosOrder["payments"][number], "method" | "amount_cents" | "change_cents"> & {
  readonly sent_with?: string | null;
};

type Message = { readonly ask: true } | { readonly view: ScreenView };

/** The till's side: it gathers what its parts say and sends the view when that changes. */
export class CustomerFeed {
  private till: TillParts = NOTHING;
  private channel: BroadcastChannel | null = null;
  private sent = "";
  private waiting = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** Starts sending; the answer stops it, and the customer sees the waiting screen. */
  open = (): (() => void) => {
    const channel = new BroadcastChannel(CHANNEL);
    this.channel = channel;
    this.sent = "";
    channel.onmessage = ({ data }: MessageEvent<Message>) => {
      if (!("ask" in data)) return;
      this.sent = "";
      this.send();
    };
    const leave = () => channel.postMessage({ view: { show: "waiting" } } satisfies Message);
    window.addEventListener("pagehide", leave);
    this.send();
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
      channel.close();
      clearTimeout(this.timer);
      this.channel = null;
    };
  };

  set = <K extends keyof TillParts>(part: K, value: TillParts[K]) => {
    this.till = { ...this.till, [part]: value };
    if (this.waiting) return;
    // One screen change is several of these: only the last one is sent.
    this.waiting = true;
    queueMicrotask(() => {
      this.waiting = false;
      this.send();
    });
  };

  /** The payment is saved: "Thank you", with the sums that are on the screen now. */
  thank = (payments: readonly Payment[]) => {
    const { rows, totalCents } = this.till.earlier ?? this.till.totals ?? { rows: [], totalCents: null };
    const change = payments.reduce((sum, p) => sum + (p.change_cents ?? 0), 0);
    this.set("thanks", {
      rows: [
        ...rows,
        { label: "Total", cents: totalCents },
        ...payments.map((p) => ({
          label: p.sent_with ?? paymentLabel(p.method),
          cents: p.amount_cents + (p.change_cents ?? 0),
        })),
      ],
      totalCents,
      changeCents: change || null,
    });
    clearTimeout(this.timer);
    this.timer = setTimeout(this.next, THANKS_MS);
  };

  /** The next customer. */
  next = () => {
    if (this.till.thanks) this.set("thanks", null);
  };

  private send() {
    if (!this.channel) return;
    const view = viewOf(this.till);
    const text = JSON.stringify(view);
    if (text === this.sent) return;
    this.sent = text;
    this.channel.postMessage({ view } satisfies Message);
  }
}

/** The customer's side: hears every view, the one of now first. */
export function followTill(onView: (view: ScreenView) => void): () => void {
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = ({ data }: MessageEvent<Message>) => {
    if ("view" in data) onView(data.view);
  };
  channel.postMessage({ ask: true } satisfies Message);
  return () => channel.close();
}
