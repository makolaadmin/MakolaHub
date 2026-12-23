"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Minus } from "lucide-react";
import { Button, ConfirmDialog, Field, Input, Panel, Textarea } from "@makola/ui";
import { permissionGroups, toggled, withNeeded, type PermissionInfo, type RoleInfo } from "@/lib/admin/permissions";
import { deleteRole, saveRole } from "@/lib/admin/staff-actions";
import adminStyles from "../admin.module.css";
import styles from "./team.module.css";

/**
 * A role and its permissions (ADR-082). Ticking one ticks what it needs; unticking one
 * unticks what cannot work without it; the database applies the same rule on save.
 * Ready-made roles are shown, not changed: copy one to start from it.
 */
export function RoleEditor({
  role,
  copyOf,
  permissions,
}: {
  role: RoleInfo | null;
  copyOf: RoleInfo | null;
  permissions: readonly PermissionInfo[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [deleting, setDeleting] = useState(false);

  // What a role of the admin's own can hold: not the admin's, nor what no screen uses yet.
  const offered = useMemo(
    () => permissions.filter((p) => p.is_live && (role?.is_system || !p.admin_only)),
    [permissions, role],
  );
  const start = useMemo(() => {
    if (role) return new Set(role.permissions);
    const keys = new Set(offered.map((p) => p.key));
    return withNeeded(
      offered,
      (copyOf?.permissions ?? []).filter((k) => keys.has(k)),
    );
  }, [role, copyOf, offered]);
  const [picked, setPicked] = useState<ReadonlySet<string>>(start);

  const people = role?.people ?? [];
  const mine = people.some((p) => p.is_me);
  const editable = !role || (!role.is_system && !mine);
  const changed =
    !role ||
    name.trim() !== role.name ||
    description.trim() !== (role.description ?? "") ||
    picked.size !== start.size ||
    [...picked].some((k) => !start.has(k));

  const save = () =>
    startTransition(async () => {
      const result = await saveRole({ id: role?.id ?? null, name, description, permissions: [...picked] });
      setError(result.ok ? null : (result.error ?? null));
      if (!result.ok) return;
      if (role) router.refresh();
      else router.push(`/roles/${result.roleId}`);
    });

  return (
    <div className={styles.detail}>
      {error ? (
        <p className={`${adminStyles.flash} ${adminStyles.flashError}`} role="alert">
          {error}
        </p>
      ) : null}

      <div className={styles.groups}>
        {permissionGroups(offered).map((group) => {
          const on = group.items.filter((p) => picked.has(p.key)).length;
          return (
            <Panel
              key={group.label}
              className={adminStyles.card}
              title={group.label}
              headingLevel={2}
              actions={
                <span className={styles.count}>
                  {on} of {group.items.length}
                </span>
              }
            >
              <ul className={styles.ticks}>
                {group.items.map((p) => (
                  <li key={p.key}>
                    {editable ? (
                      <label className={styles.tick}>
                        <input
                          type="checkbox"
                          className={adminStyles.check}
                          checked={picked.has(p.key)}
                          onChange={(event) => setPicked(toggled(offered, picked, p.key, event.target.checked))}
                        />
                        {p.label}
                      </label>
                    ) : (
                      <span className={styles.tick} data-off={picked.has(p.key) ? undefined : ""}>
                        {picked.has(p.key) ? <Check aria-hidden="true" /> : <Minus aria-hidden="true" />}
                        <span>
                          {p.label}
                          {picked.has(p.key) ? null : <span className="sr-only"> (no)</span>}
                        </span>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </Panel>
          );
        })}
      </div>

      <div className={`${styles.side} ${styles.stay}`}>
        <Panel className={adminStyles.card} title="Role" headingLevel={2}>
          {editable ? (
            <div className={styles.stack}>
              <Field label="Name">
                <Input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
              </Field>
              <Field label="Description" optional>
                <Textarea
                  value={description}
                  maxLength={300}
                  rows={2}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </Field>
              {role && people.length > 0 && changed ? (
                <p className={styles.hint}>Changes count at once for everyone who has this role.</p>
              ) : null}
              <div className={styles.buttons}>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!name.trim() || picked.size === 0 || !changed}
                  pending={pending && !deleting}
                  onClick={save}
                >
                  {role ? "Save" : "Create role"}
                </Button>
                {role ? (
                  <Button size="sm" variant="danger" disabled={people.length > 0} onClick={() => setDeleting(true)}>
                    Delete
                  </Button>
                ) : null}
              </div>
              {role && people.length > 0 ? (
                <p className={styles.hint}>To delete it, first remove it from the people below.</p>
              ) : null}
            </div>
          ) : (
            <div className={styles.stack}>
              {role?.description ? <p className={styles.empty}>{role.description}</p> : null}
              <p className={styles.hint}>
                {mine && !role?.is_system
                  ? "You have this role. Another admin changes it."
                  : "Ready-made. Copy it to make your own version."}
              </p>
              <div>
                <Button size="sm" onClick={() => router.push(`/roles/new?from=${role!.key}`)}>
                  Copy role
                </Button>
              </div>
            </div>
          )}
        </Panel>

        {role ? (
          <Panel className={adminStyles.card} title="People" headingLevel={2}>
            {people.length === 0 ? (
              <p className={styles.empty}>Nobody yet. Give it on their page in Staff.</p>
            ) : (
              <ul className={styles.list}>
                {people.map((p) => (
                  <li key={`${p.id}|${p.division}|${p.location}`}>
                    <span className={styles.listText}>
                      <Link className={styles.person} href={`/staff/${p.id}`}>
                        {p.name}
                      </Link>
                      <small>{[p.division ?? "All divisions", p.location].filter(Boolean).join(" · ")}</small>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        ) : null}
      </div>

      <ConfirmDialog
        open={deleting}
        title={`Delete ${role?.name ?? "role"}?`}
        body="It can no longer be given to anyone."
        confirmLabel="Delete"
        pending={pending}
        onConfirm={() =>
          startTransition(async () => {
            const result = await deleteRole(role!.id);
            setDeleting(false);
            setError(result.ok ? null : (result.error ?? null));
            if (result.ok) router.push("/roles");
          })
        }
        onCancel={() => setDeleting(false)}
      />
    </div>
  );
}
