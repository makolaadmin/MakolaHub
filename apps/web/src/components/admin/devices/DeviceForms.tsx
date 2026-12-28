"use client";

import { useState } from "react";
import { Search, ShieldOff, X } from "lucide-react";
import { Button, ConfirmDialog, Field, Input, Notice, SegmentedControl, Select, Switch } from "@makola/ui";
import {
  deleteDevice,
  newPairingCode,
  renameDevice,
  revokeDevice,
  rotateDeviceToken,
  saveScreen,
  setKiosk,
  setTillSide,
  type DeviceActionResult,
  type DisplaySetup,
} from "@/lib/admin/device-actions";
import { isTablet, isTill, type DeviceRow, type TillSide } from "./types";
import styles from "./devices.module.css";

/** The forms of the panel on Devices (ADR-063, ADR-091): add a display, add a till, manage one device. */

type Mode = "interactive" | "display";
type Orientation = "auto" | "landscape" | "portrait";

export const ADD_FORM_ID = "add-device";
export const MANAGE_FORM_ID = "manage-device";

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

const ORIENTATION_OPTIONS: { value: Orientation; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "landscape", label: "Landscape" },
  { value: "portrait", label: "Portrait" },
];

const MODE_OPTIONS: { value: Mode; label: string }[] = [
  { value: "interactive", label: "Interactive" },
  { value: "display", label: "Display only" },
];

const SIDE_OPTIONS: { value: TillSide; label: string }[] = [
  { value: "order", label: "Order" },
  { value: "checkout", label: "Checkout" },
];

/** The side a till opens on at every sign-in; cashiers can still switch (ADR-097). */
function OpensOn(props: { value: TillSide; onChange: (side: TillSide) => void; disabled?: boolean }) {
  return (
    <div className={styles.toggleWide}>
      <Choice
        label="Opens on"
        value={props.value}
        onChange={props.onChange}
        options={SIDE_OPTIONS}
        disabled={props.disabled}
      />
    </div>
  );
}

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
   the orientation. Full screen and kiosk start on their defaults under More
   options. There is no layout choice: every display shows the board with day tabs (ADR-103). The pairing note sits above the footer's buttons. */
export function AddDisplayForm(props: {
  pairUrl: string;
  outlets: readonly { readonly id: string; readonly name: string }[];
  pending: boolean;
  onAdd: (outletId: string, name: string, setup: DisplaySetup) => void;
}) {
  const [name, setName] = useState("");
  const [outlet, setOutlet] = useState(props.outlets[0]?.id ?? "");
  const [mode, setMode] = useState<Mode>("interactive");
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
        props.onAdd(outlet, name.trim(), { mode, layout: "board", orientation, startFullscreen, kiosk });
      }}
    >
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

/** Add a POS till (M2.7): a name, and the side it opens on. A till belongs to the location, not to the Kitchen or the Store. */
export function AddTillForm(props: {
  pairUrl: string;
  pending: boolean;
  onAdd: (name: string, opensOn: TillSide) => void;
}) {
  const [name, setName] = useState("");
  const [opensOn, setOpensOn] = useState<TillSide>("order");
  return (
    <form
      id={ADD_FORM_ID}
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (!props.pending) props.onAdd(name.trim(), opensOn);
      }}
    >
      <Field label="Till name" required>
        <Input
          value={name}
          maxLength={60}
          required
          placeholder="e.g. Front till"
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <OpensOn value={opensOn} onChange={setOpensOn} />
      <p className={styles.hint}>
        You get a one-time code for <strong className={styles.hintStrong}>{props.pairUrl}</strong>.
      </p>
    </form>
  );
}

/** Add a stock tablet (ADR-156): a name is all. Who may use it follows from Staff. */
export function AddTabletForm(props: { pairUrl: string; pending: boolean; onAdd: (name: string) => void }) {
  const [name, setName] = useState("");
  return (
    <form
      id={ADD_FORM_ID}
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (!props.pending) props.onAdd(name.trim());
      }}
    >
      <Field label="Tablet name" required>
        <Input
          value={name}
          maxLength={60}
          required
          placeholder="e.g. Store room"
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <p className={styles.hint}>
        You get a one-time code for <strong className={styles.hintStrong}>{props.pairUrl}</strong>.
      </p>
    </form>
  );
}

/* Manage one device (ADR-063, ADR-091): no tabs, one scrolling form: the status, the name,
   for a Kitchen display what it can do and its screen, the details, then Revoke. Save changes in the panel's footer saves the
   form; the pairing and revoke buttons act at once, each with a confirmation. */
export function ManageForm(props: {
  device: DeviceRow;
  status: { label: string; tone: "good" | "warn" | "bad" | "neutral"; detail: string };
  canEdit: boolean;
  pending: boolean;
  clock: (iso: string | null, withDate?: boolean) => string;
  onGuide: () => void;
  run: (work: () => Promise<DeviceActionResult>, done?: (r: DeviceActionResult) => void) => void;
  onCode: (r: DeviceActionResult) => void;
  onClosed: (message: string) => void;
}) {
  const { device: d, canEdit, run } = props;
  // Only a Kitchen display has screen settings; a till has a name, the side it opens on and its pairing.
  const screen = d.screen;
  const noun = isTill(d) ? "till" : isTablet(d) ? "tablet" : "display";
  const Noun = noun[0]!.toUpperCase() + noun.slice(1);
  const [name, setName] = useState(d.name);
  const [opensOn, setOpensOn] = useState<TillSide>(d.opens_on ?? "order");
  const [mode, setMode] = useState<Mode>(screen?.mode ?? "interactive");
  // Kept as saved: the List view is gone (ADR-103), so the display ignores it.
  const layout = screen?.layout ?? "board";
  const [orientation, setOrientation] = useState<Orientation>(screen?.orientation ?? "auto");
  const [startFullscreen, setStartFullscreen] = useState(screen?.start_fullscreen ?? false);
  const [allowComplete, setAllowComplete] = useState(screen?.allow_complete ?? false);
  const [kiosk, setKioskOn] = useState(screen?.kiosk ?? false);
  const [reason, setReason] = useState("");
  const [revoking, setRevoking] = useState(false);
  const [asking, setAsking] = useState<"repair" | "delete" | "revoke" | null>(null);
  const neverPaired = d.status === "pending_pairing" && !d.paired_at;

  const save = () => {
    const renamed = name.trim() !== d.name;
    const screenChanged =
      screen !== null &&
      (mode !== screen.mode ||
        orientation !== screen.orientation ||
        startFullscreen !== screen.start_fullscreen ||
        allowComplete !== screen.allow_complete);
    const kioskChanged = screen !== null && kiosk !== screen.kiosk;
    const sideChanged = isTill(d) && opensOn !== d.opens_on;
    if (!renamed && !screenChanged && !kioskChanged && !sideChanged) {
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
        if (sideChanged) return setTillSide(d.id, opensOn);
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
      {d.status === "revoked" ? <Notice tone="info">This {noun} is revoked. It stays on record.</Notice> : null}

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
                  {screen ? "Pair new screen…" : "Pair again…"}
                </Button>
              )}
            </span>
          ) : null}
        </section>
      ) : null}

      {screen ? (
        <>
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
        </>
      ) : (
        <>
          <Field label={`${Noun} name`} required>
            <Input value={name} maxLength={60} required disabled={!canEdit} onChange={(e) => setName(e.target.value)} />
          </Field>
          {isTill(d) ? <OpensOn value={opensOn} onChange={setOpensOn} disabled={!canEdit} /> : null}
        </>
      )}

      <details className={styles.more}>
        <summary>Details</summary>
        <dl className={`${styles.facts} ${styles.moreBody}`}>
          {screen ? (
            <div>
              <dt>Can do</dt>
              <dd>
                {screen.mode === "display"
                  ? "Show the orders only"
                  : `Accept, Start, Ready${screen.allow_complete ? ", Serve" : ""}`}
              </dd>
            </div>
          ) : null}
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
            <dt>{Noun} ID</dt>
            <dd className={styles.mono}>{d.id}</dd>
          </div>
          <div>
            <dt>Signs in as</dt>
            <dd>
              {isTill(d)
                ? "Each cashier, with their own account"
                : isTablet(d)
                  ? "Each employee, with their PIN"
                  : "A display token, never a staff account"}
            </dd>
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
              placeholder={`Why revoke this ${noun}?`}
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
        title={screen ? `Pair ${d.name} to a new screen?` : `Pair ${d.name} again?`}
        confirmLabel="Get a code"
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setAsking(null);
          run(() => newPairingCode(d.id), props.onCode);
        }}
        body={
          !screen
            ? `It keeps its name. The ${noun} in use now stops at once, until a ${noun} enters the new code.`
            : "Same name and settings. The screen in use now stops at once, until a screen enters the new code."
        }
      />
      <ConfirmDialog
        open={asking === "delete"}
        title={`Delete ${d.name}?`}
        confirmLabel={`Delete ${noun}`}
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
            () => props.onClosed(`${d.name} was revoked. It shows that it was disconnected.`),
          );
        }}
        body={
          isTill(d)
            ? "The till stops taking orders at once."
            : isTablet(d)
              ? "The tablet stops working at once."
              : "The screen stops showing orders at once."
        }
      />
    </form>
  );
}

/** Revoked devices stay on record (orders, payments and the audit log point to them);
    the list shows the last 30 days, and a search finds older ones (ADR-063). */
export const REVOKED_SHOWN_DAYS = 30;

export function RevokedList(props: {
  devices: readonly DeviceRow[];
  now: number;
  clock: (iso: string | null) => string;
}) {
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
        <span className={styles.srOnly}>Search revoked devices</span>
        <input
          type="search"
          value={query}
          placeholder="Search revoked devices"
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {list.length === 0 ? (
        <p className={styles.hint}>
          {needle ? `No revoked device matches “${query.trim()}”.` : "None revoked in the last 30 days."}
        </p>
      ) : (
        <ul className={styles.revoked}>
          {list.map((d) => (
            <li key={d.id}>
              <b>{d.name}</b>
              <small className={styles.hint}>
                {isTill(d) ? "Till" : isTablet(d) ? "Stock tablet" : "Display"} · added {props.clock(d.created_at)} ·
                revoked {props.clock(d.revoked_at)}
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

export function KioskGuide() {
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
          Settings → Accessibility → <b>Guided Access</b>: turn it on and set a passcode. Open the display, triple-click
          the top (or side) button and tap Start. The passcode is needed to leave. Also set Settings → Display &amp;
          Brightness → Auto-Lock → Never.
        </span>
      </div>
      <div className={styles.card}>
        <b>Android</b>
        <span>
          Settings → Security → <b>App pinning</b> (on some phones under More security settings): turn it on with Ask
          for PIN before unpinning. Open the display, open Recent apps, tap the app icon and choose Pin. Set Display →
          Screen timeout to the longest option.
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
