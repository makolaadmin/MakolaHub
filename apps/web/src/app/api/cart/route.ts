import { NextResponse } from "next/server";
import { APPS, getAppOrigin } from "@makola/config";
import { checkSameOrigin } from "@makola/auth";
import { getCurrentApp } from "@/lib/current-app";
import { checkLine, lowStockProblem, readCartLines, viewCart, writeCartLines } from "@/lib/cart/cart";
import { applyCartChange, isQuantity, isUuid, lineKey, type CartChange } from "@/lib/cart/codec";

/**
 * The global cart (ADR-049) on the landing page and both customer sites; staff
 * hosts answer 404. GET prices the cart from the live catalogue. POST changes it:
 * same-origin only (the caller sends `x-makola-client: web`, which a cross-site
 * page cannot add without a preflight this app never approves, and Origin must be
 * this host), and every new line is checked against the catalogue first.
 */
const NO_STORE = { "cache-control": "no-store" };

async function customerFacing(): Promise<string | null> {
  const app = await getCurrentApp();
  return APPS[app].audience === "staff" ? null : getAppOrigin(app);
}

export async function GET() {
  if (!(await customerFacing())) return NextResponse.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
  return NextResponse.json(await viewCart(await readCartLines()), { headers: NO_STORE });
}

function parseChange(body: unknown): CartChange | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  switch (b.action) {
    case "clear":
      return { action: "clear" };
    case "remove":
      return typeof b.key === "string" && b.key.length < 500 ? { action: "remove", key: b.key } : null;
    case "set":
      return typeof b.key === "string" && b.key.length < 500 && isQuantity(b.quantity)
        ? { action: "set", key: b.key, quantity: b.quantity }
        : null;
    case "add": {
      const modifiers = Array.isArray(b.modifierIds) ? b.modifierIds : [];
      if (!isUuid(b.offeringId) || !isUuid(b.variantId) || !isQuantity(b.quantity)) return null;
      if (modifiers.length > 10 || !modifiers.every(isUuid)) return null;
      return {
        action: "add",
        line: {
          offeringId: b.offeringId,
          variantId: b.variantId,
          quantity: b.quantity,
          modifierIds: [...new Set(modifiers)].sort(),
        },
      };
    }
    default:
      return null;
  }
}

export async function POST(request: Request) {
  const origin = await customerFacing();
  if (!origin) return NextResponse.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
  const fetchSite = request.headers.get("sec-fetch-site");
  if (
    request.headers.get("x-makola-client") !== "web" ||
    (fetchSite !== null && fetchSite !== "same-origin") ||
    !checkSameOrigin(request.headers, origin).ok
  ) {
    return NextResponse.json({ error: "forbidden" }, { status: 403, headers: NO_STORE });
  }
  const change = parseChange(await request.json().catch(() => null));
  if (!change) return NextResponse.json({ error: "invalid_request" }, { status: 400, headers: NO_STORE });

  const lines = await readCartLines();
  if (change.action === "add") {
    const check = await checkLine(change.line);
    if (!check.ok)
      return NextResponse.json({ error: "unavailable", message: check.reason }, { status: 422, headers: NO_STORE });
  }
  if ((change.action === "set" || change.action === "remove") && !lines.some((l) => lineKey(l) === change.key)) {
    return NextResponse.json({ error: "not_in_cart" }, { status: 404, headers: NO_STORE });
  }
  const next = applyCartChange(lines, change);
  if (change.action === "add" || change.action === "set") {
    const key = change.action === "add" ? lineKey(change.line) : change.key;
    const before = lines.find((l) => lineKey(l) === key)?.quantity ?? 0;
    const after = next.find((l) => lineKey(l) === key);
    // Taking some away is always allowed, even when the rest is still above what is left.
    const problem = after && after.quantity > before ? await lowStockProblem(after) : null;
    if (problem) return NextResponse.json({ error: "low_stock", message: problem }, { status: 422, headers: NO_STORE });
  }
  if (!(await writeCartLines(next))) {
    return NextResponse.json(
      { error: "cart_full", message: "Your cart is full. Remove an item to add another." },
      { status: 409, headers: NO_STORE },
    );
  }
  return NextResponse.json(await viewCart(next), { headers: NO_STORE });
}
