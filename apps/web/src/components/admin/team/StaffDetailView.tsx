"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AtSign, Clock, KeyRound, ShieldCheck, Trash2 } from "lucide-react";
import { Button, ConfirmDialog, Dialog, Field, IconButton, Input, Panel, Select, Textarea } from "@makola/ui";
import { permissionGroups } from "@/lib/admin/permissions";
import { scopeLabel, type StaffDetail, type StaffOptions } from "@/lib/admin/staff";
import {
  assignRole,
  grantPermission,
  permissionNeeds,
  resetStaffMfa,
  resetStaffPassword,
  revokePermission,
  revokeRole,
  setDefaultApp,
  setStaffStatus,
  type RoleInput,
  type StaffActionResult,
} from "@/lib/admin/staff-actions";
import { AccessPanel } from "./AccessPanel";
import { RoleFields } from "./RoleFields";
import { StaffDetails } from "./StaffDetails";
import { TemporaryPassword } from "./TemporaryPassword";
import adminStyles from "../admin.module.css";
import styles from "./team.module.css";

type Confirm =
  null | "reset" | "reset-mfa" | "suspend" | "reactivate" | "deactivate" | { role: string } | { grant: string };

const choiceId = (w: { key: string; division_id: string | null; location_id: string | null }) =>
  `${w.key}|${w.division_id ?? ""}|${w.location_id ?? ""}`;

/** One employee (ADR-073, ADR-082): roles, extra permissions, what they add up to, account, default app and status. Admin changes; others look. */
export function StaffDetailView({
  member,
  options,
  timeZone,
}: {
  member: StaffDetail;
  options: StaffOptions | null;
  timeZone: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [password, setPassword] = useState<string | null>(null);
  const [role, setRole] = useState<RoleInput>({ role_key: "", division_id: null, location_id: null });
  const [grantOpen, setGrantOpen] = useState(false);
  // An extra permission starts where the employee works.
  const emptyGrant = {
    permission_key: "",
    division_id: member.roles[0]?.division_id ?? "",
    location_id: member.roles[0]?.location_id ?? "",
    reason: "",
    until: "",
  };
  const [grant, setGrant] = useState(emptyGrant);
  // What comes along with the chosen permission, and for which choice it was worked out.
  const [needs, setNeeds] = useState<{ for: string; labels: readonly string[] | null } | null>(null);
  const [defaultApp, setDefaultAppValue] = useState(member.default_workspace ? choiceId(member.default_workspace) : "");

  const manage = member.can_manage && !member.is_me && member.status !== "deactivated" && options !== null;
  const day = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" });
  const dayTime = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  const run = (action: () => Promise<StaffActionResult>, after?: (r: StaffActionResult) => void) =>
    startTransition(async () => {
      const result = await action();
      setError(result.ok ? null : (result.error ?? null));
      if (result.ok) {
        setConfirm(null);
        after?.(result);
      }
      router.refresh();
    });

  const permission = options?.permissions.find((p) => p.key === grant.permission_key);
  const { permission_key: key, division_id: divisionId, location_id: locationId, until } = grant;
  const choice = key ? [key, divisionId, locationId, until].join("|") : "";
  useEffect(() => {
    if (!choice) return;
    let stale = false;
    void permissionNeeds(member.id, {
      permission_key: key,
      division_id: divisionId || null,
      location_id: locationId || null,
      until,
    }).then((labels) => {
      if (!stale) setNeeds({ for: choice, labels });
    });
    return () => {
      stale = true;
    };
  }, [choice, key, divisionId, locationId, until, member.id]);
  const comesAlong = needs?.for === choice ? needs.labels : null;

  return (
    <div className={styles.detail}>
      {error ? (
        <p className={`${adminStyles.flash} ${adminStyles.flashError}`} role="alert">
          {error}
        </p>
      ) : null}

      <div className={styles.main}>
        <Panel className={adminStyles.card} title="Roles" headingLevel={2}>
          {member.roles.length === 0 ? (
            <p className={styles.empty}>
              {member.status === "deactivated"
                ? "No roles: deactivating ended them."
                : "No role: they can sign in but open nothing."}
            </p>
          ) : (
            <ul className={styles.list}>
              {member.roles.map((r) => (
                <li key={r.id}>
                  <span className={styles.listText}>
                    <strong>{r.role}</strong>
                    <small>
                      {scopeLabel(r)} · since {day.format(new Date(r.granted_at))}
                      {r.granted_by ? ` by ${r.granted_by}` : ""}
                    </small>
                  </span>
                  {manage ? (
                    <IconButton
                      label={`Remove ${r.role}`}
                      icon={<Trash2 size={16} />}
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfirm({ role: r.id })}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {manage && options ? (
            <form
              className={styles.addRow}
              onSubmit={(event) => {
                event.preventDefault();
                run(
                  () => assignRole(member.id, role),
                  () => setRole({ role_key: "", division_id: null, location_id: null }),
                );
              }}
            >
              <RoleFields options={options} value={role} onChange={setRole} />
              <div>
                <Button type="submit" size="sm" disabled={!role.role_key} pending={pending && confirm === null}>
                  Add role
                </Button>
              </div>
            </form>
          ) : null}
        </Panel>

        <Panel
          className={adminStyles.card}
          title="Extra permissions"
          headingLevel={2}
          actions={
            manage ? (
              <Button size="sm" onClick={() => setGrantOpen(true)}>
                Add permission
              </Button>
            ) : undefined
          }
        >
          {member.grants.length === 0 ? (
            <p className={styles.empty}>None. Use these for one person and a reason, e.g. covering a shift.</p>
          ) : (
            <ul className={styles.list}>
              {member.grants.map((g) => (
                <li key={g.id}>
                  <span className={styles.listText}>
                    <strong>{g.label}</strong>
                    {g.includes.length > 0 ? <small>With {g.includes.join(", ")}</small> : null}
                    <small>
                      {scopeLabel(g)} · {g.reason}
                      {g.expires_at ? ` · until ${day.format(new Date(g.expires_at))}` : ""}
                    </small>
                  </span>
                  {manage ? (
                    <IconButton
                      label={`Remove ${g.label}`}
                      icon={<Trash2 size={16} />}
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfirm({ grant: g.id })}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {member.status === "deactivated" ? null : (
          <AccessPanel access={member.access} mfaEnrolled={member.mfa_enrolled} />
        )}
      </div>

      <div className={styles.side}>
        <StaffDetails member={member} />

        <Panel className={adminStyles.card} title="Account" headingLevel={2}>
          <div className={styles.facts}>
            <p className={styles.fact}>
              <AtSign aria-hidden="true" />
              {member.username}
            </p>
            <p className={styles.fact}>
              <Clock aria-hidden="true" />
              <span className={styles.factMuted}>
                {member.last_sign_in_at
                  ? `Last signed in ${dayTime.format(new Date(member.last_sign_in_at))}`
                  : "Never signed in"}
              </span>
            </p>
            <p className={styles.fact}>
              <ShieldCheck aria-hidden="true" />
              <span className={styles.factMuted}>
                {member.mfa_enrolled
                  ? "Two-step sign-in set up"
                  : member.mfa_required
                    ? "Sets up two-step sign-in at next sign-in"
                    : "No two-step sign-in needed"}
              </span>
            </p>
            {member.must_change_password && member.status !== "deactivated" ? (
              <p className={styles.fact}>
                <KeyRound aria-hidden="true" />
                <span className={styles.factMuted}>Chooses a new password at next sign-in</span>
              </p>
            ) : null}
          </div>
        </Panel>

        {member.workspaces && manage ? (
          <Panel className={adminStyles.card} title="Opens after sign-in" headingLevel={2}>
            <div className={styles.stack}>
              <Field label="App" hint="Only an admin sets this; the employee can still switch apps.">
                <Select value={defaultApp} onChange={(event) => setDefaultAppValue(event.target.value)}>
                  <option value="">The first app they may use</option>
                  {member.workspaces.map((w) => (
                    <option key={choiceId(w)} value={choiceId(w)}>
                      {[w.label, w.division, w.location].filter(Boolean).join(" · ")}
                    </option>
                  ))}
                </Select>
              </Field>
              <div>
                <Button
                  size="sm"
                  disabled={defaultApp === (member.default_workspace ? choiceId(member.default_workspace) : "")}
                  onClick={() => {
                    const w = member.workspaces?.find((x) => choiceId(x) === defaultApp) ?? null;
                    run(() => setDefaultApp(member.id, w));
                  }}
                >
                  Save
                </Button>
              </div>
            </div>
          </Panel>
        ) : null}

        <Panel className={adminStyles.card} title="Access" headingLevel={2}>
          <div className={styles.stack}>
            <p className={styles.hint}>
              {member.status === "suspended"
                ? "Suspended: they cannot sign in. Reactivate to let them back."
                : member.status === "deactivated"
                  ? "Deactivated: they left. The username stays reserved and their history is kept."
                  : member.status === "invited"
                    ? "Invited: they have not chosen their password yet."
                    : "Active."}
            </p>
            {manage ? (
              <div className={styles.buttons}>
                {member.status !== "suspended" ? (
                  <Button size="sm" onClick={() => setConfirm("reset")}>
                    Reset password
                  </Button>
                ) : null}
                {member.status !== "suspended" && member.mfa_enrolled ? (
                  <Button size="sm" onClick={() => setConfirm("reset-mfa")}>
                    Reset two-step sign-in
                  </Button>
                ) : null}
                {member.status === "suspended" ? (
                  <Button size="sm" onClick={() => setConfirm("reactivate")}>
                    Reactivate
                  </Button>
                ) : (
                  <Button size="sm" disabled={member.is_last_admin} onClick={() => setConfirm("suspend")}>
                    Suspend
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="danger"
                  disabled={member.is_last_admin}
                  onClick={() => setConfirm("deactivate")}
                >
                  Deactivate
                </Button>
              </div>
            ) : null}
            {manage && member.is_last_admin ? (
              <p className={styles.hint}>The last admin cannot be suspended or deactivated.</p>
            ) : null}
            {member.is_me ? <p className={styles.hint}>This is you. Another admin changes your access.</p> : null}
            {!member.can_manage ? <p className={styles.hint}>View only. The admin manages staff.</p> : null}
          </div>
        </Panel>
      </div>

      <ConfirmDialog
        open={confirm === "reset"}
        title={`Reset ${member.display_name}'s password?`}
        body="They are signed out everywhere now. You get a temporary password to give them; they choose their own at next sign-in."
        confirmLabel="Reset password"
        tone="primary"
        pending={pending}
        onConfirm={() =>
          run(
            () => resetStaffPassword(member.id),
            (r) => setPassword(r.password ?? null),
          )
        }
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === "reset-mfa"}
        title={`Reset ${member.display_name}'s two-step sign-in?`}
        body="For a lost or replaced phone. They are signed out everywhere now and their authenticator app stops working; they set one up again at next sign-in. Their password stays the same."
        confirmLabel="Reset two-step sign-in"
        tone="primary"
        pending={pending}
        onConfirm={() => run(() => resetStaffMfa(member.id))}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === "suspend"}
        title={`Suspend ${member.display_name}?`}
        body="They are signed out everywhere and cannot sign in until reactivated. Nothing is deleted."
        confirmLabel="Suspend"
        pending={pending}
        onConfirm={() => run(() => setStaffStatus(member.id, "suspended"))}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === "reactivate"}
        title={`Reactivate ${member.display_name}?`}
        body="They can sign in again with their password and the roles they had."
        confirmLabel="Reactivate"
        tone="primary"
        pending={pending}
        onConfirm={() => run(() => setStaffStatus(member.id, "active"))}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === "deactivate"}
        title={`Deactivate ${member.display_name}?`}
        body="For someone who has left. They are signed out, every role and permission ends, and this cannot be undone. Their username stays reserved and their history is kept."
        confirmLabel="Deactivate"
        pending={pending}
        onConfirm={() => run(() => setStaffStatus(member.id, "deactivated"))}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={typeof confirm === "object" && confirm !== null}
        title={
          confirm && typeof confirm === "object" && "role" in confirm ? "Remove this role?" : "Remove this permission?"
        }
        body={
          confirm && typeof confirm === "object" && "grant" in confirm
            ? "It stops counting at once, and what came with it goes too."
            : "It stops counting at once, on every Makola app."
        }
        confirmLabel="Remove"
        pending={pending}
        onConfirm={() => {
          if (confirm && typeof confirm === "object") {
            run(() =>
              "role" in confirm ? revokeRole(member.id, confirm.role) : revokePermission(member.id, confirm.grant),
            );
          }
        }}
        onCancel={() => setConfirm(null)}
      />

      {options ? (
        <Dialog
          open={grantOpen}
          onClose={() => setGrantOpen(false)}
          title="Add a permission"
          size="sm"
          footer={
            <>
              <Button size="sm" variant="ghost" onClick={() => setGrantOpen(false)} disabled={pending}>
                Cancel
              </Button>
              <Button
                size="sm"
                variant="primary"
                // What comes along is on screen before it is given.
                disabled={!grant.permission_key || !grant.reason.trim() || needs?.for !== choice}
                pending={pending}
                onClick={() =>
                  run(
                    () =>
                      grantPermission(member.id, {
                        ...grant,
                        division_id: grant.division_id || null,
                        location_id: grant.location_id || null,
                      }),
                    () => {
                      setGrantOpen(false);
                      setGrant(emptyGrant);
                    },
                  )
                }
              >
                Add
              </Button>
            </>
          }
        >
          <div className={styles.dialogForm}>
            <Field label="Permission" hint={permission?.requires_mfa ? "Needs two-step sign-in to count." : undefined}>
              <Select
                value={grant.permission_key}
                onChange={(event) => {
                  const next = options.permissions.find((p) => p.key === event.target.value);
                  setGrant({
                    ...grant,
                    permission_key: event.target.value,
                    division_id: next?.cross_division ? "" : grant.division_id,
                  });
                }}
              >
                <option value="">Choose a permission</option>
                {permissionGroups(options.permissions.filter((p) => !p.admin_only && p.is_live)).map((g) => (
                  <optgroup key={g.label} label={g.label}>
                    {g.items.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
            {comesAlong && comesAlong.length > 0 ? (
              <p className={styles.alongside} role="status">
                Also gives: {comesAlong.join(", ")}
              </p>
            ) : null}
            <Field label="Division">
              <Select
                value={grant.division_id}
                disabled={permission?.cross_division}
                onChange={(event) => setGrant({ ...grant, division_id: event.target.value })}
              >
                <option value="">All divisions</option>
                {options.divisions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Location">
              <Select
                value={grant.location_id}
                onChange={(event) => setGrant({ ...grant, location_id: event.target.value })}
              >
                <option value="">All locations</option>
                {options.locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Reason">
              <Textarea
                value={grant.reason}
                maxLength={300}
                rows={2}
                onChange={(event) => setGrant({ ...grant, reason: event.target.value })}
              />
            </Field>
            <Field label="Until" optional hint="Leave empty to keep it until you remove it.">
              <Input
                type="date"
                value={grant.until}
                onChange={(event) => setGrant({ ...grant, until: event.target.value })}
              />
            </Field>
          </div>
        </Dialog>
      ) : null}

      {password ? (
        <TemporaryPassword
          open
          name={member.display_name}
          username={member.username}
          password={password}
          onClose={() => setPassword(null)}
        />
      ) : null}
    </div>
  );
}
