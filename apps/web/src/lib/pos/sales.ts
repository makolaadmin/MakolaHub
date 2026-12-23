import { NO_DETAILS, type OrderDetails, type PosCartLine } from "./cart";
import type { PosAddon } from "./types";

/**
 * The till's sales (ADR-096): one is on the screen, the others wait. The Order and the Checkout
 * side show the same one, so switching never loses an item. They live in the till's memory only.
 */
export interface Sale {
  /** Also the key of its order until that is confirmed, so a retry cannot send it twice. */
  readonly key: string;
  readonly id: string;
  /** "Sale 1": the lowest number not in use. */
  readonly number: number;
  readonly lines: readonly PosCartLine[];
  readonly details: OrderDetails;
  readonly addon: PosAddon | null;
}

export interface Sales {
  readonly list: readonly Sale[];
  readonly activeId: string;
}

export const MAX_SALES = 6;

const fresh = (id: string, number: number): Sale => ({
  key: id,
  id,
  number,
  lines: [],
  details: NO_DETAILS,
  addon: null,
});

export function firstSale(id: string): Sales {
  return { list: [fresh(id, 1)], activeId: id };
}

export function activeSale(sales: Sales): Sale {
  return sales.list.find((s) => s.id === sales.activeId) ?? sales.list[0]!;
}

/** Nothing in it and nobody named: it is not worth a tab. */
export function isEmpty(sale: Sale): boolean {
  const { name, phone } = sale.details;
  return !sale.lines.length && !sale.addon && !name.trim() && !phone.trim();
}

export function changeActive(sales: Sales, change: (sale: Sale) => Sale): Sales {
  const active = activeSale(sales);
  return { ...sales, list: sales.list.map((s) => (s === active ? change(s) : s)) };
}

/** Holds the sale on the screen and starts another; an empty one is simply used. */
export function startSale(sales: Sales, id: string): Sales {
  if (isEmpty(activeSale(sales)) || sales.list.length >= MAX_SALES) return sales;
  let number = 1;
  while (sales.list.some((s) => s.number === number)) number += 1;
  return { list: [...sales.list, fresh(id, number)].sort((a, b) => a.number - b.number), activeId: id };
}

/** Brings a waiting sale back; the one left waits, unless it is empty. */
export function openSale(sales: Sales, id: string): Sales {
  if (id === sales.activeId || !sales.list.some((s) => s.id === id)) return sales;
  return { list: sales.list.filter((s) => s.id !== sales.activeId || !isEmpty(s)), activeId: id };
}

/** Sold, sent or cleared: the same tab, empty, with a new key. */
export function clearSale(sales: Sales, id: string): Sales {
  return { list: changeActive(sales, (s) => fresh(id, s.number)).list, activeId: id };
}

/** The next customer: with no other sale waiting, they are Sale 1 again. */
export function nextCustomer(sales: Sales): Sales {
  const [only, ...others] = sales.list;
  if (others.length || !only || only.number === 1 || !isEmpty(only)) return sales;
  return { ...sales, list: [{ ...only, number: 1 }] };
}
