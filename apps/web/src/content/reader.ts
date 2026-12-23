import type { LegalBlock, LegalKey } from "./legal";

/**
 * What the reader (components/legal/Reader.tsx) shows: a page cut into sections, one
 * on screen at a time. The legal texts and the FAQ are both turned into this shape.
 */
export interface ReaderSection {
  /** The address of the section: `/terms#ordering-and-pickup`. */
  readonly id: string;
  readonly title: string;
  readonly blocks: readonly LegalBlock[];
  /** Questions that open one at a time (the FAQ). */
  readonly questions?: readonly { readonly q: string; readonly a: string }[];
}

export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** The address of what comes before a legal text's first heading. */
const INTRO = "overview";

/** A group of a legal text's own headings, shown as one section. */
export interface LegalGroup {
  readonly title: string;
  /** Slugs of the headings it holds, in the order they are shown. */
  readonly parts: readonly string[];
}

/**
 * How each legal text is gathered into a few sections (owner request, 2026-12-22). The
 * text itself stays in content/legal.ts, untouched: its headings become the small
 * headings inside a section. A heading missing here joins the last section, never lost.
 */
export const LEGAL_GROUPS: Record<LegalKey, readonly LegalGroup[]> = {
  terms: [
    { title: "About and accounts", parts: [INTRO, "who-we-are", "your-account"] },
    { title: "Ordering and pickup", parts: ["ordering", "pickup-and-delivery", "allergens"] },
    { title: "Payment and refunds", parts: ["payment", "cancellations-and-refunds", "promo-codes-and-rewards"] },
    {
      title: "Legal and contact",
      parts: [
        "acceptable-use",
        "disclaimers",
        "limits-on-our-liability",
        "governing-law",
        "changes-to-these-terms",
        "contact-us",
      ],
    },
  ],
  privacy: [
    { title: "What we collect", parts: [INTRO, "what-we-collect"] },
    { title: "How we use and share it", parts: ["how-we-use-your-information", "cookies", "who-we-share-it-with"] },
    {
      title: "Your rights and contact",
      parts: ["how-long-we-keep-it", "your-choices-and-rights", "children", "changes-to-this-notice", "contact-us"],
    },
  ],
};

/** Cuts a legal text at its headings and gathers the parts into the given groups. */
export function legalSections(blocks: readonly LegalBlock[], groups: readonly LegalGroup[]): ReaderSection[] {
  const parts = new Map<string, LegalBlock[]>([[INTRO, []]]);
  let current = parts.get(INTRO)!;
  for (const block of blocks) {
    if (block.kind === "heading") {
      const id = slug(block.text);
      current = parts.get(id) ?? [];
      parts.set(id, current);
    }
    current.push(block);
  }
  const placed = new Set(groups.flatMap((g) => g.parts));
  const left = [...parts.keys()].filter((id) => !placed.has(id));
  return groups.map((group, i) => ({
    id: slug(group.title),
    title: group.title,
    blocks: [...group.parts, ...(i === groups.length - 1 ? left : [])]
      .flatMap((id) => parts.get(id) ?? [])
      // A heading that only repeats the section's title is not shown twice.
      .filter((b) => b.kind !== "heading" || b.text !== group.title),
  }));
}

/** The section an address opens: its own, or the one holding that heading (`/terms#allergens`). */
export function sectionAt(sections: readonly ReaderSection[], id: string): ReaderSection | undefined {
  return (
    sections.find((s) => s.id === id) ??
    sections.find((s) => s.blocks.some((b) => b.kind === "heading" && slug(b.text) === id))
  );
}

const matches = (text: string, term: string) => text.toLowerCase().includes(term);

/** Whether a section holds the search term (already trimmed and lower case). */
export function sectionMatches(section: ReaderSection, term: string): boolean {
  if (!term) return true;
  return (
    matches(section.title, term) ||
    section.blocks.some((b) => (b.kind === "list" ? b.items.some((i) => matches(i, term)) : matches(b.text, term))) ||
    (section.questions ?? []).some((item) => matches(item.q, term) || matches(item.a, term))
  );
}

/** The question to open: the first that holds the term, else the first. */
export function matchingQuestion(section: ReaderSection, term: string): number {
  if (!term) return 0;
  const at = (section.questions ?? []).findIndex((item) => matches(item.q, term) || matches(item.a, term));
  return Math.max(at, 0);
}

/** Splits a text around each match, for highlighting: odd entries are the matches. */
export function splitMatches(text: string, term: string): string[] {
  if (!term) return [text];
  const parts: string[] = [];
  const lower = text.toLowerCase();
  let from = 0;
  for (let at = lower.indexOf(term); at !== -1; at = lower.indexOf(term, from)) {
    parts.push(text.slice(from, at), text.slice(at, at + term.length));
    from = at + term.length;
  }
  parts.push(text.slice(from));
  return parts;
}
