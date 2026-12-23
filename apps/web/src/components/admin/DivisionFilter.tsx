"use client";

import type { DivisionCode } from "@makola/config";
import { SegmentedControl } from "@makola/ui";
import { DIVISION_WORDS, type Show } from "@/lib/admin/division";
import styles from "./admin.module.css";

/** All, Kitchen or Store, on a page that lists both (ADR-093); nothing for staff who see one division. */
export function DivisionFilter({
  divisions,
  value,
  onChange,
}: {
  divisions: readonly DivisionCode[];
  value: Show;
  onChange: (value: Show) => void;
}) {
  if (divisions.length < 2) return null;
  return (
    <SegmentedControl
      className={styles.divisionFilter}
      label="Kitchen or Store"
      options={[
        { value: "all" as Show, label: "All" },
        ...divisions.map((d) => ({ value: d as Show, label: DIVISION_WORDS[d].name })),
      ]}
      value={value}
      onChange={onChange}
    />
  );
}
