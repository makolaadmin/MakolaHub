import type { DivisionCode } from "@makola/config";
import { DIVISION_WORDS } from "./division";
import { localToday } from "./order-dates";
import { toCsv } from "./reports";
import { STOCK_STATE_LABEL, stockState, type StockItem } from "./stock";

/**
 * Stock → Export (ADR-126): the lines the list shows (its division, search and level filter),
 * every page of them, with the codes a scanner reads. Quantities are plain numbers in the unit.
 */
export function stockCsv(
  lines: readonly { readonly division: DivisionCode; readonly item: StockItem }[],
  timeZone: string,
): string {
  const head = [
    "Item",
    "Size",
    "Division",
    "On hand",
    "Unit",
    "Status",
    "Low at",
    "At zero",
    "Barcode",
    "SKU",
    "Last change",
  ];
  const rows = lines.map(({ division, item }) => [
    item.name,
    item.size,
    DIVISION_WORDS[division].name,
    item.onHand,
    item.unit,
    STOCK_STATE_LABEL[stockState(item)],
    item.lowStockAt,
    item.mode === "tracked" ? "Stops selling" : "Keeps selling",
    item.barcode,
    item.sku,
    item.updatedAt ? localToday(timeZone, new Date(item.updatedAt)) : null,
  ]);
  return `\uFEFF${toCsv([head, ...rows])}`;
}
