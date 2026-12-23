"use client";

import type { Side } from "./till-side";
import styles from "./checkout.module.css";

const SIDES: ReadonlyArray<{ side: Side; label: string }> = [
  { side: "order", label: "Order" },
  { side: "checkout", label: "Checkout" },
];

/** Order | Checkout (ADR-096): one till, one cart, two ways to work with it. */
export function SideSwitch({ side, onChange }: { side: Side; onChange: (side: Side) => void }) {
  return (
    <div className={styles.switch} role="group" aria-label="Till side">
      {SIDES.map((option) => (
        <button
          key={option.side}
          type="button"
          aria-pressed={option.side === side}
          onClick={() => {
            if (option.side !== side) onChange(option.side);
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
