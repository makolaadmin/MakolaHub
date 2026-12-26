/**
 * What changed in the cart between the checkout page and Place Order (FR-C-13, FR-C-19,
 * MAK-015). The page posts the key of the cart it showed; the server compares it with the
 * cart as it is now and names the lines that dropped out, so the customer confirms the new
 * total knowing what is no longer in the order.
 */

interface KeyedLine {
  readonly key: string;
  readonly quantity: number;
}

interface NamedLine {
  readonly key: string;
  readonly name: string | null;
  readonly variantName: string | null;
  readonly modifiers?: readonly string[];
}

/** A line as the customer knows it: "Jollof Rice · Large · Chicken". */
export function lineLabel(line: Omit<NamedLine, "key">): string {
  return [line.name ?? "An item", line.variantName, ...(line.modifiers ?? [])].filter(Boolean).join(" · ");
}

/** The checkout's cart key: each line's key and quantity, in order. */
export function checkoutKey(lines: readonly KeyedLine[]): string {
  return lines.map((l) => `${l.key}x${l.quantity}`).join("|");
}

/** The line keys in a checkout key. Line keys are ids and dots, so the last "x" starts the quantity. */
function keysIn(checkoutKeyValue: string): string[] {
  return checkoutKeyValue
    .split("|")
    .map((part) => part.slice(0, part.lastIndexOf("x")))
    .filter(Boolean);
}

/**
 * The names of the lines the page showed that the order no longer takes, from the lines
 * that cannot be ordered now. A line the customer took out themselves is not named.
 */
export function droppedNames(shownKey: string, now: readonly KeyedLine[], unavailable: readonly NamedLine[]): string[] {
  const kept = new Set(now.map((l) => l.key));
  const byKey = new Map(unavailable.map((l) => [l.key, l]));
  return keysIn(shownKey).flatMap((key) => {
    if (kept.has(key)) return [];
    const line = byKey.get(key);
    if (!line) return [];
    return [lineLabel(line)];
  });
}

/** "A", "A and B", "A, B and C". */
export function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
