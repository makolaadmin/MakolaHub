"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { ArrowLeft, Delete } from "lucide-react";
import { Button, Field, Input, PasswordInput } from "@makola/ui";
import { LogoMark } from "@/components/brand/LogoMark";
import { useScanner } from "@/components/staff/useScanner";
import { choosePin, enterPin } from "@/lib/tablet/actions";
import type { TabletPerson, TabletState } from "@/lib/tablet/tablet";
import styles from "./tablet.module.css";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"] as const;
/** A fourth digit waits this long, so a stray scan (many digits at once) is not taken for a PIN. */
const SETTLE_MS = 120;

/**
 * The lock (ADR-156): a name, then its 4 digits. Someone without a PIN chooses one here, with
 * their password. A native dialog, so nothing under it can be reached or is lost.
 */
export function PinScreen({
  tablet,
  last,
  onOpen,
  onGone,
}: {
  tablet: TabletState;
  /** Whose work lies under the lock: asked first. */
  last: string | null;
  onOpen: (person: { id: string; name: string }) => void;
  onGone: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [chosen, setChosen] = useState<string | null>(last);
  const [choosing, setChoosing] = useState(false);
  const person = tablet.people.find((p) => p.id === chosen) ?? null;
  useScanner(() => {});
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  const back = () => {
    setChosen(null);
    setChoosing(false);
  };
  const setting = person !== null && (choosing || !person.hasPin);

  return (
    <dialog
      ref={ref}
      className={styles.lock}
      aria-labelledby="tablet-lock-title"
      onCancel={(event) => event.preventDefault()}
      // A browser may close it on a second Escape all the same.
      onClose={() => ref.current?.showModal()}
    >
      <div className={styles.lockCard} data-names={person ? undefined : ""}>
        {person ? (
          <button type="button" className={styles.lockBack} aria-label="Another person" onClick={back}>
            <ArrowLeft aria-hidden="true" />
          </button>
        ) : null}
        <LogoMark className={styles.mark} />
        <h1 id="tablet-lock-title">{person ? person.name : "Who is it?"}</h1>
        {!person ? (
          tablet.people.length ? (
            <ul className={styles.names}>
              {tablet.people.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => setChosen(p.id)}>
                    {p.name}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.quiet}>Nobody may use this tablet yet. The admin chooses who, in Staff.</p>
          )
        ) : setting ? (
          <NewPin key={person.id} person={person} onDone={() => onOpen(person)} />
        ) : (
          <PinPad
            key={person.id}
            person={person}
            onOpen={() => onOpen(person)}
            onNew={() => setChoosing(true)}
            onGone={onGone}
          />
        )}
      </div>
    </dialog>
  );
}

function PinPad({
  person,
  onOpen,
  onNew,
  onGone,
}: {
  person: TabletPerson;
  onOpen: () => void;
  onNew: () => void;
  onGone: () => void;
}) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const press = useCallback(
    (key: string) => {
      if (pending) return;
      setError(null);
      // A fifth digit is a scan, not a PIN: it starts over.
      setPin((was) => (key === "back" ? was.slice(0, -1) : was.length >= 4 ? "" : was + key));
    },
    [pending],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (/^\d$/.test(event.key)) press(event.key);
      else if (event.key === "Backspace") press("back");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  useEffect(() => {
    if (pin.length !== 4) return;
    const timer = setTimeout(
      () =>
        start(async () => {
          try {
            const answer = await enterPin(person.id, pin);
            if (answer.ok) return onOpen();
            if (answer.gone) return onGone();
            if (answer.newPin) return onNew();
            setError(answer.error);
          } catch {
            setError("No connection. Try again.");
          }
          setPin("");
        }),
      SETTLE_MS,
    );
    return () => clearTimeout(timer);
    // Once for each full PIN: the callbacks change with every draw of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin]);

  return (
    <>
      <p
        className={styles.dots}
        role="status"
        aria-label={`${pin.length} of 4 digits`}
        data-wrong={error ? "" : undefined}
      >
        {[0, 1, 2, 3].map((i) => (
          <span key={i} data-on={i < pin.length || undefined} />
        ))}
      </p>
      <p className={styles.pinError} role="alert">
        {error}
      </p>
      <div className={styles.keys} role="group" aria-label="PIN">
        {KEYS.map((key) =>
          key ? (
            <button
              key={key}
              type="button"
              disabled={pending}
              aria-label={key === "back" ? "Delete a digit" : key}
              onClick={() => press(key)}
            >
              {key === "back" ? <Delete aria-hidden="true" /> : key}
            </button>
          ) : (
            <span key="gap" />
          ),
        )}
      </div>
      <button type="button" className={styles.forgot} onClick={onNew}>
        Forgot PIN
      </button>
    </>
  );
}

/** The first PIN, or a new one: the person's password once, and the 4 digits. */
function NewPin({ person, onDone }: { person: TabletPerson; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [problem, setProblem] = useState<{ field?: "password" | "pin"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    if (!password) return setProblem({ field: "password", text: "Enter your password." });
    if (!/^\d{4}$/.test(pin)) return setProblem({ field: "pin", text: "A PIN has 4 digits." });
    setProblem(null);
    start(async () => {
      try {
        const answer = await choosePin({ staffId: person.id, password, pin });
        if (answer.ok) return onDone();
        setProblem({ field: answer.field, text: answer.error });
      } catch {
        setProblem({ text: "No connection. Try again." });
      }
    });
  };
  return (
    <form className={styles.newPin} onSubmit={submit}>
      <Field label="Your Makola password" error={problem?.field === "password" ? problem.text : undefined}>
        <PasswordInput autoFocus autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Field label="New 4-digit PIN" error={problem?.field === "pin" ? problem.text : undefined}>
        <Input
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
        />
      </Field>
      {problem && !problem.field ? (
        <p className={styles.pinError} role="alert">
          {problem.text}
        </p>
      ) : null}
      <Button type="submit" variant="primary" size="lg" fullWidth pending={pending} pendingLabel="Checking…">
        Save PIN
      </Button>
    </form>
  );
}
