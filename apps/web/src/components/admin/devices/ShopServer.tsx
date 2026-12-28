"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Server } from "lucide-react";
import { Badge, Button } from "@makola/ui";
import { formatCents, toCents } from "@makola/domain";
import {
  closeShopFlags,
  newPairingCode,
  retrySiteUploads,
  setShopServerStatus,
  setUpShopServer,
  type DeviceActionResult,
} from "@/lib/admin/device-actions";
import styles from "./devices.module.css";

/** One row of api.list_sites (ADR-133). */
export interface SiteRow {
  readonly id: string;
  readonly code: string;
  readonly status: "provisioning" | "active" | "suspended" | "retired";
  readonly location_id: string;
  readonly last_contact_at: string | null;
  readonly software_version: string | null;
  readonly waiting: number;
  readonly failures: number;
  readonly flags: number;
  readonly device_status: string | null;
}

/** One row of api.site_flags: what the online system asks a person to look at (ADR-045, ADR-157). */
export interface SiteFlag {
  readonly id: string;
  readonly kind: string;
  /** The product, or the person. */
  readonly name: string | null;
  readonly created_at: string;
  readonly detail: Readonly<Record<string, unknown>>;
}

function flagWords(flag: SiteFlag, clock: (iso: string | null) => string): { title: string; note: string } {
  const d = flag.detail;
  const at = (key: string) => clock(typeof d[key] === "string" ? (d[key] as string) : null);
  switch (flag.kind) {
    case "oversell":
      return { title: `${flag.name ?? "An item"} was oversold`, note: `Stock is ${String(d.on_hand ?? "below 0")}` };
    case "stale_price":
      return {
        title: `Order ${String(d.order ?? "")} used an old price`,
        note: `${String(d.item ?? "Item")} at ${formatCents(toCents(Number(d.price_cents ?? 0)))}, changed ${at("changed_at")}`,
      };
    case "permission_revoked":
      return { title: `${flag.name ?? "Someone"} worked after losing access`, note: at("at") };
    default:
      return { title: flag.name ?? "Something to check", note: clock(flag.created_at) };
  }
}

const IN_TOUCH_MS = 120_000;
const STATUS: Record<SiteRow["status"], { label: string; tone: "good" | "warn" | "neutral" }> = {
  provisioning: { label: "Setting up", tone: "warn" },
  active: { label: "Live", tone: "good" },
  suspended: { label: "Stopped", tone: "neutral" },
  retired: { label: "Retired", tone: "neutral" },
};

/** Admin → Devices → Shop server (Phase L, ADR-133): one row on the page; the rest is in the side panel. */
export function ShopServerRow(props: { site: SiteRow | null; canSetUp: boolean; onOpen: () => void }) {
  const status = props.site ? STATUS[props.site.status] : null;
  return (
    <section className={styles.panel} aria-label="Shop server">
      <div className={styles.bar}>
        <Server size={18} aria-hidden="true" />
        <h2>Shop server</h2>
        {status ? <Badge tone={status.tone}>{status.label}</Badge> : <Badge>Not set up</Badge>}
        {props.site?.flags ? <Badge tone="warn">{props.site.flags} to check</Badge> : null}
        <span className={styles.statusActions}>
          {props.site || props.canSetUp ? (
            <Button aria-label={props.site ? "Manage shop server" : "Set up shop server"} onClick={props.onOpen}>
              {props.site ? "Manage" : "Set up"}
            </Button>
          ) : (
            // Owner decision D-5: only the platform admin registers one.
            <span className={styles.hint}>The admin sets it up</span>
          )}
        </span>
      </div>
    </section>
  );
}

/**
 * The shop server's side panel: the location's own server, set up, paired and switched live
 * from here. While Phase L is on trial the shop still follows the outage plan (ADR-039).
 */
export function ShopServer(props: {
  locationId: string;
  locationCode: string;
  site: SiteRow | null;
  flags: readonly SiteFlag[];
  deviceId: string | null;
  canSetUp: boolean;
  now: string;
  clock: (iso: string | null) => string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const [now] = useState(() => Date.parse(props.now));
  const site = props.site;

  const run = (work: () => Promise<DeviceActionResult>) => {
    setError(null);
    start(async () => {
      const result = await work();
      if (!result.ok) {
        setError(result.error ?? "Something went wrong.");
        return;
      }
      if (result.code) setCode({ code: result.code, expiresAt: result.expiresAt ?? "" });
      router.refresh();
    });
  };

  const inTouch = site?.last_contact_at ? now - Date.parse(site.last_contact_at) < IN_TOUCH_MS : false;
  const paired = site?.device_status === "active";

  return (
    <div className={styles.manage}>
      {site ? (
        <dl className={styles.facts}>
          <div>
            <dt>Last contact</dt>
            <dd>{inTouch ? "Now" : site.last_contact_at ? props.clock(site.last_contact_at) : "Never"}</dd>
          </div>
          <div>
            <dt>Waiting to copy</dt>
            <dd>{site.waiting}</dd>
          </div>
          <div>
            <dt>Problems</dt>
            <dd data-bad={site.failures > 0 || undefined}>{site.failures}</dd>
          </div>
          <div>
            <dt>Version</dt>
            <dd>{site.software_version ?? "—"}</dd>
          </div>
        </dl>
      ) : null}

      {site && props.flags.length > 0 ? (
        <section className={styles.flags} aria-label="To check">
          <div className={styles.flagsHead}>
            <h3>To check</h3>
            <Button
              size="sm"
              disabled={pending}
              onClick={() =>
                run(() =>
                  closeShopFlags(
                    site.id,
                    props.flags.map((flag) => flag.id),
                  ),
                )
              }
            >
              All checked
            </Button>
          </div>
          <ul>
            {props.flags.map((flag) => {
              const words = flagWords(flag, props.clock);
              return (
                <li key={flag.id}>
                  <b>{words.title}</b>
                  <span>{words.note}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {code ? (
        <div className={styles.serverCode} role="status">
          <span>Run on the shop server</span>
          <code>makola-sync pair {code.code}</code>
          <code>makola-sync init</code>
          {code.expiresAt ? <span>Works once, until {props.clock(code.expiresAt)}</span> : null}
        </div>
      ) : null}

      {error ? (
        <p className={styles.serverError} role="alert">
          {error}
        </p>
      ) : null}

      <div className={styles.serverActions}>
        {!site && !props.canSetUp ? <p className={styles.hint}>Only the admin sets up a shop server.</p> : null}
        {!site && props.canSetUp ? (
          <Button
            variant="primary"
            disabled={pending}
            onClick={() => run(() => setUpShopServer(props.locationId, props.locationCode))}
          >
            Get pairing code
          </Button>
        ) : null}
        {/* A paired server that is out of touch may be broken or stolen: its replacement pairs with a
            new code, which also cuts the old one off. One that is in touch is never cut off here. */}
        {site && site.status !== "retired" && props.deviceId && (!paired || !inTouch) ? (
          <Button disabled={pending} onClick={() => run(() => newPairingCode(props.deviceId!))}>
            New pairing code
          </Button>
        ) : null}
        {site && (site.status === "provisioning" || site.status === "suspended") ? (
          <Button
            variant="primary"
            disabled={pending || !inTouch}
            title={inTouch ? undefined : "The server must be in touch to go live"}
            onClick={() => run(() => setShopServerStatus(site.id, "active"))}
          >
            Go live
          </Button>
        ) : null}
        {site?.status === "active" ? (
          <Button disabled={pending} onClick={() => run(() => setShopServerStatus(site.id, "suspended"))}>
            Stop
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** api.site_sync_status, read on the shop server itself (ADR-133). */
export interface SiteHealthRow {
  readonly state: "synced" | "catching_up" | "offline";
  readonly waiting: number;
  readonly failures: number;
  readonly last_success_at: string | null;
  readonly last_error: string | null;
}

const HEALTH: Record<SiteHealthRow["state"], { label: string; tone: "good" | "warn" | "bad" }> = {
  synced: { label: "Synced", tone: "good" },
  catching_up: { label: "Catching up", tone: "warn" },
  offline: { label: "No internet", tone: "bad" },
};

/**
 * On the shop server, the same section shows this server's own sync (the site health page,
 * ADR-133): when it last reached the online system, what waits, and what was refused, with
 * a way to send that again once the cause is fixed (devices.manage, checked by the database).
 */
export function SiteHealth(props: { health: SiteHealthRow; clock: (iso: string | null) => string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const h = props.health;
  const status = HEALTH[h.state];
  const retry = () =>
    start(async () => {
      const result = await retrySiteUploads();
      setNote(
        result.ok
          ? { text: `${result.retried ?? 0} sent again.`, bad: false }
          : { text: result.error ?? "Something went wrong.", bad: true },
      );
      router.refresh();
    });
  return (
    <section className={styles.panel} aria-label="Shop server">
      <div className={styles.bar}>
        <Server size={18} aria-hidden="true" />
        <h2>This shop server</h2>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <div className={styles.server}>
        <dl className={styles.serverFacts}>
          <div>
            <dt>Last sync</dt>
            <dd>{props.clock(h.last_success_at)}</dd>
          </div>
          <div>
            <dt>Waiting to send</dt>
            <dd>{h.waiting}</dd>
          </div>
          <div>
            <dt>Problems</dt>
            <dd data-bad={h.failures > 0 || undefined}>{h.failures}</dd>
          </div>
        </dl>
        {h.last_error ? <p className={styles.hint}>Last error: {h.last_error}</p> : null}
        {note ? (
          <p className={note.bad ? styles.serverError : styles.hint} role={note.bad ? "alert" : "status"}>
            {note.text}
          </p>
        ) : null}
        {h.failures > 0 ? (
          <div className={styles.serverActions}>
            <Button disabled={pending} onClick={retry}>
              Send again
            </Button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
