import { LEGAL, legalBody, parseLegalBody, type LegalKey } from "@/content/legal";
import { LEGAL_GROUPS, legalSections } from "@/content/reader";
import { getShop } from "@/lib/shop/shop-server";
import { Reader } from "./Reader";
import { ReaderFrame } from "./ReaderFrame";

/**
 * /privacy and /terms on the main site (M3.8, ADR-077): one section on screen at a
 * time (Reader). Until the owner approves the text, it is shown as a draft: a notice
 * says so and no date is given (content/legal.ts).
 */
export async function LegalPage({ document: key }: { document: LegalKey }) {
  const doc = LEGAL[key];
  return (
    <ReaderFrame current={key}>
      <Reader
        title={doc.title}
        note={doc.updated ? `Last updated ${doc.updated}` : null}
        notice={
          doc.placeholder
            ? "This page is being written. The text is a draft, and its date will be set when it is approved."
            : null
        }
        searchLabel={key === "terms" ? "Search the terms" : "Search the notice"}
        sections={legalSections(parseLegalBody(legalBody(key, await getShop())), LEGAL_GROUPS[key])}
      />
    </ReaderFrame>
  );
}
