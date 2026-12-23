"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { CartView } from "@/lib/cart/cart";
import { CART_EVENT, CART_OPEN_EVENT } from "@/components/storefront/cart-client";

/**
 * Keeps the checkout on the cart it shows: when the cart panel changes it, the server
 * prices the page again. `shown` is the cart the page was made from (`key x quantity`).
 */
export function FollowCart({ shown }: { shown: string }) {
  const router = useRouter();
  useEffect(() => {
    const onChange = (event: Event) => {
      const { groups } = (event as CustomEvent<CartView>).detail;
      const now = groups.flatMap((g) => g.lines.map((l) => `${l.key}x${l.quantity}`));
      if (now.sort().join("|") !== shown.split("|").sort().join("|")) router.refresh();
    };
    window.addEventListener(CART_EVENT, onChange);
    return () => window.removeEventListener(CART_EVENT, onChange);
  }, [router, shown]);
  return null;
}

/** Opens the cart panel in the bar above. */
export function EditCartButton({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(CART_OPEN_EVENT))}>
      {children}
    </button>
  );
}
