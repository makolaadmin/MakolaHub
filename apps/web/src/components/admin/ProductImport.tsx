"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { Button, Money, SegmentedControl, Spinner } from "@makola/ui";
import { IMPORT_TEMPLATE } from "@/lib/admin/product-import";
import { checkImport, runImport, type ImportResult, type PreviewRow } from "@/lib/admin/product-import-actions";
import { SidePanel } from "./SidePanel";
import styles from "./product-import.module.css";

type Status = "draft" | "active";
type Preview = Extract<ImportResult, { kind: "preview" }>;

const FIRST: Record<PreviewRow["outcome"], number> = { problem: 0, new: 1, skipped: 2 };
const products = (n: number) => `${n} product${n === 1 ? "" : "s"}`;

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([IMPORT_TEMPLATE], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "store-products.csv";
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Products → Import (M5.7, ADR-098): Store products from a spreadsheet, in the Admin side
 * panel (owner, 2026-12-23). A chosen file is checked at once, writing nothing; Import adds
 * its products, and only when no row has a problem. Products the Store already sells are skipped.
 */
export function ProductImport({ onClose, onDone }: { onClose: () => void; onDone: (message: string) => void }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<Status>("draft");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"check" | "import" | null>(null);
  const [over, setOver] = useState(false);
  // Only the last file chosen may answer.
  const asked = useRef(0);

  const send = async (which: "check" | "import", chosen: File) => {
    const turn = ++asked.current;
    setBusy(which);
    setError(null);
    const data = new FormData();
    data.set("file", chosen);
    data.set("status", status);
    let result: ImportResult;
    try {
      result = which === "check" ? await checkImport(data) : await runImport(data);
    } catch {
      // No connection, or the file changed on the computer since it was chosen.
      result = { kind: "error", error: "The file could not be sent. Choose it again." };
    }
    if (turn !== asked.current) return;
    setBusy(null);
    if (result.kind === "preview") setPreview(result);
    else if (result.kind === "done") {
      router.refresh();
      onDone(`${products(result.imported)} imported${status === "draft" ? " as drafts" : ""}.`);
    } else {
      setPreview(null);
      if (result.kind === "partial") router.refresh();
      setError(
        result.kind === "partial"
          ? `${products(result.imported)} imported, then it stopped. ${result.error} Choose the file again for the rest.`
          : result.error,
      );
    }
  };
  const choose = (chosen: File | undefined) => {
    if (!chosen || busy === "import") return;
    setFile(chosen);
    setPreview(null);
    void send("check", chosen);
  };

  const counts = preview?.counts;
  const ready = counts !== undefined && counts.problems === 0 && counts.new > 0;
  const rows = preview ? [...preview.rows].sort((a, b) => FIRST[a.outcome] - FIRST[b.outcome] || a.row - b.row) : [];

  return (
    <SidePanel
      title="Import Store products"
      onClose={() => {
        if (busy !== "import") onClose();
      }}
      dismissOnBackdrop={false}
      footer={
        <>
          <Button onClick={onClose} disabled={busy === "import"}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!ready}
            pending={busy === "import"}
            pendingLabel="Importing…"
            onClick={() => file && void send("import", file)}
          >
            {ready ? `Import ${counts.new}` : "Import"}
          </Button>
        </>
      }
    >
      <div className={styles.source}>
        <label
          className={styles.drop}
          data-over={over || undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            choose(e.dataTransfer.files[0]);
          }}
        >
          <input
            type="file"
            accept=".csv,text/csv"
            aria-label="Spreadsheet (CSV)"
            className="sr-only"
            disabled={busy === "import"}
            onChange={(e) => {
              choose(e.target.files?.[0]);
              // The same file can be chosen again once it is corrected.
              e.target.value = "";
            }}
          />
          {file ? <FileSpreadsheet aria-hidden="true" /> : <Upload aria-hidden="true" />}
          <span className={styles.fileName}>{file ? file.name : "Choose a CSV file"}</span>
        </label>
        <button type="button" className={styles.template} onClick={downloadTemplate}>
          <Download aria-hidden="true" /> Download template
        </button>
      </div>

      <SegmentedControl
        label="Add them as"
        options={[
          { value: "draft" as const, label: "Drafts" },
          { value: "active" as const, label: "On sale" },
        ]}
        value={status}
        onChange={setStatus}
      />

      {busy === "check" ? (
        <p className={styles.counts} role="status">
          <Spinner /> Checking…
        </p>
      ) : error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : preview && counts ? (
        <section className={styles.result} aria-label="Products in the file">
          <p className={styles.counts} role="status">
            {[
              counts.problems ? `${counts.problems} to fix` : "",
              `${counts.new} new`,
              counts.skipped ? `${counts.skipped} already in the Store` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {preview.newCategories.length ? (
            <p className={styles.counts}>
              New {preview.newCategories.length === 1 ? "category" : "categories"}: {preview.newCategories.join(", ")}
            </p>
          ) : null}
          <ul className={styles.rows}>
            {rows.map((r) => (
              <ResultRow key={`${r.row}-${r.name}`} row={r} />
            ))}
          </ul>
        </section>
      ) : null}
    </SidePanel>
  );
}

function ResultRow({ row }: { row: PreviewRow }) {
  return (
    <li data-outcome={row.outcome}>
      <span className={styles.name}>{row.name || "No name"}</span>
      <span className={styles.detail}>
        {row.outcome === "problem"
          ? `Row ${row.row}: ${row.message ?? "Check this row."}`
          : row.outcome === "skipped"
            ? row.message
            : row.packs.map((p, i) => (
                <span key={p.name} className={styles.pack}>
                  {i > 0 ? " · " : ""}
                  {p.name} <Money cents={p.price_cents} />
                  {p.stock !== undefined ? ` (${p.stock})` : ""}
                </span>
              ))}
      </span>
    </li>
  );
}
