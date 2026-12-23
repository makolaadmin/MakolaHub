"use client";

import type { CartView } from "@/lib/cart/cart";

/** Browser side of /api/cart. The response is the server's priced view. */
export const CART_EVENT = "makola:cart";
/** Asks the page's cart button to open its panel (Edit at checkout). */
export const CART_OPEN_EVENT = "makola:cart-open";

export type CartResult = { ok: true; cart: CartView } | { ok: false; message: string };

// The cart lives in one cookie, so overlapping changes would overwrite each
// other (three quick taps on + would add one). Requests run one at a time.
let queue: Promise<unknown> = Promise.resolve();

export function cartRequest(body?: Record<string, unknown>): Promise<CartResult> {
  const run = queue.then(() => send(body));
  queue = run;
  return run;
}

async function send(body?: Record<string, unknown>): Promise<CartResult> {
  try {
    const response = await fetch("/api/cart", {
      method: body ? "POST" : "GET",
      headers: { "x-makola-client": "web", ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      credentials: "same-origin",
    });
    const data = (await response.json().catch(() => null)) as (CartView & { message?: string }) | null;
    if (!response.ok || !data)
      return { ok: false, message: data?.message ?? "Something went wrong. Please try again." };
    window.dispatchEvent(new CustomEvent<CartView>(CART_EVENT, { detail: data }));
    return { ok: true, cart: data };
  } catch {
    return { ok: false, message: "You appear to be offline. Please try again." };
  }
}
