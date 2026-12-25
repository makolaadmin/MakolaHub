"use client";

import type { Side } from "./till-side";
import styles from "./checkout.module.css";

const SIDES: ReadonlyArray<{ side: Side; label: string }> = [
  { side: "order", label: "Order" },
  { side: "checkout", label: "Checkout" },
];

/** Order or Checkout (ADR-096): two plain radios, as ASAP and Schedule on the customers' checkout (ADR-097). */
export function SideSwitch({ side, onChange }: { side: Side; onChange: (side: Side) => void }) {
  return (
    <div className={styles.switch} role="radiogroup" aria-label="Till side">
      {SIDES.map((option) => (
        <label key={option.side}>
          <input
            type="radio"
            name="till-side"
            value={option.side}
            checked={option.side === side}
            onChange={() => onChange(option.side)}
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}
