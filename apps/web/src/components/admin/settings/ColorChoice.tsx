"use client";

import { Check } from "lucide-react";
import { ADMIN_COLORS, type AdminColor } from "@/lib/admin/color";
import styles from "./settings.module.css";

/** The color of Admin (ADR-118): a row of circles. The page shows the choice at once and saves it with the rest. */
export function ColorChoice(props: { value: AdminColor; disabled: boolean; onChange: (color: AdminColor) => void }) {
  return (
    <section className={styles.card} aria-labelledby="color-title">
      <div className={styles.cardHead}>
        <h2 id="color-title">Color</h2>
      </div>
      <div className={styles.block}>
        <div className={styles.colors} role="radiogroup" aria-labelledby="color-title">
          {ADMIN_COLORS.map((c) => (
            <label key={c.key} className={styles.color} data-admin-color={c.key} title={c.label}>
              <input
                type="radio"
                name="admin-color"
                aria-label={c.label}
                value={c.key}
                checked={props.value === c.key}
                disabled={props.disabled}
                onChange={() => props.onChange(c.key)}
              />
              <Check aria-hidden="true" />
            </label>
          ))}
        </div>
      </div>
    </section>
  );
}
