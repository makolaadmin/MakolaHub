"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, ChevronDown, ClipboardCheck, Hammer, ListChecks, Plus, Search, Wrench } from "lucide-react";
import { Badge, Button } from "@makola/ui";
import {
  everyWords,
  formatCents,
  formatDay,
  MAINTENANCE_SHOWS,
  maintenanceHref,
  type AssetRef,
  type AssetSetup,
  type MaintenanceList,
  type MaintenanceQuery,
  type ServiceTarget,
} from "@/lib/admin/assets";
import { loadServiceTarget } from "@/lib/admin/asset-actions";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { EmptyList } from "../EmptyList";
import { Overview } from "../Overview";
import { AssetChooser } from "./AssetChooser";
import { LogPanel } from "./ServicePanels";
import styles from "./assets.module.css";
import { Pager } from "../Pager";
import { usePreload } from "../usePreload";

type Period = "all" | "this_month" | "last_month" | "this_year" | "last_year";
const PERIODS: ReadonlyArray<{ key: Period; label: string }> = [
  { key: "all", label: "Any time" },
  { key: "this_month", label: "This month" },
  { key: "last_month", label: "Last month" },
  { key: "this_year", label: "This year" },
  { key: "last_year", label: "Last year" },
];

/** The first and last day of a period, around today (YYYY-MM-DD). */
function periodDays(period: Period, today: string): { from: string | null; to: string | null } {
  const [y, m] = today.split("-").map(Number) as [number, number];
  const day = (year: number, month: number, d: number) =>
    new Date(Date.UTC(year, month - 1, d)).toISOString().slice(0, 10);
  switch (period) {
    case "this_month":
      return { from: day(y, m, 1), to: day(y, m + 1, 0) };
    case "last_month":
      return { from: day(y, m - 1, 1), to: day(y, m, 0) };
    case "this_year":
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    case "last_year":
      return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
    default:
      return { from: null, to: null };
  }
}

function periodOf(query: MaintenanceQuery, today: string): Period | null {
  if (!query.from && !query.to) return "all";
  const found = PERIODS.find((p) => {
    const d = periodDays(p.key, today);
    return d.from === query.from && d.to === query.to;
  });
  return found?.key ?? null;
}

/** A read worth keeping (usePreload): one that found the asset. */
const targetRead = (result: Awaited<ReturnType<typeof loadServiceTarget>>) => result.ok;

/**
 * Maintenance (ADR-108 A2): what is due (within 30 days, late first), what is in repair, the log
 * of what was done (with its cost for those who see costs) and every plan. Everything is in the
 * address; the database filters. Logging opens the same panel as on the asset's page; **Log work**
 * in the header opens it without an asset, to choose one first (owner request, 2026-12-24).
 */
export function MaintenanceView({
  setup,
  list,
  query,
}: {
  setup: AssetSetup;
  list: MaintenanceList;
  query: MaintenanceQuery;
}) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const [pending, start] = useTransition();
  const [opening, startOpening] = useTransition();
  const [search, setSearch] = useState(query.q);
  const typed = useRef(query.q);
  const [log, setLog] = useState<{ target: ServiceTarget; planId: string | null; kind: "repair" | "service" } | null>(
    null,
  );
  // Log work from the header: the asset is chosen in the panel first.
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<ServiceTarget | null>(null);
  const [choosing, setChoosing] = useState<string | null>(null);
  const [pickQuery, setPickQuery] = useState("");
  const { can, location } = setup;
  const { counts } = list;
  const listed = list.list;

  const go = (next: Partial<MaintenanceQuery>) =>
    start(() => router.replace(maintenanceHref({ ...query, page: 1, ...next }), { scroll: false }));

  useEffect(() => {
    if (search === typed.current) return;
    const timer = setTimeout(() => {
      typed.current = search;
      go({ q: search });
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  // The asset starts loading when the pointer rests on Log, so the panel opens at once.
  const targets = usePreload(loadServiceTarget, targetRead, list);
  const openLog = (asset: AssetRef, kind: "repair" | "service", planId: string | null = null) =>
    startOpening(async () => {
      const result = await targets.load(asset.id);
      if (!result.ok) return flash(result.error, "bad");
      setLog({ target: result.target, planId, kind });
    });
  const pick = (id: string) => {
    setChoosing(id);
    startOpening(async () => {
      const result = await targets.load(id);
      setChoosing(null);
      if (!result.ok) return flash(result.error, "bad");
      setPicked(result.target);
    });
  };
  const stopPicking = () => {
    setPicking(false);
    setPicked(null);
    setPickQuery("");
  };

  const period = periodOf(query, list.today);
  const suppliers = setup.suppliers.filter((s) => s.isActive || s.id === query.supplier);
  const filtered =
    Boolean(query.q) || (query.show === "log" && Boolean(query.kind || query.supplier || query.from || query.to));

  const assetCell = (asset: AssetRef) => (
    <>
      <span className={styles.inlineTag}>{asset.tag}</span>
      <Link href={`/assets/${asset.id}`} className={styles.rowLink} onClick={(e) => e.stopPropagation()}>
        {asset.name}
      </Link>
    </>
  );

  return (
    <>
      <header className={adminStyles.productsHead}>
        <h1 className={adminStyles.productsTitle}>Maintenance</h1>
        {can.edit ? (
          <div className={adminStyles.headActions}>
            <Button variant="primary" onClick={() => setPicking(true)}>
              <Plus aria-hidden="true" />
              Log work
            </Button>
          </div>
        ) : null}
      </header>

      <Overview
        cards={(
          [
            {
              key: "due",
              label: "Due soon",
              count: counts.due,
              note: counts.late > 0 ? `${counts.late} late` : "in 30 days",
              tone: counts.late > 0 ? "danger" : "warn",
              icon: <CalendarClock />,
            },
            { key: "repair", label: "In repair", count: counts.repair, tone: "danger", icon: <Hammer /> },
            { key: "log", label: "Work done", count: counts.log, tone: "neutral", icon: <ClipboardCheck /> },
            { key: "plans", label: "Plans", count: counts.plans, tone: "neutral", icon: <ListChecks /> },
          ] as const
        ).map((card) => ({
          ...card,
          value: card.count,
          lit: card.count > 0,
          active: query.show === card.key && card.key !== "due",
          href: maintenanceHref({ ...query, show: query.show === card.key ? "due" : card.key, page: 1 }),
        }))}
      />

      <section className={`${adminStyles.productsCard} ${styles.list}`} aria-label="Maintenance">
        <div className={adminStyles.toolbar} role="search" aria-label="Filter maintenance">
          <label className={`${adminStyles.filterSearch} ${styles.search}`}>
            <Search aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={query.show === "log" ? "Search assets, work, who…" : "Search assets and plans…"}
              aria-label="Search maintenance"
              maxLength={120}
            />
          </label>
          <span className={adminStyles.filterSelect}>
            <select
              value={query.show}
              aria-label="Show"
              onChange={(event) => go({ show: event.target.value as MaintenanceQuery["show"] })}
            >
              {MAINTENANCE_SHOWS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden="true" />
          </span>
          {query.show === "log" ? (
            <>
              <span className={adminStyles.filterSelect}>
                <select
                  value={query.kind ?? ""}
                  aria-label="Kind"
                  onChange={(event) => go({ kind: (event.target.value || null) as MaintenanceQuery["kind"] })}
                >
                  <option value="">Repairs and services</option>
                  <option value="repair">Repairs</option>
                  <option value="service">Services</option>
                </select>
                <ChevronDown aria-hidden="true" />
              </span>
              <span className={adminStyles.filterSelect}>
                <select
                  value={period ?? ""}
                  aria-label="When"
                  onChange={(event) => go(periodDays(event.target.value as Period, list.today))}
                >
                  {period === null ? (
                    <option value="" disabled>
                      {formatDay(query.from)} – {formatDay(query.to)}
                    </option>
                  ) : null}
                  {PERIODS.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <ChevronDown aria-hidden="true" />
              </span>
              {suppliers.length > 0 ? (
                <span className={adminStyles.filterSelect}>
                  <select
                    value={query.supplier ?? ""}
                    aria-label="Done by"
                    onChange={(event) => go({ supplier: event.target.value || null })}
                  >
                    <option value="">Every supplier</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown aria-hidden="true" />
                </span>
              ) : null}
            </>
          ) : null}
          {filtered ? (
            <button
              type="button"
              className={adminStyles.filterButton}
              onClick={() => {
                setSearch("");
                typed.current = "";
                go({ q: "", kind: null, supplier: null, from: null, to: null });
              }}
            >
              Clear
            </button>
          ) : null}
        </div>

        <div className={styles.body} aria-busy={pending || opening}>
          {listed.rows.length === 0 ? (
            <EmptyList icon={<Wrench />}>
              {filtered
                ? "No matches"
                : query.show === "due"
                  ? "Nothing is due in the next 30 days"
                  : query.show === "repair"
                    ? "Nothing is in repair"
                    : query.show === "log"
                      ? "No repairs or services logged yet"
                      : "No service plans yet"}
            </EmptyList>
          ) : (
            <div className={styles.scroll}>
              {listed.show === "due" || listed.show === "plans" ? (
                <table className={`${adminStyles.table} ${styles.rows}`} aria-label="Service plans">
                  <thead>
                    <tr>
                      <th scope="col">Due</th>
                      <th scope="col">Plan</th>
                      <th scope="col">Asset</th>
                      <th scope="col" className={styles.wide}>
                        Every
                      </th>
                      <th scope="col" className={styles.wide}>
                        Last done
                      </th>
                      {can.edit ? (
                        <th scope="col">
                          <span className={styles.srOnly}>Log</span>
                        </th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody>
                    {listed.rows.map((p) => (
                      <tr key={p.id} onClick={() => router.push(`/assets/${p.asset.id}`)}>
                        <td>
                          {p.isActive ? (
                            <span className={p.late ? styles.late : undefined}>
                              {formatDay(p.nextDue)}
                              {p.late ? <span className={styles.srOnly}> (late)</span> : null}
                            </span>
                          ) : (
                            <span className={styles.paused}>Paused</span>
                          )}
                        </td>
                        <td>{p.name}</td>
                        <td>{assetCell(p.asset)}</td>
                        <td className={`${adminStyles.muted} ${styles.wide}`}>
                          {everyWords(p.everyCount, p.everyUnit)}
                        </td>
                        <td className={`${adminStyles.muted} ${styles.wide}`}>
                          {p.lastDone ? formatDay(p.lastDone) : null}
                        </td>
                        {can.edit ? (
                          <td className={styles.rowAction}>
                            {p.isActive ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                aria-label={`Log ${p.name} on ${p.asset.name}`}
                                {...targets.row(p.asset.id)}
                                {...targets.focus(p.asset.id)}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openLog(p.asset, "service", p.id);
                                }}
                              >
                                Log
                              </Button>
                            ) : null}
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : listed.show === "repair" ? (
                <table className={`${adminStyles.table} ${styles.rows}`} aria-label="In repair">
                  <thead>
                    <tr>
                      <th scope="col">Asset</th>
                      <th scope="col" className={styles.wide}>
                        In repair since
                      </th>
                      <th scope="col">Last repair</th>
                      {can.edit ? (
                        <th scope="col">
                          <span className={styles.srOnly}>Log</span>
                        </th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody>
                    {listed.rows.map((a) => (
                      <tr key={a.id} onClick={() => router.push(`/assets/${a.id}`)}>
                        <td>{assetCell(a)}</td>
                        <td className={`${adminStyles.muted} ${styles.wide}`}>
                          {a.since ? formatDay(a.since.slice(0, 10)) : null}
                        </td>
                        <td>{a.lastRepair?.work}</td>
                        {can.edit ? (
                          <td className={styles.rowAction}>
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Log a repair on ${a.name}`}
                              {...targets.row(a.id)}
                              {...targets.focus(a.id)}
                              onClick={(e) => {
                                e.stopPropagation();
                                openLog(a, "repair");
                              }}
                            >
                              Log
                            </Button>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className={`${adminStyles.table} ${styles.rows}`} aria-label="Repairs and services">
                  <thead>
                    <tr>
                      <th scope="col">Done on</th>
                      <th scope="col">Work</th>
                      <th scope="col">Asset</th>
                      <th scope="col" className={styles.wide}>
                        Done by
                      </th>
                      {list.costs ? (
                        <th scope="col" className={styles.cost}>
                          Cost
                        </th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody>
                    {listed.rows.map((r) => (
                      <tr key={r.id} onClick={() => router.push(`/assets/${r.asset.id}`)}>
                        <td>{formatDay(r.doneOn)}</td>
                        <td>
                          <span className={r.removed ? styles.struck : undefined}>
                            <Badge tone={r.kind === "repair" ? "warn" : "info"}>
                              {r.kind === "repair" ? "Repair" : "Service"}
                            </Badge>{" "}
                            {r.work}
                          </span>
                          {r.removed ? <span className={styles.takenBack}>Taken back</span> : null}
                        </td>
                        <td>{assetCell(r.asset)}</td>
                        <td className={`${adminStyles.muted} ${styles.wide}`}>{r.doneBy}</td>
                        {list.costs ? (
                          <td className={`${styles.cost} ${r.removed ? styles.struck : ""}`}>
                            {r.costCents !== null ? formatCents(r.costCents) : null}
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>

        <Pager
          page={list.page}
          size={list.size}
          total={list.total}
          note={
            listed.show === "log" && list.costCents !== null ? ` · ${formatCents(list.costCents)} in all` : undefined
          }
          hrefFor={(page) => maintenanceHref({ ...query, page })}
        />
      </section>

      {log ? (
        <LogPanel
          target={log.target}
          suppliers={setup.suppliers}
          today={location.today}
          kind={log.kind}
          planId={log.planId}
          onClose={() => setLog(null)}
          onDone={(message) => {
            setLog(null);
            flash(message, "good");
          }}
        />
      ) : null}
      {picking ? (
        <LogPanel
          target={picked}
          suppliers={setup.suppliers}
          today={location.today}
          choose={
            <AssetChooser locationId={location.id} q={pickQuery} onQ={setPickQuery} opening={choosing} onPick={pick} />
          }
          onBack={() => setPicked(null)}
          onClose={stopPicking}
          onDone={(message) => {
            stopPicking();
            flash(message, "good");
          }}
        />
      ) : null}
      {region}
    </>
  );
}
