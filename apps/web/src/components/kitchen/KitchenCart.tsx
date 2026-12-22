"use client";

import { useEffect, useState, type Ref } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { ConfirmDialog } from "@makola/ui";
import { ActionButton, CartLine, CartPanel, TotalsBox } from "@makola/ui/pos";
import type { CartView } from "@/lib/cart/cart";
import { CART_EVENT, cartRequest } from "@/components/storefront/cart-client";
import styles from "./kitchen.module.css";

/** The shared cart (ADR-049): the landing page, the Kitchen and the Store read the same one. */
export function useKitchenCart(): CartView | null {
  const [cart, setCart] = useState<CartView | null>(null);
  useEffect(() => {
    const onChange = (event: Event) => setCart((event as CustomEvent<CartView>).detail);
    window.addEventListener(CART_EVENT, onChange);
    void cartRequest();
    return () => window.removeEventListener(CART_EVENT, onChange);
  }, []);
  return cart;
}

interface Props {
  cart: CartView | null;
  /** A change the server refused (sold out, closed): the page shows it. */
  onProblem: (message: string) => void;
  ref?: Ref<HTMLDivElement>;
  className?: string;
}

/** The "Order Cart" column of every Kitchen page (UI_UX §3.3). */
export function KitchenCart({ cart, onProblem, ref, className }: Props) {
  const [confirmClear, setConfirmClear] = useState(false);
  const router = useRouter();
  const count = cart?.count ?? 0;
  const subtotal = cart?.groups.reduce((sum, g) => sum + g.subtotalCents, 0) ?? 0;
  const mixed = (cart?.groups.length ?? 0) > 1;
  // Checkout here orders the Kitchen lines; Store lines wait for the Store's own checkout (Phase 5).
  const kitchenSubtotal = cart?.groups.find((g) => g.division === "kitchen")?.subtotalCents ?? 0;
  const hasKitchen = kitchenSubtotal > 0;

  const change = async (body: Record<string, unknown>) => {
    const result = await cartRequest(body);
    if (!result.ok) onProblem(result.message);
  };

  return (
    <div ref={ref} className={`${styles.cartColumn} ${className ?? ""}`}>
      <CartPanel
        count={count}
        className={styles.cart}
        footer={
          <>
            {/* Clear sits here, not in the header: the header's corner is next to the top
                bar's Account circle, and one slip there would ask to empty the cart. */}
            {count > 0 ? (
              <button type="button" className={styles.clearCart} onClick={() => setConfirmClear(true)}>
                <Trash2 aria-hidden="true" />
                Clear cart
              </button>
            ) : null}
            <TotalsBox rows={[{ label: "Subtotal", cents: subtotal }]} />
            {hasKitchen ? null : <p className={styles.checkoutNote}>Add a dish to check out.</p>}
            <ActionButton
              label="Checkout"
              totalCents={hasKitchen ? kitchenSubtotal : undefined}
              disabled={!hasKitchen}
              onClick={() => router.push("/checkout")}
            />
          </>
        }
      >
        {cart?.groups.flatMap((group) =>
          group.lines.map((line) => (
            <CartLine
              key={line.key}
              name={line.name}
              options={[line.variantName, ...line.modifiers].filter(Boolean).join(" · ") || undefined}
              division={
                mixed || group.division === "store" ? (group.division === "store" ? "Store" : "Kitchen") : undefined
              }
              priceCents={line.lineCents}
              compareAtCents={line.wasLineCents ?? undefined}
              quantity={line.quantity}
              onQuantityChange={(quantity) => void change({ action: "set", key: line.key, quantity })}
              onRemove={() => void change({ action: "remove", key: line.key })}
            />
          )),
        )}
      </CartPanel>
      <ConfirmDialog
        open={confirmClear}
        title="Clear your cart?"
        body="All items will be removed."
        confirmLabel="Clear Cart"
        cancelLabel="Keep Cart"
        onConfirm={() => {
          setConfirmClear(false);
          void change({ action: "clear" });
        }}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}
