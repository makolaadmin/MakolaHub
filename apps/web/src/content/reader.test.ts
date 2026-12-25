import { describe, expect, it } from "vitest";
import { FALLBACK_SHOP } from "../lib/shop/shop";
import { faq } from "./faq";
import { LEGAL, legalBody, parseLegalBody } from "./legal";
import { LEGAL_GROUPS, legalSections, matchingQuestion, sectionAt, sectionMatches, splitMatches } from "./reader";

describe("the section reader's content", () => {
  it.each(["terms", "privacy"] as const)("gathers %s into a few sections and loses no text", (key) => {
    const blocks = parseLegalBody(LEGAL[key].body);
    const sections = legalSections(blocks, LEGAL_GROUPS[key]);
    expect(sections.length).toBeLessThanOrEqual(4);
    const shown = sections.flatMap((s) => s.blocks);
    const text = blocks.filter((b) => b.kind !== "heading");
    expect(shown.filter((b) => b.kind !== "heading")).toHaveLength(text.length);
    expect(shown).toEqual(expect.arrayContaining(text));
    expect(new Set(sections.map((s) => s.id)).size).toBe(sections.length);
    // Every heading of the text is placed by name, and keeps its own address.
    const placed = LEGAL_GROUPS[key].flatMap((g) => g.parts);
    for (const b of blocks) {
      if (b.kind !== "heading") continue;
      const id = b.text.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      expect(placed).toContain(id);
      expect(sectionAt(sections, id)).toBeDefined();
    }
  });

  it("keeps a heading nobody placed, in the last section", () => {
    const sections = legalSections(parseLegalBody("Hello.\n\n## Pets\n\nNo pets."), [
      { title: "First", parts: ["overview"] },
      { title: "Last", parts: [] },
    ]);
    expect(sections[0]?.blocks).toEqual([{ kind: "paragraph", text: "Hello." }]);
    expect(sections[1]?.blocks).toHaveLength(2);
    expect(sectionAt(sections, "pets")?.title).toBe("Last");
    expect(sectionAt(sections, "nothing")).toBeUndefined();
  });

  it("gives every FAQ topic its own address and questions", () => {
    const FAQ = faq(FALLBACK_SHOP);
    expect(new Set(FAQ.map((s) => s.id)).size).toBe(FAQ.length);
    expect(FAQ.every((s) => (s.questions ?? []).length > 0)).toBe(true);
  });

  it("fills the shop's details from Admin into the FAQ and the legal texts (ADR-107)", () => {
    const shop = {
      ...FALLBACK_SHOP,
      addressLines: ["1 Main St", "Houston, TX 77001"] as const,
      phone: { display: "(713) 555-0142", href: "tel:+17135550142" },
    };
    const answers = (s: Parameters<typeof faq>[0]) => JSON.stringify(faq(s));
    expect(answers(shop)).toContain("1 Main St, Houston, TX 77001. Call (713) 555-0142 during opening hours.");
    expect(answers(shop)).toContain("Monday to Saturday, 9:00 AM to 9:00 PM. Sunday, 11:00 AM to 9:00 PM.");
    expect(answers({ ...shop, phone: null })).not.toMatch(/555|undefined|null/);
    for (const key of ["terms", "privacy"] as const) {
      expect(legalBody(key, shop)).toContain(
        "- Makola Marketplace, 1 Main St, Houston, TX 77001\n- Phone: (713) 555-0142",
      );
      expect(legalBody(key, { ...shop, phone: null })).not.toMatch(/Phone:|[{}]/);
    }
  });

  it("finds a term in titles, lists, questions and answers", () => {
    const section = {
      id: "a",
      title: "Payment",
      blocks: [{ kind: "list", items: ["Cash at the counter"] }],
      questions: [
        { q: "How?", a: "At pickup." },
        { q: "Card?", a: "Yes." },
      ],
    } as const;
    for (const term of ["pay", "counter", "pickup", "card"]) expect(sectionMatches(section, term)).toBe(true);
    expect(sectionMatches(section, "delivery")).toBe(false);
    expect(matchingQuestion(section, "card")).toBe(1);
    expect(matchingQuestion(section, "counter")).toBe(0);
  });

  it("splits a text around each match, keeping its case", () => {
    expect(splitMatches("Refund a refund", "refund")).toEqual(["", "Refund", " a ", "refund", ""]);
    expect(splitMatches("Refund", "")).toEqual(["Refund"]);
  });
});
