"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { Button, Dialog } from "@makola/ui";
import styles from "./team.module.css";

/** A temporary password, shown to the admin once (ADR-073). Closing it forgets it. */
export function TemporaryPassword({
  open,
  name,
  username,
  password,
  onClose,
}: {
  open: boolean;
  name: string;
  username: string;
  password: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      dismissOnBackdrop={false}
      title={`Give ${name} this password`}
      size="sm"
      footer={
        <Button size="sm" variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className={styles.secret}>
        <p className={styles.hint}>Username</p>
        <p className={styles.code}>{username}</p>
        <p className={styles.hint}>Temporary password</p>
        <div className={styles.codeRow}>
          <p className={styles.code} data-testid="temporary-password">
            {password}
          </p>
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              await navigator.clipboard?.writeText(password).catch(() => undefined);
              setCopied(true);
            }}
          >
            <Copy size={16} aria-hidden="true" />
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        <p className={styles.hint}>
          It is shown only now. They sign in at the staff sign-in page and choose their own password straight away.
        </p>
      </div>
    </Dialog>
  );
}
