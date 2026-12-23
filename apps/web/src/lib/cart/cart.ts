import "server-only";
import { cookies } from "next/headers";
import { getAppUrl, isAppLive, readPublicEnv } from "@makola/config";
import { getModifierGroups, getOfferings, type CatalogueItem, type ModifierGroup } from "@/lib/catalogue/catalogue";
import { DIVISION_LABEL, productUrl, type DivisionCode } from "@/lib/catalogue/paths";
import { nowCents } from "@/lib/catalogue/pricing";
import { variantLabel } from "@/lib/catalogue/shop";
import { CART_COOKIE, CART_MAX_AGE, decodeCart, encodeCart, lineKey, type CartLine } from "./codec";

/** A cart line as the server prices it now. Never stored. */
export interface CartViewLine {
  readonly key: string;
  readonly name: string;
  readonly variantName: string | null;
  readonly modifiers: readonly string[];
  readonly quantity: number;
  readonly unitCents: number;
  readonly lineCents: number;
  /** Without the offer (ADR-079), struck through beside lineCents; null without an offer. */
  readonly wasLineCents: number | null;
  readonly offerLabel: string | null;
  readonly imageUrl: string | null;
  readonly href: string;
  /** How many are left, only when it runs low; the checkout asks for fewer when needed. */
  readonly left: number | null;
}

export interface CartViewGroup {
  readonly division: DivisionCode;
  readonly label: string;
  readonly siteUrl: string;
  /** The one checkout, on the main site; null while the division's site is not live. */
  readonly checkoutUrl: string | null;
  readonly lines: readonly CartViewLine[];
  readonly subtotalCents: number;
}

export interface CartView {
  readonly count: number;
  readonly groups: readonly CartViewGroup[];
  /** Lines dropped because the item is no longer sold online. */
  readonly removed: number;
}

export async function readCartLines(): Promise<CartLine[]> {
  return decodeCart((await cookies()).get(CART_COOKIE)?.value);
}

/** Writes the cart cookie on the parent domain (shared by the landing page and both customer sites). */
export async function writeCartLines(lines: readonly CartLine[]): Promise<boolean> {
  const store = await cookies();
  const env = readPublicEnv();
  const options = {
    domain: env.rootDomain.replace(/:\d+$/, ""),
    path: "/",
    sameSite: "lax" as const,
    secure: env.scheme === "https",
    httpOnly: true,
  };
  if (lines.length === 0) {
    store.set(CART_COOKIE, "", { ...options, maxAge: 0 });
    return true;
  }
  const value = encodeCart(lines);
  if (!value) return false;
  store.set(CART_COOKIE, value, { ...options, maxAge: CART_MAX_AGE });
  return true;
}

export type LineCheck =
  | { readonly ok: true; readonly line: CartLine; readonly item: CatalogueItem }
  | { readonly ok: false; readonly reason: string };

/**
 * Checks a line against the live catalogue before it enters the cart: the
 * offering is sold online, the variant is one of its unit-priced variants, and
 * the modifiers belong to its groups within their limits.
 */
export async function checkLine(line: CartLine, groupsFor = getModifierGroups): Promise<LineCheck> {
  const [item] = await getOfferings([line.offeringId]);
  if (!item) return { ok: false, reason: "This item is not available online." };
  const variant = item.variants.find((v) => v.variantId === line.variantId);
  if (!variant || !variant.isAvailable) return { ok: false, reason: "This option is not available." };
  if (variant.soldBy !== "unit") return { ok: false, reason: "Items sold by weight are available in store only." };
  const problem = checkModifiers(line.modifierIds, await groupsFor(item.offeringId));
  return problem ? { ok: false, reason: problem } : { ok: true, line, item };
}

/**
 * The problem with a line's quantity when the item runs low ("Only 3 left."), or null.
 * Above its low-stock line the shop's count is not public; the order checks the real stock.
 */
export async function lowStockProblem(line: CartLine): Promise<string | null> {
  const [item] = await getOfferings([line.offeringId]);
  const left = item?.variants.find((v) => v.variantId === line.variantId)?.left ?? null;
  return left !== null && line.quantity > left ? `Only ${left} left.` : null;
}

export function checkModifiers(selected: readonly string[], groups: readonly ModifierGroup[]): string | null {
  const known = new Set(groups.flatMap((g) => g.options.map((o) => o.id)));
  if (selected.some((id) => !known.has(id))) return "That choice is not available.";
  for (const group of groups) {
    const count = group.options.filter((o) => selected.includes(o.id)).length;
    if (count < group.minSelect) return `Choose ${group.name.toLowerCase()}.`;
    if (count > group.maxSelect) return `Choose at most ${group.maxSelect} for ${group.name.toLowerCase()}.`;
  }
  return null;
}

/** Prices the cart from the catalogue as it is now. Prices never come from the cookie. */
export async function viewCart(lines: readonly CartLine[]): Promise<CartView> {
  const items = await getOfferings([...new Set(lines.map((l) => l.offeringId))]);
  const itemById = new Map(items.map((i) => [i.offeringId, i]));
  const groupsByOffering = new Map(
    await Promise.all(items.map(async (i) => [i.offeringId, await getModifierGroups(i.offeringId)] as const)),
  );
  const byDivision = new Map<DivisionCode, CartViewLine[]>();
  let removed = 0;
  for (const line of lines) {
    const item = itemById.get(line.offeringId);
    const variant = item?.variants.find((v) => v.variantId === line.variantId && v.soldBy === "unit" && v.isAvailable);
    const groups = groupsByOffering.get(line.offeringId) ?? [];
    if (!item || !variant || checkModifiers(line.modifierIds, groups)) {
      removed += 1;
      continue;
    }
    const options = groups.flatMap((g) => g.options).filter((o) => line.modifierIds.includes(o.id));
    const optionCents = options.reduce((sum, o) => sum + o.priceDeltaCents, 0);
    // Offers come off the dish, not its extras (api.quote_cart does the same).
    const unitCents = nowCents(variant) + optionCents;
    const viewLine: CartViewLine = {
      key: lineKey(line),
      name: item.name,
      variantName: variantLabel(item, variant.variantId),
      modifiers: options.map((o) => o.name),
      quantity: line.quantity,
      unitCents,
      lineCents: unitCents * line.quantity,
      wasLineCents: variant.offerCents > 0 ? (variant.priceCents + optionCents) * line.quantity : null,
      offerLabel: variant.offerCents > 0 ? variant.offerLabel : null,
      imageUrl: item.imageUrl,
      href: productUrl(item.division, item.slug),
      left: variant.left,
    };
    byDivision.set(item.division, [...(byDivision.get(item.division) ?? []), viewLine]);
  }
  const groups = (["kitchen", "store"] as const)
    .filter((d) => byDivision.has(d))
    .map((division) => {
      const groupLines = byDivision.get(division) ?? [];
      return {
        division,
        label: DIVISION_LABEL[division],
        siteUrl: getAppUrl(division),
        // One checkout for everything, on the main site (ADR-057); nothing before the site is live.
        checkoutUrl: isAppLive(division) ? getAppUrl("landing", "/checkout") : null,
        lines: groupLines,
        subtotalCents: groupLines.reduce((sum, l) => sum + l.lineCents, 0),
      };
    });
  return { count: groups.reduce((n, g) => n + g.lines.reduce((m, l) => m + l.quantity, 0), 0), groups, removed };
}
