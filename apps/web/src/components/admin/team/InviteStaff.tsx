"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { Button, Dialog, Field, Input, Notice } from "@makola/ui";
import { usernameProblem, type StaffOptions } from "@/lib/admin/staff";
import { inviteStaff, type RoleInput } from "@/lib/admin/staff-actions";
import { RoleFields } from "./RoleFields";
import { TemporaryPassword } from "./TemporaryPassword";
import styles from "./team.module.css";

const EMPTY: RoleInput = { role_key: "", division_id: null, location_id: null };

/** Invite staff (ADR-073): name, username and a first role; more roles on their page. */
export function InviteStaff({ options }: { options: StaffOptions }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<RoleInput>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string; password: string; name: string; username: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const userProblem = username ? usernameProblem(username) : null;
  const ready = name.trim() && username && !userProblem && role.role_key;

  const submit = () =>
    startTransition(async () => {
      const result = await inviteStaff({ username, displayName: name, roles: [role] });
      if (!result.ok || !result.password || !result.staffMemberId) {
        setError(result.error ?? "Something went wrong.");
        return;
      }
      setOpen(false);
      setDone({
        id: result.staffMemberId,
        password: result.password,
        name: name.trim(),
        username: username.trim().toLowerCase(),
      });
      setName("");
      setUsername("");
      setRole(EMPTY);
      setError(null);
    });

  return (
    <>
      <Button variant="action" onClick={() => setOpen(true)}>
        <UserPlus size={18} aria-hidden="true" />
        Invite staff
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Invite staff"
        size="sm"
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" disabled={!ready} pending={pending} onClick={submit}>
              Invite
            </Button>
          </>
        }
      >
        <div className={styles.dialogForm}>
          {error ? (
            <Notice tone="bad" live>
              {error}
            </Notice>
          ) : null}
          <Field label="Name" hint="As colleagues know them, e.g. Ama Mensah.">
            <Input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="Username" hint={userProblem ?? "They sign in with it. It cannot be changed later."}>
            <Input
              value={username}
              maxLength={32}
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={userProblem ? true : undefined}
              onChange={(event) => setUsername(event.target.value)}
            />
          </Field>
          <RoleFields options={options} value={role} onChange={setRole} />
        </div>
      </Dialog>
      {done ? (
        <TemporaryPassword
          open
          name={done.name}
          username={done.username}
          password={done.password}
          onClose={() => {
            const id = done.id;
            setDone(null);
            router.push(`/staff/${id}`);
          }}
        />
      ) : null}
    </>
  );
}
