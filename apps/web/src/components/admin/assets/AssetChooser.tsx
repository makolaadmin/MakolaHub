"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Search } from "lucide-react";
import { Badge } from "@makola/ui";
import { STATUS_LABEL, STATUS_TONE, type AssetStatus } from "@/lib/admin/assets";
import { findAssetsToLog } from "@/lib/admin/asset-actions";
import { PanelSection } from "../SidePanel";
import styles from "./assets.module.css";

type Found = { id: string; tag: string; name: string; status: AssetStatus };

/**
 * Maintenance → Log work, first step (owner request, 2026-12-24): a name, tag or serial finds the
 * asset at this location (eight at most); choosing one opens the form in the same panel.
 */
export function AssetChooser({
  locationId,
  q,
  onQ,
  opening,
  onPick,
}: {
  locationId: string;
  /** The search, kept by the page so Back finds the same assets. */
  q: string;
  onQ: (q: string) => void;
  /** The asset whose form is loading. */
  opening: string | null;
  onPick: (id: string) => void;
}) {
  const [rows, setRows] = useState<readonly Found[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  // Only the last search may answer.
  const asked = useRef(0);

  useEffect(() => {
    const turn = ++asked.current;
    const timer = setTimeout(
      () =>
        start(async () => {
          const result = await findAssetsToLog({ locationId, q });
          if (turn !== asked.current) return;
          setError(result.ok ? null : result.error);
          setRows(result.ok ? result.rows : []);
        }),
      q ? 250 : 0,
    );
    return () => clearTimeout(timer);
  }, [locationId, q]);

  return (
    <PanelSection title="Asset" quiet>
      <label className={styles.chooserSearch}>
        <Search aria-hidden="true" />
        <input
          type="search"
          value={q}
          autoFocus
          maxLength={120}
          placeholder="Name, tag or serial"
          aria-label="Find the asset"
          onChange={(event) => onQ(event.target.value)}
        />
      </label>
      {error ? (
        <p className={styles.chooserNote} role="alert">
          {error}
        </p>
      ) : rows === null ? (
        <p className={styles.chooserNote}>Looking…</p>
      ) : rows.length === 0 ? (
        <p className={styles.chooserNote}>{q.trim() ? "No asset matches" : "No assets here yet"}</p>
      ) : (
        <ul className={styles.chooser} aria-label="Assets" aria-busy={opening !== null}>
          {rows.map((r) => (
            <li key={r.id}>
              <button type="button" disabled={opening !== null} onClick={() => onPick(r.id)}>
                <span className={styles.inlineTag}>{r.tag}</span>
                <span className={styles.chooserName}>{r.name}</span>
                {r.status === "in_use" ? null : <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </PanelSection>
  );
}
