"use client";

import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  ClipboardList,
  CreditCard,
  LayoutGrid,
  Monitor,
  MonitorSmartphone,
  MoreVertical,
  Plus,
  Printer,
  Settings,
  Tablet,
  X,
} from "lucide-react";
import { Badge, Button, Dialog, Menu, useHoldPageScroll } from "@makola/ui";
import {
  addKitchenDisplay,
  addPosTerminal,
  addStockTablet,
  newPairingCode,
  saveKitchenSettings,
  type DeviceActionResult,
} from "@/lib/admin/device-actions";
import { useAdminFlash } from "@/components/admin/AdminFlash";
import { EmptyList } from "@/components/admin/EmptyList";
import { PageHeader } from "@/components/admin/PageHeader";
import {
  ADD_FORM_ID,
  AddDisplayForm,
  AddTabletForm,
  AddTillForm,
  KioskGuide,
  MANAGE_FORM_ID,
  ManageForm,
  REVOKED_SHOWN_DAYS,
  RevokedList,
} from "./DeviceForms";
import { KitchenSettingsForm, SETTINGS_FORM_ID } from "./KitchenSettingsForm";
import { ShopServer, ShopServerRow, SiteHealth, type SiteFlag, type SiteHealthRow, type SiteRow } from "./ShopServer";
import { isTablet, isTill, type DeviceRow, type KitchenSettings } from "./types";
import table from "../admin.module.css";
import styles from "./devices.module.css";
import { Pager } from "../Pager";
import { usePages } from "../usePages";
import { ViewTiles } from "../ViewTiles";

/**
 * Admin → Devices (ADR-091, on the Kitchen displays design of ADR-063). One list of the
 * location's tills, Kitchen displays, Store packing displays (ADR-095) and stock tablets (ADR-156), with a type
 * filter. Adding, managing, each outlet's display settings, revoked devices and the kiosk
 * guide open in the panel on the right. The page
 * is given only the devices the person may manage; every change is checked again by the
 * database. Printers are shown as "Soon" until printing is built (Phase 3b).
 */

type DeviceKind = "kds_display" | "pos_terminal" | "stock_tablet";
type Filter = "all" | "tills" | "displays" | "tablets" | "printers";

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
  /** Where each kind pairs: a display and a stock tablet on the admin host, a till on the pos host. */
  readonly pairUrls: Readonly<Record<DeviceKind, string>>;
  /** The location's shop server (ADR-133), for those who manage every device; null hides it. */
  readonly shopServer: {
    readonly locationCode: string;
    readonly site: SiteRow | null;
    readonly flags: readonly SiteFlag[];
    readonly deviceId: string | null;
    /** The platform admin, who alone registers a shop server (owner decision D-5). */
    readonly canSetUp: boolean;
  } | null;
  /** On a shop server: its own sync, in place of the registration above. */
  readonly siteHealth?: SiteHealthRow | null;
}

const NOUN: Record<DeviceKind, string> = { kds_display: "screen", pos_terminal: "till", stock_tablet: "tablet" };

type Panel =
  | { kind: "add"; device: DeviceKind; code?: string }
  | { kind: "manage"; id: string }
  | { kind: "settings"; outletId: string }
  | { kind: "revoked" }
  | { kind: "guide" }
  | { kind: "server" }
  | null;
type Code = { name: string; device: DeviceKind; code: string; expiresAt: string } | null;

/** A device asks for news at least every 15 seconds; 90 seconds of silence means it is off or offline. */
const ONLINE_MS = 90_000;
const FILTERS: { value: Filter; label: string; icon: ReactNode }[] = [
  { value: "all", label: "All", icon: <LayoutGrid /> },
  { value: "tills", label: "Tills", icon: <CreditCard /> },
  { value: "displays", label: "Displays", icon: <Monitor /> },
  { value: "tablets", label: "Stock tablets", icon: <ClipboardList /> },
  { value: "printers", label: "Printers", icon: <Printer /> },
];
const EMPTY: Record<Filter, string> = {
  all: "No devices yet",
  tills: "No tills yet",
  displays: "No displays yet",
  tablets: "No stock tablets yet",
  printers: "Printers are coming soon",
};
const shows = (filter: Filter, d: DeviceRow) =>
  filter === "all" ||
  (filter === "tills"
    ? isTill(d)
    : filter === "tablets"
      ? isTablet(d)
      : filter === "displays" && d.kind === "kds_display");

/** "Kitchen display" or "Store display": a screen at the Store outlet packs (ADR-095). */
const displayName = (code: string | undefined) => (code === "store" ? "Store display" : "Kitchen display");
/** The settings of an outlet's screens. */
const settingsName = (code: string | undefined) => (code === "store" ? "Store display settings" : "Kitchen settings");

/** What a device is and how it is set, a column each in the list. A till's mode is the side it opens on (ADR-097). */
function factsOf(d: DeviceRow, code: string | undefined): { type: string; mode?: string } {
  if (isTill(d)) return { type: "POS till", mode: d.opens_on === "checkout" ? "Checkout" : "Order" };
  if (isTablet(d)) return { type: "Stock tablet" };
  if (d.kind !== "kds_display") return { type: "Device" };
  return {
    type: displayName(code),
    mode: d.screen?.mode === "display" ? "Display only" : "Interactive",
  };
}

function DeviceIcon({ device: d }: { device: DeviceRow }) {
  if (isTill(d)) return <CreditCard size={20} />;
  if (isTablet(d)) return <ClipboardList size={20} />;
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
  const { rows: onPage, pager } = usePages(current, filter);

  const status = (d: DeviceRow): { label: string; tone: "good" | "warn" | "bad" | "neutral"; detail: string } => {
    if (d.status === "revoked") return { label: "Revoked", tone: "neutral", detail: clock(d.revoked_at) };
    if (d.status === "pending_pairing")
      return d.pairing_expires_at
        ? { label: "Waiting for code", tone: "warn", detail: `Code until ${clock(d.pairing_expires_at, false)}` }
        : { label: "Not paired", tone: "neutral", detail: "" };
    if (online(d)) return { label: "Online", tone: "good", detail: "" };
    // A stock tablet sleeps between tasks: silence from it is no fault.
    if (isTablet(d)) return { label: "Not in use", tone: "neutral", detail: "" };
    return { label: "Offline", tone: "bad", detail: d.last_seen_at ? `Seen ${clock(d.last_seen_at)}` : "Never seen" };
  };

  const managed = panel?.kind === "manage" ? (props.devices.find((d) => d.id === panel.id) ?? null) : null;
  const codeOf = new Map(props.outlets.map((o) => [o.id, o.code]));
  const outletCode = (d: DeviceRow) => (d.division_location_id ? codeOf.get(d.division_location_id) : undefined);
  const codes = [...new Set(props.outlets.map((o) => o.code))];
  // Two Kitchens, say: then the type alone does not tell whose screen it is.
  const manyOutlets = codes.length < props.outlets.length;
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
  const kindOf = (d: DeviceRow): DeviceKind =>
    isTill(d) ? "pos_terminal" : isTablet(d) ? "stock_tablet" : "kds_display";
  const added = (name: string, device: DeviceKind) => (r: DeviceActionResult) => {
    setPanel(null);
    if (r.error) flash(r.error, "bad");
    showCode(name, device)(r);
  };

  const onlineNow =
    filter === "printers" ? null : (
      <span className={styles.stat}>
        <span className={styles.dot} data-on={onlineCount > 0 || undefined} aria-hidden="true" />
        {onlineCount} of {current.length} online
      </span>
    );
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
                  <Settings size={16} aria-hidden="true" />{" "}
                  <span className={styles.fullWords}>{settingsName(codeOf.get(x.division_location_id))}</span>
                  <span className={styles.phoneWord}>
                    {codeOf.get(x.division_location_id) === "store" ? "Store" : "Kitchen"}
                    <span className="sr-only"> settings</span>
                  </span>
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
                    {
                      label: "Stock tablet",
                      icon: <ClipboardList size={18} />,
                      onSelect: () => open({ kind: "add", device: "stock_tablet" }),
                    },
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

        {props.everyKind ? (
          <ViewTiles
            label="Type of device"
            tiles={FILTERS.map((f) => ({
              ...f,
              count:
                f.value === "printers"
                  ? null
                  : props.devices.filter((d) => d.status !== "revoked" && shows(f.value, d)).length,
            }))}
            value={filter}
            onChange={setFilter}
            aside={onlineNow}
          />
        ) : null}

        <section className={styles.panel} aria-label="Devices">
          {props.everyKind ? null : <div className={styles.bar}>{onlineNow}</div>}
          {current.length === 0 ? (
            <EmptyList icon={filter === "printers" ? <Printer /> : <MonitorSmartphone />}>
              {EMPTY[props.everyKind ? filter : "displays"]}
            </EmptyList>
          ) : (
            <div className={styles.scroll}>
              <table className={`${table.table} ${styles.table}`} aria-label="Devices">
                <thead>
                  <tr>
                    <th scope="col">Device</th>
                    <th scope="col" className={styles.colType}>
                      Type
                    </th>
                    {manyOutlets ? (
                      <th scope="col" className={styles.colOutlet}>
                        Outlet
                      </th>
                    ) : null}
                    <th scope="col" className={styles.colMode}>
                      Mode
                    </th>
                    <th scope="col" className={styles.colKiosk}>
                      Kiosk
                    </th>
                    <th scope="col" className={styles.colStatus}>
                      Status
                    </th>
                    <th scope="col" className={styles.colSeen}>
                      Last seen
                    </th>
                    <th scope="col">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {onPage.map((d) => {
                    const st = status(d);
                    const facts = factsOf(d, outletCode(d));
                    const manage = () => open({ kind: "manage", id: d.id });
                    return (
                      <tr key={d.id} onClick={manage}>
                        <td>
                          <span className={styles.device}>
                            <span className={styles.icon} aria-hidden="true">
                              <DeviceIcon device={d} />
                            </span>
                            <button
                              type="button"
                              className={styles.name}
                              aria-label={`Manage ${d.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                manage();
                              }}
                            >
                              {d.name}
                            </button>
                          </span>
                        </td>
                        <td>{facts.type}</td>
                        {manyOutlets ? <td className={styles.colOutlet}>{d.outlet ?? "—"}</td> : null}
                        <td className={styles.colMode}>{facts.mode ?? "—"}</td>
                        <td className={styles.colKiosk}>{d.screen ? (d.screen.kiosk ? "On" : "Off") : "—"}</td>
                        <td>
                          <Badge tone={st.tone}>{st.label}</Badge>
                        </td>
                        <td className={styles.colSeen}>
                          {d.status !== "active"
                            ? "—"
                            : online(d)
                              ? "Now"
                              : d.last_seen_at
                                ? clock(d.last_seen_at)
                                : "Never"}
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <Menu
                            label={`Actions for ${d.name}`}
                            iconOnly
                            trigger={<MoreVertical size={16} />}
                            items={[
                              { label: "Manage", onSelect: manage },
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
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Pager {...pager} quiet />
          {revoked.length ? (
            <div className={styles.listFoot}>
              <button type="button" className={styles.inlineLink} onClick={() => open({ kind: "revoked" })}>
                Revoked devices{revokedRecently ? ` (${revokedRecently})` : ""}
              </button>
            </div>
          ) : null}
        </section>

        {props.siteHealth ? <SiteHealth health={props.siteHealth} clock={(iso) => clock(iso)} /> : null}
        {props.shopServer ? (
          <ShopServerRow
            site={props.shopServer.site}
            canSetUp={props.shopServer.canSetUp}
            onOpen={() => open({ kind: "server" })}
          />
        ) : null}

        {code ? (
          <Dialog
            open
            size="sm"
            title="Pairing code"
            description={code.name}
            onClose={() => setCode(null)}
            footer={
              <Button variant="primary" onClick={() => setCode(null)}>
                Done
              </Button>
            }
          >
            <div className={styles.codeBox}>
              <p className={styles.hint}>Open on the {NOUN[code.device]}</p>
              <p className={styles.url}>{props.pairUrls[code.device]}</p>
              <p className={styles.code} aria-label={`Code ${code.code.split("").join(" ")}`}>
                {formatCode(code.code)}
              </p>
              <p className={styles.hint}>Works once, until {clock(code.expiresAt, false)}</p>
            </div>
          </Dialog>
        ) : null}
      </div>

      {panelOpen ? <div className={styles.scrim} aria-hidden="true" onClick={() => setPanel(null)} /> : null}

      {managed ? (
        <SidePanel
          key={managed.id}
          title={managed.name}
          description={factsOf(managed, outletCode(managed)).type}
          onClose={() => setPanel(null)}
          error={error}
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
          error={error}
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

      {panel?.kind === "server" && props.shopServer ? (
        <SidePanel title="Shop server" description="On trial" onClose={() => setPanel(null)}>
          <ShopServer
            locationId={props.locationId}
            locationCode={props.shopServer.locationCode}
            site={props.shopServer.site}
            flags={props.shopServer.flags}
            deviceId={props.shopServer.deviceId}
            canSetUp={props.shopServer.canSetUp}
            now={props.now}
            clock={(iso) => clock(iso)}
          />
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
              : panel.device === "stock_tablet"
                ? "Add a stock tablet"
                : panel.code === "store"
                  ? "Add a Store display"
                  : "Add a display"
          }
          onClose={() => setPanel(null)}
          footer={
            <>
              <Button onClick={() => setPanel(null)}>Cancel</Button>
              <Button variant="primary" type="submit" form={ADD_FORM_ID} pending={pending} pendingLabel="Adding…">
                Add {panel.device === "kds_display" ? "display" : NOUN[panel.device]} and get code
              </Button>
            </>
          }
        >
          {panel.device === "pos_terminal" ? (
            <AddTillForm
              pairUrl={props.pairUrls.pos_terminal}
              pending={pending}
              onAdd={(name, opensOn) =>
                run(() => addPosTerminal(props.locationId, name, opensOn), added(name, "pos_terminal"))
              }
            />
          ) : panel.device === "stock_tablet" ? (
            <AddTabletForm
              pairUrl={props.pairUrls.stock_tablet}
              pending={pending}
              onAdd={(name) => run(() => addStockTablet(props.locationId, name), added(name, "stock_tablet"))}
            />
          ) : (
            <AddDisplayForm
              pairUrl={props.pairUrls.kds_display}
              outlets={props.outlets.filter((o) => o.code === (panel.code ?? "kitchen"))}
              pending={pending}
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
  /** Why the last change was refused: beside the buttons, always in view. */
  error?: string | null;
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
      {props.footer || props.error ? (
        <footer className={styles.sideFoot}>
          {props.error ? (
            <p className={styles.footError} role="alert">
              {props.error}
            </p>
          ) : null}
          {props.footer}
        </footer>
      ) : null}
    </aside>
  );
}
