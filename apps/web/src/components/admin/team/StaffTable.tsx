"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Search, UserCog } from "lucide-react";
import type { DivisionCode } from "@makola/config";
import { Badge } from "@makola/ui";
import type { Show } from "@/lib/admin/division";
import { STATUS, roleLabel, type StaffRow, type StaffStatus } from "@/lib/admin/staff";
import { EmptyList } from "../EmptyList";
import adminStyles from "../admin.module.css";
import { DivisionFilter } from "../DivisionFilter";
import styles from "./team.module.css";
import { Pager } from "../Pager";
import { usePages } from "../usePages";

const href = (show: Show, q: string, status: StaffStatus | null, role: string | null) => {
  const p = new URLSearchParams();
  if (show !== "all") p.set("show", show);
  if (q) p.set("q", q);
  if (role) p.set("role", role);
  if (status) p.set("status", status);
  const s = p.toString();
  return s ? `/staff?${s}` : "/staff";
};

/**
 * Everyone the caller may see (ADR-073): name, username, roles, status, last sign-in.
 * People are one list; Kitchen or Store is a filter like the others, not a switch (ADR-093).
 */
export function StaffTable({
  rows,
  divisions,
  show,
  query,
  status,
  role,
  roles,
  timeZone,
}: {
  rows: readonly StaffRow[];
  /** The divisions whose staff the caller sees; the filter needs two. */
  divisions: readonly DivisionCode[];
  show: Show;
  query: string;
  status: StaffStatus | null;
  /** A role key, "none", or null for every role. */
  role: string | null;
  roles: readonly { key: string; name: string }[];
  timeZone: string;
}) {
  const router = useRouter();
  const [text, setText] = useState(query);
  const sent = useRef(query);
  useEffect(() => {
    const q = text.trim();
    if (q === sent.current) return;
    const timer = window.setTimeout(() => {
      sent.current = q;
      router.replace(href(show, q, status, role));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [text, show, status, role, router]);

  const day = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" });
  const { rows: onPage, pager } = usePages(rows, [show, query, status, role].join("|"));
  const filtered = Boolean(query) || show !== "all" || status !== null || role !== null;

  return (
    <section className={adminStyles.productsCard} aria-label="Staff list">
      <div className={adminStyles.toolbar} role="search" aria-label="Filter staff">
        <label className={adminStyles.filterSearch}>
          <Search aria-hidden="true" />
          <input
            type="search"
            value={text}
            maxLength={80}
            onChange={(event) => setText(event.target.value)}
            placeholder="Search name or username…"
            aria-label="Search staff"
          />
        </label>
        <DivisionFilter
          divisions={divisions}
          all="All staff"
          value={show}
          onChange={(next) => {
            // A search typed a moment ago goes with it.
            sent.current = text.trim();
            router.push(href(next, text.trim(), status, role), { scroll: false });
          }}
        />
        <span className={adminStyles.filterSelect}>
          <select
            value={role ?? ""}
            aria-label="Role"
            onChange={(event) => router.push(href(show, text.trim(), status, event.target.value || null))}
          >
            <option value="">All roles</option>
            {roles.map((r) => (
              <option key={r.key} value={r.key}>
                {r.name}
              </option>
            ))}
            <option value="none">No role</option>
          </select>
          <ChevronDown aria-hidden="true" />
        </span>
        <span className={adminStyles.filterSelect}>
          <select
            value={status ?? ""}
            aria-label="Status"
            onChange={(event) =>
              router.push(href(show, text.trim(), (event.target.value || null) as StaffStatus | null, role))
            }
          >
            <option value="">All statuses</option>
            {(Object.keys(STATUS) as StaffStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS[s].label}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden="true" />
        </span>
        <button
          type="button"
          className={adminStyles.filterButton}
          disabled={!filtered && !text}
          onClick={() => {
            setText("");
            sent.current = "";
            router.push("/staff");
          }}
        >
          Clear
        </button>
      </div>
      {rows.length === 0 ? (
        <EmptyList icon={<UserCog />}>{filtered ? "Nobody matches" : "No staff yet"}</EmptyList>
      ) : (
        <div className={styles.tableScroll}>
          <table className={`${adminStyles.table} ${styles.staffTable}`} aria-label="Staff">
            {/* Set widths: a filter changes the rows and moves no column. */}
            <colgroup>
              <col className={styles.colName} />
              <col className={styles.colUsername} />
              <col />
              <col className={styles.colStatus} />
              <col className={styles.colSignIn} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Username</th>
                <th scope="col">Roles</th>
                <th scope="col">Status</th>
                <th scope="col">Last sign-in</th>
              </tr>
            </thead>
            <tbody>
              {onPage.map((row) => {
                const link = `/staff/${row.id}`;
                return (
                  <tr
                    key={row.id}
                    data-status={row.status}
                    onClick={(event) => {
                      if ((event.target as HTMLElement).closest("a, button")) return;
                      router.push(link);
                    }}
                  >
                    <td>
                      <Link className={styles.name} href={link}>
                        {row.display_name}
                      </Link>
                      {row.is_me ? <span className={styles.muted}> (you)</span> : null}
                    </td>
                    <td className={styles.muted}>{row.username}</td>
                    <td>
                      <span className={styles.roles} title={row.roles.map(roleLabel).join(", ")}>
                        {row.roles.length ? (
                          row.roles.map(roleLabel).join(", ")
                        ) : (
                          <span className={styles.muted}>No role</span>
                        )}
                      </span>
                    </td>
                    <td>
                      <Badge tone={STATUS[row.status].tone}>{STATUS[row.status].label}</Badge>
                    </td>
                    <td className={`${styles.nowrap} ${styles.muted}`}>
                      {row.last_sign_in_at ? day.format(new Date(row.last_sign_in_at)) : "Never"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager {...pager} />
    </section>
  );
}
