"use client";

import { useId, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button, Dialog, Field, Input } from "@makola/ui";
import type { ManagerCredentials } from "@/lib/pos/actions";
import styles from "./register.module.css";

/**
 * The manager's part of an approval (M2.8, ADR-062; SECURITY §12.6): a manager at the
 * till types their username and password on the cashier's screen. Nothing is signed in
 * and nothing is kept: the fields clear when the dialog closes.
 */
export function ManagerFields({
  value,
  onChange,
  disabled,
}: {
  value: ManagerCredentials;
  onChange: (value: ManagerCredentials) => void;
  disabled?: boolean;
}) {
  return (
    <div className={styles.approval}>
      <p className={styles.approvalHead}>
        <ShieldCheck aria-hidden="true" />
        Manager approval
      </p>
      <div className={styles.row}>
        <Field label="Manager username">
          <Input
            value={value.username}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            disabled={disabled}
            onChange={(e) => onChange({ ...value, username: e.target.value })}
          />
        </Field>
        <Field label="Manager password">
          <Input
            type="password"
            value={value.password}
            autoComplete="off"
            disabled={disabled}
            onChange={(e) => onChange({ ...value, password: e.target.value })}
          />
        </Field>
      </div>
    </div>
  );
}

export const NO_MANAGER: ManagerCredentials = { username: "", password: "" };

/** A dialog that only asks for the manager's approval (the cutoff override). */
export function ApprovalDialog({
  open,
  title,
  description,
  approveLabel,
  pending,
  error,
  onCancel,
  onApprove,
}: {
  open: boolean;
  title: string;
  description: string;
  approveLabel: string;
  pending: boolean;
  error: string | null;
  onCancel: () => void;
  onApprove: (manager: ManagerCredentials) => void;
}) {
  const [manager, setManager] = useState<ManagerCredentials>(NO_MANAGER);
  const errorId = useId();
  const close = () => {
    setManager(NO_MANAGER);
    onCancel();
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button
            variant="primary"
            pending={pending}
            disabled={!manager.username.trim() || !manager.password}
            aria-describedby={error ? errorId : undefined}
            onClick={() => {
              onApprove(manager);
              setManager((m) => ({ ...m, password: "" }));
            }}
          >
            {approveLabel}
          </Button>
        </>
      }
    >
      <ManagerFields value={manager} onChange={setManager} disabled={pending} />
      {error ? (
        <p className={styles.approvalError} id={errorId} role="alert">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}
