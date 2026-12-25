"use client";

import { useState } from "react";
import { Check, Minus, TriangleAlert } from "lucide-react";
import { Button, Panel } from "@makola/ui";
import { differsByPlace, permissionGroups, sourceText, type AccessItem } from "@/lib/admin/permissions";
import adminStyles from "../admin.module.css";
import styles from "./team.module.css";

/**
 * "What they can do" (ADR-082): every permission the employee has, the role or extra
 * permission it comes from, and what is missing when they could not use it. "Show all"
 * adds the ones they do not have.
 */
export function AccessPanel({ access: every, mfaEnrolled }: { access: readonly AccessItem[]; mfaEnrolled: boolean }) {
  // Permissions no screen uses yet would only raise questions.
  const access = every.filter((a) => a.is_live);
  const [all, setAll] = useState(false);
  const withPlace = differsByPlace(access);
  const has = (a: AccessItem) => a.sources.length > 0;
  const held = access.filter(has).length;
  // With one source for everything (one role, say), naming it on every line says nothing new.
  const oneSource = new Set(access.filter(has).map((a) => sourceText(a.sources, withPlace))).size <= 1;
  const groups = permissionGroups(access)
    .map((g) => ({ ...g, held: g.items.filter(has).length, shown: all ? g.items : g.items.filter(has) }))
    .filter((g) => g.shown.length > 0);

  return (
    <Panel
      className={adminStyles.card}
      title="What they can do"
      headingLevel={2}
      actions={
        <Button size="sm" variant="ghost" onClick={() => setAll(!all)}>
          {all ? `Show their ${held}` : `Show all ${access.length}`}
        </Button>
      }
    >
      {groups.length === 0 ? <p className={styles.empty}>Nothing yet.</p> : null}
      <div className={styles.accessGrid}>
        {groups.map((g) => (
          <section key={g.label} className={styles.accessGroup} aria-label={g.label}>
            <h3>
              {g.label}
              <span className={styles.count}>
                {g.held} of {g.items.length}
              </span>
            </h3>
            <ul className={styles.ticks}>
              {g.shown.map((a) => {
                const on = has(a);
                const problem = !on
                  ? null
                  : a.missing.length > 0
                    ? `Cannot use it yet: needs “${a.missing.join("” and “")}”`
                    : a.requires_mfa && !mfaEnrolled
                      ? "Counts once they set up two-step sign-in"
                      : null;
                return (
                  <li key={a.key} className={styles.tick} data-off={on ? undefined : ""}>
                    {!on ? (
                      <Minus aria-hidden="true" />
                    ) : a.missing.length > 0 ? (
                      <TriangleAlert className={styles.warnIcon} aria-hidden="true" />
                    ) : (
                      <Check aria-hidden="true" />
                    )}
                    <span>
                      {a.label}
                      {!on ? (
                        <span className="sr-only"> (no)</span>
                      ) : oneSource ? null : (
                        <small>{sourceText(a.sources, withPlace)}</small>
                      )}
                      {problem ? <small className={styles.problem}>{problem}</small> : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </Panel>
  );
}
