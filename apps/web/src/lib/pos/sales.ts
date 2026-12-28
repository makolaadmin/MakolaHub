import { NO_DETAILS, type OrderDetails, type PosCartLine } from "./cart";
import type { PosAddon } from "./types";

/**
 * The till's sales (ADR-096, ADR-158). Checkout has several: one is on the screen, the others wait.
 * The Order side has one of its own, so a customer can be checked out while an order is being
 * taken. They live in the till's memory only.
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

const freeNumber = (list: readonly Sale[]) => {
  let number = 1;
  while (list.some((s) => s.number === number)) number += 1;
  return number;
};
const inOrder = (list: readonly Sale[]) => [...list].sort((a, b) => a.number - b.number);

/** Holds the sale on the screen and starts another; an empty one is simply used. */
export function startSale(sales: Sales, id: string): Sales {
  if (isEmpty(activeSale(sales)) || sales.list.length >= MAX_SALES) return sales;
  return { list: inOrder([...sales.list, fresh(id, freeNumber(sales.list))]), activeId: id };
}

/**
 * An order moved to Checkout to be paid (ADR-158): a sale of its own, on the screen. What was there
 * waits, unless it was empty. Null when no more can wait.
 */
export function takeOrder(sales: Sales, order: Sale): Sales | null {
  const active = activeSale(sales);
  const waiting = isEmpty(active) ? sales.list.filter((s) => s !== active) : sales.list;
  if (waiting.length >= MAX_SALES) return null;
  return { list: inOrder([...waiting, { ...order, number: freeNumber(waiting) }]), activeId: order.id };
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
