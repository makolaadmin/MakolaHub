"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronRight, ClipboardCheck, ScanLine } from "lucide-react";
import { Badge, Button, Dialog, Notice } from "@makola/ui";
import type { AssetSetup } from "@/lib/admin/assets";
import type { CheckHead, CheckList } from "@/lib/admin/asset-checks";
import { startRoomCheck } from "@/lib/admin/asset-check-actions";
import adminStyles from "../admin.module.css";
import { EmptyList } from "../EmptyList";
import { PageHeader } from "../PageHeader";
import assetStyles from "./assets.module.css";
import styles from "./checks.module.css";

/**
 * Admin → Facilities → Room checks (ADR-108 A3, ADR-128): the checks going on, which anyone
 * who checks rooms may join, and those that ended with what they found. Start a check asks
 * which place; a place being checked already joins its check. A check opens as a full page
 * load: only its page may compile the label reader (csp.ts), and a policy stays with the page
 * first opened.
 */
export function RoomChecksView({ setup, checks }: { setup: AssetSetup; checks: CheckList }) {
  const [choosing, setChoosing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const places = setup.places.filter((p) => p.isActive);
  const going = new Map(checks.open.map((c) => [c.place.id, c]));
  const when = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat("en-US", {
          timeZone: setup.location.timeZone,
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }).format(new Date(iso))
      : "";

  const open = (placeId: string) =>
    start(async () => {
      setError(null);
      const result = await startRoomCheck(placeId);
      if (!result.ok) return setError(result.error);
      // A full page load (see above), not a client navigation.
      window.location.href = new URL(`/assets/checks/${result.value.id}`, window.location.origin).href;
    });

  return (
    <div className={adminStyles.productsPage}>
      <PageHeader
        title="Room checks"
        actions={
          setup.can.check ? (
            <Button
              variant="primary"
              icon={<ScanLine size={16} aria-hidden="true" />}
              onClick={() => setChoosing(true)}
            >
              Start a check
            </Button>
          ) : null
        }
      >
        <p className={assetStyles.lead}>
          <Link href="/assets" className={assetStyles.back}>
            <ArrowLeft aria-hidden="true" />
            Assets
          </Link>
        </p>
      </PageHeader>

      {checks.open.length > 0 ? (
        <section className={adminStyles.productsCard} aria-labelledby="checks-open">
          <h2 id="checks-open" className={styles.cardTitle}>
            Going on
          </h2>
          <ul className={styles.openList}>
            {checks.open.map((c) => (
              <li key={c.id}>
                <a href={`/assets/checks/${c.id}`} className={styles.openRow}>
                  <span className={styles.openPlace}>{c.place.name}</span>
                  <span className={styles.muted}>
                    {c.startedBy ?? "Someone"} · {when(c.startedAt)}
                  </span>
                  <span className={styles.progress}>
                    {c.counts.found} of {c.counts.listed}
                  </span>
                  <ChevronRight aria-hidden="true" className={styles.chevron} />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className={adminStyles.productsCard} aria-labelledby="checks-ended">
        <h2 id="checks-ended" className={styles.cardTitle}>
          Done
        </h2>
        {checks.ended.length === 0 ? (
          <EmptyList icon={<ClipboardCheck />}>No room checks yet</EmptyList>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className={adminStyles.table}>
              <thead>
                <tr>
                  <th scope="col">Place</th>
                  <th scope="col">Ended</th>
                  <th scope="col" className={styles.num}>
                    Found
                  </th>
                  <th scope="col" className={styles.num}>
                    Missing
                  </th>
                  <th scope="col" className={styles.num}>
                    Extra
                  </th>
                </tr>
              </thead>
              <tbody>
                {checks.ended.map((c) => (
                  <EndedRow key={c.id} check={c} when={when(c.finishedAt)} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {choosing ? (
        <Dialog open size="sm" title="Start a check" onClose={() => setChoosing(false)}>
          {error ? (
            <Notice tone="bad" live>
              {error}
            </Notice>
          ) : null}
          {places.length === 0 ? (
            <p className={styles.muted}>Add a place in Setup first.</p>
          ) : (
            <ul className={styles.places}>
              {places.map((p) => {
                const joining = going.get(p.id);
                return (
                  <li key={p.id}>
                    <button type="button" className={styles.place} disabled={pending} onClick={() => open(p.id)}>
                      <span>{p.name}</span>
                      <span className={styles.muted}>
                        {joining ? "Going on · join" : `${p.assets} ${p.assets === 1 ? "asset" : "assets"}`}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Dialog>
      ) : null}
    </div>
  );
}

function EndedRow({ check, when }: { check: CheckHead; when: string }) {
  const c = check.counts;
  return (
    <tr>
      <td>
        <a href={`/assets/checks/${check.id}`} className={styles.rowLink}>
          {check.place.name}
        </a>
      </td>
      <td>
        {check.state === "given_up" ? <Badge tone="neutral">Given up</Badge> : when}
        {check.finishedBy ? <span className={styles.muted}> · {check.finishedBy}</span> : null}
      </td>
      <td className={styles.num}>
        {c.found} of {c.listed}
      </td>
      <td className={styles.num}>{c.missing ? <Badge tone="bad">{c.missing}</Badge> : "0"}</td>
      <td className={styles.num}>{c.extra ? <Badge tone="warn">{c.extra}</Badge> : "0"}</td>
    </tr>
  );
}
