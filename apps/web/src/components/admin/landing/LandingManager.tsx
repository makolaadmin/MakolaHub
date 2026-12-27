"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ExternalLink } from "lucide-react";
import { MIDDLE, shownMiddle, type LandingSections, type MiddleKey } from "@/lib/landing/landing";
import { saveLandingSection } from "@/lib/landing/landing-actions";
import { Hero, MiddlePart } from "@/app/landing/_components/LandingBody";
import { useAdminFlash } from "../AdminFlash";
import { LandingPreview } from "./LandingPreview";
import type { EditorData } from "./PartFields";
import { PART_NAME, PartPanel, type PartKey } from "./PartPanel";
import admin from "../admin.module.css";
import styles from "./landing-editor.module.css";

type Layout = LandingSections["layout"];

/** What a part says now, under its name. */
function lineOf(part: PartKey, s: LandingSections): string {
  if (part === "header") return s.header.links.map((l) => l.label).join(" · ") || (s.header.tagline ?? "");
  if (part === "footer") return s.footer.line ?? s.footer.links.map((l) => l.label).join(" · ");
  if (part === "hero") return [s.hero.title, s.hero.accent].filter(Boolean).join(" ");
  return s[part].title;
}

/**
 * Admin → Administration → Landing page (ADR-149): the main site's page part by part, and beside
 * the list the page itself, small. A part opens in a panel; the three in the middle also move and
 * switch off here, saved at once.
 */
export function LandingManager({ landing, categories, places }: EditorData) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const [editing, setEditing] = useState<PartKey | null>(null);
  // The order shows at once; the server's comes back with the refresh.
  const [local, setLocal] = useState<{ layout: Layout; version: number } | null>(null);
  const [pending, start] = useTransition();

  const kept = local && local.version >= landing.versions.layout ? local : null;
  const layout = kept?.layout ?? landing.sections.layout;
  const version = kept?.version ?? landing.versions.layout;
  const now = {
    ...landing,
    sections: { ...landing.sections, layout },
    versions: { ...landing.versions, layout: version },
  };
  const data: EditorData = { landing: now, categories, places };

  const arrange = (next: Layout) => {
    setLocal({ layout: next, version });
    start(async () => {
      const result = await saveLandingSection("layout", next, version);
      if (result.ok) {
        setLocal({ layout: next, version: result.version });
        router.refresh();
      } else {
        setLocal(null);
        flash(result.error, "bad");
      }
    });
  };
  const move = (key: MiddleKey, by: -1 | 1) => {
    const order = layout.order.filter((k) => k !== key);
    order.splice(layout.order.indexOf(key) + by, 0, key);
    arrange({ ...layout, order });
  };
  const turn = (key: MiddleKey, on: boolean) =>
    arrange({ ...layout, off: on ? layout.off.filter((k) => k !== key) : [...layout.off, key] });

  const parts: PartKey[] = ["header", "hero", ...layout.order, "footer", "search"];

  return (
    <>
      <header className={admin.productsHead}>
        <h1 className={admin.productsTitle}>Landing page</h1>
        <a className={styles.add} href={places.market} target="_blank" rel="noreferrer">
          <ExternalLink aria-hidden="true" />
          View page
        </a>
      </header>

      <div className={styles.columns}>
        <ul className={styles.parts} aria-label="Parts of the page">
          {parts.map((part) => {
            const middle = MIDDLE.includes(part as MiddleKey) ? (part as MiddleKey) : null;
            const name = PART_NAME[part];
            const off = middle !== null && layout.off.includes(middle);
            return (
              <li key={part} className={styles.part} data-off={off ? "" : undefined}>
                <span className={styles.partText}>
                  <button type="button" className={styles.partName} onClick={() => setEditing(part)}>
                    {name}
                  </button>
                  <span className={styles.partLine}>{lineOf(part, landing.sections)}</span>
                </span>
                {middle ? (
                  <>
                    <span className={styles.order}>
                      <button
                        type="button"
                        className={admin.orderButton}
                        aria-label={`Move ${name} up`}
                        disabled={pending || layout.order[0] === middle}
                        onClick={() => move(middle, -1)}
                      >
                        <ArrowUp aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={admin.orderButton}
                        aria-label={`Move ${name} down`}
                        disabled={pending || layout.order.at(-1) === middle}
                        onClick={() => move(middle, 1)}
                      >
                        <ArrowDown aria-hidden="true" />
                      </button>
                    </span>
                    <span className={styles.onOff}>
                      <input
                        type="checkbox"
                        role="switch"
                        className={admin.toggle}
                        aria-label={`Show ${name}`}
                        checked={!off}
                        disabled={pending}
                        onChange={(e) => turn(middle, e.target.checked)}
                      />
                    </span>
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>

        <div className={styles.page}>
          <LandingPreview>
            {(["hero", ...shownMiddle(now.sections)] as const).map((part) => (
              <div key={part} className={styles.shown}>
                <div inert>
                  {part === "hero" ? <Hero {...data} preview /> : <MiddlePart part={part} {...data} preview />}
                </div>
                <button type="button" tabIndex={-1} className={styles.shownEdit} onClick={() => setEditing(part)} />
              </div>
            ))}
          </LandingPreview>
        </div>
      </div>

      {editing ? (
        <PartPanel
          key={editing}
          part={editing}
          data={data}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            flash(message);
            router.refresh();
          }}
        />
      ) : null}
      {region}
    </>
  );
}
