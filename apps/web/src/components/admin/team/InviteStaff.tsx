"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { Button, Dialog, Field, Input } from "@makola/ui";
import { DETAIL_LIMITS, detailProblem, divisionRule, usernameProblem, type StaffOptions } from "@/lib/admin/staff";
import { inviteStaff, type RoleInput } from "@/lib/admin/staff-actions";
import { RoleFields } from "./RoleFields";
import { TemporaryPassword } from "./TemporaryPassword";
import styles from "./team.module.css";

const NOBODY = { first_name: "", last_name: "", email: "", phone: "" };
const EMPTY: RoleInput = { role_key: "", division_id: null, location_id: null };

/** Invite staff (ADR-073, ADR-086): name, contact, username and a first role; the rest on their page. */
export function InviteStaff({ options }: { options: StaffOptions }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [person, setPerson] = useState(NOBODY);
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<RoleInput>(EMPTY);
  const [every, setEvery] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string; password: string; name: string; username: string } | null>(null);
  const [pending, startTransition] = useTransition();
  // Said once they leave the box, not while they are still typing.
  const [left, setLeft] = useState(false);
  const [leftContact, setLeftContact] = useState<{ email?: boolean; phone?: boolean }>({});
  const userProblem = username ? usernameProblem(username) : null;
  const userError = error && /username/i.test(error) ? error : left ? userProblem : null;
  const scope = options.roles.find((r) => r.key === role.role_key)?.scope;
  const needsDivision = scope !== undefined && divisionRule(scope) === "required";
  // One role in both divisions is one role per division, as on the employee's page.
  const roles = needsDivision && every ? options.divisions.map((d) => ({ ...role, division_id: d.id })) : [role];
  const name = `${person.first_name.trim()} ${person.last_name.trim()}`;
  const contactError = (key: "email" | "phone") => (leftContact[key] ? detailProblem(key, person[key]) : null);
  const contactOk = !detailProblem("email", person.email) && !detailProblem("phone", person.phone);
  const ready =
    person.first_name.trim() &&
    person.last_name.trim() &&
    contactOk &&
    username &&
    !userProblem &&
    role.role_key &&
    (!needsDivision || every || role.division_id);

  const submit = () =>
    startTransition(async () => {
      const result = await inviteStaff({ username, details: person, roles });
      if (!result.ok || !result.password || !result.staffMemberId) {
        setError(result.error ?? "Something went wrong.");
        return;
      }
      setOpen(false);
      setDone({
        id: result.staffMemberId,
        password: result.password,
        name,
        username: username.trim().toLowerCase(),
      });
      setPerson(NOBODY);
      setLeftContact({});
      setUsername("");
      setRole(EMPTY);
      setEvery(false);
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
        className={styles.inviteWindow}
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
        <div className={styles.steadyForm}>
          {(["first_name", "last_name"] as const).map((key) => (
            <Field key={key} label={key === "first_name" ? "First name" : "Last name"}>
              <Input
                value={person[key]}
                maxLength={DETAIL_LIMITS[key]}
                autoComplete="off"
                onChange={(event) => setPerson({ ...person, [key]: event.target.value })}
              />
            </Field>
          ))}
          {(["email", "phone"] as const).map((key) => (
            <Field key={key} label={key === "email" ? "Email" : "Phone"} optional error={contactError(key)}>
              <Input
                type={key === "email" ? "email" : "tel"}
                value={person[key]}
                maxLength={DETAIL_LIMITS[key]}
                autoComplete="off"
                onBlur={() => setLeftContact({ ...leftContact, [key]: true })}
                onChange={(event) => {
                  setPerson({ ...person, [key]: event.target.value });
                  setLeftContact({ ...leftContact, [key]: false });
                }}
              />
            </Field>
          ))}
          <Field label="Username" error={userError}>
            <Input
              value={username}
              maxLength={32}
              autoCapitalize="none"
              spellCheck={false}
              onBlur={() => setLeft(true)}
              onChange={(event) => {
                setUsername(event.target.value);
                setLeft(false);
                setError(null);
              }}
            />
          </Field>
          <RoleFields
            options={options}
            value={role}
            onChange={setRole}
            every={every}
            onEvery={setEvery}
            error={userError === error ? null : error}
          />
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
