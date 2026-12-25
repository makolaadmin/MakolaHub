import type { ReactNode } from "react";
import { FileDown, FileUp } from "lucide-react";
import { Button } from "@makola/ui";
import styles from "./export-button.module.css";

interface SheetButtonProps {
  onClick: () => void;
  pending?: boolean;
  disabled?: boolean;
}

/**
 * How Admin offers a list as a file, and takes one in: a pair (owner's choice, 2026-12-24). The
 * green sheet people know from their spreadsheets, its arrow down for Export and up for Import, and
 * the word (on a phone the sheet alone, so the header's red action keeps its line). The size stays
 * the same while the file is made.
 */
function SheetButton({
  icon,
  word,
  name,
  ...button
}: SheetButtonProps & { icon: ReactNode; word: string; name: string }) {
  return (
    <Button {...button} className={styles.sheet} aria-label={name} title={name}>
      <span className={styles.mark} aria-hidden="true">
        {icon}
      </span>
      <span className={styles.word}>{word}</span>
    </Button>
  );
}

export function ExportButton(props: SheetButtonProps) {
  return <SheetButton {...props} icon={<FileDown />} word="Export" name="Export as CSV" />;
}

export function ImportButton(props: SheetButtonProps) {
  return <SheetButton {...props} icon={<FileUp />} word="Import" name="Import" />;
}
