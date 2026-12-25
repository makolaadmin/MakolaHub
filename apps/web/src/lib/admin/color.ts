/**
 * The colors Makola Admin can take (ADR-118), in the order Settings shows them. The values are
 * the `[data-admin-color]` blocks of packages/ui/src/tokens/admin.css; the database keeps the
 * same list (0127).
 */
export const ADMIN_COLORS = [
  { key: "red", label: "Red" },
  { key: "orange", label: "Orange" },
  { key: "green", label: "Green" },
  { key: "teal", label: "Teal" },
  { key: "blue", label: "Blue" },
  { key: "purple", label: "Purple" },
  { key: "pink", label: "Pink" },
  { key: "charcoal", label: "Charcoal" },
] as const;

export type AdminColor = (typeof ADMIN_COLORS)[number]["key"];

/** Anything unknown is the brand's red. */
export function adminColor(value: unknown): AdminColor {
  return ADMIN_COLORS.find((c) => c.key === value)?.key ?? "red";
}
