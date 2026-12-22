/**
 * decodeURIComponent for text that came from a URL someone could have typed: a
 * malformed escape such as "%E0" gives "" instead of throwing (which would show the
 * error page for what is only a bad link).
 */
export function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
}
