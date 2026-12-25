"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Server } from "lucide-react";
import { Badge, Button } from "@makola/ui";
import {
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

const IN_TOUCH_MS = 120_000;
const STATUS: Record<SiteRow["status"], { label: string; tone: "good" | "warn" | "neutral" }> = {
  provisioning: { label: "Setting up", tone: "warn" },
  active: { label: "Live", tone: "good" },
  suspended: { label: "Stopped", tone: "neutral" },
  retired: { label: "Retired", tone: "neutral" },
};

/**
 * Admin → Devices → Shop server (Phase L, ADR-133): the location's own server, set up,
 * paired and switched live from here. While Phase L is on trial the shop still follows
 * the outage plan (ADR-039), and the words say so.
 */
export function ShopServer(props: {
  locationId: string;
  locationCode: string;
  site: SiteRow | null;
  deviceId: string | null;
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
  const status = site ? STATUS[site.status] : null;
  const paired = site?.device_status === "active";

  return (
    <section className={styles.panel} aria-label="Shop server">
      <div className={styles.bar}>
        <Server size={18} aria-hidden="true" />
        <h2>Shop server</h2>
        {status ? <Badge tone={status.tone}>{status.label}</Badge> : <Badge>Not set up</Badge>}
      </div>
      <div className={styles.server}>
        <p className={styles.hint}>
          A small computer at the shop that runs the tills and screens on the shop&apos;s own network and keeps the
          online system up to date. It is on trial: if the internet goes down, the shop still follows the outage plan.
        </p>

        {site ? (
          <dl className={styles.serverFacts}>
            <div>
              <dt>Contact</dt>
              <dd>{inTouch ? "In touch" : `Last in touch ${props.clock(site.last_contact_at)}`}</dd>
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

        {code ? (
          <div className={styles.serverCode} role="status">
            <span>Pairing code</span>
            <strong>{code.code}</strong>
            <span>
              On the shop server, run <code>makola-sync pair {code.code}</code>, then <code>makola-sync init</code>.
              {code.expiresAt ? ` The code works until ${props.clock(code.expiresAt)}.` : null}
            </span>
          </div>
        ) : null}

        {error ? (
          <p className={styles.serverError} role="alert">
            {error}
          </p>
        ) : null}

        <div className={styles.serverActions}>
          {!site ? (
            <Button
              variant="primary"
              disabled={pending}
              onClick={() => run(() => setUpShopServer(props.locationId, props.locationCode))}
            >
              Set up shop server
            </Button>
          ) : null}
          {site && site.status !== "retired" && props.deviceId && !paired ? (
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
              Stop the shop server
            </Button>
          ) : null}
        </div>
      </div>
    </section>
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
