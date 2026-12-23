"use client";

import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CreditCard, Monitor, MonitorSmartphone, MoreVertical, Plus, Printer, Settings, Tablet, X } from "lucide-react";
import { Badge, Button, Dialog, Menu, Notice, SegmentedControl, useHoldPageScroll } from "@makola/ui";
import {
  addKitchenDisplay,
  addPosTerminal,
  newPairingCode,
  saveKitchenSettings,
  type DeviceActionResult,
} from "@/lib/admin/device-actions";
import { useAdminFlash } from "@/components/admin/AdminFlash";
import { PageHeader } from "@/components/admin/PageHeader";
import {
  ADD_FORM_ID,
  AddDisplayForm,
  AddTillForm,
  KioskGuide,
  MANAGE_FORM_ID,
  ManageForm,
  REVOKED_SHOWN_DAYS,
  RevokedList,
} from "./DeviceForms";
import { KitchenSettingsForm, SETTINGS_FORM_ID } from "./KitchenSettingsForm";
import { isTill, type DeviceRow, type KitchenSettings } from "./types";
import styles from "./devices.module.css";

/**
 * Admin → Devices (ADR-091, on the Kitchen displays design of ADR-063). One list of the
 * location's tills, Kitchen displays and Store packing displays (ADR-095), with a type
 * filter. Adding, managing, each outlet's display settings, revoked devices and the kiosk
 * guide open in the panel on the right. The page
 * is given only the devices the person may manage; every change is checked again by the
 * database. Printers are shown as "Soon" until printing is built (Phase 3b).
 */

type DeviceKind = "kds_display" | "pos_terminal";
type Filter = "all" | "tills" | "displays" | "printers";

export interface DevicesProps {
  readonly locationId: string;
  /** The outlets (Kitchen or Store) whose displays they manage, the Kitchen first. */
  readonly outlets: readonly { readonly id: string; readonly name: string; readonly code: string }[];
  /** They manage every kind of device here, not only displays. */
  readonly everyKind: boolean;
  readonly devices: readonly DeviceRow[];
  /** Each of those outlets' display settings. */
  readonly settings: readonly KitchenSettings[];
  /** The server's clock when the page was built: online status is judged against it. */
  readonly now: string;
  readonly timeZone: string;
  /** Where a Kitchen display pairs (admin host) and where a till pairs (pos host). */
  readonly pairUrls: Readonly<Record<DeviceKind, string>>;
}

type Panel =
  | { kind: "add"; device: DeviceKind; code?: string }
  | { kind: "manage"; id: string }
  | { kind: "settings"; outletId: string }
  | { kind: "revoked" }
  | { kind: "guide" }
  | null;
type Code = { name: string; device: DeviceKind; code: string; expiresAt: string } | null;

/** A device asks for news at least every 15 seconds; 90 seconds of silence means it is off or offline. */
const ONLINE_MS = 90_000;
const FILTERS: { value: Filter; label: ReactNode }[] = [
  { value: "all", label: "All" },
  { value: "tills", label: "Tills" },
  { value: "displays", label: "Displays" },
  {
    value: "printers",
    label: (
      <>
        Printers <span className={styles.soon}>Soon</span>
      </>
    ),
  },
];
const EMPTY: Record<Filter, { title: string; text: string }> = {
  all: { title: "No devices yet", text: "Add one, then enter its code on the device." },
  tills: { title: "No tills yet", text: "Add one, then enter its code on the till." },
  displays: { title: "No displays yet", text: "Add one, then enter its code on the screen." },
  printers: { title: "Printers are coming soon", text: "Printing is not built yet." },
};
const shows = (filter: Filter, d: DeviceRow) =>
  filter === "all" || (filter === "tills" ? isTill(d) : filter === "displays" && d.kind === "kds_display");

/** "Kitchen display" or "Store display": a screen at the Store outlet packs (ADR-095). */
const displayName = (code: string | undefined) => (code === "store" ? "Store display" : "Kitchen display");
/** The settings of an outlet's screens. */
const settingsName = (code: string | undefined) => (code === "store" ? "Store display settings" : "Kitchen settings");

function describe(d: DeviceRow, code: string | undefined): string {
  if (isTill(d)) return "POS till";
  if (d.kind !== "kds_display") return "Device";
  const mode = d.screen?.mode === "display" ? "Display only" : "Interactive";
  return `${displayName(code)} · ${mode} · ${d.screen?.layout === "list" ? "List" : "Board"}`;
}

function DeviceIcon({ device: d }: { device: DeviceRow }) {
  if (isTill(d)) return <CreditCard size={20} />;
  return d.screen?.mode === "display" ? <Monitor size={20} /> : <Tablet size={20} />;
}

function formatCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export function Devices(props: DevicesProps) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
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

  const listed = props.devices.filter((d) => shows(filter, d));
  const current = listed.filter((d) => d.status !== "revoked");
  const revoked = listed.filter((d) => d.status === "revoked");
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
  const codeOf = new Map(props.outlets.map((o) => [o.id, o.code]));
  const outletCode = (d: DeviceRow) => (d.division_location_id ? codeOf.get(d.division_location_id) : undefined);
  const codes = [...new Set(props.outlets.map((o) => o.code))];
  const s =
    panel?.kind === "settings" ? (props.settings.find((x) => x.division_location_id === panel.outletId) ?? null) : null;
  const alertBroken = (x: KitchenSettings) => x.alert_minutes !== null && !x.recipients.some((r) => r.has_email);
  const addDisplay = (code: string) => open({ kind: "add", device: "kds_display", code });
  const displayItems = codes.map((code) => ({
    label: displayName(code),
    icon: <Tablet size={18} />,
    onSelect: () => addDisplay(code),
  }));
  const showCode = (name: string, device: DeviceKind) => (r: DeviceActionResult) =>
    r.code ? setCode({ name, device, code: r.code, expiresAt: r.expiresAt ?? "" }) : null;
  const kindOf = (d: DeviceRow): DeviceKind => (isTill(d) ? "pos_terminal" : "kds_display");
  const added = (name: string, device: DeviceKind) => (r: DeviceActionResult) => {
    setPanel(null);
    if (r.error) flash(r.error, "bad");
    showCode(name, device)(r);
  };

  const panelOpen = panel !== null && (panel.kind !== "manage" || managed !== null);
  useHoldPageScroll(panelOpen);
  return (
    /* The panel opens in the space on the right; the rest of the page dims and rests
       while it is open. On narrow screens it slides over. */
    <div className={styles.workspace} data-panel={panelOpen || undefined}>
      <div className={styles.page} inert={panelOpen || undefined}>
        <PageHeader
          title="Devices"
          actions={
            <>
              {props.settings.map((x) => (
                <Button
                  key={x.division_location_id}
                  onClick={() => open({ kind: "settings", outletId: x.division_location_id })}
                >
                  <Settings size={16} aria-hidden="true" /> {settingsName(codeOf.get(x.division_location_id))}
                  {alertBroken(x) ? (
                    <span className={styles.countBad} aria-label="needs attention">
                      !
                    </span>
                  ) : null}
                </Button>
              ))}
              {props.everyKind ? (
                <Menu
                  label="Add device"
                  className={styles.addMenu}
                  trigger={
                    <>
                      <Plus size={16} aria-hidden="true" /> Add device
                    </>
                  }
                  items={[
                    {
                      label: "POS till",
                      icon: <CreditCard size={18} />,
                      onSelect: () => open({ kind: "add", device: "pos_terminal" }),
                    },
                    ...displayItems,
                    { label: "Printer (soon)", icon: <Printer size={18} />, disabled: true, onSelect: () => {} },
                  ]}
                />
              ) : codes.length > 1 ? (
                <Menu
                  label="Add display"
                  className={styles.addMenu}
                  trigger={
                    <>
                      <Plus size={16} aria-hidden="true" /> Add display
                    </>
                  }
                  items={displayItems}
                />
              ) : (
                <Button variant="primary" onClick={() => addDisplay(codes[0] ?? "kitchen")}>
                  <Plus size={16} aria-hidden="true" /> Add display
                </Button>
              )}
            </>
          }
        />

        <section className={styles.panel} aria-label="Devices">
          <div className={styles.bar}>
            {props.everyKind ? (
              <div className={styles.filter}>
                <SegmentedControl label="Type of device" options={FILTERS} value={filter} onChange={setFilter} />
              </div>
            ) : null}
            {filter === "printers" ? null : (
              <span className={styles.stat}>
                <span className={styles.dot} data-on={onlineCount > 0 || undefined} aria-hidden="true" />
                {onlineCount} of {current.length} online
              </span>
            )}
          </div>
          {current.length === 0 ? (
            <div className={styles.emptyState}>
              {filter === "printers" ? (
                <Printer size={28} aria-hidden="true" />
              ) : (
                <MonitorSmartphone size={28} aria-hidden="true" />
              )}
              <b>{EMPTY[props.everyKind ? filter : "displays"].title}</b>
              <span>{EMPTY[props.everyKind ? filter : "displays"].text}</span>
            </div>
          ) : (
            <ul className={styles.list}>
              {current.map((d) => {
                const st = status(d);
                return (
                  <li key={d.id} className={styles.row}>
                    <span className={styles.icon} aria-hidden="true">
                      <DeviceIcon device={d} />
                    </span>
                    <button
                      type="button"
                      className={styles.name}
                      aria-label={`Manage ${d.name}`}
                      onClick={() => open({ kind: "manage", id: d.id })}
                    >
                      <b>{d.name}</b>
                      <small>
                        {describe(d, outletCode(d))}
                        {props.outlets.filter((o) => o.code === outletCode(d)).length > 1 && d.outlet
                          ? ` · ${d.outlet}`
                          : ""}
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
                        { label: "Manage", onSelect: () => open({ kind: "manage", id: d.id }) },
                        ...(d.status === "pending_pairing"
                          ? [
                              {
                                label: d.pairing_expires_at ? "New code" : "Get a code",
                                onSelect: () => run(() => newPairingCode(d.id), showCode(d.name, kindOf(d))),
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
                Revoked devices{revokedRecently ? ` (${revokedRecently})` : ""}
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
              <p>
                On the {code.device === "pos_terminal" ? "till" : "screen"} for {code.name}, open
              </p>
              <p className={styles.url}>{props.pairUrls[code.device]}</p>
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
          description={describe(managed, outletCode(managed))}
          onClose={() => setPanel(null)}
          footer={
            managed.status !== "revoked" ? (
              <>
                <Button onClick={() => setPanel(null)}>Cancel</Button>
                <Button variant="primary" type="submit" form={MANAGE_FORM_ID} pending={pending} pendingLabel="Saving…">
                  Save changes
                </Button>
              </>
            ) : undefined
          }
        >
          <ManageForm
            device={managed}
            status={status(managed)}
            canEdit={managed.status !== "revoked"}
            pending={pending}
            error={error}
            clock={clock}
            onGuide={() => open({ kind: "guide" })}
            run={run}
            onCode={showCode(managed.name, kindOf(managed))}
            onClosed={(message) => {
              setPanel(null);
              flash(message);
            }}
          />
        </SidePanel>
      ) : null}

      {panel?.kind === "settings" && s ? (
        <SidePanel
          title={settingsName(codeOf.get(s.division_location_id))}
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
          <KitchenSettingsForm
            key={JSON.stringify(s)}
            settings={s}
            place={codeOf.get(s.division_location_id) === "store" ? "Store" : "Kitchen"}
            pending={pending}
            onBlocked={setSettingsBlocked}
            onSave={(input) =>
              run(
                () => saveKitchenSettings(s.division_location_id, input),
                () => {
                  setPanel(null);
                  flash(`${settingsName(codeOf.get(s.division_location_id))} saved.`);
                },
              )
            }
          />
        </SidePanel>
      ) : null}

      {panel?.kind === "revoked" ? (
        <SidePanel title="Revoked devices" onClose={() => setPanel(null)}>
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
          title={
            panel.device === "pos_terminal"
              ? "Add a POS till"
              : panel.code === "store"
                ? "Add a Store display"
                : "Add a display"
          }
          onClose={() => setPanel(null)}
          footer={
            <>
              <Button onClick={() => setPanel(null)}>Cancel</Button>
              <Button variant="primary" type="submit" form={ADD_FORM_ID} pending={pending} pendingLabel="Adding…">
                {panel.device === "pos_terminal" ? "Add till and get code" : "Add display and get code"}
              </Button>
            </>
          }
        >
          {panel.device === "pos_terminal" ? (
            <AddTillForm
              pairUrl={props.pairUrls.pos_terminal}
              pending={pending}
              error={error}
              onAdd={(name) => run(() => addPosTerminal(props.locationId, name), added(name, "pos_terminal"))}
            />
          ) : (
            <AddDisplayForm
              pairUrl={props.pairUrls.kds_display}
              outlets={props.outlets.filter((o) => o.code === (panel.code ?? "kitchen"))}
              pending={pending}
              error={error}
              onAdd={(outletId, name, setup) =>
                run(() => addKitchenDisplay(props.locationId, outletId, name, setup), added(name, "kds_display"))
              }
            />
          )}
        </SidePanel>
      ) : null}
      {region}
    </div>
  );
}

/** The page's panel on the right (ADR-063). */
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
