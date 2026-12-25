import type { ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRightLeft,
  ClipboardCheck,
  FilePlus2,
  History,
  PackageMinus,
  Pencil,
  Plus,
  Split,
  Wrench,
} from "lucide-react";
import {
  CONDITION_LABEL,
  everyWords,
  FILE_KIND_LABEL,
  formatCents,
  formatDay,
  formatMonths,
  RETIREMENT_LABEL,
  STATUS_LABEL,
  whereWords,
  type AssetCondition,
  type AssetStatus,
  type FileKind,
  type HistoryEvent,
  type Retirement,
  type ServiceUnit,
} from "@/lib/admin/assets";
import { EmptyList } from "../EmptyList";
import styles from "./assets.module.css";

type Raw = Record<string, unknown>;

/** The fields of a change, in words, in the order a person reads an asset. */
const FIELD_WORDS: ReadonlyArray<[string, string]> = [
  ["name", "Name"],
  ["category", "Category"],
  ["quantity", "Quantity"],
  ["make", "Make"],
  ["model", "Model"],
  ["serial_number", "Serial number"],
  ["power", "Power"],
  ["status", "Status"],
  ["condition", "Condition"],
  ["supplier", "Supplier"],
  ["bought_on", "Bought on"],
  ["warranty_until", "Warranty until"],
  ["notes", "Notes"],
];

function shown(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "none";
  if (key === "status") return STATUS_LABEL[value as AssetStatus] ?? String(value);
  if (key === "condition") return CONDITION_LABEL[value as AssetCondition] ?? String(value);
  if (key === "bought_on" || key === "warranty_until") return formatDay(String(value));
  if (key === "price_cents") return formatCents(Number(value));
  if (key === "useful_life_months") return formatMonths(Number(value));
  const text = String(value);
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}

/** "Status: In use → In repair" for each field a change touched; costs only when they came. */
function changeLines(before: Raw | null, after: Raw | null): string[] {
  const b = before ?? {};
  const a = after ?? {};
  const lines = FIELD_WORDS.flatMap(([key, label]) =>
    key in a || key in b ? [`${label}: ${shown(key, b[key])} → ${shown(key, a[key])}`] : [],
  );
  const bc = (b.costs ?? {}) as Raw;
  const ac = (a.costs ?? {}) as Raw;
  if ("price_cents" in ac || "price_cents" in bc) {
    lines.push(`Price each: ${shown("price_cents", bc.price_cents)} → ${shown("price_cents", ac.price_cents)}`);
  }
  if ("useful_life_months" in ac || "useful_life_months" in bc) {
    lines.push(
      `Useful life: ${shown("useful_life_months", bc.useful_life_months)} → ${shown("useful_life_months", ac.useful_life_months)}`,
    );
  }
  return lines;
}

/** A plan's change in lines: "Every: Every 3 months → Every 6 months", "Next due: …". */
function planLines(before: Raw | null, after: Raw | null): string[] {
  const b = before ?? {};
  const a = after ?? {};
  const lines: string[] = [];
  if (b.plan !== undefined && a.plan !== undefined && b.plan !== a.plan)
    lines.push(`Name: ${String(b.plan)} → ${String(a.plan)}`);
  if ("every_count" in a || "every_unit" in a) {
    const was = everyWords(Number(b.every_count ?? a.every_count), (b.every_unit ?? a.every_unit) as ServiceUnit);
    const now = everyWords(Number(a.every_count ?? b.every_count), (a.every_unit ?? b.every_unit) as ServiceUnit);
    lines.push(`How often: ${was} → ${now}`);
  }
  if ("next_due" in a)
    lines.push(`Next due: ${formatDay(String(b.next_due ?? ""))} → ${formatDay(String(a.next_due ?? ""))}`);
  if ("supplier" in a || "supplier" in b)
    lines.push(`Done by: ${shown("supplier", b.supplier)} → ${shown("supplier", a.supplier)}`);
  if ("active" in a) lines.push(a.active ? "Switched on again" : "Paused");
  return lines;
}

/** A correction of a repair or service, in lines. */
function correctionLines(before: Raw | null, after: Raw | null): string[] {
  const b = before ?? {};
  const a = after ?? {};
  const lines: string[] = [];
  if (b.done_on !== a.done_on)
    lines.push(`Done on: ${formatDay(String(b.done_on ?? ""))} → ${formatDay(String(a.done_on ?? ""))}`);
  if ("work" in a || "work" in b) lines.push(`Work: ${shown("work", b.work)} → ${shown("work", a.work)}`);
  if ("done_by" in a || "done_by" in b)
    lines.push(`Done by: ${shown("done_by", b.done_by)} → ${shown("done_by", a.done_by)}`);
  const bc = (b.costs ?? {}) as Raw;
  const ac = (a.costs ?? {}) as Raw;
  if ("cost_cents" in ac || "cost_cents" in bc) {
    lines.push(`Cost: ${shown("price_cents", bc.cost_cents)} → ${shown("price_cents", ac.cost_cents)}`);
  }
  return lines;
}

interface Line {
  icon: ReactNode;
  tone?: "good" | "bad";
  text: ReactNode;
  detail?: ReactNode;
  changes?: string[];
  struck?: boolean;
}

function describe(event: HistoryEvent): Line | null {
  switch (event.kind) {
    case "added":
      return {
        icon: <Plus />,
        tone: "good",
        text: `Added${event.quantity > 1 ? ` (${event.quantity})` : ""}`,
        detail: whereWords(event.to),
      };
    case "moved":
      // The pieces split off to be retired: they did not go anywhere.
      if (event.note === "Retired") {
        return {
          icon: <Split />,
          text: `Split off${event.from ? ` from ${whereWords(event.from)}` : ""} to be retired`,
        };
      }
      return {
        icon: <ArrowRightLeft />,
        text: `Moved${event.quantity > 1 ? ` (${event.quantity})` : ""} to ${whereWords(event.to, event.from?.locationId !== event.to.locationId ? event.to.location : null)}`,
        detail: [event.from ? `From ${whereWords(event.from)}` : null, event.note].filter(Boolean).join(" · "),
      };
    case "split":
      return {
        icon: <Split />,
        text: (
          <>
            {event.quantity} split off as{" "}
            {event.splitTo ? (
              <Link href={`/assets/${event.splitTo.id}`} className={styles.link}>
                {event.splitTo.tag}
              </Link>
            ) : (
              "a new entry"
            )}
            {event.note === "Retired" ? ", retired" : ` to ${whereWords(event.to)}`}
          </>
        ),
        detail: event.note && event.note !== "Retired" ? event.note : undefined,
      };
    case "repair":
    case "service":
      return {
        icon: <Wrench />,
        struck: event.removed !== null,
        text: `${event.kind === "repair" ? "Repair" : "Service"} on ${formatDay(event.doneOn)}: ${event.work}`,
        detail: event.removed
          ? `Taken back: ${event.removed.reason}`
          : [event.doneBy, event.plan, event.costCents !== null ? formatCents(event.costCents) : null]
              .filter(Boolean)
              .join(" · "),
      };
    case "check":
      return {
        icon: <ClipboardCheck />,
        tone: event.result === "missing" ? "bad" : undefined,
        text:
          event.result === "seen"
            ? `Seen in the room check of ${event.place ?? "a place"}`
            : event.result === "missing"
              ? `Missing in the room check of ${event.place ?? "a place"} (${event.found} of ${event.expected})`
              : `Found in ${event.place ?? "another place"} during its room check`,
      };
    case "change": {
      const a = event.after ?? {};
      switch (event.action) {
        case "asset.changed":
          return { icon: <Pencil />, text: "Changed", changes: changeLines(event.before, event.after) };
        case "asset.retired": {
          const received = (a.costs as Raw | undefined)?.received_cents;
          return {
            icon: <PackageMinus />,
            tone: "bad",
            text: `Retired: ${RETIREMENT_LABEL[a.how as Retirement] ?? "retired"} on ${formatDay(String(a.on ?? ""))}`,
            detail: [
              String(a.reason ?? ""),
              received !== undefined ? `Received ${formatCents(Number(received))}` : null,
            ]
              .filter(Boolean)
              .join(" · "),
          };
        }
        case "asset.brought_back":
          return { icon: <History />, tone: "good", text: "Brought back", detail: String(a.reason ?? "") };
        case "asset.plan_added":
          return {
            icon: <Wrench />,
            text: `Service plan added: ${String(a.plan ?? "")}`,
            detail: [
              a.every_count ? everyWords(Number(a.every_count), a.every_unit as ServiceUnit) : null,
              a.next_due ? `first due ${formatDay(String(a.next_due))}` : null,
              a.supplier ? String(a.supplier) : null,
            ]
              .filter(Boolean)
              .join(" · "),
          };
        case "asset.plan_changed":
          return {
            icon: <Wrench />,
            text: `Service plan changed: ${String(a.plan ?? "")}`,
            changes: planLines(event.before, event.after),
          };
        case "asset.maintenance_corrected":
          return {
            icon: <Pencil />,
            text: `${a.kind === "service" ? "Service" : "Repair"} of ${formatDay(String((event.before ?? {}).done_on ?? a.done_on ?? ""))} corrected`,
            changes: correctionLines(event.before, event.after),
          };
        case "asset.photo_changed":
          return { icon: <Pencil />, text: "Photo changed" };
        case "asset.photo_removed":
          return { icon: <Pencil />, text: "Photo taken off" };
        case "asset.file_added":
          return {
            icon: <FilePlus2 />,
            text: `${FILE_KIND_LABEL[a.kind as FileKind] ?? "Paper"} added: ${String(a.title ?? "")}`,
          };
        case "asset.file_removed": {
          const b = event.before ?? {};
          return {
            icon: <FilePlus2 />,
            text: `Paper taken off: ${String(b.title ?? "")}`,
            detail: String(a.reason ?? ""),
          };
        }
        default:
          return null;
      }
    }
  }
}

/**
 * An asset's whole story, newest first (ADR-108): where it went and how it split, every
 * repair and service (taken-back ones struck through), the room checks that saw it, and every
 * change. Amounts only for those who see costs: the database leaves them out for the rest.
 */
export function AssetHistory({ events, timeZone }: { events: readonly HistoryEvent[]; timeZone: string }) {
  const when = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const lines = events.flatMap((event, i) => {
    const line = describe(event);
    return line ? [{ key: `${event.kind}-${event.at}-${i}`, event, line }] : [];
  });
  if (lines.length === 0) return <EmptyList icon={<History />}>No history yet</EmptyList>;
  return (
    <ol className={styles.timeline}>
      {lines.map(({ key, event, line }) => (
        <li key={key}>
          <span className={styles.dot} data-tone={line.tone} aria-hidden="true">
            {line.icon}
          </span>
          <div className={styles.eventText}>
            <p className={line.struck ? styles.struck : undefined}>{line.text}</p>
            {line.changes?.length ? (
              <ul className={styles.changes}>
                {line.changes.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            ) : null}
            <small>
              {[line.detail || null, event.at ? when.format(new Date(event.at)) : null, event.by]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </div>
        </li>
      ))}
    </ol>
  );
}
