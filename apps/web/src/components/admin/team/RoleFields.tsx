"use client";

import { Field, Select } from "@makola/ui";
import { divisionRule, type StaffOptions } from "@/lib/admin/staff";
import type { RoleInput } from "@/lib/admin/staff-actions";
import styles from "./team.module.css";

const EVERY = "every";

/**
 * Role, division and location, as the role's scope allows (ADR-073). With `onEvery`, a
 * role that needs a division can be given in all of them at once, and the division
 * starts empty: a prefilled one is easily missed. All three boxes are always there, so
 * choosing a role never moves the form.
 */
export function RoleFields({
  options,
  value,
  onChange,
  every = false,
  onEvery,
  error,
}: {
  options: StaffOptions;
  value: RoleInput;
  onChange: (value: RoleInput) => void;
  every?: boolean;
  onEvery?: (every: boolean) => void;
  /** Shown under the last box. */
  error?: string | null;
}) {
  const role = options.roles.find((r) => r.key === value.role_key);
  const rule = role ? divisionRule(role.scope) : "optional";
  return (
    <div className={styles.roleFields}>
      <Field label="Role">
        <Select
          value={value.role_key}
          onChange={(event) => {
            const next = options.roles.find((r) => r.key === event.target.value);
            const nextRule = next ? divisionRule(next.scope) : "optional";
            onChange({
              role_key: event.target.value,
              division_id:
                nextRule === "none"
                  ? null
                  : (value.division_id ??
                    (nextRule === "required" && !onEvery ? (options.divisions[0]?.id ?? null) : null)),
              location_id: value.location_id,
            });
          }}
        >
          <option value="">Choose a role</option>
          {options.roles.map((r) => (
            <option key={r.key} value={r.key}>
              {r.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Division">
        <Select
          disabled={rule === "none"}
          value={rule === "required" && every ? EVERY : (value.division_id ?? "")}
          onChange={(event) => {
            const chosen = event.target.value;
            onEvery?.(chosen === EVERY);
            onChange({ ...value, division_id: chosen === EVERY ? null : chosen || null });
          }}
        >
          {rule === "required" ? null : <option value="">All divisions</option>}
          {rule === "required" && onEvery ? <option value="">Choose a division</option> : null}
          {options.divisions.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
          {rule === "required" && onEvery && options.divisions.length > 1 ? (
            <option value={EVERY}>{options.divisions.length === 2 ? "Both divisions" : "Every division"}</option>
          ) : null}
        </Select>
      </Field>
      <Field label="Location" error={error}>
        <Select
          value={value.location_id ?? ""}
          onChange={(event) => onChange({ ...value, location_id: event.target.value || null })}
        >
          <option value="">All locations</option>
          {options.locations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );
}
