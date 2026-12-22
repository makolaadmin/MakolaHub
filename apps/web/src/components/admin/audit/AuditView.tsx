"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ScrollText } from "lucide-react";
import { Button, Notice } from "@makola/ui";
import {
  actionLabel,
  areaLabel,
  AUDIT_AREAS,
  fieldChanges,
  fieldLabel,
  type AuditEntry,
  type AuditFilters,
  type AuditLog,
} from "@/lib/admin/audit";
import { moreAuditEntries } from "@/lib/admin/audit-actions";
import adminStyles from "../admin.module.css";
import { PanelSection, SidePanel } from "../SidePanel";
import styles from "./audit.module.css";

function auditHref(filters: AuditFilters): string {
  const params = new URLSearchParams();
  if (filters.area) params.set("area", filters.area);
  if (filters.staffId) params.set("staff", filters.staffId);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  const query = params.toString();
  return query ? `/audit?${query}` : "/audit";
}

/** The audit log: filters in one row, entries newest first, one entry's details in a side panel. */
export function AuditView({ log, filters }: { log: AuditLog; filters: AuditFilters }) {
  const router = useRouter();
  const [entries, setEntries] = useState(log.entries);
  const [more, setMore] = useState(log.more);
  const [open, setOpen] = useState<AuditEntry | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const filtered = Boolean(filters.area || filters.staffId || filters.from || filters.to);
  const when = new Intl.DateTimeFormat("en-US", {
    timeZone: log.timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const go = (change: Partial<AuditFilters>) => router.push(auditHref({ ...filters, ...change }));

  const loadMore = () =>
    start(async () => {
      const last = entries[entries.length - 1];
      if (!last) return;
      const result = await moreAuditEntries(filters, { at: last.at, id: last.id });
      if (!result.ok) return setError(result.error);
      setError(null);
      setEntries((e) => [...e, ...result.entries]);
      setMore(result.more);
    });

  return (
    <section className={adminStyles.productsCard} aria-label="Audit log">
      <div className={`${adminStyles.toolbar} ${styles.filters}`} role="search" aria-label="Filter the audit log">
        <span className={adminStyles.filterSelect}>
          <select value={filters.area ?? ""} aria-label="Area" onChange={(e) => go({ area: e.target.value || null })}>
            <option value="">All areas</option>
            {AUDIT_AREAS.map((a) => (
              <option key={a.key} value={a.key}>
                {a.label}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden="true" />
        </span>
        <span className={adminStyles.filterSelect}>
          <select
            value={filters.staffId ?? ""}
            aria-label="Person"
            onChange={(e) => go({ staffId: e.target.value || null })}
          >
            <option value="">Everyone</option>
            {log.people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden="true" />
        </span>
        <label className={styles.dateField}>
          <span>From</span>
          <input
            type="date"
            value={filters.from ?? ""}
            max={filters.to ?? undefined}
            onChange={(e) => go({ from: e.target.value || null })}
          />
        </label>
        <label className={styles.dateField}>
          <span>To</span>
          <input
            type="date"
            value={filters.to ?? ""}
            min={filters.from ?? undefined}
            onChange={(e) => go({ to: e.target.value || null })}
          />
        </label>
        <button
          type="button"
          className={adminStyles.filterButton}
          disabled={!filtered}
          onClick={() => router.push("/audit")}
        >
          Clear
        </button>
      </div>

      {entries.length === 0 ? (
        <div className={adminStyles.empty}>
          <span className={adminStyles.emptyIcon} aria-hidden="true">
            <ScrollText />
          </span>
          <h2 className={adminStyles.emptyTitle}>
            {filtered ? "Nothing matches these filters" : "Nothing recorded yet"}
          </h2>
        </div>
      ) : (
        <div className={styles.scroll}>
          <table className={adminStyles.table} aria-label="Entries">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col" className={styles.wide}>
                  Who
                </th>
                <th scope="col">What</th>
                <th scope="col" className={styles.wide}>
                  Area
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} onClick={() => setOpen(e)}>
                  <td className={`${styles.nowrap} ${adminStyles.muted}`}>{when.format(new Date(e.at))}</td>
                  <td className={styles.wide}>
                    <span className={styles.who}>{e.who}</span>
                    {e.device ? <span className={styles.sub}>on {e.device}</span> : null}
                  </td>
                  <td>
                    <button type="button" className={styles.rowLink} onClick={() => setOpen(e)}>
                      {actionLabel(e.action)}
                    </button>
                    {/* On a phone, who and where sit under the action. */}
                    <span className={`${styles.sub} ${styles.phone}`}>
                      {e.who} · {areaLabel(e.action)}
                    </span>
                  </td>
                  <td className={`${adminStyles.muted} ${styles.wide} ${styles.nowrap}`}>
                    {areaLabel(e.action)}
                    {e.division ? <span className={styles.sub}>{e.division}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {more ? (
        <div className={styles.more}>
          <Button pending={pending} pendingLabel="Loading…" onClick={loadMore}>
            Show more
          </Button>
        </div>
      ) : null}
      {open ? <AuditPanel entry={open} when={when} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}

function AuditPanel({ entry, when, onClose }: { entry: AuditEntry; when: Intl.DateTimeFormat; onClose: () => void }) {
  const changes = fieldChanges(entry.before, entry.after);
  const by = entry.device ? `${entry.who} on ${entry.device}` : entry.who;
  return (
    <SidePanel
      title={actionLabel(entry.action)}
      description={`${when.format(new Date(entry.at))} · ${by}`}
      onClose={onClose}
    >
      <PanelSection title="Details">
        <dl className={styles.facts}>
          <dt>Area</dt>
          <dd>{areaLabel(entry.action)}</dd>
          {entry.division ? (
            <>
              <dt>Division</dt>
              <dd>{entry.division}</dd>
            </>
          ) : null}
          <dt>Record</dt>
          <dd>{fieldLabel(entry.entityType)}</dd>
          {entry.entityId ? (
            <>
              <dt>Record id</dt>
              <dd className={styles.code}>{entry.entityId}</dd>
            </>
          ) : null}
          <dt>Action</dt>
          <dd className={styles.code}>{entry.action}</dd>
        </dl>
      </PanelSection>
      <PanelSection title="What changed">
        {changes.length === 0 ? (
          <p className={styles.none}>No details were recorded for this change.</p>
        ) : (
          <table className={styles.changes}>
            <thead>
              <tr>
                <th scope="col">Field</th>
                <th scope="col">Before</th>
                <th scope="col">After</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((c) => (
                <tr key={c.field}>
                  <th scope="row">{fieldLabel(c.field)}</th>
                  <td className={c.before === null ? styles.blank : undefined}>{c.before ?? "—"}</td>
                  <td className={c.after === null ? styles.blank : undefined}>{c.after ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </PanelSection>
    </SidePanel>
  );
}
