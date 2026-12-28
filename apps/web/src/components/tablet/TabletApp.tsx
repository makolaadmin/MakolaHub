"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ClipboardCheck, ClipboardList, Lock, PackagePlus } from "lucide-react";
import { Button } from "@makola/ui";
import { useAdminFlash } from "@/components/admin/AdminFlash";
import { RoomCheck, type RoomCheckActions } from "@/components/admin/assets/RoomCheck";
import { PageHeader } from "@/components/admin/PageHeader";
import { ReceivePanel } from "@/components/admin/stock/ReceivePanel";
import { LogoMark } from "@/components/brand/LogoMark";
import type { Check } from "@/lib/admin/asset-checks";
import { DIVISION_WORDS } from "@/lib/admin/division";
import type { StockItem } from "@/lib/admin/stock";
import {
  countTabletRoom,
  endTabletRoom,
  forgetTablet,
  lockTablet,
  readHome,
  readReceiving,
  readTabletRoom,
  receiveOnTablet,
  scanTabletRoom,
  startCount,
  startTabletRoom,
  stayOpen,
  tabletState,
  uploadTabletPage,
} from "@/lib/tablet/actions";
import type { CountProgress, Receiving, TabletHome, TabletState } from "@/lib/tablet/tablet";
import { CountStock } from "./CountStock";
import { PinScreen } from "./PinScreen";
import { BackLink } from "./BackLink";
import styles from "./tablet.module.css";

/** The database locks after five quiet minutes; the screen does so a little before it. */
const IDLE_MS = 4.75 * 60_000;
const STAY_MS = 60_000;

/** What an action answers when the tablet locked itself, or was disconnected in Admin. */
type Answer = { readonly ok: boolean; readonly locked?: true; readonly gone?: true };
export type Watch = <T extends Answer>(answer: T) => T;

/**
 * The stock tablet (ADR-156): the names of those who may use it and their PIN, then three tasks:
 * Receive items, Count stock, Room checks. The lock lies over the work, so a person who comes back
 * finds it as it was; another person starts afresh.
 */
export function TabletApp({ initial }: { initial: TabletState }) {
  const [tablet, setTablet] = useState(initial);
  /** Whose work is on the screen, under the lock too. */
  const [person, setPerson] = useState(initial.person);
  const [locked, setLocked] = useState(initial.person === null);
  const [gone, setGone] = useState(false);

  const watch = useCallback<Watch>((answer) => {
    if (answer.gone) setGone(true);
    else if (answer.locked) setLocked(true);
    return answer;
  }, []);

  const lock = useCallback(() => {
    setLocked(true);
    void lockTablet().catch(() => undefined);
  }, []);

  // Names and PINs may have changed since: read again each time the lock comes up.
  useEffect(() => {
    if (!locked || gone) return;
    let live = true;
    tabletState()
      .then((answer) => {
        if (live && watch(answer).ok && answer.ok) setTablet(answer.value);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [locked, gone, watch]);

  // Quiet for five minutes: locked. In use, the database is told now and then, so a long form is not cut off.
  useEffect(() => {
    if (locked || gone) return;
    let used = Date.now();
    let told = Date.now();
    const use = () => {
      used = Date.now();
    };
    const timer = setInterval(() => {
      const now = Date.now();
      if (now - used > IDLE_MS) return lock();
      if (used > told && now - told > STAY_MS) {
        told = now;
        stayOpen()
          .then(watch)
          .catch(() => undefined);
      }
    }, 5_000);
    window.addEventListener("pointerdown", use, true);
    window.addEventListener("keydown", use, true);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pointerdown", use, true);
      window.removeEventListener("keydown", use, true);
    };
  }, [locked, gone, lock, watch]);

  if (gone) return <Disconnected />;
  return (
    <div className={`theme-admin ${styles.app}`} data-admin-color={tablet.color}>
      <header className={styles.top}>
        <LogoMark className={styles.mark} />
        <span className={styles.tabletName}>{tablet.name}</span>
        {person ? (
          <>
            <span className={styles.person}>{person.name}</span>
            <Button icon={<Lock size={16} aria-hidden="true" />} onClick={lock}>
              Lock
            </Button>
          </>
        ) : null}
      </header>
      <main id="main" className={styles.main}>
        {person ? <Work key={person.id} tablet={tablet} watch={watch} locked={locked} /> : null}
      </main>
      {locked ? (
        <PinScreen
          tablet={tablet}
          last={person?.id ?? null}
          onGone={() => setGone(true)}
          onOpen={(next) => {
            setPerson((was) => (was?.id === next.id ? was : next));
            setLocked(false);
          }}
        />
      ) : null}
    </div>
  );
}

function Disconnected() {
  return (
    <div className={`theme-admin ${styles.cover}`}>
      <div className={styles.coverCard}>
        <LogoMark className={styles.mark} />
        <h1>This tablet was disconnected</h1>
        <form action={forgetTablet}>
          <Button type="submit" variant="primary" size="lg">
            Pair again
          </Button>
        </form>
      </div>
    </div>
  );
}

type View =
  | { kind: "home" }
  | { kind: "count"; progress: CountProgress; items: readonly StockItem[] }
  | { kind: "rooms" }
  | { kind: "room"; check: Check };

const FAILED = "No connection. Try again.";

/** One person's work: the tasks, and the one being done. */
function Work({ tablet, watch, locked }: { tablet: TabletState; watch: Watch; locked: boolean }) {
  const { flash, region } = useAdminFlash();
  const [home, setHome] = useState<TabletHome | null>(null);
  const [view, setView] = useState<View>({ kind: "home" });
  const [receiving, setReceiving] = useState<Receiving | null>(null);
  const [pending, begin] = useTransition();
  const [opening, setOpening] = useState<string | null>(null);
  const top = useRef<HTMLDivElement>(null);

  const readAgain = useCallback(async () => {
    try {
      const answer = watch(await readHome());
      if (answer.ok) setHome(answer.value);
    } catch {
      // Read again on the way back to this page.
    }
  }, [watch]);
  const listing = view.kind === "home" || view.kind === "rooms";
  useEffect(() => {
    if (!listing || locked) return;
    void (async () => readAgain())();
  }, [listing, locked, readAgain]);
  useEffect(() => {
    window.scrollTo(0, 0);
    top.current?.focus({ preventScroll: true });
  }, [view.kind]);

  /** Opens a task: its tile waits meanwhile. */
  const open = <T,>(key: string, read: () => Promise<Reply<T>>, then: (value: T) => void) => {
    setOpening(key);
    begin(async () => {
      try {
        const answer = watch(await read());
        if (answer.ok) then(answer.value);
        else flash(answer.error, "bad");
      } catch {
        flash(FAILED, "bad");
      }
      setOpening(null);
    });
  };

  const sendDelivery = useMemo(
    () => ({
      page: async (form: FormData) => watch(await uploadTabletPage(form)),
      delivery: async (input: Parameters<typeof receiveOnTablet>[0]) => watch(await receiveOnTablet(input)),
    }),
    [watch],
  );
  const sendRoom = useMemo<RoomCheckActions>(
    () => ({
      read: async (id) => watch(await readTabletRoom(id)),
      scan: async (input) => {
        const answer = watch(await scanTabletRoom(input));
        // Kept in the check's queue, and sent again with the same key once the PIN is in.
        if (!answer.ok && answer.locked) throw new Error("locked");
        return answer;
      },
      count: async (input) => watch(await countTabletRoom(input)),
      end: async (input) => watch(await endTabletRoom(input)),
    }),
    [watch],
  );

  const goHome = () => setView({ kind: "home" });
  const both = (home?.counts.length ?? 0) > 1;
  const rooms = home?.rooms ?? null;
  const roomsOpen = rooms?.filter((r) => r.open).length ?? 0;

  return (
    <div ref={top} tabIndex={-1} className={styles.work} data-view={view.kind}>
      {view.kind === "home" ? (
        <>
          <h1 className="sr-only">Tasks</h1>
          {home ? (
            <ul className={styles.tasks}>
              {home.receive ? (
                <Task
                  icon={<PackagePlus aria-hidden="true" />}
                  label="Receive items"
                  busy={opening === "receive"}
                  disabled={pending}
                  onClick={() => open("receive", readReceiving, setReceiving)}
                />
              ) : null}
              {home.counts.map((c) => (
                <Task
                  key={c.outletId}
                  icon={<ClipboardList aria-hidden="true" />}
                  label={both ? `Count ${DIVISION_WORDS[c.division].name} stock` : "Count stock"}
                  note={c.open ? `Going on · ${c.open.counted} counted` : null}
                  busy={opening === c.outletId}
                  disabled={pending}
                  onClick={() =>
                    open(
                      c.outletId,
                      () => startCount(c.outletId),
                      (value) => setView({ kind: "count", ...value }),
                    )
                  }
                />
              ))}
              {rooms ? (
                <Task
                  icon={<ClipboardCheck aria-hidden="true" />}
                  label="Room checks"
                  note={roomsOpen ? `${roomsOpen} going on` : null}
                  disabled={pending}
                  onClick={() => setView({ kind: "rooms" })}
                />
              ) : null}
            </ul>
          ) : null}
        </>
      ) : view.kind === "count" ? (
        <CountStock
          initial={view.progress}
          items={view.items}
          both={both}
          watch={watch}
          paused={locked}
          onBack={goHome}
          onEnded={(state) => {
            if (state === "waiting") flash("Count sent. A manager checks it.");
            else if (state === "applied") flash("Count saved. The stock is up to date.");
            else if (state === "given_up") flash("Count given up.");
            else flash("This count has ended.");
            goHome();
          }}
        />
      ) : view.kind === "rooms" ? (
        <>
          <PageHeader title="Room checks">
            <BackLink onClick={goHome}>Tasks</BackLink>
          </PageHeader>
          {rooms?.length === 0 ? (
            <p className={styles.quiet}>No rooms yet. The admin adds them in Admin, under Assets.</p>
          ) : null}
          <ul className={styles.rooms}>
            {rooms?.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  disabled={pending}
                  aria-busy={opening === r.id || undefined}
                  onClick={() =>
                    open(
                      r.id,
                      () => startTabletRoom(r.id),
                      (check) => setView({ kind: "room", check }),
                    )
                  }
                >
                  {r.name}
                  {r.open ? (
                    <small>
                      Going on · {r.open.found} of {r.open.listed}
                    </small>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <RoomCheck
          initial={view.check}
          timeZone={tablet.timeZone}
          send={sendRoom}
          onBack={() => setView({ kind: "rooms" })}
        />
      )}
      {receiving ? (
        <ReceivePanel
          send={sendDelivery}
          stock={receiving.stock}
          start={receiving.stock[0]!.division}
          suppliers={receiving.suppliers}
          orders={receiving.orders}
          onClose={() => setReceiving(null)}
          onSaved={(message) => {
            setReceiving(null);
            flash(message);
          }}
        />
      ) : null}
      {region}
    </div>
  );
}

type Reply<T> = { ok: true; value: T } | { ok: false; error: string; locked?: true; gone?: true };

function Task(props: {
  icon: React.ReactNode;
  label: string;
  note?: string | null;
  busy?: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <li>
      <button type="button" disabled={props.disabled} aria-busy={props.busy || undefined} onClick={props.onClick}>
        {props.icon}
        <span>
          {props.label}
          {props.note ? <small>{props.note}</small> : null}
        </span>
      </button>
    </li>
  );
}
