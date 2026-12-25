import { FileSpreadsheet } from "lucide-react";
import { Button } from "@makola/ui";
import styles from "./export-button.module.css";

/**
 * The one way Admin offers a list as a file (owner's choice, 2026-12-24): the green sheet people
 * know from their spreadsheets, and the word. Its size stays the same while the file is made.
 */
export function ExportButton(props: { onClick: () => void; pending?: boolean; disabled?: boolean }) {
  return (
    <Button {...props} className={styles.export} aria-label="Export as CSV" title="Export as CSV">
      <FileSpreadsheet aria-hidden="true" />
      Export
    </Button>
  );
}
