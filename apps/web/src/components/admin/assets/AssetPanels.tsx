"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Select, Textarea } from "@makola/ui";
import {
  COST_KINDS,
  FILE_KIND_LABEL,
  FILE_KINDS,
  formatDay,
  parseDollars,
  RETIREMENT_LABEL,
  RETIREMENTS,
  type Asset,
  type AssetFile,
  type AssetSetup,
  type FileKind,
  type Retirement,
} from "@/lib/admin/assets";
import {
  addAssetFile,
  bringBackAsset,
  deleteAsset,
  moveAsset,
  removeAssetFile,
  retireAsset,
  type AssetActionResult,
} from "@/lib/admin/asset-actions";
import { DateField } from "../DateField";
import { fitPhotos, paperProblem } from "@/lib/admin/shrink-photo";
import { PanelSection, SidePanel } from "../SidePanel";
import styles from "./assets.module.css";

interface PanelProps {
  asset: Asset;
  onClose: () => void;
  /** After a save: the message for the pop-up, and the asset to open when it is another. */
  onDone: (message: string, openId?: string) => void;
}

type Problems = Partial<Record<string, string>>;

/** A whole number of pieces from 1 to the most there are, or null. */
function pieces(text: string, most: number): number | null {
  const n = Number(text.trim());
  return Number.isInteger(n) && n >= 1 && n <= most ? n : null;
}

/** The shared save path: run, show a refusal at its field or in the footer, or report. */
function useSave(onDone: PanelProps["onDone"]) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<Problems>({});
  const run = (work: () => Promise<AssetActionResult>, message: (r: AssetActionResult) => string, open?: boolean) =>
    start(async () => {
      setError(null);
      const result = await work();
      if (!result.ok) {
        if (result.field) setProblems({ [result.field]: result.error });
        else setError(result.error ?? "Something went wrong.");
        return;
      }
      router.refresh();
      onDone(message(result), open && result.id ? result.id : undefined);
    });
  return { pending, error, problems, setProblems, run };
}

// ── Move ────────────────────────────────────────────────────────────────────────────────────
/**
 * Move an asset, or some pieces of a group: those get a new tag and their own history, and
 * the rest stays (ADR-108). Only what changes is checked, so an asset may stay in a place
 * that is no longer used until it moves.
 */
export function MovePanel({ asset, setup, onClose, onDone }: PanelProps & { setup: AssetSetup }) {
  const { where } = asset;
  const [quantity, setQuantity] = useState(String(asset.quantity));
  const [place, setPlace] = useState(where.placeId ?? "");
  const [division, setDivision] = useState(where.divisionId ?? "");
  const [staff, setStaff] = useState(where.staffId ?? "");
  const [note, setNote] = useState("");
  const { pending, error, problems, setProblems, run } = useSave(onDone);
  const qty = pieces(quantity, asset.quantity);
  const changed =
    place !== (where.placeId ?? "") || division !== (where.divisionId ?? "") || staff !== (where.staffId ?? "");
  const places = setup.places.filter((p) => p.isActive || p.id === where.placeId);
  const people =
    setup.staff.some((s) => s.id === where.staffId) || !where.staffId
      ? setup.staff
      : [...setup.staff, { id: where.staffId, name: where.staff ?? "Someone who left" }];

  const save = () => {
    if (asset.quantity > 1 && qty === null) {
      setProblems({ quantity: `From 1 to ${asset.quantity}` });
      return;
    }
    if (!changed) {
      setProblems({ place: "Choose where it goes" });
      return;
    }
    const n = qty ?? asset.quantity;
    run(
      () =>
        moveAsset({
          id: asset.id,
          version: asset.version,
          quantity: n,
          locationId: where.locationId,
          placeId: place || null,
          divisionId: division || null,
          staffId: staff || null,
          note,
        }),
      (r) =>
        r.split
          ? `${n} of ${asset.name} moved as ${r.tag}.`
          : `${asset.name} moved${place ? ` to ${places.find((p) => p.id === place)?.name}` : ""}.`,
    );
  };

  return (
    <SidePanel
      className={styles.detail}
      title={`Move ${asset.name}`}
      description={asset.tag}
      onClose={onClose}
      dismissOnBackdrop={!changed && !note}
      error={error}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" pending={pending} pendingLabel="Moving…" onClick={save}>
            Move
          </Button>
        </>
      }
    >
      <PanelSection title="Where it goes" quiet>
        <div className={styles.fields}>
          {asset.quantity > 1 ? (
            <Field label={`How many (of ${asset.quantity})`} required error={problems.quantity}>
              <Input
                inputMode="numeric"
                autoComplete="off"
                value={quantity}
                onChange={(e) => {
                  setQuantity(e.target.value);
                  setProblems({});
                }}
              />
            </Field>
          ) : null}
          {qty !== null && qty < asset.quantity ? (
            <p className={styles.split}>
              {qty} {qty === 1 ? "moves" : "move"} with a new tag; {asset.quantity - qty} stay.
            </p>
          ) : null}
          <Field label="Place" error={problems.place}>
            <Select
              value={place}
              onChange={(e) => {
                setPlace(e.target.value);
                setProblems({});
              }}
            >
              <option value="">No place</option>
              {places.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.id === where.placeId ? " (now)" : ""}
                </option>
              ))}
            </Select>
          </Field>
          {setup.divisions.length > 0 ? (
            <Field label="Division" error={problems.division}>
              <Select value={division} onChange={(e) => setDivision(e.target.value)}>
                <option value="">Whole location</option>
                {setup.divisions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field label="Person" error={problems.staff}>
            <Select value={staff} onChange={(e) => setStaff(e.target.value)}>
              <option value="">Nobody</option>
              {people.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Note">
            <Input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      </PanelSection>
    </SidePanel>
  );
}

// ── Retire ──────────────────────────────────────────────────────────────────────────────────
/**
 * Retire an asset that was sold, given away, scrapped, lost or stolen (assets.retire, with the
 * authenticator code). For part of a group those pieces split off first. A retired asset keeps
 * its history and papers, and can be brought back.
 */
export function RetirePanel({ asset, today, onClose, onDone }: PanelProps & { today: string }) {
  const [how, setHow] = useState<Retirement | "">("");
  const [quantity, setQuantity] = useState(String(asset.quantity));
  const [on, setOn] = useState(today);
  const [received, setReceived] = useState("");
  const [reason, setReason] = useState("");
  const { pending, error, problems, setProblems, run } = useSave(onDone);
  const qty = pieces(quantity, asset.quantity);
  const costs = asset.costs !== null;
  const edited = Boolean(how || reason || received);

  const save = () => {
    const receivedCents = how === "sold" && costs ? parseDollars(received) : null;
    const found: Problems = {};
    if (!how) found.how = "Say what happened";
    if (asset.quantity > 1 && qty === null) found.quantity = `From 1 to ${asset.quantity}`;
    if (!on) found.on = "Choose the day";
    if (receivedCents === undefined) found.received = "Like 150.00";
    if (!reason.trim()) found.reason = "Say why";
    setProblems(found);
    if (Object.keys(found).length > 0 || !how) return;
    const n = qty ?? asset.quantity;
    run(
      () =>
        retireAsset({
          id: asset.id,
          version: asset.version,
          quantity: n,
          how,
          on,
          reason,
          receivedCents: receivedCents ?? null,
        }),
      (r) =>
        r.split ? `${n} of ${asset.name} retired as ${r.tag}; ${asset.quantity - n} stay.` : `${asset.name} retired.`,
      true,
    );
  };

  return (
    <SidePanel
      className={styles.detail}
      title={`Retire ${asset.name}`}
      description={asset.tag}
      onClose={onClose}
      dismissOnBackdrop={!edited}
      error={error}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger-solid" pending={pending} pendingLabel="Retiring…" onClick={save}>
            Retire
          </Button>
        </>
      }
    >
      <PanelSection title="Retirement" quiet>
        <div className={styles.fields}>
          <Field label="What happened" required error={problems.how}>
            <Select value={how} onChange={(e) => setHow(e.target.value as Retirement)}>
              <option value="" disabled>
                Choose…
              </option>
              {RETIREMENTS.map((r) => (
                <option key={r} value={r}>
                  {RETIREMENT_LABEL[r]}
                </option>
              ))}
            </Select>
          </Field>
          <div className={styles.pair}>
            {asset.quantity > 1 ? (
              <Field label={`How many (of ${asset.quantity})`} required error={problems.quantity}>
                <Input inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
              </Field>
            ) : null}
            <Field label="On" required error={problems.on}>
              <DateField value={on} onChange={setOn} max={today} today={today} aria-label="On" />
            </Field>
          </div>
          {how === "sold" && costs ? (
            <Field label="Received" error={problems.received}>
              <Input
                inputMode="decimal"
                autoComplete="off"
                prefix="$"
                placeholder="0.00"
                value={received}
                onChange={(e) => setReceived(e.target.value)}
              />
            </Field>
          ) : null}
          <Field label="Reason" required error={problems.reason}>
            <Textarea maxLength={500} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          {qty !== null && qty < asset.quantity ? (
            <p className={styles.split}>
              {qty} {qty === 1 ? "retires" : "retire"} with a new tag; {asset.quantity - qty} stay.
            </p>
          ) : null}
        </div>
      </PanelSection>
    </SidePanel>
  );
}

export function BringBackPanel({ asset, onClose, onDone }: PanelProps) {
  const [reason, setReason] = useState("");
  const { pending, error, problems, setProblems, run } = useSave(onDone);
  const save = () => {
    if (!reason.trim()) return setProblems({ reason: "Say why it comes back" });
    run(
      () => bringBackAsset({ id: asset.id, version: asset.version, reason }),
      () => `${asset.name} is back, in storage.`,
    );
  };
  return (
    <SidePanel
      className={styles.detail}
      title={`Bring back ${asset.name}`}
      description={asset.tag}
      onClose={onClose}
      dismissOnBackdrop={!reason}
      error={error}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={save}>
            Bring back
          </Button>
        </>
      }
    >
      <PanelSection title="Why" quiet>
        <Field label="Reason" required error={problems.reason}>
          <Textarea maxLength={500} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </PanelSection>
    </SidePanel>
  );
}

// ── Papers ──────────────────────────────────────────────────────────────────────────────────
const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";

/**
 * A receipt, invoice, warranty or manual, as a photo or a PDF (up to 4 MB), about the asset or one of
 * its latest repairs and services.
 */
export function PaperPanel({ asset, onClose, onDone }: PanelProps) {
  const kinds = FILE_KINDS.filter((k) => asset.costs !== null || !COST_KINDS.includes(k));
  const [kind, setKind] = useState<FileKind | "">("");
  const [about, setAbout] = useState("");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const { pending, error, problems, setProblems, run } = useSave(onDone);

  const save = () => {
    const found: Problems = {};
    if (!kind) found.kind = "Say what it is";
    if (!title.trim()) found.title = "Give it a name";
    if (!file) found.file = "Choose a file";
    setProblems(found);
    if (Object.keys(found).length > 0 || !file) return;
    const form = new FormData();
    form.set("assetId", asset.id);
    if (about) form.set("maintenanceId", about);
    form.set("kind", kind);
    form.set("title", title.trim());
    form.set("file", file);
    run(
      async () => {
        const fitted = await fitPhotos(form, "paper");
        return fitted ? addAssetFile(fitted) : { ok: false, field: "file", error: paperProblem(file) };
      },
      () => `${title.trim()} added.`,
    );
  };

  return (
    <SidePanel
      className={styles.detail}
      title="Add a paper"
      description={asset.tag}
      onClose={onClose}
      dismissOnBackdrop={!kind && !title && !file}
      error={error}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" pending={pending} pendingLabel="Adding…" onClick={save}>
            Add paper
          </Button>
        </>
      }
    >
      <PanelSection title="Paper" quiet>
        <div className={styles.fields}>
          <Field label="Kind" required error={problems.kind}>
            <Select value={kind} onChange={(e) => setKind(e.target.value as FileKind)}>
              <option value="" disabled>
                Choose…
              </option>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {FILE_KIND_LABEL[k]}
                </option>
              ))}
            </Select>
          </Field>
          {asset.records.length > 0 ? (
            <Field label="About">
              <Select value={about} onChange={(e) => setAbout(e.target.value)}>
                <option value="">The asset</option>
                {asset.records.map((r) => (
                  <option key={r.id} value={r.id}>
                    {formatDay(r.doneOn)}: {r.work.slice(0, 40)}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field label="File" required error={problems.file} hint="A photo, or a PDF up to 4 MB">
            <input
              className={styles.file}
              type="file"
              accept={ACCEPT}
              onChange={(e) => {
                const chosen = e.target.files?.[0] ?? null;
                setFile(chosen);
                setProblems({});
                if (chosen && !title.trim()) setTitle(chosen.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 120));
              }}
            />
          </Field>
          <Field label="Name" required error={problems.title}>
            <Input maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
        </div>
      </PanelSection>
    </SidePanel>
  );
}

export function RemovePaperPanel({ asset, file, onClose, onDone }: PanelProps & { file: AssetFile }) {
  const [reason, setReason] = useState("");
  const { pending, error, problems, setProblems, run } = useSave(onDone);
  const save = () => {
    if (!reason.trim()) return setProblems({ reason: "Say why" });
    run(
      () => removeAssetFile({ id: file.id, assetId: asset.id, reason }),
      () => `${file.title} removed.`,
    );
  };
  return (
    <SidePanel
      className={styles.detail}
      title="Remove this paper?"
      description={file.title}
      onClose={onClose}
      dismissOnBackdrop={!reason}
      error={error}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger-solid" pending={pending} pendingLabel="Removing…" onClick={save}>
            Remove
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

// ── Delete ──────────────────────────────────────────────────────────────────────────────────
/**
 * Delete an asset added by mistake (ADR-129). Only one with nothing behind it can go: never
 * moved, split, serviced, checked or given papers. The database says which; anything else is
 * retired instead. The asset's page is gone after, so the list opens with the news.
 */
export function DeleteAssetPanel({ asset, onClose }: Omit<PanelProps, "onDone">) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const confirm = () =>
    start(async () => {
      setError(null);
      const result = await deleteAsset({ id: asset.id, version: asset.version });
      if (!result.ok) return setError(result.error ?? "Something went wrong.");
      router.replace("/assets?deleted=1");
    });
  return (
    <SidePanel
      className={styles.detail}
      title={`Delete ${asset.name}?`}
      description={asset.tag}
      onClose={onClose}
      error={error}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button variant="danger-solid" pending={pending} pendingLabel="Deleting…" onClick={confirm}>
            Delete asset
          </Button>
        </>
      }
    >
      <PanelSection title="Delete" quiet>
        <p className={styles.deleteNote}>
          {asset.tag} goes for good, with its plans. Only an asset that was never moved, split, serviced, checked or
          given papers can be deleted; any other is retired instead.
        </p>
      </PanelSection>
    </SidePanel>
  );
}
