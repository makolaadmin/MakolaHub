"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ListPlus, MoreVertical, Plus, X } from "lucide-react";
import { Button, ConfirmDialog, Field, Input, Menu, SegmentedControl, Switch } from "@makola/ui";
import type { AdminAccess } from "@/lib/admin/catalogue";
import { ruleLabel } from "@/lib/admin/option-rules";
import type { AdminOptionGroup } from "@/lib/admin/options";
import { archiveOptionGroup, deleteOptionGroup, saveOptionGroup, setOptionAvailable } from "@/lib/admin/option-actions";
import { EmptyList } from "./EmptyList";
import { useAdminFlash } from "./AdminFlash";
import { PanelSection, SidePanel } from "./SidePanel";
import styles from "./admin.module.css";
import { Pager } from "./Pager";
import { usePages } from "./usePages";

/**
 * Options & extras (ADR-067, owner request 2026-12-21): the products page's card and
 * table for the Kitchen's choice groups, and one dialog to create or edit a group.
 * Staff who may only switch options on and off (catalogue.availability) see the same
 * dialog with just the switches, which save at once.
 */

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

type Editing = { group: AdminOptionGroup | null } | null;

export function OptionsManager({ groups, access }: { groups: AdminOptionGroup[]; access: AdminAccess }) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const { rows: onPage, pager } = usePages(groups);
  const [editing, setEditing] = useState<Editing>(null);
  const [archiving, setArchiving] = useState<AdminOptionGroup | null>(null);
  const [deleting, setDeleting] = useState<AdminOptionGroup | null>(null);
  const [pending, start] = useTransition();

  return (
    <>
      <header className={styles.productsHead}>
        <div>
          <h1 className={styles.productsTitle}>Options &amp; extras</h1>
          <p className={styles.productsCount}>
            {groups.length} {groups.length === 1 ? "group" : "groups"} · choices customers make on a dish
          </p>
        </div>
        {access.canEdit ? (
          <Button variant="primary" onClick={() => setEditing({ group: null })}>
            <Plus size={16} aria-hidden="true" /> New group
          </Button>
        ) : null}
      </header>

      <section className={styles.productsCard} aria-label="Option groups">
        {groups.length === 0 ? (
          <EmptyList icon={<ListPlus />}>No option groups yet</EmptyList>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className={`${styles.table} ${styles.optionTable}`} aria-label="Option groups">
              <thead>
                <tr>
                  <th scope="col">Group</th>
                  <th scope="col">Options</th>
                  <th scope="col">Rule</th>
                  <th scope="col">Used on</th>
                  <th scope="col" className={styles.actionsHead}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {onPage.map((g) => (
                  <tr key={g.id} onClick={() => setEditing({ group: g })}>
                    <td>
                      <span className={styles.optionGroupName}>{g.name}</span>
                    </td>
                    <td>
                      <span className={styles.optionSummary}>
                        {g.options
                          .map(
                            (o) =>
                              `${o.name}${o.priceDeltaCents ? ` +${money(o.priceDeltaCents)}` : ""}${
                                o.isAvailable ? "" : " (off)"
                              }`,
                          )
                          .join(", ")}
                      </span>
                    </td>
                    <td className={styles.muted}>{ruleLabel(g.minSelect, g.maxSelect)}</td>
                    <td className={styles.muted}>
                      {g.dishCount} {g.dishCount === 1 ? "dish" : "dishes"}
                    </td>
                    <td className={styles.actionsCell} onClick={(e) => e.stopPropagation()}>
                      <Menu
                        label={`Actions for ${g.name}`}
                        iconOnly
                        trigger={<MoreVertical size={16} />}
                        items={[
                          { label: access.canEdit ? "Edit" : "Open", onSelect: () => setEditing({ group: g }) },
                          ...(access.canArchive
                            ? [
                                { label: "Archive…", tone: "danger" as const, onSelect: () => setArchiving(g) },
                                { label: "Delete…", tone: "danger" as const, onSelect: () => setDeleting(g) },
                              ]
                            : []),
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager {...pager} quiet />
      </section>

      {editing ? (
        <GroupDialog
          key={editing.group?.id ?? "new"}
          group={editing.group}
          access={access}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            flash(message);
            router.refresh();
          }}
          onToggled={() => router.refresh()}
          onProblem={(message) => flash(message, "bad")}
        />
      ) : null}

      <ConfirmDialog
        open={archiving !== null}
        title={`Archive ${archiving?.name ?? ""}?`}
        confirmLabel="Archive"
        tone="danger"
        pending={pending}
        onCancel={() => setArchiving(null)}
        onConfirm={() => {
          const group = archiving;
          if (!group) return;
          start(async () => {
            const result = await archiveOptionGroup(group.id);
            setArchiving(null);
            if (result.ok) {
              flash(`${group.name} was archived.`);
              router.refresh();
            } else flash(result.error ?? "Something went wrong.", "bad");
          });
        }}
        body="It leaves every dish. Past orders keep the choices they had."
      />
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete ${deleting?.name ?? ""}?`}
        confirmLabel="Delete"
        tone="danger"
        pending={pending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const group = deleting;
          if (!group) return;
          start(async () => {
            const result = await deleteOptionGroup(group.id);
            setDeleting(null);
            if (result.ok) {
              flash(`${group.name} was deleted.`);
              router.refresh();
            } else flash(result.error ?? "Something went wrong.", "bad");
          });
        }}
        body="It goes for good, with its choices. Only a group no dish offers and no order has chosen can be deleted; any other is archived instead."
      />
      {region}
    </>
  );
}

type Row = { key: number; id: string | null; name: string; price: string; isDefault: boolean; isAvailable: boolean };

function GroupDialog({
  group,
  access,
  onClose,
  onSaved,
  onToggled,
  onProblem,
}: {
  group: AdminOptionGroup | null;
  access: AdminAccess;
  onClose: () => void;
  onSaved: (message: string) => void;
  onToggled: () => void;
  onProblem: (message: string) => void;
}) {
  const canEdit = access.canEdit;
  const [name, setName] = useState(group?.name ?? "");
  const [several, setSeveral] = useState((group?.maxSelect ?? 1) > 1);
  const [upTo, setUpTo] = useState(String(Math.max(2, group?.maxSelect ?? 2)));
  const [required, setRequired] = useState((group?.minSelect ?? 0) > 0);
  const [rows, setRows] = useState<Row[]>(() =>
    group?.options.length
      ? group.options.map((o, i) => ({
          key: i,
          id: o.id,
          name: o.name,
          price: o.priceDeltaCents ? (o.priceDeltaCents / 100).toFixed(2) : "",
          isDefault: o.isDefault,
          isAvailable: o.isAvailable,
        }))
      : [
          { key: 0, id: null, name: "", price: "", isDefault: false, isAvailable: true },
          { key: 1, id: null, name: "", price: "", isDefault: false, isAvailable: true },
        ],
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const nextKey = () => Math.max(-1, ...rows.map((r) => r.key)) + 1;
  const update = (key: number, change: Partial<Row>) =>
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...change } : r)));

  const save = () => {
    const filled = rows.filter((r) => r.name.trim());
    if (!name.trim()) return setError("Give the group a name.");
    if (filled.length === 0) return setError("Add at least one option.");
    const max = several ? Math.max(2, Math.min(50, Number.parseInt(upTo, 10) || 2)) : 1;
    start(async () => {
      const result = await saveOptionGroup({
        id: group?.id ?? null,
        name,
        minSelect: required ? 1 : 0,
        maxSelect: Math.min(max, filled.length),
        options: filled.map((r) => ({
          id: r.id,
          name: r.name,
          price: r.price,
          isDefault: r.isDefault,
          isAvailable: r.isAvailable,
        })),
      });
      if (result.ok) onSaved(group ? `${name.trim()} was saved.` : `${name.trim()} was created.`);
      else setError(result.error ?? "Something went wrong.");
    });
  };

  // Staff who may only switch options on and off: each switch saves at once.
  const toggleOnly = !canEdit && access.canToggleAvailability && group !== null;

  return (
    <SidePanel
      title={group ? group.name : "New group"}
      description={
        group
          ? `${ruleLabel(group.minSelect, group.maxSelect)} · used on ${group.dishCount} ${group.dishCount === 1 ? "dish" : "dishes"}`
          : "A choice customers make on a dish."
      }
      onClose={onClose}
      error={error}
      dismissOnBackdrop={false}
      footer={
        canEdit ? (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={save}>
              {group ? "Save group" : "Create group"}
            </Button>
          </>
        ) : (
          <Button onClick={onClose}>Done</Button>
        )
      }
    >
      {canEdit ? (
        <>
          <PanelSection title="Group">
            <Field label="Name" required>
              <Input value={name} maxLength={80} placeholder="e.g. Extras" onChange={(e) => setName(e.target.value)} />
            </Field>
          </PanelSection>
          <PanelSection title="Customers pick">
            <div className={styles.optionRule}>
              <SegmentedControl
                label="Customers pick"
                value={several ? "several" : "one"}
                onChange={(v) => setSeveral(v === "several")}
                options={[
                  { value: "one", label: "One" },
                  { value: "several", label: "Several" },
                ]}
              />
              {several ? (
                <label className={styles.optionUpTo}>
                  Up to
                  <Input
                    type="number"
                    min={2}
                    max={50}
                    inputMode="numeric"
                    value={upTo}
                    aria-label="Most options a customer may pick"
                    onChange={(e) => setUpTo(e.target.value)}
                  />
                </label>
              ) : null}
            </div>
            <Switch
              label="Required"
              hint={required ? "Customers must choose before adding the dish." : "Customers may skip it."}
              checked={required}
              onChange={(e) => setRequired(e.target.checked)}
            />
          </PanelSection>
        </>
      ) : null}

      <PanelSection title="Options">
        <div className={styles.optionRows} role="group" aria-label="Options">
          <div className={styles.optionCols} aria-hidden="true">
            <span>Option</span>
            <span>Extra price</span>
            <span>On</span>
            <span />
          </div>
          {rows.map((r) => (
            <div key={r.key} className={styles.optionRow}>
              <Input
                value={r.name}
                maxLength={80}
                placeholder="e.g. Fried plantain"
                aria-label="Option name"
                readOnly={!canEdit}
                onChange={(e) => update(r.key, { name: e.target.value })}
              />
              <Input
                prefix="$"
                inputMode="decimal"
                placeholder="Included"
                value={r.price}
                aria-label={`Extra price for ${r.name || "this option"}`}
                readOnly={!canEdit || !access.canPrice}
                title={access.canPrice ? undefined : "Extra prices need two-step verification."}
                onChange={(e) => update(r.key, { price: e.target.value })}
              />
              <input
                type="checkbox"
                role="switch"
                className={styles.toggle}
                checked={r.isAvailable}
                disabled={!(canEdit || toggleOnly)}
                aria-label={`${r.name || "Option"} available`}
                onChange={(e) => {
                  const on = e.target.checked;
                  update(r.key, { isAvailable: on });
                  if (toggleOnly && r.id) {
                    void setOptionAvailable(r.id, on).then((result) => {
                      if (result.ok) onToggled();
                      else {
                        update(r.key, { isAvailable: !on });
                        onProblem(result.error ?? "Something went wrong.");
                      }
                    });
                  }
                }}
              />
              {canEdit ? (
                <button
                  type="button"
                  className={styles.optionRemove}
                  aria-label={`Remove ${r.name || "option"}`}
                  onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))}
                >
                  <X aria-hidden="true" />
                </button>
              ) : (
                <span />
              )}
            </div>
          ))}
          {canEdit ? (
            <button
              type="button"
              className={styles.optionAdd}
              onClick={() =>
                setRows((list) => [
                  ...list,
                  { key: nextKey(), id: null, name: "", price: "", isDefault: false, isAvailable: true },
                ])
              }
            >
              <Plus aria-hidden="true" /> Add option
            </button>
          ) : null}
        </div>
      </PanelSection>
    </SidePanel>
  );
}
