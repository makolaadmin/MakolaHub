"use client";

import { Field, Select } from "@makola/ui";
import { divisionRule, type StaffOptions } from "@/lib/admin/staff";
import type { RoleInput } from "@/lib/admin/staff-actions";
import styles from "./team.module.css";

/** Role, division and location, as the role's scope allows (ADR-073). */
export function RoleFields({
  options,
  value,
  onChange,
}: {
  options: StaffOptions;
  value: RoleInput;
  onChange: (value: RoleInput) => void;
}) {
  const role = options.roles.find((r) => r.key === value.role_key);
  const rule = role ? divisionRule(role.scope) : "optional";
  return (
    <div className={styles.roleFields}>
      <Field label="Role" hint={role?.description ?? undefined}>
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
                  : (value.division_id ?? (nextRule === "required" ? (options.divisions[0]?.id ?? null) : null)),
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
      {rule !== "none" ? (
        <Field label="Division">
          <Select
            value={value.division_id ?? ""}
            onChange={(event) => onChange({ ...value, division_id: event.target.value || null })}
          >
            {rule === "optional" ? <option value="">All divisions</option> : null}
            {options.divisions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <Field label="Location">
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
