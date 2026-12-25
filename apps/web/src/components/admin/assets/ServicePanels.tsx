"use client";

import { useId, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, SegmentedControl, Select, Switch, Textarea } from "@makola/ui";
import {
  centsText,
  formatDay,
  LIVE_STATUSES,
  parseDollars,
  serviceAfter,
  SERVICE_UNITS,
  STATUS_LABEL,
  type AssetStatus,
  type MaintenanceKind,
  type ServiceTarget,
  type ServiceUnit,
  type Supplier,
} from "@/lib/admin/assets";
import {
  correctMaintenance,
  deleteMaintenancePlan,
  logMaintenance,
  saveMaintenancePlan,
  takeBackMaintenance,
  type AssetActionResult,
} from "@/lib/admin/asset-actions";
import { DateField } from "../DateField";

export type { ServiceTarget };
import { PanelSection, SidePanel } from "../SidePanel";
import { DeleteButton, DeleteFooter, DeleteNote } from "./DeleteStep";
import styles from "./assets.module.css";

/**
 * Service (ADR-108 A2): plans, and the log of repairs and services. Used on an asset's page and
 * on the Maintenance page, so each panel takes only what it needs of the asset.
 */

/** A plan being changed. */
export interface PlanDraft {
  readonly id: string;
  readonly version: number;
  readonly name: string;
  readonly everyCount: number;
  readonly everyUnit: ServiceUnit;
  readonly nextDue: string;
  readonly supplierId: string | null;
  readonly isActive: boolean;
}

/** A repair or service being corrected or taken back. */
export interface RecordDraft {
  readonly id: string;
  readonly version: number;
  readonly kind: MaintenanceKind;
  readonly doneOn: string;
  readonly work: string;
  readonly supplierId: string | null;
  readonly doneBy: string | null;
  readonly costCents: number | null;
  readonly plan: string | null;
  readonly movedPlan: boolean;
}

interface Common {
  target: ServiceTarget;
  suppliers: readonly Supplier[];
  today: string;
  onClose: () => void;
  onDone: (message: string) => void;
}

type Problems = Partial<Record<string, string>>;
const SOMEONE_ELSE = "someone-else";

function useSave(onDone: (message: string) => void) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<Problems>({});
  const run = <R extends AssetActionResult>(work: () => Promise<R>, message: (r: R) => string) =>
    start(async () => {
      setError(null);
      const result = await work();
      if (!result.ok) {
        if (result.field) setProblems({ [result.field]: result.error });
        else setError(result.error ?? "Something went wrong.");
        return;
      }
      router.refresh();
      onDone(message(result));
    });
  return { pending, error, problems, setProblems, run };
}

/** Suppliers to choose from: those in use, and the one already chosen. */
function supplierChoices(suppliers: readonly Supplier[], keep: string | null) {
  return suppliers.filter((s) => s.isActive || s.id === keep);
}

function whole(text: string, low: number, high: number): number | null {
  const n = Number(text.trim());
  return Number.isInteger(n) && n >= low && n <= high ? n : null;
}

// ── Plan ────────────────────────────────────────────────────────────────────────────────────
/**
 * A service plan: what is done, how often, when next, and who usually does it. A new plan's
 * first day follows the interval until the person picks one. Logging a service moves it
 * afterwards; a plan is paused, never deleted.
 */
export function PlanPanel({ target, suppliers, today, plan, onClose, onDone }: Common & { plan?: PlanDraft }) {
  const [name, setName] = useState(plan?.name ?? "");
  const [count, setCount] = useState(String(plan?.everyCount ?? 3));
  const [unit, setUnit] = useState<ServiceUnit>(plan?.everyUnit ?? "month");
  const [due, setDue] = useState(plan?.nextDue ?? serviceAfter(today, 3, "month"));
  const [dueTouched, setDueTouched] = useState(Boolean(plan));
  const [supplier, setSupplier] = useState(plan?.supplierId ?? "");
  const [active, setActive] = useState(plan?.isActive ?? true);
  const [deleting, setDeleting] = useState(false);
  const unitId = useId();
  const { pending, error, problems, setProblems, run } = useSave(onDone);
  const n = whole(count, 1, 999);
  const edited =
    name !== (plan?.name ?? "") ||
    count !== String(plan?.everyCount ?? 3) ||
    unit !== (plan?.everyUnit ?? "month") ||
    supplier !== (plan?.supplierId ?? "") ||
    active !== (plan?.isActive ?? true) ||
    (dueTouched && due !== (plan?.nextDue ?? ""));

  const often = (nextCount: string, nextUnit: ServiceUnit) => {
    setCount(nextCount);
    setUnit(nextUnit);
    setProblems({});
    const c = whole(nextCount, 1, 999);
    if (!dueTouched && c) setDue(serviceAfter(today, c, nextUnit));
  };

  const save = () => {
    const found: Problems = {};
    if (!name.trim()) found.name = "Give it a name";
    if (n === null) found.every = "From 1 to 999";
    if (!due) found.nextDue = "Choose a day";
    setProblems(found);
    if (Object.keys(found).length > 0 || n === null) return;
    run(
      () =>
        saveMaintenancePlan({
          ...(plan ? { id: plan.id, version: plan.version } : {}),
          assetId: target.id,
          name,
          everyCount: n,
          everyUnit: unit,
          nextDue: due,
          supplierId: supplier || null,
          isActive: active,
        }),
      () => (plan ? `${name.trim()} saved.` : `${name.trim()} planned, first due ${formatDay(due)}.`),
    );
  };

  return (
    <SidePanel
      className={styles.detail}
      title={plan ? "Edit plan" : "New plan"}
      description={target.tag}
      onClose={onClose}
      dismissOnBackdrop={!edited}
      error={error}
      footer={
        plan && deleting ? (
          <DeleteFooter
            pending={pending}
            label="Delete plan"
            onBack={() => setDeleting(false)}
            onDelete={() =>
              run(
                () => deleteMaintenancePlan({ id: plan.id, assetId: target.id }),
                () => `${plan.name} deleted.`,
              )
            }
          />
        ) : (
          <>
            {plan ? <DeleteButton disabled={pending} onClick={() => setDeleting(true)} /> : null}
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={save}>
              {plan ? "Save plan" : "Add plan"}
            </Button>
          </>
        )
      }
    >
      {plan && deleting ? (
        <DeleteNote title="Delete plan">
          {plan.name} goes for good. Only a plan with no services logged under it can be deleted; any other is switched
          off instead.
        </DeleteNote>
      ) : (
        <PanelSection title="Plan" quiet>
          <div className={styles.fields}>
            <Field label="Name" required error={problems.name}>
              <Input
                maxLength={80}
                placeholder="e.g. Filter change"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setProblems({});
                }}
              />
            </Field>
            <Field label="Every" required error={problems.every}>
              <div className={styles.pair}>
                <Input
                  inputMode="numeric"
                  autoComplete="off"
                  value={count}
                  onChange={(e) => often(e.target.value, unit)}
                />
                <Select
                  id={unitId}
                  aria-label="Unit"
                  value={unit}
                  onChange={(e) => often(count, e.target.value as ServiceUnit)}
                >
                  {SERVICE_UNITS.map((u) => (
                    <option key={u.key} value={u.key}>
                      {n === 1 ? u.one : u.many}
                    </option>
                  ))}
                </Select>
              </div>
            </Field>
            <Field label={plan ? "Next due" : "First due"} required error={problems.nextDue}>
              <DateField
                value={due}
                onChange={(value) => {
                  setDue(value);
                  setDueTouched(true);
                  setProblems({});
                }}
                today={today}
                aria-label={plan ? "Next due" : "First due"}
              />
            </Field>
            <Field label="Usually done by">
              <Select value={supplier} onChange={(e) => setSupplier(e.target.value)}>
                <option value="">Anyone</option>
                {supplierChoices(suppliers, plan?.supplierId ?? null).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            {plan ? <Switch label="In use" checked={active} onChange={(e) => setActive(e.target.checked)} /> : null}
          </div>
        </PanelSection>
      )}
    </SidePanel>
  );
}

// ── Who did it ──────────────────────────────────────────────────────────────────────────────
function WhoFields({
  suppliers,
  supplier,
  setSupplier,
  doneBy,
  setDoneBy,
  keep,
}: {
  suppliers: readonly Supplier[];
  supplier: string;
  setSupplier: (value: string) => void;
  doneBy: string;
  setDoneBy: (value: string) => void;
  keep: string | null;
}) {
  return (
    <>
      <Field label="Done by">
        <Select value={supplier} onChange={(e) => setSupplier(e.target.value)}>
          <option value="">Not set</option>
          {supplierChoices(suppliers, keep).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
          <option value={SOMEONE_ELSE}>Someone else…</option>
        </Select>
      </Field>
      {supplier === SOMEONE_ELSE ? (
        <Field label="Name">
          <Input maxLength={120} value={doneBy} onChange={(e) => setDoneBy(e.target.value)} />
        </Field>
      ) : null}
    </>
  );
}

// ── Log ─────────────────────────────────────────────────────────────────────────────────────
/**
 * Log a repair or a service. A service may be done under one of the asset's plans: the plan's
 * next day becomes the day done plus its interval (unless a later service is already logged).
 * The asset's status can change with it: a repair logged when it comes back sets it back in use.
 */
/**
 * Logs a repair or a service. Opened from the Maintenance page's header it starts without an
 * asset (`target` null): the panel shows `choose`, and once an asset is chosen the same panel
 * shows the form, with Back to choose again (no panel over a panel).
 */
export function LogPanel({
  target,
  suppliers,
  today,
  kind: firstKind = "repair",
  planId: firstPlan = null,
  choose,
  onBack,
  onClose,
  onDone,
}: Omit<Common, "target"> & {
  target: ServiceTarget | null;
  kind?: MaintenanceKind;
  planId?: string | null;
  /** What the panel shows until an asset is chosen. */
  choose?: ReactNode;
  /** Back to choosing the asset. */
  onBack?: () => void;
}) {
  const [kind, setKind] = useState<MaintenanceKind>(firstPlan ? "service" : firstKind);
  const [planId, setPlanId] = useState(firstPlan ?? "");
  const [doneOn, setDoneOn] = useState(today);
  const [work, setWork] = useState("");
  // Under a plan, whoever usually does it.
  const [supplier, setSupplier] = useState(target?.plans.find((p) => p.id === firstPlan)?.supplierId ?? "");
  const [doneBy, setDoneBy] = useState("");
  const [cost, setCost] = useState("");
  // A repair logged while it is in repair: it has come back.
  const cameBack = (t: ServiceTarget | null) =>
    firstKind === "repair" && !firstPlan && t?.status === "in_repair" ? "in_use" : "";
  const [status, setStatus] = useState<AssetStatus | "">(cameBack(target));
  // Another asset chosen: what depends on it starts again.
  const [forAsset, setForAsset] = useState(target?.id ?? null);
  if ((target?.id ?? null) !== forAsset) {
    setForAsset(target?.id ?? null);
    setStatus(cameBack(target));
    setPlanId("");
  }
  const { pending, error, problems, setProblems, run } = useSave(onDone);
  const plan = kind === "service" ? target?.plans.find((p) => p.id === planId) : undefined;
  const moves = plan && doneOn && (!plan.lastDone || doneOn >= plan.lastDone);
  const edited = Boolean(work || cost || doneBy || supplier);

  if (!target) {
    return (
      <SidePanel
        className={styles.detail}
        title="Log work"
        description="Which asset was it?"
        onClose={onClose}
        footer={<Button onClick={onClose}>Cancel</Button>}
      >
        {choose}
      </SidePanel>
    );
  }

  const save = () => {
    const costCents = target.costs ? parseDollars(cost) : null;
    const found: Problems = {};
    if (!doneOn) found.doneOn = "Choose the day";
    if (!work.trim()) found.work = "Say what was done";
    if (costCents === undefined) found.cost = "Like 150.00";
    setProblems(found);
    if (Object.keys(found).length > 0) return;
    run(
      () =>
        logMaintenance({
          assetId: target.id,
          version: target.version,
          kind,
          planId: plan ? plan.id : null,
          doneOn,
          work,
          supplierId: supplier && supplier !== SOMEONE_ELSE ? supplier : null,
          doneBy: supplier === SOMEONE_ELSE ? doneBy : "",
          ...(target.costs ? { costCents: costCents ?? null } : {}),
          status: status || null,
        }),
      (r) =>
        `${kind === "repair" ? "Repair" : "Service"} logged${
          r.planNextDue ? `; ${plan?.name ?? "the plan"} is next due ${formatDay(r.planNextDue)}` : ""
        }.`,
    );
  };

  return (
    <SidePanel
      className={styles.detail}
      title="Log work"
      description={`${target.name} · ${target.tag}`}
      onClose={onClose}
      dismissOnBackdrop={!edited}
      error={error}
      footer={
        <>
          {onBack ? (
            <Button onClick={onBack} disabled={pending}>
              Back
            </Button>
          ) : (
            <Button onClick={onClose}>Cancel</Button>
          )}
          <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={save}>
            Log {kind}
          </Button>
        </>
      }
    >
      <PanelSection title="What was done" quiet>
        <div className={styles.fields}>
          <SegmentedControl
            label="Repair or service"
            value={kind}
            onChange={(value) => {
              setKind(value);
              if (value === "repair") setPlanId("");
            }}
            options={[
              { value: "repair", label: "Repair" },
              { value: "service", label: "Service" },
            ]}
          />
          {kind === "service" && target.plans.length > 0 ? (
            <Field label="Plan" error={problems.plan}>
              <Select
                value={planId}
                onChange={(e) => {
                  setPlanId(e.target.value);
                  const usual = target.plans.find((p) => p.id === e.target.value)?.supplierId;
                  if (usual && !supplier) setSupplier(usual);
                }}
              >
                <option value="">No plan</option>
                {target.plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field label="Done on" required error={problems.doneOn}>
            <DateField
              value={doneOn}
              onChange={(value) => {
                setDoneOn(value);
                setProblems({});
              }}
              max={today}
              today={today}
              aria-label="Done on"
            />
          </Field>
          {plan ? (
            <p className={styles.split}>
              {moves
                ? `Next due ${formatDay(serviceAfter(doneOn, plan.everyCount, plan.everyUnit))}`
                : "A later one is logged; the plan stays."}
            </p>
          ) : null}
          <Field label="Work" required error={problems.work}>
            <Textarea
              maxLength={500}
              rows={3}
              value={work}
              onChange={(e) => {
                setWork(e.target.value);
                setProblems({});
              }}
            />
          </Field>
          <WhoFields
            suppliers={suppliers}
            supplier={supplier}
            setSupplier={setSupplier}
            doneBy={doneBy}
            setDoneBy={setDoneBy}
            keep={null}
          />
          {target.costs ? (
            <Field label="Cost" error={problems.cost}>
              <Input
                inputMode="decimal"
                autoComplete="off"
                prefix="$"
                placeholder="0.00"
                value={cost}
                onChange={(e) => {
                  setCost(e.target.value);
                  setProblems({});
                }}
              />
            </Field>
          ) : null}
        </div>
      </PanelSection>
      <PanelSection title="Afterwards" quiet>
        <Field label="Status after">
          <Select value={status} onChange={(e) => setStatus(e.target.value as AssetStatus | "")}>
            <option value="">{STATUS_LABEL[target.status]} (no change)</option>
            {LIVE_STATUSES.filter((s) => s !== target.status).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
        </Field>
      </PanelSection>
    </SidePanel>
  );
}

// ── Correct ─────────────────────────────────────────────────────────────────────────────────
/** Correct a repair or service: the day, the work, who did it and the cost. */
export function CorrectPanel({ target, suppliers, today, record, onClose, onDone }: Common & { record: RecordDraft }) {
  const [doneOn, setDoneOn] = useState(record.doneOn);
  const [work, setWork] = useState(record.work);
  const [supplier, setSupplier] = useState(record.supplierId ?? (record.doneBy ? SOMEONE_ELSE : ""));
  const [doneBy, setDoneBy] = useState(record.doneBy ?? "");
  const [cost, setCost] = useState(centsText(record.costCents));
  const { pending, error, problems, setProblems, run } = useSave(onDone);
  const edited =
    doneOn !== record.doneOn ||
    work !== record.work ||
    supplier !== (record.supplierId ?? (record.doneBy ? SOMEONE_ELSE : "")) ||
    doneBy !== (record.doneBy ?? "") ||
    cost !== centsText(record.costCents);

  const save = () => {
    const costCents = target.costs ? parseDollars(cost) : null;
    const found: Problems = {};
    if (!doneOn) found.doneOn = "Choose the day";
    if (!work.trim()) found.work = "Say what was done";
    if (costCents === undefined) found.cost = "Like 150.00";
    setProblems(found);
    if (Object.keys(found).length > 0) return;
    run(
      () =>
        correctMaintenance({
          id: record.id,
          assetId: target.id,
          version: record.version,
          doneOn,
          work,
          supplierId: supplier && supplier !== SOMEONE_ELSE ? supplier : null,
          doneBy: supplier === SOMEONE_ELSE ? doneBy : "",
          ...(target.costs ? { costCents: costCents ?? null } : {}),
        }),
      (r) =>
        `${record.kind === "repair" ? "Repair" : "Service"} corrected${
          r.planNextDue ? `; ${record.plan ?? "the plan"} is next due ${formatDay(r.planNextDue)}` : ""
        }.`,
    );
  };

  return (
    <SidePanel
      className={styles.detail}
      title={`Correct ${record.kind}`}
      description={target.tag}
      onClose={onClose}
      dismissOnBackdrop={!edited}
      error={error}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <PanelSection title="What was done" quiet>
        <div className={styles.fields}>
          <Field label="Done on" required error={problems.doneOn}>
            <DateField value={doneOn} onChange={setDoneOn} max={today} today={today} aria-label="Done on" />
          </Field>
          <Field label="Work" required error={problems.work}>
            <Textarea maxLength={500} rows={3} value={work} onChange={(e) => setWork(e.target.value)} />
          </Field>
          <WhoFields
            suppliers={suppliers}
            supplier={supplier}
            setSupplier={setSupplier}
            doneBy={doneBy}
            setDoneBy={setDoneBy}
            keep={record.supplierId}
          />
          {target.costs ? (
            <Field label="Cost" error={problems.cost}>
              <Input
                inputMode="decimal"
                autoComplete="off"
                prefix="$"
                placeholder="0.00"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
              />
            </Field>
          ) : null}
        </div>
      </PanelSection>
    </SidePanel>
  );
}

// ── Take back ───────────────────────────────────────────────────────────────────────────────
/** Take back a repair or service logged by mistake. It stays in the history, struck through. */
export function TakeBackPanel({
  target,
  record,
  onClose,
  onDone,
}: Pick<Common, "target" | "onClose" | "onDone"> & { record: RecordDraft }) {
  const [reason, setReason] = useState("");
  const { pending, error, problems, setProblems, run } = useSave(onDone);
  const save = () => {
    if (!reason.trim()) return setProblems({ reason: "Say why" });
    run(
      () => takeBackMaintenance({ id: record.id, assetId: target.id, version: record.version, reason }),
      (r) =>
        `${record.kind === "repair" ? "Repair" : "Service"} taken back${
          r.planRestored && r.planNextDue
            ? `; ${record.plan ?? "the plan"} is due ${formatDay(r.planNextDue)} again`
            : ""
        }.`,
    );
  };
  return (
    <SidePanel
      className={styles.detail}
      title={`Take back ${record.kind}?`}
      description={`${formatDay(record.doneOn)} · ${record.work}`}
      onClose={onClose}
      dismissOnBackdrop={!reason}
      error={error}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger-solid" pending={pending} pendingLabel="Taking back…" onClick={save}>
            Take back
          </Button>
        </>
      }
    >
      <PanelSection title="Why" quiet>
        <div className={styles.fields}>
          <Field label="Reason" required error={problems.reason}>
            <Input maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </div>
      </PanelSection>
    </SidePanel>
  );
}
