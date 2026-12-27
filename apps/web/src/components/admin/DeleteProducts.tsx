"use client";

import { useRef, useState, useTransition } from "react";
import { Button, Dialog } from "@makola/ui";
import { deleteProducts } from "@/lib/admin/catalogue-actions";
import { deletedLine, keptTitle, type DeletedProducts } from "@/lib/admin/product-delete";
import type { AdminFlashTone } from "./AdminFlash";
import styles from "./delete-products.module.css";

/**
 * Deletes archived products nothing ever used (ADR-147), one or several. When some must be
 * kept, the same window then lists them, each with its reason.
 */
export function DeleteProducts({
  products,
  onClose,
  onDeleted,
  flash,
}: {
  /** The archived products to delete; null while the window is closed. */
  products: readonly { readonly offeringId: string; readonly name: string }[] | null;
  onClose: () => void;
  /** The answer came, whether all went or some were kept. */
  onDeleted: () => void;
  flash: (message: string, tone?: AdminFlashTone) => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const [result, setResult] = useState<DeletedProducts | null>(null);
  const [pending, start] = useTransition();
  // Not while it is deleting; once the answer is here, the list behind may still be loading.
  const cancelAsking = () => {
    if (!pending) onClose();
  };
  const done = () => {
    setResult(null);
    onClose();
  };
  const confirm = () =>
    start(async () => {
      const answer = await deleteProducts((products ?? []).map((p) => p.offeringId));
      if (!answer.ok) {
        flash(answer.error, "bad");
        onClose();
        return;
      }
      onDeleted();
      if (answer.result.kept.length > 0) {
        setResult(answer.result);
      } else {
        flash(deletedLine(answer.result.deleted));
        onClose();
      }
    });

  if (result) {
    return (
      <Dialog
        open={products !== null}
        onClose={done}
        title={keptTitle(result)}
        description={result.kept.length === 1 ? "This one stays, and why:" : "These stay, and why:"}
        size="sm"
        footer={
          <Button size="sm" variant="primary" onClick={done}>
            Done
          </Button>
        }
      >
        <ul className={styles.kept}>
          {result.kept.map((p) => (
            <li key={p.id}>
              <strong>{p.name}</strong>
              <span>{p.why}</span>
            </li>
          ))}
        </ul>
      </Dialog>
    );
  }
  const one = products?.length === 1;
  return (
    <Dialog
      open={products !== null}
      onClose={cancelAsking}
      title={one ? `Delete ${products[0]!.name}?` : `Delete ${products?.length ?? 0} products?`}
      description={
        one
          ? "It goes for good. If it was ever ordered, stocked or promoted, it stays archived instead."
          : "They go for good. Any that were ever ordered, stocked or promoted stay archived instead."
      }
      initialFocus={cancel}
      warning
      size="sm"
      footer={
        <>
          <Button ref={cancel} size="sm" variant="ghost" onClick={cancelAsking} disabled={pending}>
            Cancel
          </Button>
          <Button size="sm" variant="danger-solid" onClick={confirm} pending={pending}>
            Delete
          </Button>
        </>
      }
    />
  );
}
