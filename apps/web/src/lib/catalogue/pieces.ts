/**
 * Pieces (ADR-146): a size can say how many pieces it holds, so "2" is never read as two pieces
 * when it means two plates. One wording for the till, the kitchen screen, orders and the site.
 * The order emails keep their own copy (supabase/functions/notify-outbox/render.ts).
 */

/** Sizes that take a plural. Anything else stays as it is typed: "2 Large", "2 Family". */
const PLURAL =
  /(^|\s)(bag|basket|bottle|bowl|box|bucket|can|carton|case|cup|dish|glass|jar|order|pack|pan|piece|plate|platter|portion|pot|roll|serving|skewer|slice|stick|tray|tub|wrap)$/i;

function plural(size: string): string {
  if (!PLURAL.test(size)) return size;
  return /(x|s|sh)$/i.test(size) ? `${size}es` : `${size}s`;
}

/**
 * How many of a size, and the pieces they come to when it is counted in pieces: "1 Plate (2 pcs)",
 * "2 Plates = 4 pcs", "3 × 8 Pieces = 24 pcs", "2 Large Pans". A dish's one unnamed size is an
 * order: "2 orders = 4 pcs". `total` is all the pieces, not the pieces in one.
 */
export function amountWords(quantity: number, size: string | null, total: number | null = null): string {
  const q = Number(quantity);
  const count = Number.isInteger(q) ? String(q) : q.toFixed(2).replace(/0+$/, "");
  const counted = total !== null && Number.isInteger(q) && total > q;
  const name = counted && (!size || size === "Regular") ? "order" : size;
  if (!name) return count;
  const text = /\d/.test(name)
    ? `${count} × ${name}`
    : `${count} ${q > 1 && Number.isInteger(q) ? plural(name) : name}`;
  if (!counted) return text;
  if (q !== 1) return `${text} = ${total} pcs`;
  // "8 Pieces" already says 8.
  return says(name, total) ? text : `${text} (${total} pcs)`;
}

const says = (size: string, pieces: number) => new RegExp(`(^|\\D)${pieces}(\\D|$)`).test(size);

/** All the pieces of a line, or null when its size is not counted in pieces. */
export function piecesOf(quantity: number, pieces: number | null | undefined): number | null {
  return pieces ? Number(quantity) * pieces : null;
}

/** The words of a line whose size is counted in pieces; null when it is not, to show the size as before. */
export function countedSize(quantity: number, size: string | null, pieces: number | null | undefined): string | null {
  return pieces && pieces > 1 ? amountWords(quantity, size, piecesOf(quantity, pieces)) : null;
}

/** For a line that puts the size in brackets already: "1 Plate, 2 pcs". */
export const unbracketed = (words: string) => words.replace(/ \((\d+ pcs)\)$/, ", $1");

/** A size to choose, with the pieces in one: "Plate (2 pcs)". */
export function sizeWithPieces(size: string, pieces: number | null | undefined): string {
  return pieces && pieces > 1 && !says(size, pieces) ? `${size} (${pieces} pcs)` : size;
}
