"use client";

import { useRef, useState, useTransition } from "react";
import { FileText, ScanLine, X } from "lucide-react";
import { Button } from "@makola/ui";
import { addDeliveryInvoice, uploadInvoicePage } from "@/lib/admin/delivery-actions";
import { MAX_INVOICE_PAGES } from "@/lib/admin/deliveries";
import { PanelSection, SidePanel } from "../SidePanel";
import { useInvoiceScanner, type InvoicePage } from "../stock/InvoiceScanner";
import styles from "../stock/receive.module.css";

/**
 * Add invoice (ADR-134): the invoice of a delivery recorded without one, scanned when it turns
 * up. The scanner opens at once, as in Receive items, and its pages join any already there.
 * For those who take deliveries in or pay them. Whoever opens it reads the page again on save.
 */
export function AddInvoicePanel({
  deliveryId,
  outletId,
  supplier,
  pagesThere = 0,
  onBack,
  onClose,
  onSaved,
}: {
  deliveryId: string;
  outletId: string;
  supplier: string;
  /** Pages the delivery has already. */
  pagesThere?: number;
  /** From a delivery's panel: back to it. */
  onBack?: () => void;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const most = MAX_INVOICE_PAGES - pagesThere;
  const [pages, setPages] = useState<InvoicePage[]>([]);
  const [scanning, setScanning] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, begin] = useTransition();
  /** Pages already stored, so trying again does not store them twice. */
  const stored = useRef(new Map<File, string>());
  const scanner = useInvoiceScanner({
    number: pages.length + 1,
    most,
    onPage: (page) => {
      setPages((was) => [...was, page].slice(0, most));
      setProblem(null);
    },
    onClose: () => setScanning(false),
  });

  const save = () => {
    setError(null);
    if (pages.length === 0) return setProblem("Scan the invoice");
    begin(async () => {
      const files: string[] = [];
      for (const { file } of pages) {
        let path = stored.current.get(file);
        if (!path) {
          const form = new FormData();
          form.set("outletId", outletId);
          form.set("file", file);
          const sent = await uploadInvoicePage(form);
          if (!sent.ok) return setError(sent.error);
          path = sent.path;
          stored.current.set(file, path);
        }
        files.push(path);
      }
      const result = await addDeliveryInvoice({ deliveryId, files });
      if (!result.ok) return setError(result.error ?? "Something went wrong.");
      onSaved(`The invoice from ${supplier} was added.`);
    });
  };

  return (
    <SidePanel
      className={styles.panel}
      title={!scanning ? "Add invoice" : pages.length ? `Scan page ${pages.length + 1}` : "Scan invoice"}
      description={scanning ? undefined : supplier}
      onClose={scanning ? scanner.close : onClose}
      dismissOnBackdrop={!pages.length && !scanning}
      error={error}
      footer={
        scanning ? (
          scanner.footer
        ) : (
          <>
            <Button onClick={onBack ?? onClose} disabled={pending}>
              {onBack ? "Back" : "Cancel"}
            </Button>
            <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={save}>
              Save invoice
            </Button>
          </>
        )
      }
    >
      {scanning ? (
        scanner.body
      ) : (
        <PanelSection title="Invoice">
          <div className={styles.pages}>
            {pages.map((page, i) => (
              <div key={page.url ?? page.file.name + i} className={styles.page}>
                {page.url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a picture made in this browser
                  <img src={page.url} alt={`Page ${i + 1}`} />
                ) : (
                  <span className={styles.pdf}>
                    <FileText aria-hidden="true" />
                    PDF
                  </span>
                )}
                <button
                  type="button"
                  className={styles.removePage}
                  aria-label={`Remove page ${i + 1}`}
                  onClick={() => {
                    if (page.url) URL.revokeObjectURL(page.url);
                    setPages(pages.filter((p) => p !== page));
                  }}
                >
                  <X aria-hidden="true" />
                </button>
              </div>
            ))}
            {pages.length < most ? (
              <button
                type="button"
                className={styles.scan}
                data-invalid={problem ? "" : undefined}
                onClick={() => setScanning(true)}
              >
                <ScanLine aria-hidden="true" />
                {pages.length ? "Add page" : "Scan invoice"}
              </button>
            ) : null}
            {problem ? (
              <p className={styles.below} role="alert">
                {problem}
              </p>
            ) : null}
          </div>
        </PanelSection>
      )}
    </SidePanel>
  );
}
