"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { Button, Field, Input, Select, Switch } from "@makola/ui";
import { readLabels, type LabelsToPrint, type LabelsWanted } from "@/lib/admin/asset-check-actions";
import {
  labelLink,
  labelSheets,
  LABEL_SHEETS,
  MAX_LABELS,
  sheetOf,
  type Label,
  type LabelSheet,
} from "@/lib/admin/asset-checks";
import { PanelSection, SidePanel } from "../SidePanel";
import { QrCode, qrPath } from "./QrCode";
import styles from "./labels.module.css";

const NONE: readonly Label[] = [];

/**
 * Asset labels (ADR-128; a side panel since 2026-12-27, owner request): for one asset, or for
 * the register as it is filtered. Avery sheets on an office printer, each label the QR code,
 * the tag, the asset's name and the business. The preview is the sheet; printing prints only
 * the sheets, at their real size. A sheet used in part starts further on.
 */
export function LabelsPanel({
  title,
  wanted,
  onClose,
}: {
  title: string;
  /** What to print, as it was when the panel opened. */
  wanted: LabelsWanted;
  onClose: () => void;
}) {
  const [asked] = useState(wanted);
  const [found, setFound] = useState<LabelsToPrint | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sheetKey, setSheetKey] = useState<LabelSheet["key"]>("5160");
  const [start, setStart] = useState("1");
  const [perPiece, setPerPiece] = useState(false);

  useEffect(() => {
    let gone = false;
    readLabels(asked)
      .then((result) => {
        if (gone) return;
        if (result.ok) setFound(result.value);
        else setError(result.error);
      })
      .catch(() => {
        if (!gone) setError("No connection. Close this and try again.");
      });
    return () => {
      gone = true;
    };
  }, [asked]);

  const labels = found?.labels ?? NONE;
  const sheet = sheetOf(sheetKey);
  const per = sheet.columns * sheet.rows;
  const first = Math.min(per, Math.max(1, Math.floor(Number(start)) || 1));
  const groups = labels.some((l) => l.quantity > 1);
  const pages = labelSheets(labels, sheet, { skip: first - 1, perPiece: groups && perPiece });
  const count = pages.flat().filter(Boolean).length;
  const codes = useMemo(
    () => new Map(labels.map((l) => [l.tag, qrPath(labelLink(found?.adminOrigin ?? "", l.tag))])),
    [labels, found?.adminOrigin],
  );

  const sheets = pages.map((page, n) => (
    <div key={n} className={styles.sheet} data-sheet={sheet.key} role="group" aria-label={`Sheet ${n + 1}`}>
      {page.map((label, i) => {
        const column = i % sheet.columns;
        const row = Math.floor(i / sheet.columns);
        const place = {
          left: `calc(${sheet.side + column * sheet.pitchX} * var(--in))`,
          top: `calc(${sheet.top + row * sheet.pitchY} * var(--in))`,
          width: `calc(${sheet.width} * var(--in))`,
          height: `calc(${sheet.height} * var(--in))`,
        };
        return label ? (
          <div key={i} className={styles.label} style={place}>
            <QrCode className={styles.qr} path={codes.get(label.tag)} />
            <span className={styles.words}>
              <span className={styles.name}>{label.name}</span>
              <span className={styles.tag}>{label.tag}</span>
              <span className={styles.business}>{found?.business}</span>
            </span>
          </div>
        ) : (
          <div key={i} className={`${styles.label} ${styles.empty}`} style={place} aria-hidden="true" />
        );
      })}
    </div>
  ));

  return (
    <SidePanel
      title={title}
      error={error}
      onClose={onClose}
      footer={
        <>
          {error ? null : <span className={styles.actual}>Print at 100% (actual size).</span>}
          <Button
            variant="primary"
            icon={<Printer size={16} aria-hidden="true" />}
            disabled={count === 0}
            onClick={() => window.print()}
          >
            {found ? `Print ${count} ${count === 1 ? "label" : "labels"}` : "Print"}
          </Button>
        </>
      }
    >
      <PanelSection title="Sheet" quiet>
        <div className={styles.fields}>
          <Field label="Sheet">
            <Select value={sheet.key} onChange={(e) => setSheetKey(e.target.value as LabelSheet["key"])}>
              {LABEL_SHEETS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Start at label">
            <Input
              inputMode="numeric"
              value={start}
              maxLength={2}
              onChange={(e) => setStart(e.target.value.replace(/\D/g, ""))}
              onBlur={() => setStart(String(first))}
            />
          </Field>
        </div>
        {groups ? (
          <Switch label="One per piece" checked={perPiece} onChange={(e) => setPerPiece(e.target.checked)} />
        ) : null}
      </PanelSection>

      <PanelSection
        title="Preview"
        aside={
          found && pages.length > 0 ? (
            <span className={styles.sheetCount}>
              {found.cut ? `The first ${MAX_LABELS} · ` : ""}
              {pages.length} {pages.length === 1 ? "sheet" : "sheets"}
            </span>
          ) : null
        }
      >
        {found && labels.length === 0 ? (
          <p className={styles.nothing}>No assets to label.</p>
        ) : (
          <div className={styles.preview} aria-busy={!found && !error}>
            {found ? sheets : <div className={styles.sheet} />}
          </div>
        )}
      </PanelSection>

      {/* The printed copy sits beside the page, so the page can be left out of the print. */}
      {found ? createPortal(<div className={styles.print}>{sheets}</div>, document.body) : null}
    </SidePanel>
  );
}
