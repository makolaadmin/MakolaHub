import { pressKey, toCents, type KeypadKey } from "./checkout";

/**
 * The rules of the tender window (ADR-109). A sale is paid with one or more tenders; nothing is
 * saved until together they cover the total, and then all of them are saved with the sale.
 */

export const TENDER_METHODS = ["cash", "card_present", "ebt_snap", "check", "direct_pay"] as const;
export type TenderMethod = (typeof TENDER_METHODS)[number];

/** What the cashier wrote down: a check's number and phone, or a transfer's app, reference and receipt. */
export interface TenderDetails {
  readonly reference?: string;
  readonly sent_with?: string;
  readonly receipt_number?: string;
  /** In E.164. */
  readonly payer_phone?: string;
}

/** Which details a payment type has, and the longest each may be; the database holds the same rules. */
export const DETAILS: Partial<Record<TenderMethod, Partial<Record<keyof TenderDetails, number>>>> = {
  check: { reference: 40, payer_phone: 20 },
  direct_pay: { sent_with: 20, reference: 40, receipt_number: 40 },
};

export interface Tender {
  readonly method: TenderMethod;
  /** What the customer gave. Cash may be more than the balance; the rest never is. */
  readonly cents: number;
  readonly details?: TenderDetails;
}

/** One payment, as api.sell_at_counter and api.record_counter_tenders take it. */
export interface TenderPayload extends TenderDetails {
  readonly method: TenderMethod;
  readonly amount_cents: number;
  readonly received_cents?: number;
}

const sum = (tenders: readonly Tender[]) => tenders.reduce((total, t) => total + t.cents, 0);

/** Still to pay after these; never less than nothing. */
export const balanceAfter = (total: number, tenders: readonly Tender[]) => Math.max(0, total - sum(tenders));

/**
 * The payments that settle the total exactly, or null when these tenders do not. All the cash is
 * one payment: it is counted into one drawer, and gives change once.
 */
export function settle(total: number, tenders: readonly Tender[]): TenderPayload[] | null {
  const cash = sum(tenders.filter((t) => t.method === "cash"));
  const others = tenders.filter((t) => t.method !== "cash" && t.cents > 0);
  const inCash = total - sum(others);
  if (inCash < 0 || inCash > cash) return null;
  return [
    ...others.map((t) => ({
      method: t.method,
      amount_cents: t.cents,
      ...t.details,
    })),
    // Cash that is not needed after all is all change, so it is not a payment.
    ...(inCash > 0 ? [{ method: "cash" as const, amount_cents: inCash, received_cents: cash }] : []),
  ];
}

/** What goes back to the customer: only cash gives change. */
export function changeDue(total: number, tenders: readonly Tender[]): number {
  return settle(total, tenders) ? Math.max(0, sum(tenders) - total) : 0;
}

// ── The amount being typed ───────────────────────────────────────────────────

/** Typed digits, then the notes tapped on top of them. */
export interface Entry {
  readonly text: string;
  readonly notes: readonly number[];
  /** Filled in for the cashier: the next key or note starts afresh. */
  readonly preset: boolean;
}

export const EMPTY: Entry = { text: "", notes: [], preset: false };
/** US notes, largest first, in cents. */
export const NOTES = [10000, 5000, 2000, 1000, 500, 200, 100] as const;
/** The most the keypad can hold: $99,999.99. */
const MOST = 9_999_999;

const dollars = (cents: number) => (cents / 100).toFixed(2);

export const entryCents = (entry: Entry): number =>
  (toCents(entry.text) ?? 0) + entry.notes.reduce((total, n) => total + n, 0);

/** "$50.00", or the digits as they are typed: "$12." */
export const entryText = (entry: Entry): string =>
  entry.notes.length || !entry.text ? dollars(entryCents(entry)) : entry.text;

export const preset = (cents: number): Entry => (cents > 0 ? { text: dollars(cents), notes: [], preset: true } : EMPTY);

export function addNote(entry: Entry, note: number): Entry {
  const from = entry.preset ? EMPTY : entry;
  return entryCents(from) + note > MOST ? entry : { ...from, notes: [...from.notes, note] };
}

/** A digit after notes, or after an amount filled in, starts a new amount. */
export const typeKey = (entry: Entry, key: Exclude<KeypadKey, "back">): Entry => ({
  text: pressKey(entry.preset || entry.notes.length ? "" : entry.text, key, "cash"),
  notes: [],
  preset: false,
});

/** The "–" key: the last note, else the last digit; an amount filled in goes whole. */
export function takeBack(entry: Entry): Entry {
  if (entry.notes.length) return { ...entry, notes: entry.notes.slice(0, -1) };
  return entry.preset ? EMPTY : { ...entry, text: entry.text.slice(0, -1) };
}

/** The "%" key: the typed number as a percent of the balance. 50 on $44.99 is $22.50. */
export function percentOf(entry: Entry, balance: number): Entry | null {
  const percent = entry.preset || entry.notes.length ? null : toCents(entry.text);
  if (!percent || percent > 10000) return null;
  return preset(Math.round((balance * percent) / 10000));
}

/** The next of `ways` equal shares of what is left: the first ones carry the odd cents. */
export const shareOf = (balance: number, ways: number) => Math.ceil(balance / Math.max(1, ways));
