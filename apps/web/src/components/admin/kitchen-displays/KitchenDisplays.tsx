"use client";

import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Monitor, MoreVertical, Plus, Search, Settings, ShieldOff, Tablet, X } from "lucide-react";
import {
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  Field,
  Input,
  Menu,
  Notice,
  OptionGroup,
  OptionTile,
  SegmentedControl,
  Select,
  Switch,
  useHoldPageScroll,
} from "@makola/ui";
import {
  addKitchenDisplay,
  deleteDevice,
  newPairingCode,
  renameDevice,
  revokeDevice,
  rotateDeviceToken,
  saveKitchenSettings,
  saveScreen,
  setKiosk,
  type DeviceActionResult,
  type DisplaySetup,
  type KitchenSettingsInput,
} from "@/lib/admin/device-actions";
import type { DeviceRow } from "@/components/admin/devices/DevicesManager";
import { useAdminFlash } from "@/components/admin/AdminFlash";
import { PageHeader } from "@/components/admin/PageHeader";
import styles from "./kitchen-displays.module.css";

/**
 * Admin → Kitchen displays (ADR-059, simplified by ADR-063). One list of the
 * Kitchen's screens. Add display, Manage, Kitchen settings, revoked screens and the
 * kiosk guide open in the panel on the right. Admin never shows the board. Without
 * devices.manage (location) or displays.manage (Kitchen outlet, ADR-064) the page is view only. Every change is checked again by the database.
 */

export interface KitchenSettings {
  readonly division_location_id: string;
  readonly auto_accept_online: boolean;
  readonly auto_accept_pos: boolean;
  readonly warning_minutes: number;
  readonly late_minutes: number;
  readonly scheduled_lead_minutes: number;
  /** On every screen of the Kitchen (0032). */
  readonly sound_on_new: boolean;
  readonly show_upcoming: boolean;
  readonly ready_visible_minutes: number;
  readonly alert_minutes: number | null;
  readonly recipients: readonly { readonly id: string; readonly name: string; readonly has_email: boolean }[];
  /** Only for those who can edit (staff email addresses). */
  readonly candidates: readonly { readonly id: string; readonly name: string; readonly email: string | null }[] | null;
  readonly can_edit: boolean;
}

export interface KitchenDisplaysProps {
  readonly locationId: string;
  readonly outlets: readonly { readonly id: string; readonly name: string }[];
  readonly devices: readonly DeviceRow[];
  readonly settings: KitchenSettings | null;
  /** The server's clock when the page was built: online status is judged against it. */
  readonly now: string;
  readonly canManage: boolean;
  readonly timeZone: string;
  readonly pairUrl: string;
}

type Mode = "interactive" | "display";
type Layout = "board" | "list";
type Orientation = "auto" | "landscape" | "portrait";
type Panel =
  | { kind: "add" }
  | { kind: "manage"; id: string }
  | { kind: "settings" }
  | { kind: "revoked" }
  | { kind: "guide" }
  | null;
type Code = { name: string; code: string; expiresAt: string } | null;

/** A screen fetches its board at least every 15 seconds; 90 seconds of silence means it is off or offline. */
const ONLINE_MS = 90_000;
const MODE_LABEL: Record<Mode, string> = { interactive: "Interactive", display: "Display only" };
const LAYOUT_LABEL: Record<Layout, string> = { board: "Board", list: "List" };
const MANAGE_FORM_ID = "manage-display";
const SETTINGS_FORM_ID = "kitchen-settings";

function formatCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export function KitchenDisplays(props: KitchenDisplaysProps) {
  const router = useRouter();
  const [panel, setPanel] = useState<Panel>(null);
  // run() reads the panel when its action ends: a problem shows in the open panel, else as a pop-up.
  const panelRef = useRef<Panel>(null);
  useEffect(() => {
    panelRef.current = panel;
  }, [panel]);
  const [code, setCode] = useState<Code>(null);
  const { flash, region } = useAdminFlash();
  const [settingsBlocked, setSettingsBlocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Read once on the server's clock: online status does not tick while the page is open.
  const [now] = useState(() => Date.parse(props.now));

  const clock = (iso: string | null, withDate = true) =>
    iso
      ? new Intl.DateTimeFormat("en-US", {
          timeZone: props.timeZone,
          ...(withDate ? { month: "short", day: "numeric" } : {}),
          hour: "numeric",
          minute: "2-digit",
        }).format(new Date(iso))
      : "never";

  /** Runs an action; on success shows a note and refreshes the page's data. */
  const run = (work: () => Promise<DeviceActionResult>, done?: (r: DeviceActionResult) => void) => {
    setError(null);
    start(async () => {
      const result = await work();
      if (!result.ok) {
        const message = result.error ?? "Something went wrong.";
        setError(message);
        if (!panelRef.current) flash(message, "bad");
        return;
      }
      done?.(result);
      router.refresh();
    });
  };

  const open = (next: Panel) => {
    setError(null);
    setPanel(next);
  };

  const current = props.devices.filter((d) => d.status !== "revoked");
  const revoked = props.devices.filter((d) => d.status === "revoked");
  const revokedRecently = revoked.filter(
    (d) => d.revoked_at !== null && now - Date.parse(d.revoked_at) < REVOKED_SHOWN_DAYS * 86_400_000,
  ).length;
  const online = (d: DeviceRow) =>
    d.status === "active" && d.last_seen_at !== null && now - Date.parse(d.last_seen_at) < ONLINE_MS;
  const onlineCount = current.filter(online).length;

  const status = (d: DeviceRow): { label: string; tone: "good" | "warn" | "bad" | "neutral"; detail: string } => {
    if (d.status === "revoked") return { label: "Revoked", tone: "neutral", detail: clock(d.revoked_at) };
    if (d.status === "pending_pairing")
      return d.pairing_expires_at
        ? { label: "Waiting for code", tone: "warn", detail: `Code until ${clock(d.pairing_expires_at, false)}` }
        : { label: "Not paired", tone: "neutral", detail: "" };
    if (online(d)) return { label: "Online", tone: "good", detail: "" };
    return { label: "Offline", tone: "bad", detail: d.last_seen_at ? `Seen ${clock(d.last_seen_at)}` : "Never seen" };
  };

  const managed = panel?.kind === "manage" ? (props.devices.find((d) => d.id === panel.id) ?? null) : null;
  const s = props.settings;
  const alertBroken = s !== null && s.alert_minutes !== null && !s.recipients.some((r) => r.has_email);
  const showCode = (name: string) => (r: DeviceActionResult) =>
    r.code ? setCode({ name, code: r.code, expiresAt: r.expiresAt ?? "" }) : null;

  const panelOpen = panel !== null && (panel.kind !== "manage" || managed !== null);
  useHoldPageScroll(panelOpen);
  return (
    /* One list of screens (ADR-063). Add display, Manage, Kitchen settings, revoked
       screens and the kiosk guide open in the space on the right; the rest of the
       page dims and rests while one is open. On narrow screens the panel slides over. */
    <div className={styles.workspace} data-panel={panelOpen || undefined}>
      <div className={styles.page} inert={panelOpen || undefined}>
        <PageHeader
          title="Kitchen displays"
          actions={
            <>
              {s ? (
                <Button onClick={() => open({ kind: "settings" })}>
                  <Settings size={16} aria-hidden="true" /> Kitchen settings
                  {alertBroken ? (
                    <span className={styles.countBad} aria-label="needs attention">
                      !
                    </span>
                  ) : null}
                </Button>
              ) : null}
              <Button
                variant="primary"
                disabled={!props.canManage}
                aria-describedby={props.canManage ? undefined : "kd-view-only"}
                onClick={() => open({ kind: "add" })}
              >
                <Plus size={16} aria-hidden="true" /> Add display
              </Button>
            </>
          }
        />

        {!props.canManage ? (
          <Notice tone="info">
            <span id="kd-view-only">
              View only. The Kitchen manager, the location manager or an admin adds and changes displays.
            </span>
          </Notice>
        ) : null}

        <section className={styles.panel} aria-label="Displays">
          <div className={styles.bar}>
            <span className={styles.stat}>
              <span className={styles.dot} data-on={onlineCount > 0 || undefined} aria-hidden="true" />
              {onlineCount} of {current.length} online
            </span>
          </div>
          {current.length === 0 ? (
            <div className={styles.emptyState}>
              <Monitor size={28} aria-hidden="true" />
              <b>No displays yet</b>
              <span>Add one, then enter its code on the kitchen screen.</span>
            </div>
          ) : (
            <ul className={styles.list}>
              {current.map((d) => {
                const st = status(d);
                const mode = d.screen?.mode ?? "interactive";
                return (
                  <li key={d.id} className={styles.row}>
                    <span className={styles.icon} aria-hidden="true">
                      {mode === "display" ? <Monitor size={20} /> : <Tablet size={20} />}
                    </span>
                    <button
                      type="button"
                      className={styles.name}
                      aria-label={`${props.canManage ? "Manage" : "View"} ${d.name}`}
                      onClick={() => open({ kind: "manage", id: d.id })}
                    >
                      <b>{d.name}</b>
                      <small>
                        {MODE_LABEL[mode]} · {LAYOUT_LABEL[d.screen?.layout ?? "board"]}
                        {props.outlets.length > 1 && d.outlet ? ` · ${d.outlet}` : ""}
                      </small>
                    </button>
                    <span className={styles.kiosk}>{d.screen?.kiosk ? <Badge tone="info">Kiosk on</Badge> : null}</span>
                    <span className={styles.state}>
                      <Badge tone={st.tone}>{st.label}</Badge>
                      {st.detail ? <small>{st.detail}</small> : null}
                    </span>
                    <Menu
                      label={`Actions for ${d.name}`}
                      iconOnly
                      trigger={<MoreVertical size={16} />}
                      items={[
                        {
                          label: props.canManage ? "Manage" : "View",
                          onSelect: () => open({ kind: "manage", id: d.id }),
                        },
                        ...(props.canManage && d.status === "pending_pairing"
                          ? [
                              {
                                label: d.pairing_expires_at ? "New code" : "Get a code",
                                onSelect: () => run(() => newPairingCode(d.id), showCode(d.name)),
                              },
                            ]
                          : []),
                      ]}
                    />
                  </li>
                );
              })}
            </ul>
          )}
          {revoked.length ? (
            <div className={styles.listFoot}>
              <button type="button" className={styles.inlineLink} onClick={() => open({ kind: "revoked" })}>
                Revoked displays{revokedRecently ? ` (${revokedRecently})` : ""}
              </button>
            </div>
          ) : null}
        </section>

        {code ? (
          <Dialog
            open
            title="Pairing code"
            onClose={() => setCode(null)}
            footer={
              <Button variant="primary" onClick={() => setCode(null)}>
                Done
              </Button>
            }
          >
            <div className={styles.codeBox}>
              <p>On the kitchen screen for {code.name}, open</p>
              <p className={styles.url}>{props.pairUrl}</p>
              <p>and enter</p>
              <p className={styles.code} aria-label={`Code ${code.code.split("").join(" ")}`}>
                {formatCode(code.code)}
              </p>
              <p className={styles.hint}>Works once, until {clock(code.expiresAt, false)}. It is not shown again.</p>
            </div>
          </Dialog>
        ) : null}
      </div>

      {panelOpen ? <div className={styles.scrim} aria-hidden="true" onClick={() => setPanel(null)} /> : null}

      {managed ? (
        <SidePanel
          key={managed.id}
          title={managed.name}
          description={MODE_LABEL[managed.screen?.mode ?? "interactive"]}
          onClose={() => setPanel(null)}
          footer={
            props.canManage && managed.status !== "revoked" ? (
              <>
                <Button onClick={() => setPanel(null)}>Cancel</Button>
                <Button variant="primary" type="submit" form={MANAGE_FORM_ID} pending={pending} pendingLabel="Saving…">
                  Save changes
                </Button>
              </>
            ) : undefined
          }
        >
          <Manage
            device={managed}
            status={status(managed)}
            canEdit={props.canManage && managed.status !== "revoked"}
            pending={pending}
            error={error}
            clock={clock}
            onGuide={() => open({ kind: "guide" })}
            run={run}
            onCode={showCode(managed.name)}
            onClosed={(message) => {
              setPanel(null);
              flash(message);
            }}
          />
        </SidePanel>
      ) : null}

      {panel?.kind === "settings" && s ? (
        <SidePanel
          title="Kitchen settings"
          onClose={() => setPanel(null)}
          footer={
            s.can_edit ? (
              <>
                <Button onClick={() => setPanel(null)}>Cancel</Button>
                <Button
                  variant="primary"
                  type="submit"
                  form={SETTINGS_FORM_ID}
                  pending={pending}
                  pendingLabel="Saving…"
                  disabled={settingsBlocked}
                >
                  Save settings
                </Button>
              </>
            ) : undefined
          }
        >
          {error ? (
            <Notice tone="bad" live>
              {error}
            </Notice>
          ) : null}
          <SettingsForm
            key={JSON.stringify(s)}
            settings={s}
            pending={pending}
            onBlocked={setSettingsBlocked}
            onSave={(input) =>
              run(
                () => saveKitchenSettings(s.division_location_id, input),
                () => {
                  setPanel(null);
                  flash("Kitchen settings saved.");
                },
              )
            }
          />
        </SidePanel>
      ) : null}

      {panel?.kind === "revoked" ? (
        <SidePanel title="Revoked displays" onClose={() => setPanel(null)}>
          <RevokedList devices={revoked} now={now} clock={clock} />
        </SidePanel>
      ) : null}

      {panel?.kind === "guide" ? (
        <SidePanel title="Kiosk mode and locking a tablet" onClose={() => setPanel(null)}>
          <KioskGuide />
        </SidePanel>
      ) : null}

      {panel?.kind === "add" ? (
        <SidePanel
          title="Add a display"
          onClose={() => setPanel(null)}
          footer={
            <>
              <Button onClick={() => setPanel(null)}>Cancel</Button>
              <Button variant="primary" type="submit" form={ADD_FORM_ID} pending={pending} pendingLabel="Adding…">
                Add display and get code
              </Button>
            </>
          }
        >
          <AddForm
            pairUrl={props.pairUrl}
            outlets={props.outlets}
            pending={pending}
            error={error}
            onAdd={(outletId, name, setup) =>
              run(
                () => addKitchenDisplay(props.locationId, outletId, name, setup),
                (r) => {
                  setPanel(null);
                  if (r.error) flash(r.error, "bad");
                  if (r.code) setCode({ name, code: r.code, expiresAt: r.expiresAt ?? "" });
                },
              )
            }
          />
        </SidePanel>
      ) : null}
      {region}
    </div>
  );
}

/* ── Building blocks ────────────────────────────────────────────────────── */

function SidePanel(props: {
  title: string;
  description?: string;
  footer?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
    return () => opener?.focus();
  }, []);
  return (
    <aside
      ref={ref}
      className={styles.sidePanel}
      aria-labelledby={titleId}
      aria-describedby={props.description ? descriptionId : undefined}
      onKeyDown={(event) => {
        if (event.key === "Escape") props.onClose();
      }}
    >
      <header className={styles.sideHead}>
        <div>
          <h2 id={titleId} className={styles.sideTitle}>
            {props.title}
          </h2>
          {props.description ? (
            <p id={descriptionId} className={styles.hint}>
              {props.description}
            </p>
          ) : null}
        </div>
        <button type="button" className={styles.sideClose} onClick={props.onClose} aria-label="Close">
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <div className={styles.sideBody}>{props.children}</div>
      {props.footer ? <footer className={styles.sideFoot}>{props.footer}</footer> : null}
    </aside>
  );
}

function Choice<T extends string>(props: {
  label: string;
  hint?: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  disabled?: boolean;
}) {
  return (
    <div className={styles.choice}>
      <span className={styles.choiceLabel} aria-hidden="true">
        {props.label}
      </span>
      {props.disabled ? (
        <span>{props.options.find((o) => o.value === props.value)?.label}</span>
      ) : (
        <SegmentedControl label={props.label} value={props.value} onChange={props.onChange} options={props.options} />
      )}
      {props.hint ? <p className={styles.hint}>{props.hint}</p> : null}
    </div>
  );
}

const LAYOUT_OPTIONS: { value: Layout; label: string }[] = [
  { value: "board", label: "Board" },
  { value: "list", label: "List" },
];
const ORIENTATION_OPTIONS: { value: Orientation; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "landscape", label: "Landscape" },
  { value: "portrait", label: "Portrait" },
];

const ADD_FORM_ID = "add-display";

const MODE_OPTIONS: { value: Mode; label: string }[] = [
  { value: "interactive", label: "Interactive" },
  { value: "display", label: "Display only" },
];

/** What the display can do: a side-by-side toggle (owner request, 2026-12-21). */
function ModeCards(props: { value: Mode; onChange: (m: Mode) => void; disabled?: boolean }) {
  return (
    <div className={styles.toggleWide}>
      <Choice
        label="What it can do"
        value={props.value}
        onChange={props.onChange}
        options={MODE_OPTIONS}
        disabled={props.disabled}
      />
    </div>
  );
}

/** Screen orientation with the board pictures and what the choice does. */
function OrientationField(props: { value: Orientation; onChange: (o: Orientation) => void; disabled?: boolean }) {
  return (
    <div className={styles.orientation}>
      <Choice
        label="Screen orientation"
        value={props.value}
        onChange={props.onChange}
        options={ORIENTATION_OPTIONS}
        disabled={props.disabled}
      />
      <OrientationPreview orientation={props.value} />
    </div>
  );
}

/** Small pictures of the board: three columns side by side, or stacked. */
function OrientationPreview({ orientation }: { orientation: Orientation }) {
  return (
    /* Both pictures always drawn, the one not chosen dimmed, so switching never
       changes the panel's height (owner request, 2026-12-22). */
    <div className={styles.preview} aria-hidden="true">
      <span className={`${styles.screen} ${styles.wide}`} data-off={orientation === "portrait" || undefined}>
        <i />
        <i />
        <i />
      </span>
      <span className={`${styles.screen} ${styles.tall}`} data-off={orientation === "landscape" || undefined}>
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}

/* Add a display (owner request, 2026-12-21; ADR-063): the name, what it can do and
   the orientation. Layout, full screen and kiosk start on their defaults under
   More options. The pairing note sits above the footer's buttons. */
function AddForm(props: {
  pairUrl: string;
  outlets: KitchenDisplaysProps["outlets"];
  pending: boolean;
  error: string | null;
  onAdd: (outletId: string, name: string, setup: DisplaySetup) => void;
}) {
  const [name, setName] = useState("");
  const [outlet, setOutlet] = useState(props.outlets[0]?.id ?? "");
  const [mode, setMode] = useState<Mode>("interactive");
  const [layout, setLayout] = useState<Layout>("board");
  const [orientation, setOrientation] = useState<Orientation>("auto");
  const [startFullscreen, setStartFullscreen] = useState(false);
  const [kiosk, setKioskOn] = useState(false);
  return (
    <form
      id={ADD_FORM_ID}
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (props.pending) return;
        props.onAdd(outlet, name.trim(), { mode, layout, orientation, startFullscreen, kiosk });
      }}
    >
      {props.error ? (
        <Notice tone="bad" live>
          {props.error}
        </Notice>
      ) : null}
      <Field label="Display name" required>
        <Input
          value={name}
          maxLength={60}
          required
          placeholder="e.g. Grill station"
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      {props.outlets.length > 1 ? (
        <Field label="Outlet" required>
          <Select value={outlet} onChange={(e) => setOutlet(e.target.value)}>
            {props.outlets.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <ModeCards value={mode} onChange={setMode} />
      <OrientationField value={orientation} onChange={setOrientation} />
      <details className={styles.more}>
        <summary>More options</summary>
        <div className={styles.moreBody}>
          <Choice label="Layout" value={layout} onChange={setLayout} options={LAYOUT_OPTIONS} />
          <Switch
            label="Start in full screen"
            checked={startFullscreen}
            onChange={(e) => setStartFullscreen(e.target.checked)}
          />
          <Switch label="Kiosk mode" checked={kiosk} onChange={(e) => setKioskOn(e.target.checked)} />
        </div>
      </details>
      <p className={styles.hint}>
        You get a one-time code for <strong className={styles.hintStrong}>{props.pairUrl}</strong>.
      </p>
    </form>
  );
}

/* Manage one display (ADR-063): no tabs, one scrolling form: the display, the screen,
   pairing, the details, then Revoke. Save changes in the panel's footer saves the
   form; the pairing and revoke buttons act at once, each with a confirmation. */
function Manage(props: {
  device: DeviceRow;
  status: { label: string; tone: "good" | "warn" | "bad" | "neutral"; detail: string };
  canEdit: boolean;
  pending: boolean;
  error: string | null;
  clock: (iso: string | null, withDate?: boolean) => string;
  onGuide: () => void;
  run: (work: () => Promise<DeviceActionResult>, done?: (r: DeviceActionResult) => void) => void;
  onCode: (r: DeviceActionResult) => void;
  onClosed: (message: string) => void;
}) {
  const { device: d, canEdit, run } = props;
  const screen = d.screen!;
  const [name, setName] = useState(d.name);
  const [mode, setMode] = useState<Mode>(screen.mode);
  const [layout, setLayout] = useState<Layout>(screen.layout);
  const [orientation, setOrientation] = useState<Orientation>(screen.orientation);
  const [startFullscreen, setStartFullscreen] = useState(screen.start_fullscreen);
  const [allowComplete, setAllowComplete] = useState(screen.allow_complete);
  const [kiosk, setKioskOn] = useState(screen.kiosk);
  const [reason, setReason] = useState("");
  const [revoking, setRevoking] = useState(false);
  const [asking, setAsking] = useState<"repair" | "delete" | "revoke" | null>(null);
  const neverPaired = d.status === "pending_pairing" && !d.paired_at;

  const save = () => {
    const renamed = name.trim() !== d.name;
    const screenChanged =
      mode !== screen.mode ||
      layout !== screen.layout ||
      orientation !== screen.orientation ||
      startFullscreen !== screen.start_fullscreen ||
      allowComplete !== screen.allow_complete;
    const kioskChanged = kiosk !== screen.kiosk;
    if (!renamed && !screenChanged && !kioskChanged) {
      props.onClosed("No changes to save.");
      return;
    }
    run(
      async () => {
        if (renamed) {
          const r = await renameDevice(d.id, name);
          if (!r.ok) return r;
        }
        if (screenChanged) {
          const r = await saveScreen(d.id, { mode, layout, orientation, startFullscreen, allowComplete });
          if (!r.ok) return r;
        }
        return kioskChanged ? setKiosk(d.id, kiosk) : { ok: true };
      },
      () => props.onClosed(`${name.trim() || d.name} saved.`),
    );
  };

  return (
    <form
      id={MANAGE_FORM_ID}
      className={styles.manage}
      onSubmit={(event) => {
        event.preventDefault();
        if (!props.pending && canEdit) save();
      }}
    >
      {props.error ? (
        <Notice tone="bad" live>
          {props.error}
        </Notice>
      ) : null}
      {d.status === "revoked" ? (
        <Notice tone="info">This display is revoked. It stays listed for the record.</Notice>
      ) : null}

      {/* One status row (owner request, 2026-12-22): the state and its detail on the left,
          what can be done about it on the right. */}
      {d.status !== "revoked" ? (
        <section className={styles.status} aria-label="Status">
          <span className={styles.statusState}>
            <span className={styles.statusDot} data-tone={props.status.tone} aria-hidden="true" />
            <span>
              <span className={styles.statusLabel}>{props.status.label}</span>
              {props.status.detail || (d.status === "active" && d.last_seen_at) ? (
                <span className={styles.statusDetail}>
                  {props.status.detail || `Seen ${props.clock(d.last_seen_at)}`}
                </span>
              ) : null}
            </span>
          </span>
          {canEdit ? (
            <span className={styles.statusActions}>
              {d.status === "pending_pairing" ? (
                <>
                  {neverPaired ? (
                    <button type="button" className={styles.textDanger} onClick={() => setAsking("delete")}>
                      Delete
                    </button>
                  ) : null}
                  <Button size="sm" onClick={() => run(() => newPairingCode(d.id), props.onCode)}>
                    {d.pairing_expires_at ? "New code" : "Get a code"}
                  </Button>
                </>
              ) : (
                <Button size="sm" onClick={() => setAsking("repair")}>
                  Pair new screen…
                </Button>
              )}
            </span>
          ) : null}
        </section>
      ) : null}

      <fieldset className={styles.section} disabled={!canEdit}>
        <legend className={styles.sectionHead}>Display</legend>
        <Field label="Display name" required>
          <Input value={name} maxLength={60} required onChange={(e) => setName(e.target.value)} />
        </Field>
        <ModeCards value={mode} onChange={setMode} disabled={!canEdit} />
        {/* Always in place (disabled for Display only), so the panel keeps its size. */}
        <Switch
          label="Serve orders from this screen"
          checked={mode === "interactive" && allowComplete}
          disabled={mode !== "interactive"}
          onChange={(e) => setAllowComplete(e.target.checked)}
        />
      </fieldset>

      <fieldset className={styles.section} disabled={!canEdit}>
        <legend className={styles.sectionHead}>Screen</legend>
        <Choice label="Layout" value={layout} onChange={setLayout} options={LAYOUT_OPTIONS} disabled={!canEdit} />
        <OrientationField value={orientation} onChange={setOrientation} disabled={!canEdit} />
        <Switch
          label="Start in full screen"
          checked={startFullscreen}
          onChange={(e) => setStartFullscreen(e.target.checked)}
        />
        <Switch label="Kiosk mode" checked={kiosk} onChange={(e) => setKioskOn(e.target.checked)} />
      </fieldset>
      <button type="button" className={styles.inlineLink} onClick={props.onGuide}>
        Lock the tablet
      </button>

      <details className={styles.more}>
        <summary>Details</summary>
        <dl className={`${styles.facts} ${styles.moreBody}`}>
          <div>
            <dt>Can do</dt>
            <dd>
              {screen.mode === "display"
                ? "Show the orders only"
                : `Accept, Start, Ready${screen.allow_complete ? ", Serve" : ""}`}
            </dd>
          </div>
          <div>
            <dt>Added</dt>
            <dd>{props.clock(d.created_at)}</dd>
          </div>
          <div>
            <dt>Last seen</dt>
            <dd>{d.last_seen_at ? props.clock(d.last_seen_at) : "Never"}</dd>
          </div>
          {d.revoked_at ? (
            <div>
              <dt>Revoked</dt>
              <dd>
                {props.clock(d.revoked_at)}: {d.revoke_reason}
              </dd>
            </div>
          ) : null}
          <div>
            <dt>Browser</dt>
            <dd>{d.user_agent ?? "Not paired yet"}</dd>
          </div>
          <div>
            <dt>Display ID</dt>
            <dd className={styles.mono}>{d.id}</dd>
          </div>
          <div>
            <dt>Signs in as</dt>
            <dd>A display token, never a staff account</dd>
          </div>
          {canEdit && d.status === "active" ? (
            <div>
              <dt>Token</dt>
              <dd>
                <button
                  type="button"
                  className={styles.textAction}
                  onClick={() =>
                    run(
                      () => rotateDeviceToken(d.id),
                      () => props.onClosed(`${d.name} gets a new token on its next request.`),
                    )
                  }
                >
                  Rotate token
                </button>
              </dd>
            </div>
          ) : null}
        </dl>
      </details>

      {/* Revoke as one quiet row, like checkout's coupon (owner request, 2026-12-22). */}
      {canEdit && !neverPaired ? (
        revoking ? (
          <div className={styles.revokeOpen} role="group" aria-label="Revoke access">
            <ShieldOff aria-hidden="true" />
            <input
              className={styles.revokeInput}
              value={reason}
              maxLength={300}
              placeholder="Why revoke this display?"
              aria-label="Reason for revoking"
              autoFocus
              onChange={(e) => setReason(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setRevoking(false);
                }
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (reason.trim()) setAsking("revoke");
                }
              }}
            />
            <button
              type="button"
              className={styles.revokeGo}
              disabled={!reason.trim()}
              onClick={() => setAsking("revoke")}
            >
              Revoke
            </button>
            <button
              type="button"
              className={styles.revokeClose}
              aria-label="Cancel revoking"
              onClick={() => setRevoking(false)}
            >
              <X aria-hidden="true" />
            </button>
          </div>
        ) : (
          <button type="button" className={styles.revokeRow} onClick={() => setRevoking(true)}>
            <ShieldOff aria-hidden="true" />
            Revoke access
          </button>
        )
      ) : null}

      <ConfirmDialog
        open={asking === "repair"}
        title={`Pair ${d.name} to a new screen?`}
        confirmLabel="Get a code"
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          run(() => newPairingCode(d.id), props.onCode);
        }}
        body="Same name and settings. The current screen works until the new one enters the code."
      />
      <ConfirmDialog
        open={asking === "delete"}
        title={`Delete ${d.name}?`}
        confirmLabel="Delete display"
        tone="danger"
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          run(
            () => deleteDevice(d.id),
            () => props.onClosed(`${d.name} was deleted.`),
          );
        }}
        body="It was never paired, so nothing refers to it. Its code stops working."
      />
      <ConfirmDialog
        open={asking === "revoke"}
        title={`Revoke ${d.name}?`}
        confirmLabel="Revoke"
        tone="danger"
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          run(
            () => revokeDevice(d.id, reason),
            () => props.onClosed(`${d.name} was revoked. The screen shows that it was disconnected.`),
          );
        }}
        body="The screen stops showing orders at once."
      />
    </form>
  );
}

function SettingsForm(props: {
  settings: KitchenSettings;
  pending: boolean;
  onBlocked: (blocked: boolean) => void;
  onSave: (s: KitchenSettingsInput) => void;
}) {
  const s = props.settings;
  const [warning, setWarning] = useState(String(s.warning_minutes));
  const [late, setLate] = useState(String(s.late_minutes));
  const [lead, setLead] = useState(String(s.scheduled_lead_minutes));
  const [alertOn, setAlertOn] = useState(s.alert_minutes !== null);
  const [alertMinutes, setAlertMinutes] = useState(String(s.alert_minutes ?? 5));
  const [recipients, setRecipients] = useState<ReadonlySet<string>>(new Set(s.recipients.map((r) => r.id)));
  const [soundOnNew, setSoundOnNew] = useState(s.sound_on_new);
  const [showUpcoming, setShowUpcoming] = useState(s.show_upcoming);
  const [readyMinutes, setReadyMinutes] = useState(String(s.ready_visible_minutes));
  const edit = s.can_edit;
  const candidates = s.candidates ?? [];
  const noEmail = s.recipients.filter((r) => !r.has_email);
  const toggle = (id: string) =>
    setRecipients((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const blocked = alertOn && recipients.size === 0;
  const { onBlocked } = props;
  useEffect(() => onBlocked(blocked), [blocked, onBlocked]);

  return (
    <form
      id={SETTINGS_FORM_ID}
      className={styles.settings}
      onSubmit={(event) => {
        event.preventDefault();
        if (!edit || blocked || props.pending) return;
        props.onSave({
          warningMinutes: Number(warning),
          lateMinutes: Number(late),
          scheduledLeadMinutes: Number(lead),
          alertMinutes: alertOn ? Number(alertMinutes) : null,
          alertRecipients: alertOn ? [...recipients] : [],
          soundOnNew,
          showUpcoming,
          readyMinutes: Number(readyMinutes),
        });
      }}
    >
      {!edit ? <p className={styles.barNote}>Only the Kitchen manager can change these.</p> : null}

      <div className={styles.block}>
        <h3>Ticket timers</h3>
        <div className={styles.numbers}>
          <Field label="Warning after (minutes)">
            <Input
              type="number"
              min={1}
              max={240}
              value={warning}
              disabled={!edit}
              onChange={(e) => setWarning(e.target.value)}
            />
          </Field>
          <Field label="Late after (minutes)">
            <Input
              type="number"
              min={2}
              max={480}
              value={late}
              disabled={!edit}
              onChange={(e) => setLate(e.target.value)}
            />
          </Field>
        </div>
      </div>

      <div className={styles.block}>
        <h3>On every screen</h3>
        <Switch
          label="Chime for new orders"
          checked={soundOnNew}
          disabled={!edit}
          onChange={(e) => setSoundOnNew(e.target.checked)}
        />
        <Switch
          label="Show scheduled orders"
          checked={showUpcoming}
          disabled={!edit}
          onChange={(e) => setShowUpcoming(e.target.checked)}
        />
        {showUpcoming ? (
          <div className={styles.short}>
            <Field label="How early (minutes)">
              <Input
                type="number"
                min={15}
                max={1440}
                value={lead}
                disabled={!edit}
                onChange={(e) => setLead(e.target.value)}
              />
            </Field>
          </div>
        ) : null}
        <div className={styles.short}>
          <Field label="Keep ready orders on screen (minutes)">
            <Input
              type="number"
              min={1}
              max={120}
              value={readyMinutes}
              disabled={!edit}
              onChange={(e) => setReadyMinutes(e.target.value)}
            />
          </Field>
        </div>
      </div>

      <div className={styles.block}>
        <h3>Missed-order alert</h3>
        <Switch
          label="Email staff when an order is not accepted"
          checked={alertOn}
          disabled={!edit}
          onChange={(e) => setAlertOn(e.target.checked)}
        />
        {alertOn ? (
          <>
            <div className={styles.short}>
              <Field label="Send after (minutes)">
                <Input
                  type="number"
                  min={1}
                  max={120}
                  value={alertMinutes}
                  disabled={!edit}
                  onChange={(e) => setAlertMinutes(e.target.value)}
                />
              </Field>
            </div>
            {edit ? (
              candidates.length ? (
                <OptionGroup
                  legend="Send to"
                  note={recipients.size ? `${recipients.size} chosen` : "Choose at least one"}
                  noteTone={recipients.size ? "neutral" : "bad"}
                >
                  {candidates.map((c) => (
                    <OptionTile
                      key={c.id}
                      type="checkbox"
                      label={c.name}
                      description={c.email ?? "No email address on file"}
                      checked={recipients.has(c.id)}
                      disabled={!c.email && !recipients.has(c.id)}
                      onChange={() => toggle(c.id)}
                    />
                  ))}
                </OptionGroup>
              ) : (
                <p className={styles.hint}>Nobody works in this Kitchen yet.</p>
              )
            ) : (
              <p className={styles.hint}>
                Sent to {s.recipients.length ? s.recipients.map((r) => r.name).join(", ") : "nobody yet"}.
              </p>
            )}
            {noEmail.length ? (
              <Notice tone="warn">
                No email address for {noEmail.map((r) => r.name).join(", ")}. Add one under Staff.
              </Notice>
            ) : null}
          </>
        ) : null}
      </div>
    </form>
  );
}

/** Revoked displays stay on record (orders, payments and the audit log point to them);
    the list shows the last 30 days, and a search finds older ones (ADR-063). */
const REVOKED_SHOWN_DAYS = 30;

function RevokedList(props: { devices: readonly DeviceRow[]; now: number; clock: (iso: string | null) => string }) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const since = props.now - REVOKED_SHOWN_DAYS * 86_400_000;
  const recent = (d: DeviceRow) => d.revoked_at !== null && Date.parse(d.revoked_at) >= since;
  const older = props.devices.filter((d) => !recent(d)).length;
  const list = needle
    ? props.devices.filter((d) => d.name.toLowerCase().includes(needle))
    : props.devices.filter(recent);
  return (
    <div className={styles.form}>
      <label className={styles.search}>
        <Search size={16} aria-hidden="true" />
        <span className={styles.srOnly}>Search revoked displays</span>
        <input
          type="search"
          value={query}
          placeholder="Search revoked displays"
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {list.length === 0 ? (
        <p className={styles.hint}>
          {needle ? `No revoked display matches “${query.trim()}”.` : "None revoked in the last 30 days."}
        </p>
      ) : (
        <ul className={styles.revoked}>
          {list.map((d) => (
            <li key={d.id}>
              <b>{d.name}</b>
              <small className={styles.hint}>
                Added {props.clock(d.created_at)} · revoked {props.clock(d.revoked_at)}
                {d.revoke_reason ? `: ${d.revoke_reason}` : ""}
              </small>
            </li>
          ))}
        </ul>
      )}
      {!needle && older ? (
        <p className={styles.hint}>
          {older} older {older === 1 ? "one is" : "ones are"} kept on record; search to find{" "}
          {older === 1 ? "it" : "them"}.
        </p>
      ) : null}
    </div>
  );
}

function KioskGuide() {
  return (
    <div className={styles.guide}>
      <p>
        <b>Kiosk mode</b> (per display) offers full screen on a tap, keeps the screen awake where the browser allows and
        turns off the long-press menu and pull-to-refresh. Browsers need a tap to go full screen, so after a reload the
        first tap returns to it. Staff hold the exit button for 3 seconds to leave full screen; orders keep updating.
      </p>
      <p>
        A web page cannot stop anyone from leaving the browser (Home gesture, app switcher, Esc). To lock the tablet
        itself, use the device&apos;s own setting:
      </p>
      <div className={styles.card}>
        <b>iPad</b>
        <span>
          Settings → Accessibility → <b>Guided Access</b>: turn it on and set a passcode. Open the kitchen screen,
          triple-click the top (or side) button and tap Start. The passcode is needed to leave. Also set Settings →
          Display &amp; Brightness → Auto-Lock → Never.
        </span>
      </div>
      <div className={styles.card}>
        <b>Android</b>
        <span>
          Settings → Security → <b>App pinning</b> (on some phones under More security settings): turn it on with Ask
          for PIN before unpinning. Open the kitchen screen, open Recent apps, tap the app icon and choose Pin. Set
          Display → Screen timeout to the longest option.
        </span>
      </div>
      <p className={styles.hint}>
        Stricter lockdown (a single-app device) needs a device-management service or a kiosk browser app, set up on the
        device, not in Makola. If the connection drops, the screen says so and reconnects by itself; it never asks for a
        new code because of a connection problem.
      </p>
    </div>
  );
}
