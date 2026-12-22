"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CreditCard, Monitor, MonitorSmartphone, MoreVertical, Plus } from "lucide-react";
import { Badge, Button, Dialog, EmptyState, Field, Input, Menu, Notice, Textarea } from "@makola/ui";
import {
  addPosTerminal,
  newPairingCode,
  renameDevice,
  revokeDevice,
  rotateDeviceToken,
  type DeviceActionResult,
} from "@/lib/admin/device-actions";
import { useAdminFlash } from "@/components/admin/AdminFlash";
import { PageHeader } from "@/components/admin/PageHeader";
import styles from "./devices.module.css";

/** Admin → Devices (M2.6, M2.7; LOCAL_HARDWARE §5, §11.4): Kitchen displays and POS tills of one location. */

export interface DeviceRow {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly status: "pending_pairing" | "active" | "revoked";
  readonly outlet: string | null;
  readonly last_seen_at: string | null;
  readonly paired_at: string | null;
  readonly revoked_at: string | null;
  readonly revoke_reason: string | null;
  readonly user_agent: string | null;
  readonly pairing_expires_at: string | null;
  readonly rotate_requested_at: string | null;
  readonly created_at: string;
  readonly screen: {
    readonly kiosk: boolean;
    readonly mode: "interactive" | "display";
    readonly layout: "board" | "list";
    readonly orientation: "auto" | "landscape" | "portrait";
    readonly start_fullscreen: boolean;
    readonly allow_complete: boolean;
    readonly show_held_scheduled: boolean;
    readonly sound_on_new: boolean;
    readonly ready_visible_minutes: number;
  } | null;
}

export interface DevicesManagerProps {
  readonly locationId: string;
  readonly devices: readonly DeviceRow[];
  readonly canManage: boolean;
  readonly timeZone: string;
  /** Where a Kitchen display pairs (admin host) and where a till pairs (pos host). */
  readonly pairUrls: { readonly kds_display: string; readonly pos_terminal: string };
}

type DeviceKind = keyof DevicesManagerProps["pairUrls"];

const KIND_LABEL: Record<string, string> = { kds_display: "Kitchen display", pos_terminal: "POS till" };

type Open =
  | { kind: "add"; device: DeviceKind }
  | { kind: "code"; device: string; deviceKind: DeviceKind; code: string; expiresAt: string }
  | { kind: "rename"; device: DeviceRow }
  | { kind: "revoke"; device: DeviceRow }
  | null;

const OFFLINE_AFTER_MS = 90_000;

function formatCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export function DevicesManager(props: DevicesManagerProps) {
  const [open, setOpen] = useState<Open>(null);
  // run() reads whether a dialog is open when its action ends: problems show there, else pop up.
  const openRef = useRef<Open>(null);
  useEffect(() => {
    openRef.current = open;
  }, [open]);
  const [error, setError] = useState<string | null>(null);
  const { flash, region } = useAdminFlash();
  const [pending, start] = useTransition();
  // Read once: whether a screen counts as online does not tick while the page is open.
  const [now] = useState(() => Date.now());
  const time = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat("en-US", {
          timeZone: props.timeZone,
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }).format(new Date(iso))
      : "never";

  const run = (work: () => Promise<DeviceActionResult>, after: (r: DeviceActionResult) => void) => {
    setError(null);
    start(async () => {
      const result = await work();
      if (!result.ok) {
        setError(result.error ?? "Something went wrong.");
        if (!openRef.current) flash(result.error ?? "Something went wrong.", "bad");
      } else after(result);
    });
  };
  const showCode = (device: string, deviceKind: DeviceKind) => (r: DeviceActionResult) =>
    setOpen(r.code ? { kind: "code", device, deviceKind, code: r.code, expiresAt: r.expiresAt ?? "" } : null);
  const kindOf = (d: DeviceRow): DeviceKind => (d.kind === "pos_terminal" ? "pos_terminal" : "kds_display");

  const status = (d: DeviceRow) => {
    if (d.status === "revoked") return <Badge tone="neutral">Revoked</Badge>;
    if (d.status === "pending_pairing") return <Badge tone="warn">Waiting to pair</Badge>;
    const online = d.last_seen_at && now - Date.parse(d.last_seen_at) < OFFLINE_AFTER_MS;
    return online ? <Badge tone="good">Online</Badge> : <Badge tone="bad">Offline</Badge>;
  };

  // Revoked devices stay on record; the folded list shows the last 30 days (ADR-063).
  // Kitchen screens are added and managed only on Kitchen displays (owner request, 2026-12-22).
  const devices = props.devices.filter((d) => d.kind !== "kds_display");
  const live = devices.filter((d) => d.status !== "revoked");
  const recentRevoked = devices.filter(
    (d) => d.status === "revoked" && d.revoked_at !== null && now - Date.parse(d.revoked_at) < 30 * 86_400_000,
  );
  const olderRevoked = devices.filter((d) => d.status === "revoked").length - recentRevoked.length;

  const detail = (d: DeviceRow) =>
    d.status === "pending_pairing"
      ? d.pairing_expires_at
        ? `Code until ${time(d.pairing_expires_at)}`
        : "Code expired"
      : d.last_seen_at
        ? `Seen ${time(d.last_seen_at)}`
        : "Never seen";

  return (
    /* Printers and devices, in the Kitchen displays style (owner request, 2026-12-21):
       no explanation paragraph, one list of live devices with a ⋮ menu each, and
       revoked devices folded under the list. */
    <div className={styles.page}>
      <PageHeader
        title="Printers and devices"
        actions={
          props.canManage ? (
            <>
              <Button variant="primary" onClick={() => setOpen({ kind: "add", device: "pos_terminal" })}>
                <Plus size={16} aria-hidden="true" /> Add POS till
              </Button>
            </>
          ) : undefined
        }
      />

      <section className={styles.card} aria-label="Devices">
        {live.length === 0 ? (
          <EmptyState icon={<MonitorSmartphone aria-hidden="true" />} title="No devices yet" />
        ) : (
          <ul className={styles.list} aria-label="Devices">
            {live.map((d) => {
              const till = d.kind === "pos_terminal";
              return (
                <li key={d.id} className={styles.row}>
                  <span className={styles.icon} aria-hidden="true">
                    {till ? <CreditCard size={20} /> : <Monitor size={20} />}
                  </span>
                  <span className={styles.main}>
                    <span className={styles.name}>{d.name}</span>
                    <span className={styles.meta}>
                      {KIND_LABEL[d.kind] ?? d.kind}
                      {d.screen ? ` · ${d.screen.mode === "display" ? "Display only" : "Interactive"}` : ""}
                    </span>
                  </span>
                  <span className={styles.state}>
                    {status(d)}
                    <small>{detail(d)}</small>
                  </span>
                  {props.canManage ? (
                    <Menu
                      label={`Actions for ${d.name}`}
                      iconOnly
                      trigger={<MoreVertical size={16} />}
                      items={[
                        { label: "Rename", onSelect: () => setOpen({ kind: "rename", device: d }) },
                        {
                          label: d.status === "active" ? "Pair again" : "New code",
                          disabled: pending,
                          onSelect: () => run(() => newPairingCode(d.id), showCode(d.id, kindOf(d))),
                        },
                        ...(d.status === "active"
                          ? [
                              {
                                label: "Rotate token",
                                disabled: pending,
                                onSelect: () =>
                                  run(
                                    () => rotateDeviceToken(d.id),
                                    () => flash(`${d.name} gets a new token on its next request.`),
                                  ),
                              },
                            ]
                          : []),
                        { separator: true as const },
                        {
                          label: "Revoke…",
                          tone: "danger" as const,
                          onSelect: () => setOpen({ kind: "revoke", device: d }),
                        },
                      ]}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {recentRevoked.length || olderRevoked ? (
          <details className={styles.revoked}>
            <summary>Revoked ({recentRevoked.length})</summary>
            <ul>
              {recentRevoked.map((d) => (
                <li key={d.id}>
                  <span>{d.name}</span>
                  <small>
                    {KIND_LABEL[d.kind] ?? d.kind} · {time(d.revoked_at)}
                    {d.revoke_reason ? ` · ${d.revoke_reason}` : ""}
                  </small>
                </li>
              ))}
            </ul>
            {olderRevoked ? <p className={styles.olderNote}>{olderRevoked} older kept on record.</p> : null}
          </details>
        ) : null}
      </section>

      {open?.kind === "add" ? (
        <AddDialog
          pending={pending}
          error={error}
          onClose={() => {
            setOpen(null);
            setError(null);
          }}
          onAdd={(name) => run(() => addPosTerminal(props.locationId, name), showCode("", "pos_terminal"))}
        />
      ) : null}

      {open?.kind === "code" ? (
        <Dialog
          open
          title="Pairing code"
          onClose={() => setOpen(null)}
          footer={
            <Button variant="primary" onClick={() => setOpen(null)}>
              Done
            </Button>
          }
        >
          <div className={styles.codeBox}>
            <p>{open.deviceKind === "pos_terminal" ? "On the till, open" : "On the kitchen screen, open"}</p>
            <p className={styles.url}>{props.pairUrls[open.deviceKind]}</p>
            <p>and enter</p>
            <p className={styles.code} aria-label={`Code ${open.code.split("").join(" ")}`}>
              {formatCode(open.code)}
            </p>
            <p className={styles.meta}>
              Valid once, until {time(open.expiresAt)}. Five wrong tries lock it. Nobody can see this code again.
            </p>
          </div>
        </Dialog>
      ) : null}

      {open?.kind === "rename" ? (
        <RenameDialog
          device={open.device}
          pending={pending}
          error={error}
          onClose={() => {
            setOpen(null);
            setError(null);
          }}
          onSave={(name) =>
            run(
              () => renameDevice(open.device.id, name),
              () => setOpen(null),
            )
          }
        />
      ) : null}

      {open?.kind === "revoke" ? (
        <RevokeDialog
          device={open.device}
          pending={pending}
          error={error}
          onClose={() => {
            setOpen(null);
            setError(null);
          }}
          onRevoke={(reason) =>
            run(
              () => revokeDevice(open.device.id, reason),
              () => {
                setOpen(null);
                flash(`${open.device.name} was revoked. The screen shows that it was disconnected.`);
              },
            )
          }
        />
      ) : null}
      {region}
    </div>
  );
}

interface FormDialogProps {
  readonly pending: boolean;
  readonly error: string | null;
  readonly onClose: () => void;
}

function AddDialog(props: FormDialogProps & { onAdd: (name: string) => void }) {
  const [name, setName] = useState("Front till");
  return (
    <Dialog
      open
      title="Add a POS till"
      description="A device that takes orders at the counter. Each cashier sells what their own role allows. You get a one-time code to pair it."
      onClose={props.onClose}
      dismissOnBackdrop={false}
      footer={
        <>
          <Button onClick={props.onClose}>Cancel</Button>
          <Button variant="primary" pending={props.pending} pendingLabel="Adding…" onClick={() => props.onAdd(name)}>
            Add and get code
          </Button>
        </>
      }
    >
      <div className={styles.fields}>
        {props.error ? (
          <Notice tone="bad" live>
            {props.error}
          </Notice>
        ) : null}
        <Field label="Name" hint="For example Front till or Store counter." required>
          <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

function RenameDialog(props: FormDialogProps & { device: DeviceRow; onSave: (name: string) => void }) {
  const [name, setName] = useState(props.device.name);
  return (
    <Dialog
      open
      title={`Rename ${props.device.name}`}
      onClose={props.onClose}
      footer={
        <>
          <Button onClick={props.onClose}>Cancel</Button>
          <Button variant="primary" pending={props.pending} pendingLabel="Saving…" onClick={() => props.onSave(name)}>
            Save
          </Button>
        </>
      }
    >
      <div className={styles.fields}>
        {props.error ? (
          <Notice tone="bad" live>
            {props.error}
          </Notice>
        ) : null}
        <Field label="Name" required>
          <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

function RevokeDialog(props: FormDialogProps & { device: DeviceRow; onRevoke: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <Dialog
      open
      warning
      title={`Revoke ${props.device.name}?`}
      description="The device stops working at once and shows that a manager disconnected it. To use it again, add a new device."
      onClose={props.onClose}
      footer={
        <>
          <Button onClick={props.onClose}>Keep it</Button>
          <Button
            variant="danger-solid"
            pending={props.pending}
            pendingLabel="Revoking…"
            onClick={() => props.onRevoke(reason)}
          >
            Revoke
          </Button>
        </>
      }
    >
      <div className={styles.fields}>
        {props.error ? (
          <Notice tone="bad" live>
            {props.error}
          </Notice>
        ) : null}
        <Field label="Reason" hint="Recorded in the audit log." required>
          <Textarea value={reason} maxLength={300} rows={2} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}
