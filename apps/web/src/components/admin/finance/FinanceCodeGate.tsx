"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { Button, Field, Input } from "@makola/ui";
import { unlockFinance } from "@/lib/admin/finance-actions";
import adminStyles from "../admin.module.css";
import styles from "./finance.module.css";

/**
 * Finance's own code (ADR-121): shown in place of a Finance page while the session has not
 * entered an authenticator code in the last `minutes`. A good code opens every Finance page.
 */
export function FinanceCodeGate({ title, minutes }: { title: string; minutes: number }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [checking, startChecking] = useTransition();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code.replace(/\s/g, ""))) return setError("Enter the 6-digit code");
    setError(undefined);
    startChecking(async () => {
      const result = await unlockFinance({ code });
      if (!result.ok) {
        setCode("");
        return setError(result.error);
      }
      router.refresh();
    });
  };

  return (
    <div className={styles.page}>
      <header className={adminStyles.productsHead}>
        <h1 className={adminStyles.productsTitle}>{title}</h1>
      </header>
      <section className={styles.gate} aria-labelledby="finance-code">
        <span className={styles.gateIcon} aria-hidden="true">
          <LockKeyhole />
        </span>
        <h2 id="finance-code">Enter your code</h2>
        <p>Finance opens for {minutes === 1 ? "1 minute" : `${minutes} minutes`}.</p>
        <form className={styles.gateForm} onSubmit={submit} noValidate>
          <Field label={<span className="sr-only">Authenticator code</span>} error={error}>
            <Input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              placeholder="6-digit code"
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </Field>
          <Button type="submit" variant="primary" fullWidth pending={checking} pendingLabel="Checking">
            Open Finance
          </Button>
        </form>
      </section>
    </div>
  );
}
