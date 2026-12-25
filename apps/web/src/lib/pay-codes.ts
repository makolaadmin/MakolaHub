import type { Json } from "@makola/database";

/** What `api.pay_codes` gives, as pictures a page can show: `{ Zelle: "data:image/png;base64,…" }` (ADR-111). */
export function payCodeImages(data: Json | null): Readonly<Record<string, string>> {
  return Object.fromEntries(
    Object.entries((data ?? {}) as Record<string, string>).map(([app, png]) => [app, `data:image/png;base64,${png}`]),
  );
}
