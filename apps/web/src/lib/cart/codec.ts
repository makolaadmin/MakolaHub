/**
 * The global cart (ADR-049): one cookie on the parent domain, so the landing
 * page, Makola Kitchen and Makola Store all show the same cart. It holds only
 * identifiers and quantities, never a price, name or total: the server prices
 * every line from the catalogue on each read, and checkout re-prices through the
 * database (ADR-005, SECURITY §5). The cookie is HttpOnly; pages read the cart
 * through GET /api/cart.
 */

export const CART_COOKIE = "mk-cart";
/** Enough for a grocery shop. Dishes with many extras can fill the cookie sooner: then the cart is full. */
export const CART_MAX_LINES = 40;
/** Browsers keep cookies up to about 4 KB; the cart stays well under that. */
export const CART_MAX_ENCODED = 3600;
export const CART_MAX_QUANTITY = 99;
export const CART_MAX_AGE = 30 * 24 * 60 * 60;

export interface CartLine {
  /** division_offerings.id: fixes the division, so the price can never be another division's. */
  readonly offeringId: string;
  readonly variantId: string;
  readonly quantity: number;
  /** modifier_options.id values, sorted. */
  readonly modifierIds: readonly string[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export function isQuantity(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= CART_MAX_QUANTITY;
}

/** Two lines with the same key are the same item and merge. */
export function lineKey(line: Pick<CartLine, "offeringId" | "variantId" | "modifierIds">): string {
  return [line.offeringId, line.variantId, ...[...line.modifierIds].sort()].join(".");
}

/** A uuid as 22 base64url characters (its 16 bytes), to keep the cookie small. */
function packId(id: string): string {
  return Buffer.from(id.replace(/-/g, ""), "hex").toString("base64url");
}
function unpackId(packed: unknown): string | null {
  if (typeof packed !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(packed)) return null;
  const hex = Buffer.from(packed, "base64url").toString("hex");
  if (hex.length !== 32) return null;
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  return isUuid(id) ? id : null;
}

function normalise(raw: unknown): CartLine | null {
  if (!Array.isArray(raw) || raw.length < 3 || raw.length > 4) return null;
  const [packedOffering, packedVariant, quantity, packedModifiers = []] = raw as unknown[];
  const offeringId = unpackId(packedOffering);
  const variantId = unpackId(packedVariant);
  if (!Array.isArray(packedModifiers)) return null;
  const modifiers = packedModifiers.map(unpackId);
  if (!isUuid(offeringId) || !isUuid(variantId) || !isQuantity(quantity)) return null;
  if (modifiers.length > 10 || !modifiers.every(isUuid)) return null;
  return { offeringId, variantId, quantity, modifierIds: [...new Set(modifiers)].sort() };
}

/** Reads a cookie value. Anything malformed is dropped, never trusted. */
export function decodeCart(value: string | undefined | null): CartLine[] {
  if (!value || value.length > CART_MAX_ENCODED) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
  } catch {
    return [];
  }
  if (!parsed || typeof parsed !== "object" || (parsed as { v?: unknown }).v !== 1) return [];
  const lines = (parsed as { l?: unknown }).l;
  if (!Array.isArray(lines)) return [];
  const merged = new Map<string, CartLine>();
  for (const raw of lines.slice(0, CART_MAX_LINES)) {
    const line = normalise(raw);
    if (line && !merged.has(lineKey(line))) merged.set(lineKey(line), line);
  }
  return [...merged.values()];
}

/** Encodes the cart, or returns null when it would not fit in one cookie. */
export function encodeCart(lines: readonly CartLine[]): string | null {
  if (lines.length > CART_MAX_LINES) return null;
  const payload = {
    v: 1,
    l: lines.map((l) => {
      const head = [packId(l.offeringId), packId(l.variantId), l.quantity] as const;
      return l.modifierIds.length ? [...head, l.modifierIds.map(packId)] : head;
    }),
  };
  const value = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return value.length > CART_MAX_ENCODED ? null : value;
}

export type CartChange =
  | { readonly action: "add"; readonly line: CartLine }
  | { readonly action: "set"; readonly key: string; readonly quantity: number }
  | { readonly action: "remove"; readonly key: string }
  | { readonly action: "clear" };

/** Applies one change. Adding an existing item raises its quantity, capped at the maximum. */
export function applyCartChange(lines: readonly CartLine[], change: CartChange): CartLine[] {
  switch (change.action) {
    case "clear":
      return [];
    case "remove":
      return lines.filter((l) => lineKey(l) !== change.key);
    case "set":
      return lines.map((l) => (lineKey(l) === change.key ? { ...l, quantity: change.quantity } : l));
    case "add": {
      const key = lineKey(change.line);
      const existing = lines.find((l) => lineKey(l) === key);
      if (existing) {
        return lines.map((l) =>
          l === existing ? { ...l, quantity: Math.min(CART_MAX_QUANTITY, l.quantity + change.line.quantity) } : l,
        );
      }
      return [...lines, change.line];
    }
  }
}
