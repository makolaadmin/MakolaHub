import type { ReactNode } from "react";
import { Button } from "@makola/ui";
import { PanelSection } from "../SidePanel";
import styles from "./assets.module.css";

/**
 * The second step of a panel's Delete (ADR-129): the panel's own content swaps to this note and
 * its footer to Back and the red confirm, so no panel opens over it. The database refuses what
 * is in use and the panel shows its sentence.
 */
export function DeleteNote({ title, children }: { title: string; children: ReactNode }) {
  return (
    <PanelSection title={title} quiet>
      <p className={styles.deleteNote}>{children}</p>
    </PanelSection>
  );
}

export function DeleteFooter({
  pending,
  label,
  onBack,
  onDelete,
}: {
  pending: boolean;
  label: string;
  onBack: () => void;
  onDelete: () => void;
}) {
  return (
    <>
      <Button onClick={onBack} disabled={pending}>
        Back
      </Button>
      <Button variant="danger-solid" pending={pending} pendingLabel="Deleting…" onClick={onDelete}>
        {label}
      </Button>
    </>
  );
}

/** The quiet red Delete at the start of a panel's footer, beside its usual buttons. */
export function DeleteButton({ disabled, onClick }: { disabled?: boolean; onClick: () => void }) {
  return (
    <Button variant="danger" disabled={disabled} onClick={onClick}>
      Delete
    </Button>
  );
}
