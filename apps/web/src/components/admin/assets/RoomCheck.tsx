"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRightLeft,
  Camera,
  CameraOff,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  ClipboardCheck,
  MoreHorizontal,
  PackageSearch,
  PackagePlus,
  ScanLine,
  TriangleAlert,
} from "lucide-react";
import { Badge, Button, ConfirmDialog, Input, Menu, Notice, QuantityStepper } from "@makola/ui";
import {
  checkParts,
  newScanKey,
  scanWords,
  type Check,
  type CheckLine,
  type ScanResult,
} from "@/lib/admin/asset-checks";
import type { CheckActionResult, RoomCount, RoomEnd, RoomScan } from "@/lib/admin/asset-check-request";
import {
  countRoomCheck,
  endRoomCheck,
  moveIntoRoomCheck,
  readRoomCheck,
  scanRoomCheck,
} from "@/lib/admin/asset-check-actions";
import adminStyles from "../admin.module.css";
import { EmptyList } from "../EmptyList";
import { PageHeader } from "../PageHeader";
import { ViewTiles } from "../ViewTiles";
import assetStyles from "./assets.module.css";
import { CheckCamera } from "./CheckCamera";
import styles from "./checks.module.css";

type Part = "toFind" | "found" | "extra" | "unknown";
type Said = { text: string; tone: "good" | "warn" | "bad" };
type Queued = { key: string; code?: string; assetId?: string };

export interface RoomCheckActions {
  readonly read: (id: string) => Promise<CheckActionResult<Check>>;
  readonly scan: (input: RoomScan) => Promise<CheckActionResult<ScanResult>>;
  readonly count: (input: RoomCount) => Promise<CheckActionResult>;
  readonly end: (input: RoomEnd) => Promise<CheckActionResult>;
}
const ADMIN: RoomCheckActions = { read: readRoomCheck, scan: scanRoomCheck, count: countRoomCheck, end: endRoomCheck };

const POLL_MS = 4000;
const RETRY_MS = 2000;

/**
 * One room check (ADR-108 A3, ADR-128). Labels are read by the camera or typed; each read
 * counts one piece. A scan waits in a queue until the database has it: a lost connection
 * sends it again with the same key, which the database answers with its first answer, so a
 * scan never counts twice. Others may check the same room: the list is read again every few
 * seconds while the check is open.
 */
export function RoomCheck({
  initial,
  timeZone,
  send = ADMIN,
  onBack,
}: {
  initial: Check;
  timeZone: string;
  /** What reads and changes the check: Admin's own actions, or the stock tablet's (ADR-156). */
  send?: RoomCheckActions;
  /** At the tablet, which has no pages: back to its list. Nothing there links into Admin. */
  onBack?: () => void;
}) {
  const [check, setCheck] = useState(initial);
  const [part, setPart] = useState<Part>("toFind");
  const [camera, setCamera] = useState(false);
  const [typed, setTyped] = useState("");
  const [said, setSaid] = useState<Said | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [ending, setEnding] = useState<"finished" | "given_up" | null>(null);
  const [endPending, setEndPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queue = useRef<Queued[]>([]);
  const running = useRef(false);

  const open = check.state === "open";
  const live = open && check.canCheck;
  const parts = checkParts(check.lines);
  const c = check.counts;
  const when = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat("en-US", {
          timeZone,
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }).format(new Date(iso))
      : "";

  const reload = useCallback(async () => {
    try {
      const result = await send.read(check.id);
      if (result.ok) setCheck(result.value);
    } catch {
      // Offline for a moment: the next poll reads it.
    }
  }, [check.id, send]);

  // Others check the same room; a check ended elsewhere stops here too.
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && !running.current) void reload();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [open, reload]);

  const drain = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      // Scans made while the list is read again wait for it, then go too.
      do {
        while (queue.current.length > 0) {
          const next = queue.current[0]!;
          let result: Awaited<ReturnType<RoomCheckActions["scan"]>>;
          try {
            result = await send.scan({
              checkId: check.id,
              scanKey: next.key,
              code: next.code,
              assetId: next.assetId,
            });
          } catch {
            // No answer: the same scan, with the same key, goes again shortly.
            setSaid({ text: "No connection. Trying again…", tone: "warn" });
            await new Promise((r) => setTimeout(r, RETRY_MS));
            continue;
          }
          queue.current.shift();
          if (next.assetId) {
            setBusy((b) => {
              const copy = new Set(b);
              copy.delete(next.assetId!);
              return copy;
            });
          }
          const words = result.ok ? scanWords(result.value) : { text: result.error, tone: "bad" as const };
          setSaid(words);
          if (next.code) navigator.vibrate?.(words.tone === "good" ? 40 : [60, 60, 60]);
        }
        await reload();
      } while (queue.current.length > 0);
    } finally {
      running.current = false;
    }
  }, [check.id, reload, send]);

  const scan = useCallback(
    (item: { code?: string; assetId?: string }) => {
      queue.current.push({ key: newScanKey(), ...item });
      if (item.assetId) setBusy((b) => new Set(b).add(item.assetId!));
      void drain();
    },
    [drain],
  );

  const onLabel = useCallback((code: string) => scan({ code }), [scan]);

  const submitTyped = (event: FormEvent) => {
    event.preventDefault();
    const code = typed.trim();
    if (!code) return;
    scan({ code });
    setTyped("");
  };

  const act = async (assetId: string, run: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    setBusy((b) => new Set(b).add(assetId));
    setError(null);
    try {
      const result = await run();
      if (!result.ok) setError(result.error);
    } catch {
      setError("No connection. Try again.");
    }
    await reload();
    setBusy((b) => {
      const copy = new Set(b);
      copy.delete(assetId);
      return copy;
    });
  };

  const count = (line: CheckLine, found: number) =>
    act(line.assetId, () => send.count({ checkId: check.id, assetId: line.assetId, found }));

  const moveHere = (line: CheckLine) =>
    act(line.assetId, () => moveIntoRoomCheck({ checkId: check.id, assetId: line.assetId, version: line.version }));

  const end = async () => {
    if (!ending) return;
    setEndPending(true);
    try {
      const result = await send.end({ id: check.id, how: ending });
      if (!result.ok) setError(result.error);
      else setCamera(false);
    } catch {
      setError("No connection. Try again.");
    }
    await reload();
    setEndPending(false);
    setEnding(null);
  };

  const lines = part === "toFind" ? parts.toFind : part === "found" ? parts.found : part === "extra" ? parts.extra : [];

  return (
    <div className={adminStyles.productsPage}>
      <PageHeader
        title={check.place.name}
        actions={
          live ? (
            <>
              <Menu
                label="More actions for this check"
                iconOnly
                trigger={<MoreHorizontal aria-hidden="true" />}
                items={[{ label: "Give up…", tone: "danger", onSelect: () => setEnding("given_up") }]}
              />
              <Button
                variant="primary"
                icon={<ClipboardCheck size={16} aria-hidden="true" />}
                onClick={() => setEnding("finished")}
              >
                Finish check
              </Button>
            </>
          ) : null
        }
      >
        <p className={assetStyles.lead}>
          {onBack ? (
            <button type="button" className={assetStyles.back} onClick={onBack}>
              <ArrowLeft aria-hidden="true" />
              Room checks
            </button>
          ) : (
            <Link href="/assets/checks" className={assetStyles.back}>
              <ArrowLeft aria-hidden="true" />
              Room checks
            </Link>
          )}
          {" · "}
          {open
            ? `Started ${when(check.startedAt)}${check.startedBy ? ` by ${check.startedBy}` : ""}`
            : check.state === "given_up"
              ? `Given up ${when(check.finishedAt)}${check.finishedBy ? ` by ${check.finishedBy}` : ""}`
              : `Finished ${when(check.finishedAt)}${check.finishedBy ? ` by ${check.finishedBy}` : ""}`}
        </p>
      </PageHeader>

      {error ? (
        <Notice tone="bad" live>
          {error}
        </Notice>
      ) : null}

      <section className={adminStyles.productsCard} aria-label="Scan">
        <div className={styles.scanner}>
          <div className={styles.tally}>
            <span className={styles.tallyNumber}>
              {c.found} of {c.listed}
            </span>
            <span className={styles.muted}>found</span>
          </div>
          <div className={styles.bar} aria-hidden="true">
            <div
              className={styles.barFill}
              style={{ width: `${c.listed ? Math.min(100, (c.found / c.listed) * 100) : 0}%` }}
            />
          </div>

          {live ? (
            <>
              {camera ? <CheckCamera onLabel={onLabel} /> : null}
              <div className={styles.scanActions}>
                <Button
                  icon={camera ? <CameraOff size={16} aria-hidden="true" /> : <Camera size={16} aria-hidden="true" />}
                  onClick={() => setCamera((on) => !on)}
                >
                  {camera ? "Stop camera" : "Scan labels"}
                </Button>
                <form className={styles.typed} onSubmit={submitTyped}>
                  <Input
                    aria-label="Type a label"
                    placeholder="Type a label, e.g. A-0042"
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    maxLength={200}
                  />
                  <Button type="submit" icon={<ScanLine size={16} aria-hidden="true" />}>
                    Add
                  </Button>
                </form>
              </div>
              <p className={styles.said} role="status" aria-label="Last scan" data-tone={said?.tone}>
                {said ? (
                  <>
                    {said.tone === "good" ? (
                      <CircleCheck aria-hidden="true" />
                    ) : said.tone === "warn" ? (
                      <TriangleAlert aria-hidden="true" />
                    ) : (
                      <CircleAlert aria-hidden="true" />
                    )}
                    {said.text}
                  </>
                ) : (
                  "Scan a label to count it."
                )}
              </p>
            </>
          ) : null}
        </div>
      </section>

      <ViewTiles
        label="Show"
        value={part}
        onChange={setPart}
        tiles={[
          {
            value: "toFind",
            label: open ? "To find" : "Missing",
            icon: <PackageSearch aria-hidden="true" />,
            count: parts.toFind.length,
          },
          { value: "found", label: "Found", icon: <CircleCheck aria-hidden="true" />, count: parts.found.length },
          { value: "extra", label: "Extra", icon: <PackagePlus aria-hidden="true" />, count: parts.extra.length },
          { value: "unknown", label: "Unknown", icon: <CircleHelp aria-hidden="true" />, count: check.codes.length },
        ]}
      />

      <section className={adminStyles.productsCard} aria-label="Assets">
        {part === "unknown" ? (
          check.codes.length === 0 ? (
            <EmptyList icon={<CircleHelp />}>No unknown labels</EmptyList>
          ) : (
            <ul className={styles.codes}>
              {check.codes.map((code) => (
                <li key={code.code}>
                  <span className={styles.code}>{code.code}</span>
                  <span className={styles.muted}>{when(code.seenAt)}</span>
                </li>
              ))}
            </ul>
          )
        ) : lines.length === 0 ? (
          <EmptyList icon={part === "found" ? <CircleCheck /> : part === "extra" ? <PackagePlus /> : <PackageSearch />}>
            {part === "toFind"
              ? open
                ? "Everything listed is found"
                : "Nothing missing"
              : part === "found"
                ? "Nothing found yet"
                : "Nothing extra"}
          </EmptyList>
        ) : (
          <ul className={styles.lines}>
            {lines.map((line) => (
              <LineRow
                key={line.assetId}
                line={line}
                part={part}
                live={live}
                linked={!onBack}
                canMove={check.canMove && open}
                busy={busy.has(line.assetId)}
                onTick={() => scan({ assetId: line.assetId })}
                onCount={(n) => count(line, n)}
                onMove={() => moveHere(line)}
              />
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={ending === "finished"}
        title="Finish this check?"
        body={
          c.missing > 0
            ? `${c.missing} ${c.missing === 1 ? "asset was" : "assets were"} not found. Each one's history will say so.`
            : "Everything listed was found."
        }
        confirmLabel="Finish check"
        pending={endPending}
        pendingLabel="Finishing…"
        onConfirm={end}
        onCancel={() => setEnding(null)}
      />
      <ConfirmDialog
        open={ending === "given_up"}
        title="Give up this check?"
        body="What it found will not count in any asset's history."
        confirmLabel="Give up"
        tone="danger"
        pending={endPending}
        pendingLabel="Giving up…"
        onConfirm={end}
        onCancel={() => setEnding(null)}
      />
    </div>
  );
}

function LineRow({
  line,
  part,
  live,
  linked,
  canMove,
  busy,
  onTick,
  onCount,
  onMove,
}: {
  line: CheckLine;
  part: Exclude<Part, "unknown">;
  live: boolean;
  /** Its name opens its page in Admin. */
  linked: boolean;
  canMove: boolean;
  busy: boolean;
  onTick: () => void;
  onCount: (found: number) => void;
  onMove: () => void;
}) {
  const group = line.expected > 1 || line.quantity > 1;
  return (
    <li className={styles.line}>
      <div>
        <p className={styles.lineName}>
          {linked ? <Link href={`/assets/${line.assetId}`}>{line.name}</Link> : line.name}
        </p>
        <p className={styles.lineMeta}>
          <span className={styles.tag}>{line.tag}</span>
          {line.category ? <span>{line.category}</span> : null}
          {part === "extra" ? (
            line.movedHere ? (
              <Badge tone="good">Moved here</Badge>
            ) : (
              <span>
                {line.elsewhere
                  ? "At another location"
                  : line.listedPlace
                    ? `Listed in ${line.listedPlace}`
                    : "No place listed"}
              </span>
            )
          ) : null}
          {line.listedHere && part !== "extra" ? <span>Moved here during the check</span> : null}
          {line.byHand && line.found > 0 ? <span>Ticked by hand</span> : null}
        </p>
      </div>
      <div className={styles.lineActions}>
        {live && part !== "extra" && group ? (
          <>
            <QuantityStepper
              label={`Found of ${line.name}`}
              value={line.found}
              min={0}
              max={99999}
              onChange={onCount}
            />
            <span className={styles.muted}>of {line.expected}</span>
            {line.found < line.expected ? (
              <Button size="sm" disabled={busy} onClick={() => onCount(line.expected)}>
                All here
              </Button>
            ) : null}
          </>
        ) : (
          <span className={styles.pieces}>
            {group || part === "extra" ? `${line.found}${part === "extra" ? "" : ` of ${line.expected}`}` : null}
          </span>
        )}
        {live && part === "toFind" && !group ? (
          <Button size="sm" disabled={busy} icon={<CircleCheck size={16} aria-hidden="true" />} onClick={onTick}>
            Found
          </Button>
        ) : null}
        {live && part === "found" && !group ? (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => onCount(0)}>
            Not here
          </Button>
        ) : null}
        {part === "extra" && canMove && !line.movedHere ? (
          <Button size="sm" disabled={busy} icon={<ArrowRightLeft size={16} aria-hidden="true" />} onClick={onMove}>
            Move here
          </Button>
        ) : null}
      </div>
    </li>
  );
}
