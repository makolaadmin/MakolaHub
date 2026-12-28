"use client";

import type { Side } from "./till-side";
import styles from "./checkout.module.css";

const SIDES: ReadonlyArray<{ side: Side; label: string }> = [
  { side: "order", label: "Order" },
  { side: "checkout", label: "Checkout" },
];

/**
 * Order or Checkout (ADR-096): two plain radios, as ASAP and Schedule on the customers' checkout (ADR-097).
 * Each side has its own cart (ADR-158), so the one out of sight says how many items wait there.
 */
export function SideSwitch({
  side,
  waiting,
  onChange,
}: {
  side: Side;
  waiting: number;
  onChange: (side: Side) => void;
}) {
  return (
    <div className={styles.switch} role="radiogroup" aria-label="Till side">
      {SIDES.map((option) => {
        const holds = option.side === side ? 0 : waiting;
        return (
          <label key={option.side}>
            <input
              type="radio"
              name="till-side"
              value={option.side}
              checked={option.side === side}
              aria-label={holds ? `${option.label}, ${holds} ${holds === 1 ? "item" : "items"} waiting` : undefined}
              onChange={() => onChange(option.side)}
            />
            {option.label}
            {holds ? <small aria-hidden="true">{holds}</small> : null}
          </label>
        );
      })}
    </div>
  );
}
