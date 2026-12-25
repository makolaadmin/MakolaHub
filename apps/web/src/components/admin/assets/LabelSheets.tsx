"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import { Button, Field, Input, Select, Switch } from "@makola/ui";
import {
  labelLink,
  labelSheets,
  LABEL_SHEETS,
  MAX_LABELS,
  sheetOf,
  type Label,
  type LabelSheet,
} from "@/lib/admin/asset-checks";
import { PageHeader } from "../PageHeader";
import assetStyles from "./assets.module.css";
import { QrCode, qrPath } from "./QrCode";
import styles from "./labels.module.css";

/**
 * Asset labels (ADR-128; owner's choices 2026-12-24: Avery sheets on an office printer, each
 * label the QR code, the tag, the asset's name and the business). The preview is the sheet;
 * printing prints only the sheets, at their real size. A sheet used in part starts further on.
 */
export function LabelSheets(props: {
  labels: readonly Label[];
  adminOrigin: string;
  business: string;
  backHref: string;
  /** The register had more than MAX_LABELS: these are the first. */
  cut: boolean;
}) {
  const [sheetKey, setSheetKey] = useState<LabelSheet["key"]>("5160");
  const [start, setStart] = useState("1");
  const [perPiece, setPerPiece] = useState(false);
  // The printed copy sits beside the page, so the page can be left out of the print.
  const mounted = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );

  const sheet = sheetOf(sheetKey);
  const per = sheet.columns * sheet.rows;
  const first = Math.min(per, Math.max(1, Math.floor(Number(start)) || 1));
  const groups = props.labels.some((l) => l.quantity > 1);
  const pages = labelSheets(props.labels, sheet, { skip: first - 1, perPiece: groups && perPiece });
  const count = pages.flat().filter(Boolean).length;
  const codes = useMemo(
    () => new Map(props.labels.map((l) => [l.tag, qrPath(labelLink(props.adminOrigin, l.tag))])),
    [props.labels, props.adminOrigin],
  );

  const sheets = pages.map((page, n) => (
    <div key={n} className={styles.sheet} data-sheet={sheet.key} aria-label={`Sheet ${n + 1}`}>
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
              <span className={styles.business}>{props.business}</span>
            </span>
          </div>
        ) : (
          <div key={i} className={`${styles.label} ${styles.empty}`} style={place} aria-hidden="true" />
        );
      })}
    </div>
  ));

  return (
    <div className={styles.page}>
      <PageHeader
        title="Labels"
        actions={
          <Button
            variant="primary"
            icon={<Printer size={16} aria-hidden="true" />}
            disabled={count === 0}
            onClick={() => window.print()}
          >
            Print {count} {count === 1 ? "label" : "labels"}
          </Button>
        }
      >
        <p className={assetStyles.lead}>
          <Link href={props.backHref} className={assetStyles.back}>
            <ArrowLeft aria-hidden="true" />
            Assets
          </Link>{" "}
          · {pages.length} {pages.length === 1 ? "sheet" : "sheets"}
        </p>
      </PageHeader>

      <section className={styles.bar} aria-label="Label settings">
        <Field label="Sheet" className={styles.sheetField}>
          <Select value={sheet.key} onChange={(e) => setSheetKey(e.target.value as LabelSheet["key"])}>
            {LABEL_SHEETS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Start at label" className={styles.startField}>
          <Input
            inputMode="numeric"
            value={start}
            maxLength={2}
            onChange={(e) => setStart(e.target.value.replace(/\D/g, ""))}
            onBlur={() => setStart(String(first))}
          />
        </Field>
        {groups ? (
          <Switch
            className={styles.perPiece}
            label="One per piece"
            checked={perPiece}
            onChange={(e) => setPerPiece(e.target.checked)}
          />
        ) : null}
        <span className={styles.actual}>
          {props.cut ? `The first ${MAX_LABELS}. ` : ""}Print at 100% (actual size).
        </span>
      </section>

      <div className={styles.preview}>{sheets}</div>
      {mounted ? createPortal(<div className={styles.print}>{sheets}</div>, document.body) : null}
    </div>
  );
}
