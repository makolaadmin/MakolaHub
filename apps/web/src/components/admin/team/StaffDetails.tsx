"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Panel, Select, Textarea } from "@makola/ui";
import {
  DETAIL_LIMITS,
  EMPLOYMENT,
  detailProblem,
  type DetailKey,
  type DetailsInput,
  type EmploymentType,
  type StaffDetail,
} from "@/lib/admin/staff";
import { saveStaffDetails } from "@/lib/admin/staff-actions";
import { localToday } from "@/lib/admin/dates";
import { DateField } from "../DateField";
import { PanelSection, SidePanel } from "../SidePanel";
import adminStyles from "../admin.module.css";
import styles from "./team.module.css";

const THIS_YEAR = new Date().getFullYear();

/** A date without a time is the same day everywhere. */
const day = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(
        new Date(`${iso}T00:00:00Z`),
      )
    : null;

function Facts({ rows, empty }: { rows: readonly (readonly [string, React.ReactNode])[]; empty: string }) {
  const filled = rows.filter(([, value]) => value);
  if (filled.length === 0) return <p className={styles.empty}>{empty}</p>;
  return (
    <dl className={styles.details}>
      {filled.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Contact and work details for whoever sees this employee; personal ones for the admin
 * only, who also changes them (ADR-086). The database leaves out what the reader may not see.
 */
export function StaffDetails({ member }: { member: StaffDetail }) {
  const [editing, setEditing] = useState(false);
  const d = member.details;
  const p = member.personal;
  return (
    <>
      <Panel
        className={adminStyles.card}
        title="Details"
        headingLevel={2}
        actions={
          p ? (
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
              Edit details
            </Button>
          ) : undefined
        }
      >
        <Facts
          empty="None yet."
          rows={[
            ["Email", d.email ? <a href={`mailto:${d.email}`}>{d.email}</a> : null],
            ["Phone", d.phone ? <a href={`tel:${d.phone.replace(/[^+\d]/g, "")}`}>{d.phone}</a> : null],
            ["Job title", d.job_title],
            ["Employment", d.employment_type ? EMPLOYMENT[d.employment_type] : null],
            ["Start date", day(d.start_date)],
            ["Staff number", d.staff_number],
          ]}
        />
      </Panel>
      {p && Object.values(p).some(Boolean) ? (
        <Panel className={adminStyles.card} title="Personal" headingLevel={2}>
          <Facts
            empty=""
            rows={[
              [
                "Emergency contact",
                [[p.emergency_name, p.emergency_relationship].filter(Boolean).join(", "), p.emergency_phone]
                  .filter(Boolean)
                  .join("\n"),
              ],
              ["Date of birth", day(p.date_of_birth)],
              ["Home address", p.address],
              ["Private notes", p.notes],
            ]}
          />
        </Panel>
      ) : null}
      {editing ? <EditDetails member={member} onClose={() => setEditing(false)} /> : null}
    </>
  );
}

const KEYS = Object.keys(DETAIL_LIMITS) as DetailKey[];

function EditDetails({ member, onClose }: { member: StaffDetail; onClose: () => void }) {
  const router = useRouter();
  const [saved] = useState(() => {
    const all: Partial<Record<DetailKey, string | null>> = { ...member.details, ...member.personal };
    return Object.fromEntries(KEYS.map((key) => [key, all[key] ?? ""])) as Record<DetailKey, string>;
  });
  const [values, setValues] = useState(saved);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Only what was changed is sent, so nothing else is touched.
  const changed = Object.fromEntries(
    KEYS.filter((key) => values[key].trim() !== saved[key]).map((key) => [key, values[key]]),
  ) as DetailsInput;
  const dirty = Object.keys(changed).length > 0;

  const problem = (key: DetailKey) => {
    if ((key === "first_name" || key === "last_name") && !values[key].trim()) return "Needed.";
    return detailProblem(key, values[key]);
  };
  const numberTaken = error !== null && /staff number/i.test(error);

  const save = () => {
    if (KEYS.some(problem)) {
      setTried(true);
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>("[data-panel-body] [aria-invalid='true']")?.focus(),
      );
      return;
    }
    if (!dirty) return onClose();
    startTransition(async () => {
      // A new first or last name goes with the other one: together they are the name shown.
      const names =
        "first_name" in changed || "last_name" in changed
          ? { first_name: values.first_name, last_name: values.last_name }
          : {};
      const result = await saveStaffDetails(member.id, { ...changed, ...names });
      if (!result.ok) {
        setError(result.error ?? "Something went wrong.");
        return;
      }
      router.refresh();
      onClose();
    });
  };

  const put = (key: DetailKey, value: string) => {
    setValues({ ...values, [key]: value });
    setError(null);
  };
  const bind = (key: DetailKey) => ({
    value: values[key],
    maxLength: DETAIL_LIMITS[key],
    autoComplete: "off",
    onChange: (event: { target: { value: string } }) => put(key, event.target.value),
  });
  const shown = (key: DetailKey) => (tried ? problem(key) : null);

  return (
    <SidePanel
      title="Edit details"
      className={styles.quiet}
      onClose={onClose}
      dismissOnBackdrop={!dirty}
      footer={
        <>
          <p className={styles.footError} role="alert">
            {numberTaken ? null : error}
          </p>
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" pending={pending} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <PanelSection title="Name and contact" quiet>
        <div className={styles.pair}>
          <Field label="First name" error={shown("first_name")}>
            <Input {...bind("first_name")} />
          </Field>
          <Field label="Last name" error={shown("last_name")}>
            <Input {...bind("last_name")} />
          </Field>
          <Field label="Email" error={shown("email")}>
            <Input type="email" {...bind("email")} />
          </Field>
          <Field label="Phone" error={shown("phone")}>
            <Input type="tel" {...bind("phone")} />
          </Field>
        </div>
      </PanelSection>
      <PanelSection title="Work">
        <div className={styles.pair}>
          <Field label="Job title">
            <Input {...bind("job_title")} />
          </Field>
          <Field label="Staff number" error={numberTaken ? "Already used." : null}>
            <Input {...bind("staff_number")} />
          </Field>
          <Field label="Employment">
            <Select value={values.employment_type} onChange={bind("employment_type").onChange}>
              <option value="">Not set</option>
              {(Object.keys(EMPLOYMENT) as EmploymentType[]).map((key) => (
                <option key={key} value={key}>
                  {EMPLOYMENT[key]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Start date">
            <DateField
              value={values.start_date}
              years={{ from: THIS_YEAR - 40, to: THIS_YEAR + 1 }}
              onChange={(value) => put("start_date", value)}
            />
          </Field>
        </div>
      </PanelSection>
      <PanelSection title="Emergency contact">
        <div className={styles.pair}>
          <div data-full="">
            <Field label="Contact name">
              <Input {...bind("emergency_name")} />
            </Field>
          </div>
          <Field label="Contact phone" error={shown("emergency_phone")}>
            <Input type="tel" {...bind("emergency_phone")} />
          </Field>
          <Field label="Relationship">
            <Input {...bind("emergency_relationship")} />
          </Field>
        </div>
      </PanelSection>
      <PanelSection title="Personal">
        <div className={styles.pair}>
          <Field label="Date of birth">
            <DateField
              value={values.date_of_birth}
              max={localToday()}
              years={{ from: THIS_YEAR - 90, to: THIS_YEAR }}
              onChange={(value) => put("date_of_birth", value)}
            />
          </Field>
          <div data-full="">
            <Field label="Home address">
              <Textarea rows={2} {...bind("address")} />
            </Field>
          </div>
          <div data-full="">
            <Field label="Private notes">
              <Textarea rows={3} {...bind("notes")} />
            </Field>
          </div>
        </div>
      </PanelSection>
    </SidePanel>
  );
}
