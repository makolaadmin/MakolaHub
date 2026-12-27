import { byBarcode, sameCode } from "../barcode";
import { weighedIn } from "./cart";
import type { PosItem, PosVariant } from "./types";

/** The rules of the till's Checkout side (ADR-096): cash, the keypad, and finding a scanned item. */

/** Cents from "12.5", "$12.50" or "12"; null when not an amount. */
export function toCents(raw: string): number | null {
  const clean = raw.replace(/[$,\s]/g, "");
  if (!/^(\d{1,5}(\.\d{0,2})?|\.\d{1,2})$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

export type KeypadKind = "cash" | "count" | "weight";
export type KeypadKey = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "." | "back";

const WHOLE_DIGITS: Record<KeypadKind, number> = { cash: 5, weight: 3, count: 2 };

/** The number on the keypad's display after one more key; a key that makes no sense changes nothing. */
export function pressKey(text: string, key: KeypadKey, kind: KeypadKind): string {
  if (key === "back") return text.slice(0, -1);
  if (key === ".") return kind === "count" || text.includes(".") ? text : `${text || "0"}.`;
  const [whole = "", decimals] = text.split(".");
  if (decimals !== undefined) return decimals.length < 2 ? text + key : text;
  if (whole === "0") return kind === "count" ? key : key === "0" ? text : key;
  return whole.length < WHOLE_DIGITS[kind] ? text + key : text;
}

export interface Scanned<Item extends PosItem> {
  readonly item: Item;
  readonly variant: PosVariant;
}

/** The size a barcode belongs to or, without one, the size with that product code. */
export function findCode<Item extends PosItem>(items: readonly Item[], code: string): Scanned<Item> | null {
  const sizes = items.flatMap((item) => item.variants.map((variant) => ({ item, variant })));
  return (
    byBarcode(sizes, ({ variant }) => variant.barcode, code) ??
    sizes.find(({ variant }) => sameCode(variant.code, code)) ??
    null
  );
}

/** Sold by weight with nothing else to choose: the keypad asks for the weight. */
export function onlyWeighed(item: PosItem): boolean {
  return item.variants.length === 1 && item.modifier_groups.length === 0 && weighedIn(item.variants[0]!) !== null;
}
