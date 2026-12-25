"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Switch, Textarea } from "@makola/ui";
import { deleteSupplier, saveSupplier } from "@/lib/admin/supplier-actions";
import type { SupplierFields } from "@/lib/admin/suppliers";
import { PanelSection, SidePanel } from "../SidePanel";
import styles from "./suppliers.module.css";

/**
 * Adds a supplier, or changes one. A supplier nothing names yet (added by mistake) may be deleted:
 * Delete swaps the panel to a confirmation. One with deliveries, orders or items is switched off
 * instead, and the database says so (ADR-126).
 */
export function SupplierPanel({
  supplier,
  onClose,
  onSaved,
  onDeleted,
}: {
  supplier: SupplierFields | null;
  onClose: () => void;
  onSaved: (message: string) => void;
  /** Given where a supplier may be deleted from: its own page. */
  onDeleted?: () => void;
}) {
  const router = useRouter();
  const saved = {
    name: supplier?.name ?? "",
    contactName: supplier?.contactName ?? "",
    phone: supplier?.phone ?? "",
    email: supplier?.email ?? "",
    accountNumber: supplier?.accountNumber ?? "",
    notes: supplier?.notes ?? "",
  };
  const [v, setV] = useState(saved);
  const [active, setActive] = useState(supplier?.isActive ?? true);
  const [problems, setProblems] = useState<{ name?: string; email?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [deleting, setDeleting] = useState(false);

  const keys = Object.keys(saved) as (keyof typeof saved)[];
  const edited = keys.some((key) => v[key] !== saved[key]) || active !== (supplier?.isActive ?? true);
  const set = (key: keyof typeof saved) => (event: { target: { value: string } }) => {
    const { value } = event.target;
    setV((old) => ({ ...old, [key]: value }));
    if (key === "name" || key === "email") setProblems((old) => ({ ...old, [key]: undefined }));
  };

  const save = () => {
    const found = {
      name: v.name.trim() ? undefined : "Give the supplier a name",
      email:
        v.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email.trim())
          ? "This is not an email address"
          : undefined,
    };
    setProblems(found);
    setError(null);
    if (found.name || found.email) return;
    start(async () => {
      const result = await saveSupplier({ ...(supplier ? { id: supplier.id } : {}), ...v, isActive: active });
      if (!result.ok) {
        if (result.field) setProblems({ [result.field]: result.error });
        else setError(result.error ?? "Something went wrong.");
        return;
      }
      router.refresh();
      onSaved(`${v.name.trim()} ${supplier ? "saved" : "added"}.`);
    });
  };

  const confirmDelete = () => {
    if (!supplier || !onDeleted) return;
    setError(null);
    start(async () => {
      const result = await deleteSupplier(supplier.id);
      if (!result.ok) {
        setDeleting(false);
        setError(result.error ?? "Something went wrong.");
        return;
      }
      onDeleted();
    });
  };

  return (
    <SidePanel
      className={styles.quiet}
      title={supplier ? supplier.name : "New supplier"}
      onClose={onClose}
      dismissOnBackdrop={!edited}
      error={error}
      footer={
        deleting ? (
          <>
            <Button onClick={() => setDeleting(false)}>Cancel</Button>
            <Button variant="danger-solid" pending={pending} pendingLabel="Deleting…" onClick={confirmDelete}>
              Delete supplier
            </Button>
          </>
        ) : (
          <>
            {supplier && onDeleted ? (
              <Button
                variant="danger"
                disabled={pending}
                onClick={() => {
                  setError(null);
                  setDeleting(true);
                }}
              >
                Delete
              </Button>
            ) : null}
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={save}>
              {supplier ? "Save supplier" : "Add supplier"}
            </Button>
          </>
        )
      }
    >
      {deleting ? (
        <PanelSection title="Delete supplier" quiet>
          <p className={styles.notes}>
            {supplier?.name} goes from the list for good. Only a supplier with no deliveries, orders or items can be
            deleted; any other is switched off instead.
          </p>
        </PanelSection>
      ) : (
        <PanelSection title="Supplier" quiet>
          <div className={styles.fields}>
            <Field label="Name" required error={problems.name}>
              <Input maxLength={120} placeholder="e.g. Accra Foods" value={v.name} onChange={set("name")} />
            </Field>
            <Field label="Contact">
              <Input maxLength={80} value={v.contactName} onChange={set("contactName")} />
            </Field>
            <div className={styles.pair}>
              <Field label="Phone">
                <Input type="tel" maxLength={40} value={v.phone} onChange={set("phone")} />
              </Field>
              <Field label="Email" error={problems.email}>
                <Input type="email" maxLength={254} value={v.email} onChange={set("email")} />
              </Field>
            </div>
            <Field label="Account number">
              <Input maxLength={60} value={v.accountNumber} onChange={set("accountNumber")} />
            </Field>
            <Field label="Notes">
              <Textarea maxLength={2000} rows={3} value={v.notes} onChange={set("notes")} />
            </Field>
            {supplier ? <Switch label="In use" checked={active} onChange={(e) => setActive(e.target.checked)} /> : null}
          </div>
        </PanelSection>
      )}
    </SidePanel>
  );
}
