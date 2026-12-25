"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CartView } from "@/lib/cart/cart";
import { CART_MAX_QUANTITY } from "@/lib/cart/codec";
import { useFlash } from "@/components/storefront/AddedFlash";
import { CART_EVENT, CART_OPEN_EVENT, cartRequest } from "@/components/storefront/cart-client";

/** The most of one pack in the cart (the cart's own limit, lib/cart/codec). */
export const MOST_IN_CART = CART_MAX_QUANTITY;

/** The product named on the card that confirms an Add. */
export interface AddedProduct {
  name: string;
  detail?: string;
  imageUrl: string | null;
}

interface StoreCart {
  /** How many of this pack are in the cart (lines without options). */
  quantity: (offeringId: string, variantId: string) => number;
  /**
   * Adds `quantity` of a pack. False when it was refused (the message is shown).
   * With `product`, the cart opens to show it (owner, 2026-12-24: the cart, not a small card).
   */
  add: (offeringId: string, variantId: string, quantity?: number, product?: AddedProduct) => Promise<boolean>;
  /** Sets the pack's quantity; 0 takes it out. `notice` is shown once it is set (a typed number lowered). */
  set: (offeringId: string, variantId: string, quantity: number, notice?: string) => Promise<boolean>;
  /**
   * A change to this pack is on its way to the server. Only that pack waits: the
   * other cards stay as they are (owner report, 2026-12-24), and cartRequest sends
   * changes one after another, so none is lost.
   */
  busy: (offeringId: string, variantId: string) => boolean;
}

const Context = createContext<StoreCart | null>(null);

export function useStoreCart(): StoreCart {
  const value = useContext(Context);
  if (!value) throw new Error("useStoreCart must be used inside <StoreCartProvider>");
  return value;
}

/** A line's key in the cart cookie, for a pack with no options (lib/cart/codec lineKey). */
const keyOf = (offeringId: string, variantId: string) => `${offeringId}.${variantId}`;

/**
 * The cart as the Store's cards see it (ADR-101). The header's cart button asks the
 * server for the cart on load and every change answers with the priced cart, which
 * comes here as CART_EVENT. The server checks every change (prices, stock, limits).
 */
export function StoreCartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartView | null>(null);
  /** Packs with a change on its way, and how many changes each has queued. */
  const [pending, setPending] = useState<ReadonlyMap<string, number>>(new Map());
  const { flash, dismiss, region } = useFlash("Added to your cart");
  /** The pack the card is about, so taking it out again takes the card away. */
  const flashed = useRef<string | null>(null);

  useEffect(() => {
    const onChange = (event: Event) => setCart((event as CustomEvent<CartView>).detail);
    window.addEventListener(CART_EVENT, onChange);
    return () => window.removeEventListener(CART_EVENT, onChange);
  }, []);

  const quantities = useMemo(() => {
    const map = new Map<string, number>();
    for (const group of cart?.groups ?? []) for (const line of group.lines) map.set(line.key, line.quantity);
    return map;
  }, [cart]);

  const send = useCallback(
    async (key: string, body: Record<string, unknown>) => {
      const bump = (by: number) =>
        setPending((now) => {
          const next = new Map(now);
          const count = (next.get(key) ?? 0) + by;
          if (count > 0) next.set(key, count);
          else next.delete(key);
          return next;
        });
      bump(1);
      const result = await cartRequest(body);
      bump(-1);
      if (!result.ok) {
        flashed.current = null;
        flash({ kind: "problem", message: result.message });
      }
      return result.ok;
    },
    [flash],
  );

  const value = useMemo<StoreCart>(
    () => ({
      busy: (offeringId, variantId) => pending.has(keyOf(offeringId, variantId)),
      quantity: (offeringId, variantId) => quantities.get(keyOf(offeringId, variantId)) ?? 0,
      add: async (offeringId, variantId, quantity = 1, product) => {
        const added = await send(keyOf(offeringId, variantId), {
          action: "add",
          offeringId,
          variantId,
          quantity,
          modifierIds: [],
        });
        // The cart itself confirms it, rather than a small card under it (owner, 2026-12-24).
        if (added && product) window.dispatchEvent(new Event(CART_OPEN_EVENT));
        return added;
      },
      set: async (offeringId, variantId, quantity, notice) => {
        const key = keyOf(offeringId, variantId);
        if (quantity <= 0 && flashed.current === key) dismiss();
        const done = await send(
          key,
          quantity > 0 ? { action: "set", key, quantity: Math.min(quantity, MOST_IN_CART) } : { action: "remove", key },
        );
        if (done && notice) {
          flashed.current = null;
          flash({ kind: "problem", message: notice });
        }
        return done;
      },
    }),
    [pending, quantities, send, flash, dismiss],
  );

  return (
    <Context.Provider value={value}>
      {children}
      {region}
    </Context.Provider>
  );
}
