"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { Bell, BellOff, History, List, Maximize, Printer } from "lucide-react";
import { subscribePublicSignals, type SignalSubscription } from "@makola/auth/realtime";
import { deviceBoard, deviceMove, devicePick, deviceStart, forgetScreen } from "@/lib/kds/actions";
import { boardDays } from "@/lib/kds/days";
import { displayWords, withPicks } from "@/lib/kds/packing";
import { stepSize, TEXT_SIZES, useRemembered } from "@/lib/kds/prefs";
import { toMake } from "@/lib/kds/ticket";
import { amountWords } from "@/lib/catalogue/pieces";
import type { BoardResult, KdsBoard, KdsItem, KdsTicket as Ticket, MoveResult } from "@/lib/kds/types";
import { KdsDialog } from "./KdsDialog";
import { KdsTicket, type Move } from "./KdsTicket";
import styles from "./kds.module.css";

/**
 * The Kitchen display (M2.6, simplified in ADR-059): a screen of its own, paired
 * with a code; Admin only configures it. Pending · Preparing · Ready for the day
 * chosen in the top bar: Today, Tomorrow and the two days after (ADR-103). Orders
 * scheduled for later on that day wait under Pending. A screen at the Store outlet is the Store's packing display (ADR-095):
 * New · Packing · Packed, with a tick per line. Signals carry no data: a signal, a 15-second poll or a reconnect
 * refetches the whole board, keyed by group id, so duplicate or out-of-order
 * signals never duplicate a ticket (LOCAL_HARDWARE §7.4). Actions send the
 * version shown and are disabled while offline; they are never queued (ADR-039).
 */

export interface KdsAppProps {
  readonly initial: BoardResult;
  readonly realtime: { readonly url: string; readonly publishableKey: string };
}

type Connection = "connected" | "degraded" | "offline";
type Lane = "pending" | "preparing" | "ready";

const noChanges = () => () => undefined;

const POLL_MS = 15_000;
const LANE_IDS: readonly Lane[] = ["pending", "preparing", "ready"];

function laneOf(t: Ticket): Lane | "scheduled" {
  if (t.status === "held") return "scheduled";
  if (t.status === "preparing") return "preparing";
  if (t.status === "ready" || t.status === "completed") return "ready";
  return "pending";
}

/** A short two-note chime, made in the browser (no audio file). */
function chime(context: AudioContext | null) {
  if (!context) return;
  const start = context.currentTime;
  for (const [i, frequency] of [880, 1175].entries()) {
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start + i * 0.18);
    gain.gain.exponentialRampToValueAtTime(0.4, start + i * 0.18 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + i * 0.18 + 0.35);
    osc.connect(gain).connect(context.destination);
    osc.start(start + i * 0.18);
    osc.stop(start + i * 0.18 + 0.4);
  }
}

function since(seconds: number): string {
  if (seconds < 60) return `${Math.max(0, Math.floor(seconds))} s`;
  return `${Math.floor(seconds / 60)} min`;
}

export function KdsApp({ initial, realtime }: KdsAppProps) {
  const [board, setBoard] = useState<KdsBoard | null>(initial.kind === "board" ? initial.board : null);
  const [gone, setGone] = useState<"revoked" | "unpaired" | null>(
    initial.kind === "revoked" || initial.kind === "unpaired" ? initial.kind : null,
  );
  const [connection, setConnection] = useState<Connection>(initial.kind === "error" ? "offline" : "connected");
  const [live, setLive] = useState(false);
  // The first render uses the board's server time, so server and browser render the same text.
  const [lastOk, setLastOk] = useState<number>(() =>
    initial.kind === "board" ? Date.parse(initial.board.server_now) : 0,
  );
  const [now, setNow] = useState<number>(() => (initial.kind === "board" ? Date.parse(initial.board.server_now) : 0));
  const [started, setStarted] = useState(false);
  // False in the server's page: a tap on "Tap to start" before the scripts load would be lost.
  const ready = useSyncExternalStore(
    noChanges,
    () => true,
    () => false,
  );
  // The chosen day tab, by date; null is Today (and a tab that has passed falls back to it).
  const [dayChosen, setDayChosen] = useState<string | null>(null);
  const [tab, setTab] = useState<Lane>("pending");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const [toast, setToast] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const [muted, setMuted] = useState(false);
  const [portrait, setPortrait] = useState(false);
  const [isFull, setIsFull] = useState(false);
  const holdRef = useRef<number | null>(null);
  // Each screen keeps its own text size. To make is a dialog now, so it opens closed (ADR-103).
  const [sizeText, setSizeText] = useRemembered("mk-kds-text", "1");
  const [totalsOpen, setTotalsOpen] = useState(false);
  const size = TEXT_SIZES.find((s) => String(s) === sizeText) ?? 1;

  const boardRef = useRef<KdsBoard | null>(board);
  // Server clock minus device clock: timers use the server's time (no device clock drift).
  const [initialOffset] = useState(() =>
    initial.kind === "board" ? Date.parse(initial.board.server_now) - Date.now() : 0,
  );
  const offsetRef = useRef(initialOffset);
  const seenRef = useRef<Set<string>>(new Set(board?.groups.map((g) => g.id) ?? []));
  const missedRef = useRef(0);
  const offlineRef = useRef(initial.kind === "error");
  const audioRef = useRef<AudioContext | null>(null);
  const mutedRef = useRef(false);
  const inFlight = useRef(false);
  const again = useRef(false);
  const retryRef = useRef<number | null>(null);
  const backoffRef = useRef(2_000);
  const debounceRef = useRef<number | null>(null);
  const refetchRef = useRef<() => Promise<void>>(async () => undefined);
  // Ticks still being saved: a board fetched before one was saved must not untick it.
  const pendingPicks = useRef<Map<string, boolean>>(new Map());

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const apply = useCallback((fetched: KdsBoard) => {
    const next = withPicks(fetched, pendingPicks.current);
    const arrived = next.groups.filter((g) => !seenRef.current.has(g.id) && g.status !== "cancelled");
    for (const g of next.groups) seenRef.current.add(g.id);
    boardRef.current = next;
    offsetRef.current = Date.parse(next.server_now) - Date.now();
    setBoard(next);
    if (arrived.length > 0) {
      if (offlineRef.current) missedRef.current += arrived.length;
      if (next.screen.sound_on_new && !mutedRef.current) chime(audioRef.current);
      setFresh(new Set(arrived.map((g) => g.id)));
      setAnnounce(
        `${arrived.length} new order${arrived.length === 1 ? "" : "s"}: ${arrived.map((g) => g.number).join(", ")}`,
      );
      window.setTimeout(() => setFresh(new Set()), 2_000);
    }
  }, []);

  const refetch = useCallback(async () => {
    if (inFlight.current) {
      again.current = true;
      return;
    }
    inFlight.current = true;
    try {
      const result = await deviceBoard(boardRef.current?.board_version ?? null);
      if (result.kind === "revoked" || result.kind === "unpaired") {
        setGone(result.kind);
        return;
      }
      if (result.kind === "error") throw new Error("board");
      if (result.kind === "board") apply(result.board);
      else offsetRef.current = Date.parse(result.server_now) - Date.now();
      if (offlineRef.current && missedRef.current > 0) {
        const n = missedRef.current;
        setToast(`${n} new order${n === 1 ? "" : "s"} arrived while offline`);
        window.setTimeout(() => setToast(null), 6_000);
      }
      offlineRef.current = false;
      missedRef.current = 0;
      backoffRef.current = 2_000;
      setLastOk(Date.now() + offsetRef.current);
      setConnection("connected");
    } catch {
      offlineRef.current = true;
      setConnection("offline");
      // Retry with backoff: 2, 4, 8 … 30 s (§7.6).
      if (retryRef.current === null) {
        const wait = backoffRef.current;
        backoffRef.current = Math.min(wait * 2, 30_000);
        retryRef.current = window.setTimeout(() => {
          retryRef.current = null;
          void refetchRef.current();
        }, wait);
      }
    } finally {
      inFlight.current = false;
      if (again.current) {
        again.current = false;
        void refetchRef.current();
      }
    }
  }, [apply]);

  useEffect(() => {
    refetchRef.current = refetch;
  }, [refetch]);

  // At most one refetch a second, however many signals arrive.
  const signal = useCallback(() => {
    if (debounceRef.current !== null) return;
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null;
      void refetch();
    }, 1_000);
  }, [refetch]);

  // Signals on the screen's secret public topic.
  const topic = board?.device?.signal_topic ?? null;
  useEffect(() => {
    let subscription: SignalSubscription | null = null;
    if (topic) {
      subscription = subscribePublicSignals({
        url: realtime.url,
        publishableKey: realtime.publishableKey,
        topic: `sig:${topic}`,
        onSignal: signal,
        onStatus: setLive,
      });
    }
    return () => subscription?.close();
  }, [topic, realtime.url, realtime.publishableKey, signal]);

  // Polling, the clock, and connection checks.
  useEffect(() => {
    const poll = window.setInterval(() => void refetch(), POLL_MS);
    const tick = window.setInterval(() => setNow(Date.now() + offsetRef.current), 1_000);
    const onOffline = () => {
      offlineRef.current = true;
      setConnection("offline");
    };
    const onOnline = () => void refetch();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refetch();
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(tick);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      if (retryRef.current !== null) window.clearTimeout(retryRef.current);
      if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
    };
  }, [refetch]);

  // Keep the screen awake while the page is open (re-acquired when visible again).
  useEffect(() => {
    if (!started || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const acquire = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then(
        (sentinel) => {
          lock = sentinel;
        },
        () => undefined,
      );
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release();
    };
  }, [started]);

  // Orientation "auto" follows the screen's shape.
  const orientation = board?.device?.orientation ?? "auto";
  useEffect(() => {
    const query = window.matchMedia("(orientation: portrait)");
    const update = () => setPortrait(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const stacked = orientation === "portrait" || (orientation === "auto" && portrait);

  // Kiosk mode (ADR-059): no long-press menu, a full-screen state to return to.
  const kiosk = Boolean(board?.device?.kiosk);
  useEffect(() => {
    const onChange = () => setIsFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  useEffect(() => {
    if (!kiosk) return;
    const block = (event: Event) => event.preventDefault();
    document.addEventListener("contextmenu", block);
    return () => document.removeEventListener("contextmenu", block);
  }, [kiosk]);

  const degraded = connection === "connected" && !live;
  const offline = connection === "offline";
  const canAct = Boolean(board?.device?.can_act);

  const settle = useCallback(
    (ticket: Ticket, result: MoveResult) => {
      if (result.revoked) {
        setGone("revoked");
        return;
      }
      if (!result.ok && result.error) {
        setMessages((m) => ({ ...m, [ticket.id]: result.error! }));
        window.setTimeout(
          () =>
            setMessages((m) => {
              const rest = { ...m };
              delete rest[ticket.id];
              return rest;
            }),
          5_000,
        );
      }
      void refetch();
    },
    [refetch],
  );

  const move = useCallback(
    async (ticket: Ticket, to: Move) => {
      setBusy(ticket.id);
      let result: MoveResult;
      try {
        result =
          to === "start"
            ? await deviceStart(ticket.id, ticket.version)
            : await deviceMove(ticket.id, to, ticket.version);
      } catch {
        result = { ok: false, error: "No connection. Try again when the connection returns." };
      }
      setBusy(null);
      settle(ticket, result);
    },
    [settle],
  );

  // A tick shows at once; the refetch that follows shows what was saved (ADR-095).
  const pick = useCallback(
    async (ticket: Ticket, item: KdsItem, picked: boolean) => {
      pendingPicks.current.set(item.id, picked);
      const current = boardRef.current;
      if (current) {
        const next = withPicks(current, new Map([[item.id, picked]]));
        boardRef.current = next;
        setBoard(next);
      }
      let result: MoveResult;
      try {
        result = await devicePick(item.id, picked);
      } catch {
        result = { ok: false, error: "No connection. Try again when the connection returns." };
      }
      // Saved or refused, the next board says which: it no longer needs holding.
      if (pendingPicks.current.get(item.id) === picked) pendingPicks.current.delete(item.id);
      settle(ticket, result);
    },
    [settle],
  );

  const timeZone = board?.outlet.timezone ?? "UTC";
  // Recomputed each minute with the clock, so the tabs move on at midnight.
  const minute = Math.floor(now / 60_000);
  const days = useMemo(() => boardDays(board?.groups ?? [], minute * 60_000, timeZone), [board, minute, timeZone]);
  const day = days.find((d) => d.key === dayChosen) ?? days[0]!;
  const groups = day.tickets;
  const scheduled = groups.filter((g) => laneOf(g) === "scheduled");
  // To make follows the day tab: on Today what is in the kitchen now; on a later day its
  // scheduled orders, to plan the prep.
  const later = day.key !== days[0]!.key;
  const totals = useMemo(() => toMake(day.tickets, { scheduled: later }), [day, later]);
  const totalOrders = day.tickets.filter((t) =>
    later ? t.status === "held" : t.status === "pending" || t.status === "accepted" || t.status === "preparing",
  ).length;
  const words = displayWords(board?.outlet.division_code);
  const LANES = LANE_IDS.map((id) => ({ id, title: words.lanes[id] }));
  const counts = Object.fromEntries(
    LANES.map((l) => [l.id, groups.filter((g) => laneOf(g) === l.id).length]),
  ) as Record<Lane, number>;

  if (gone) {
    return (
      <div className={`theme-pos ${styles.kds}`}>
        <div className={styles.cover}>
          <div className={styles.coverCard}>
            <h1>
              {gone === "revoked" ? "This screen has been disconnected by a manager" : "This screen is not paired"}
            </h1>
            <p>Ask a manager for a display code.</p>
            <form action={forgetScreen}>
              <button type="submit" className={styles.startButton}>
                Pair again
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // "Makola Kitchen": the first word in red, the rest in green under it.
  const [brand = "", ...rest] = (board?.outlet.division ?? `Makola ${words.fallbackTitle}`).split(" ");
  const title = board ? `${board.outlet.division} · ${board.screen.name}` : words.fallbackTitle;
  const clock = (ms: number) =>
    new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(ms));
  // The day tabs are one radio group: the arrow keys move between days (as in OrderDesk).
  const dayKeys = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (!step) return;
    event.preventDefault();
    const at = days.findIndex((d) => d.key === day.key);
    const next = days[(at + step + days.length) % days.length]!;
    setDayChosen(next.key);
    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-day="${next.key}"]`)?.focus();
  };
  const ticketProps = {
    now,
    timeZone,
    words,
    warningMinutes: board?.screen.warning_minutes ?? 10,
    lateMinutes: board?.screen.late_minutes ?? 20,
    canAct,
    canComplete: Boolean(board?.device?.can_complete),
    // Where orders move by themselves, the card says when the order is paid (ADR-103).
    showPaid: Boolean(board?.outlet.auto_progress),
    offline,
    onMove: move,
    onPick: pick,
  };

  const fullScreen = () => {
    if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  // Leaving full screen in kiosk mode takes a 3-second hold, so a stray tap does not.
  const holdStart = () => {
    holdRef.current = window.setTimeout(() => {
      holdRef.current = null;
      void document.exitFullscreen?.().catch(() => undefined);
    }, 3_000);
  };
  const holdEnd = () => {
    if (holdRef.current !== null) window.clearTimeout(holdRef.current);
    holdRef.current = null;
  };

  return (
    <div className={`theme-pos ${styles.kds}`} data-kiosk={kiosk || undefined}>
      {!started ? (
        <div className={styles.cover}>
          <div className={styles.coverCard}>
            <h1>{title}</h1>
            {canAct ? null : <p>Display only</p>}
            <button
              type="button"
              className={styles.startButton}
              disabled={!ready}
              onClick={() => {
                // A tap unlocks sound (browsers block it until then), Wake Lock and full screen.
                const Ctor =
                  window.AudioContext ??
                  (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
                if (Ctor) audioRef.current = new Ctor();
                if (board?.device?.start_fullscreen || board?.device?.kiosk) fullScreen();
                setStarted(true);
              }}
            >
              Tap to start
            </button>
          </div>
        </div>
      ) : null}

      <header className={styles.topBar}>
        <h1 className={styles.brand}>
          <span className={styles.wordmark}>
            <span>{brand}</span> <span className={styles.division}>{rest.join(" ")}</span>
          </span>
          {board ? (
            <>
              <span className={styles.srOnly}> · </span>
              <span className={styles.screenName}>{board.screen.name}</span>
            </>
          ) : null}
        </h1>
        <div className={styles.days} role="radiogroup" aria-label="Day">
          {days.map((d) => (
            <button
              key={d.key}
              type="button"
              role="radio"
              data-day={d.key}
              aria-checked={d.key === day.key}
              tabIndex={d.key === day.key ? 0 : -1}
              onClick={() => setDayChosen(d.key)}
              onKeyDown={dayKeys}
              aria-label={`${d.label}, ${d.open} open`}
            >
              {d.label}
              <span className={styles.dayCount} aria-hidden="true">
                {d.open}
              </span>
            </button>
          ))}
        </div>
        <div className={styles.tools}>
          {/* Fixed places for the word and the seconds, so a longer number moves nothing. */}
          <span className={styles.sync} data-state={offline ? "offline" : degraded ? "degraded" : "live"}>
            <span role="status">{offline ? "Offline" : "Live"}</span>
            <span className={styles.syncAge} title="Last checked for orders" aria-hidden="true">
              {since((now - lastOk) / 1000)}
            </span>
          </span>
          <button
            type="button"
            className={styles.tool}
            aria-haspopup="dialog"
            aria-expanded={totalsOpen}
            onClick={() => setTotalsOpen(true)}
          >
            <List size={18} aria-hidden="true" /> <span className={styles.toolLabel}>{words.totals}</span>
          </button>
          <span role="group" aria-label="Text size" className={styles.textSize}>
            <button
              type="button"
              className={styles.tool}
              aria-label="Smaller text"
              title="Smaller text"
              disabled={size === TEXT_SIZES[0]}
              onClick={() => setSizeText(String(stepSize(size, -1)))}
            >
              A<sup>−</sup>
            </button>
            <button
              type="button"
              className={styles.tool}
              aria-label="Bigger text"
              title="Bigger text"
              disabled={size === TEXT_SIZES[TEXT_SIZES.length - 1]}
              onClick={() => setSizeText(String(stepSize(size, 1)))}
            >
              A<sup>+</sup>
            </button>
          </span>
          <button
            type="button"
            className={styles.tool}
            aria-label={muted ? "Unmute" : "Mute"}
            title={muted ? "Unmute" : "Mute"}
            onClick={() => {
              setMuted((m) => !m);
              if (muted) chime(audioRef.current);
            }}
          >
            {muted ? <BellOff size={18} aria-hidden="true" /> : <Bell size={18} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className={styles.tool}
            aria-label={words.history}
            title={words.history}
            onClick={() => setHistoryOpen(true)}
          >
            <History size={18} aria-hidden="true" />
          </button>
          {kiosk && isFull ? (
            <button
              type="button"
              className={styles.tool}
              onPointerDown={holdStart}
              onPointerUp={holdEnd}
              onPointerLeave={holdEnd}
              onPointerCancel={holdEnd}
            >
              Hold 3 s to exit
            </button>
          ) : (
            <button
              type="button"
              className={styles.tool}
              aria-label="Full screen"
              title="Full screen"
              onClick={fullScreen}
            >
              <Maximize size={18} aria-hidden="true" />
            </button>
          )}
          <span className={styles.clock}>{clock(now)}</span>
        </div>
      </header>

      {kiosk && started && !isFull ? (
        <button type="button" className={styles.kioskReturn} onClick={fullScreen}>
          Tap to return to full screen
        </button>
      ) : null}
      {offline ? (
        <div className={styles.offline} role="alert">
          No connection. Showing orders as of {clock(lastOk)}. Buttons are paused until the connection returns.
        </div>
      ) : degraded ? (
        <div className={styles.degraded} role="status">
          Live updates paused, refreshing every 15 s
        </div>
      ) : null}

      <div className={styles.body}>
        <div className={styles.board}>
          {stacked ? null : (
            <div className={styles.tabs} role="tablist" aria-label="Columns">
              {LANES.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === l.id}
                  className={styles.tab}
                  onClick={() => setTab(l.id)}
                >
                  {l.title} ({counts[l.id]})
                </button>
              ))}
            </div>
          )}
          <main className={styles.lanes} data-stacked={stacked || undefined}>
            {LANES.map((l) => (
              <section
                key={l.id}
                className={styles.lane}
                data-lane={l.id}
                data-active={tab === l.id || undefined}
                aria-label={`${l.title} orders`}
              >
                <h2 className={styles.laneTitle}>
                  {l.title} <span className={styles.count}>{counts[l.id]}</span>
                </h2>
                {/* Keyed by day: each column opens at its top, not where the last day was scrolled. */}
                <div key={day.key} className={styles.laneList}>
                  <div className={styles.cards} style={{ zoom: size }}>
                    {groups
                      .filter((g) => laneOf(g) === l.id)
                      .map((t) => (
                        <KdsTicket
                          key={t.id}
                          ticket={t}
                          {...ticketProps}
                          busy={busy === t.id}
                          fresh={fresh.has(t.id)}
                          message={messages[t.id] ?? null}
                        />
                      ))}
                    {counts[l.id] === 0 && !(l.id === "pending" && scheduled.length > 0) ? (
                      <p className={styles.empty}>No orders</p>
                    ) : null}
                    {/* Orders for later on this day, not yet sent to the kitchen: cards without buttons. */}
                    {l.id === "pending" && scheduled.length > 0 ? (
                      <>
                        <h3 className={styles.laterHead}>Scheduled ({scheduled.length})</h3>
                        {scheduled.map((t) => (
                          <KdsTicket
                            key={t.id}
                            ticket={t}
                            {...ticketProps}
                            busy={busy === t.id}
                            fresh={fresh.has(t.id)}
                            message={messages[t.id] ?? null}
                          />
                        ))}
                      </>
                    ) : null}
                  </div>
                </div>
              </section>
            ))}
          </main>
        </div>
        {totalsOpen ? (
          <KdsDialog
            title={`${words.totals} · ${day.label}`}
            side
            onClose={() => setTotalsOpen(false)}
            footer={
              <button
                type="button"
                className={styles.action}
                data-tone="main"
                onClick={() => window.print()}
                disabled={totals.length === 0}
              >
                <Printer size={18} aria-hidden="true" /> Print
              </button>
            }
          >
            <div className={styles.totals}>
              {/* On paper: what it is, for which day and screen, and when it was printed. */}
              <p className={styles.printHead}>
                {board?.outlet.division ?? words.fallbackTitle} · {board?.screen.name} · {words.totals} · {day.label}
              </p>
              <p className={styles.totalsNote}>
                {later
                  ? `${totalOrders} scheduled order${totalOrders === 1 ? "" : "s"} for ${day.label}`
                  : `${totalOrders} order${totalOrders === 1 ? "" : "s"} in the kitchen now`}{" "}
                · as of {clock(now)}
              </p>
              <ul style={{ zoom: size }}>
                {totals.map((item) => (
                  <li key={item.name}>
                    <span className={styles.total}>
                      <span>{item.name}</span>
                      <strong>
                        {item.sizes.length === 1
                          ? amountWords(item.quantity, item.sizes[0]!.size, item.pieces)
                          : item.pieces !== null
                            ? `${item.pieces} pcs`
                            : amountWords(item.quantity, null)}
                      </strong>
                    </span>
                    {item.sizes.length > 1
                      ? item.sizes.map((s) => (
                          <span key={s.size ?? ""} className={styles.totalSize}>
                            <span>{s.size ?? "No size"}</span>
                            <span>{`${amountWords(s.quantity, null)}${s.pieces ? ` (${s.pieces} pcs)` : ""}`}</span>
                          </span>
                        ))
                      : null}
                  </li>
                ))}
              </ul>
              {totals.length === 0 ? <p className={styles.empty}>{words.totalsEmpty}</p> : null}
            </div>
          </KdsDialog>
        ) : null}
      </div>

      {historyOpen ? (
        <KdsDialog title={words.history} onClose={() => setHistoryOpen(false)}>
          <ul className={styles.history}>
            {(board?.recall ?? []).map((r) => (
              <li key={r.id}>
                <span className={styles.historyNumber}>{r.number}</span>
                <span>{r.customer ?? "Order"}</span>
                <span className={styles.historyStatus} data-status={r.status}>
                  {words.status[r.status === "completed" || r.status === "cancelled" ? r.status : "ready"]}
                </span>
                <span className={styles.meta}>{r.at ? clock(Date.parse(r.at)) : ""}</span>
              </li>
            ))}
            {board?.recall.length ? null : <li className={styles.empty}>{words.historyEmpty}</li>}
          </ul>
        </KdsDialog>
      ) : null}

      {toast ? (
        <div className={styles.toast} role="status">
          {toast}
        </div>
      ) : null}
      <div className={styles.srOnly} aria-live="polite">
        {announce}
      </div>
    </div>
  );
}
