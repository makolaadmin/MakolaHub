// Shared by server pages and client components (no server-only imports here).

/** "Pick 1", "Pick 1 (optional)", "Up to 3", "Pick 2 to 3". */
export function ruleLabel(minSelect: number, maxSelect: number): string {
  if (maxSelect === 1) return minSelect === 1 ? "Pick 1" : "Pick 1 (optional)";
  if (minSelect === 0) return `Up to ${maxSelect}`;
  if (minSelect === maxSelect) return `Pick ${maxSelect}`;
  return `Pick ${minSelect} to ${maxSelect}`;
}
