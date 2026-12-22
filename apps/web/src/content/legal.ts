/**
 * The privacy notice and the terms of service (M3.8, ADR-077), served on the main site
 * at /privacy and /terms and linked from the footer, sign-up and checkout.
 *
 * **The owner supplies this text** (owner decision, 2026-12-21). Until it is pasted in,
 * `placeholder` stays true: the pages say so plainly and ask search engines not to
 * index them. To publish: replace `updated` and `body`, set `placeholder` to false.
 * docs/LAUNCH_READINESS.md §5 lists what the app collects, for whoever writes the text.
 *
 * Body format: paragraphs separated by a blank line; a line starting with "## " is a
 * heading; lines starting with "- " form a list. Plain text only (no HTML).
 */

export interface LegalDocument {
  readonly title: string;
  /** "December 21, 2026", shown as "Last updated". Null while a placeholder. */
  readonly updated: string | null;
  readonly placeholder: boolean;
  readonly body: string;
}

export const LEGAL = {
  privacy: {
    title: "Privacy notice",
    updated: null,
    placeholder: true,
    body: `Our privacy notice will be published here before Makola takes orders online.

Questions in the meantime? Call or visit us; our contact details are at the bottom of the main page.`,
  },
  terms: {
    title: "Terms of service",
    updated: null,
    placeholder: true,
    body: `Our terms of service will be published here before Makola takes orders online.

Questions in the meantime? Call or visit us; our contact details are at the bottom of the main page.`,
  },
} as const satisfies Record<"privacy" | "terms", LegalDocument>;

export type LegalKey = keyof typeof LEGAL;

export type LegalBlock =
  | { readonly kind: "heading"; readonly text: string }
  | { readonly kind: "paragraph"; readonly text: string }
  | { readonly kind: "list"; readonly items: readonly string[] };

/** Splits a body into headings, paragraphs and lists (see the format above). */
export function parseLegalBody(body: string): LegalBlock[] {
  return body
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk): LegalBlock => {
      if (chunk.startsWith("## ")) return { kind: "heading", text: chunk.slice(3).trim() };
      const lines = chunk.split("\n").map((l) => l.trim());
      if (lines.every((l) => l.startsWith("- "))) return { kind: "list", items: lines.map((l) => l.slice(2).trim()) };
      return { kind: "paragraph", text: lines.join(" ") };
    });
}
