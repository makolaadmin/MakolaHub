import { ArrowLeft } from "lucide-react";
import { Notice } from "@makola/ui";
import { LEGAL, parseLegalBody, type LegalKey } from "@/content/legal";
import styles from "./legal.module.css";

/**
 * /privacy and /terms on the main site (M3.8, ADR-077): the slim brand bar of the
 * account pages, then the text in one readable column. While the owner's text is not
 * in yet, a notice says so (content/legal.ts).
 */
export function LegalPage({ document: key }: { document: LegalKey }) {
  const doc = LEGAL[key];
  const blocks = parseLegalBody(doc.body);
  return (
    <div className={styles.frame}>
      <header className={styles.bar}>
        <a className={styles.brand} href="/">
          <span className={styles.mark} aria-hidden="true">
            M
          </span>
          Makola Marketplace
        </a>
        <a className={styles.back} href="/">
          <ArrowLeft aria-hidden="true" />
          <span>Back to the market</span>
        </a>
      </header>
      <main className={styles.main}>
        <article className={styles.article}>
          <h1>{doc.title}</h1>
          {doc.updated ? <p className={styles.updated}>Last updated {doc.updated}</p> : null}
          {doc.placeholder ? (
            <Notice tone="info">This page is being written. The final text will appear here before launch.</Notice>
          ) : null}
          {blocks.map((block, i) =>
            block.kind === "heading" ? (
              <h2 key={i}>{block.text}</h2>
            ) : block.kind === "list" ? (
              <ul key={i}>
                {block.items.map((item, j) => (
                  <li key={j}>{item}</li>
                ))}
              </ul>
            ) : (
              <p key={i}>{block.text}</p>
            ),
          )}
          <nav className={styles.other} aria-label="Legal">
            <a href="/privacy" aria-current={key === "privacy" ? "page" : undefined}>
              Privacy notice
            </a>
            <a href="/terms" aria-current={key === "terms" ? "page" : undefined}>
              Terms of service
            </a>
          </nav>
        </article>
      </main>
    </div>
  );
}
