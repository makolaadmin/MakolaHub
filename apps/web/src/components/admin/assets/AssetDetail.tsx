"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRightLeft,
  FileText,
  ImageIcon,
  MoreHorizontal,
  Pencil,
  Plus,
  Printer,
  Trash2,
  Wrench,
} from "lucide-react";
import { Badge, Button, Menu, Notice, Panel, type MenuEntry } from "@makola/ui";
import {
  CONDITION_LABEL,
  everyWords,
  FILE_KIND_LABEL,
  formatCents,
  formatDay,
  formatGain,
  formatMonths,
  RETIREMENT_LABEL,
  STATUS_LABEL,
  STATUS_TONE,
  type Asset,
  type AssetFile,
  type AssetSetup,
  type HistoryEvent,
  type MaintenanceRecord,
  type Plan,
  serviceTarget,
} from "@/lib/admin/assets";
import { setAssetPhoto } from "@/lib/admin/asset-actions";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { PageHeader } from "../PageHeader";
import { fitPhotos, PICTURE_UNREADABLE } from "@/lib/admin/shrink-photo";
import { AssetHistory } from "./AssetHistory";
import { BringBackPanel, DeleteAssetPanel, MovePanel, PaperPanel, RemovePaperPanel, RetirePanel } from "./AssetPanels";
import { CorrectPanel, LogPanel, PlanPanel, TakeBackPanel } from "./ServicePanels";
import styles from "./assets.module.css";
import { LabelsPanel } from "./LabelsPanel";

type Open =
  | { kind: "label" | "move" | "retire" | "delete" | "back" | "paper" | "addPlan" }
  | { kind: "remove"; file: AssetFile }
  | { kind: "plan"; plan: Plan }
  | { kind: "log"; planId?: string }
  | { kind: "correct" | "takeBack"; record: MaintenanceRecord }
  | null;

/**
 * One asset (ADR-108), in the order page's frame: what it is, what it cost and is worth (for
 * those who see costs; an estimate), its service, its whole history; beside it the photo,
 * where it is now, its papers and the group it split from or into. Moving, retiring and
 * papers open in the side panel; changing its details opens the editor.
 */
export function AssetDetail({
  asset,
  setup,
  history,
  photoUrl,
  fileUrls,
}: {
  asset: Asset;
  setup: AssetSetup;
  history: readonly HistoryEvent[];
  photoUrl: string | null;
  fileUrls: Record<string, string>;
}) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const [open, setOpen] = useState<Open>(null);
  const [photoPending, startPhoto] = useTransition();
  const photoInput = useRef<HTMLInputElement>(null);
  const { can, costs, where } = asset;
  const retired = asset.retired;
  const life = costs?.usefulLifeMonths ?? costs?.categoryLifeMonths ?? null;

  // Back from the editor: say so once, and leave the address clean.
  const saved = useSearchParams().get("saved");
  useEffect(() => {
    if (saved !== "added" && saved !== "changed") return;
    flash(saved === "added" ? `${asset.name} added as ${asset.tag}.` : `${asset.name} saved.`, "good");
    router.replace(`/assets/${asset.id}`, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved]);

  const done = (message: string, openId?: string) => {
    setOpen(null);
    flash(message, "good");
    if (openId && openId !== asset.id) router.push(`/assets/${openId}`);
  };

  const changePhoto = (file: File | null) => {
    const form = new FormData();
    form.set("id", asset.id);
    if (file) form.set("photo", file);
    startPhoto(async () => {
      const fitted = await fitPhotos(form, "product");
      if (!fitted) return flash(PICTURE_UNREADABLE, "bad");
      const result = await setAssetPhoto(fitted);
      if (!result.ok) return flash(result.error ?? "The photo could not be saved.", "bad");
      router.refresh();
      flash(file ? "Photo saved." : "Photo removed.", "good");
    });
  };

  const more: MenuEntry[] = [
    // A label for its QR code (ADR-128); a retired asset gets none.
    ...(retired
      ? []
      : [
          {
            label: "Print label",
            icon: <Printer aria-hidden="true" />,
            onSelect: () => setOpen({ kind: "label" }),
          },
          ...(can.edit || can.retire ? [{ separator: true } as const] : []),
        ]),
    ...(can.edit
      ? [
          {
            label: "Log work",
            icon: <Wrench aria-hidden="true" />,
            onSelect: () => setOpen({ kind: "log" }),
          },
          { label: "Add a paper", icon: <Plus aria-hidden="true" />, onSelect: () => setOpen({ kind: "paper" }) },
        ]
      : []),
    ...(can.retire
      ? [
          ...(can.edit ? [{ separator: true } as const] : []),
          { label: "Retire…", tone: "danger" as const, onSelect: () => setOpen({ kind: "retire" }) },
          ...(retired
            ? []
            : [{ label: "Delete…", tone: "danger" as const, onSelect: () => setOpen({ kind: "delete" as const }) }]),
        ]
      : []),
    ...(can.bringBack ? [{ label: "Bring back…", onSelect: () => setOpen({ kind: "back" }) }] : []),
  ];

  const warranty = asset.warrantyUntil
    ? `${formatDay(asset.warrantyUntil)}${asset.warrantyEnded ? " · ended" : ""}`
    : null;
  const facts: Array<[string, React.ReactNode]> = [
    ["Make", asset.make],
    ["Model", asset.model],
    ["Serial number", asset.serialNumber],
    ["Power", asset.power],
    ["Condition", asset.condition ? CONDITION_LABEL[asset.condition] : null],
    [
      "Supplier",
      asset.supplierId ? (
        <Link
          href={can.edit ? `/suppliers/${asset.supplierId}` : `/assets?supplier=${asset.supplierId}`}
          className={styles.link}
        >
          {asset.supplier}
        </Link>
      ) : null,
    ],
    ["Bought on", asset.boughtOn ? formatDay(asset.boughtOn) : null],
    ["Warranty until", warranty],
  ];
  const shownFacts = facts.filter(([, value]) => Boolean(value));

  return (
    <div className={`${adminStyles.editorPage} ${styles.detail}`}>
      <PageHeader
        sticky
        title={
          <span className={styles.title}>
            {asset.name}
            <span className={styles.titleTag}>{asset.tag}</span>
          </span>
        }
        parent={{ href: "/assets", label: "Assets" }}
        note={`${asset.category}${asset.quantity > 1 ? ` · ${asset.quantity} pieces` : ""}`}
        actions={
          <>
            {more.length > 0 ? (
              <Menu
                label={`More actions for ${asset.name}`}
                iconOnly
                trigger={<MoreHorizontal aria-hidden="true" />}
                items={more}
              />
            ) : null}
            {can.edit ? (
              <Button onClick={() => router.push(`/assets/${asset.id}/edit`)}>
                <Pencil aria-hidden="true" />
                Edit
              </Button>
            ) : null}
            {can.move ? (
              <Button variant="primary" onClick={() => setOpen({ kind: "move" })}>
                <ArrowRightLeft aria-hidden="true" />
                Move
              </Button>
            ) : null}
          </>
        }
      />

      {region}
      {retired ? (
        <Notice tone="warn" title={`${RETIREMENT_LABEL[retired.how]} on ${formatDay(retired.on)}`}>
          {retired.reason}
        </Notice>
      ) : null}

      <div className={adminStyles.editor}>
        <div className={adminStyles.column}>
          <Panel className={adminStyles.card} title="Details">
            {shownFacts.length === 0 && !asset.notes ? <p className={styles.cardEmpty}>No details yet.</p> : null}
            <dl className={styles.facts}>
              {shownFacts.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
              {asset.notes ? (
                <div className={styles.whole}>
                  <dt>Notes</dt>
                  <dd className={styles.notes}>{asset.notes}</dd>
                </div>
              ) : null}
            </dl>
          </Panel>

          {costs ? (
            <Panel className={adminStyles.card} title="Value">
              <dl className={styles.money}>
                <div>
                  <dt>Paid</dt>
                  <dd>{formatCents(costs.paidCents)}</dd>
                  {asset.quantity > 1 && costs.priceCents !== null ? (
                    <small>{formatCents(costs.priceCents)} each</small>
                  ) : null}
                </div>
                <div>
                  <dt>{retired ? "Estimated value when retired" : "Estimated value"}</dt>
                  <dd>{formatCents(costs.valueCents)}</dd>
                </div>
                {retired?.how === "sold" ? (
                  <div>
                    <dt>Received</dt>
                    <dd>{formatCents(retired.receivedCents)}</dd>
                    {costs.gainCents !== null ? (
                      <small className={costs.gainCents < 0 ? styles.loss : styles.gain}>
                        {formatGain(costs.gainCents)} {costs.gainCents < 0 ? "loss" : "gain"}
                      </small>
                    ) : null}
                  </div>
                ) : (
                  <div>
                    <dt>Useful life</dt>
                    <dd>{formatMonths(life)}</dd>
                  </div>
                )}
              </dl>
            </Panel>
          ) : null}

          <Panel
            className={adminStyles.card}
            title="Service"
            actions={
              can.edit ? (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setOpen({ kind: "addPlan" })}>
                    <Plus aria-hidden="true" />
                    Add plan
                  </Button>
                  <Button size="sm" onClick={() => setOpen({ kind: "log" })}>
                    <Wrench aria-hidden="true" />
                    Log repair
                  </Button>
                </>
              ) : null
            }
          >
            {asset.plans.length === 0 && asset.records.length === 0 ? (
              <p className={styles.cardEmpty}>No plans or repairs yet.</p>
            ) : null}
            {asset.plans.length > 0 ? (
              <ul className={styles.serviceList} aria-label="Service plans">
                {asset.plans.map((p) => {
                  const live = p.isActive && !retired;
                  return (
                    <li key={p.id}>
                      <div className={styles.serviceText}>
                        <p>
                          {can.edit ? (
                            <button
                              type="button"
                              className={styles.rowLink}
                              onClick={() => setOpen({ kind: "plan", plan: p })}
                            >
                              {p.name}
                            </button>
                          ) : (
                            <span>{p.name}</span>
                          )}
                        </p>
                        <small>{[everyWords(p.everyCount, p.everyUnit), p.supplier].filter(Boolean).join(" · ")}</small>
                      </div>
                      <div className={`${styles.serviceDue} ${live && p.late ? styles.late : ""}`}>
                        {live ? (
                          <>
                            {formatDay(p.nextDue)}
                            {p.late ? <span className={styles.srOnly}> (late)</span> : null}
                          </>
                        ) : (
                          <span className={styles.paused}>Paused</span>
                        )}
                      </div>
                      {can.edit && live ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Log ${p.name}`}
                          onClick={() => setOpen({ kind: "log", planId: p.id })}
                        >
                          Log
                        </Button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}

            {asset.records.length > 0 ? (
              <>
                <h3 className={styles.serviceHead}>Repairs and services</h3>
                <ul className={styles.serviceList} aria-label="Repairs and services">
                  {asset.records.map((r) => (
                    <li key={r.id}>
                      <div className={styles.serviceText}>
                        <p>
                          <Badge className={styles.badge} tone={r.kind === "repair" ? "warn" : "info"}>
                            {r.kind === "repair" ? "Repair" : "Service"}
                          </Badge>{" "}
                          {r.work}
                        </p>
                        <small>
                          {[formatDay(r.doneOn), r.who, r.costCents !== null ? formatCents(r.costCents) : null]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </div>
                      {can.edit ? (
                        <Menu
                          label={`Actions for the ${r.kind} on ${formatDay(r.doneOn)}`}
                          iconOnly
                          trigger={<MoreHorizontal aria-hidden="true" />}
                          items={[
                            {
                              label: "Correct…",
                              icon: <Pencil aria-hidden="true" />,
                              onSelect: () => setOpen({ kind: "correct", record: r }),
                            },
                            { separator: true },
                            {
                              label: "Take back…",
                              tone: "danger",
                              onSelect: () => setOpen({ kind: "takeBack", record: r }),
                            },
                          ]}
                        />
                      ) : null}
                    </li>
                  ))}
                </ul>
                {asset.recordsTotal > asset.records.length ? (
                  <p className={styles.estimate}>
                    Latest {asset.records.length} of {asset.recordsTotal}. The rest are in the history.
                  </p>
                ) : null}
              </>
            ) : null}
          </Panel>

          <Panel className={adminStyles.card} title="History">
            <AssetHistory events={history} timeZone={setup.location.timeZone} />
          </Panel>
        </div>

        <div className={adminStyles.column}>
          <Panel className={adminStyles.card} title="Photo">
            {photoUrl ? (
              // A signed link to a private photo: not for the image optimiser.
              // eslint-disable-next-line @next/next/no-img-element
              <img className={styles.photoImage} src={photoUrl} alt={asset.name} />
            ) : (
              <div className={styles.photoEmpty}>
                <ImageIcon aria-hidden="true" />
              </div>
            )}
            {can.edit ? (
              <div className={styles.photoActions}>
                <input
                  ref={photoInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  aria-label="Photo"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    e.target.value = "";
                    if (file) changePhoto(file);
                  }}
                />
                <Button
                  size="sm"
                  pending={photoPending}
                  pendingLabel="Saving…"
                  onClick={() => photoInput.current?.click()}
                >
                  {asset.photoPath ? "Replace" : "Add photo"}
                </Button>
                {asset.photoPath ? (
                  <Button size="sm" variant="ghost" disabled={photoPending} onClick={() => changePhoto(null)}>
                    Remove
                  </Button>
                ) : null}
              </div>
            ) : null}
          </Panel>

          <Panel className={adminStyles.card} title="Where it is">
            <dl className={styles.where}>
              <div>
                <dt>Status</dt>
                <dd>
                  <Badge className={styles.badge} tone={STATUS_TONE[asset.status]}>
                    {STATUS_LABEL[asset.status]}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt>Place</dt>
                <dd>{where.place ?? "No place"}</dd>
              </div>
              <div>
                <dt>Division</dt>
                <dd>{where.division ?? "Whole location"}</dd>
              </div>
              {where.staff ? (
                <div>
                  <dt>Person</dt>
                  <dd>{where.staff}</dd>
                </div>
              ) : null}
            </dl>
          </Panel>

          <Panel
            className={adminStyles.card}
            title="Papers"
            actions={
              can.edit ? (
                <Button size="sm" variant="ghost" onClick={() => setOpen({ kind: "paper" })}>
                  <Plus aria-hidden="true" />
                  Add
                </Button>
              ) : null
            }
          >
            {asset.files.length === 0 ? (
              <p className={styles.cardEmpty}>No papers yet.</p>
            ) : (
              <ul className={styles.papers}>
                {asset.files.map((f) => (
                  <li key={f.id}>
                    <span className={styles.paperIcon} aria-hidden="true">
                      {f.contentType === "application/pdf" ? <FileText /> : <ImageIcon />}
                    </span>
                    <span className={styles.paperText}>
                      {fileUrls[f.path] ? (
                        <a href={fileUrls[f.path]} target="_blank" rel="noopener noreferrer">
                          {f.title}
                        </a>
                      ) : (
                        f.title
                      )}
                      <small>
                        {[
                          FILE_KIND_LABEL[f.kind],
                          f.maintenance
                            ? `${f.maintenance.kind === "repair" ? "repair" : "service"} of ${formatDay(f.maintenance.doneOn)}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </span>
                    {can.edit ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Remove ${f.title}`}
                        onClick={() => setOpen({ kind: "remove", file: f })}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {asset.splitFrom || asset.parts.length > 0 ? (
            <Panel className={adminStyles.card} title="Group">
              <div className={styles.fields}>
                {asset.splitFrom ? (
                  <p className={styles.note}>
                    Split from{" "}
                    <Link href={`/assets/${asset.splitFrom.id}`} className={styles.link}>
                      {asset.splitFrom.tag} {asset.splitFrom.name}
                    </Link>
                  </p>
                ) : null}
                {asset.parts.length > 0 ? (
                  <div>
                    <p className={styles.note}>Split off from this one:</p>
                    <div className={styles.parts}>
                      {asset.parts.map((p) => (
                        <Link key={p.id} href={`/assets/${p.id}`} className={styles.part}>
                          {p.tag} ×{p.quantity}
                          {p.status === "retired" ? " · retired" : ""}
                        </Link>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </Panel>
          ) : null}
        </div>
      </div>

      {open?.kind === "move" ? (
        <MovePanel asset={asset} setup={setup} onClose={() => setOpen(null)} onDone={done} />
      ) : open?.kind === "label" ? (
        <LabelsPanel
          title="Print label"
          wanted={{ locationId: setup.location.id, id: asset.id }}
          onClose={() => setOpen(null)}
        />
      ) : open?.kind === "retire" ? (
        <RetirePanel asset={asset} today={asset.today} onClose={() => setOpen(null)} onDone={done} />
      ) : open?.kind === "delete" ? (
        <DeleteAssetPanel asset={asset} onClose={() => setOpen(null)} />
      ) : open?.kind === "back" ? (
        <BringBackPanel asset={asset} onClose={() => setOpen(null)} onDone={done} />
      ) : open?.kind === "paper" ? (
        <PaperPanel asset={asset} onClose={() => setOpen(null)} onDone={done} />
      ) : open?.kind === "remove" ? (
        <RemovePaperPanel asset={asset} file={open.file} onClose={() => setOpen(null)} onDone={done} />
      ) : open?.kind === "addPlan" || open?.kind === "plan" ? (
        <PlanPanel
          target={serviceTarget(asset)}
          suppliers={setup.suppliers}
          today={asset.today}
          plan={open.kind === "plan" ? open.plan : undefined}
          onClose={() => setOpen(null)}
          onDone={done}
        />
      ) : open?.kind === "log" ? (
        <LogPanel
          target={serviceTarget(asset)}
          suppliers={setup.suppliers}
          today={asset.today}
          planId={open.planId ?? null}
          onClose={() => setOpen(null)}
          onDone={done}
        />
      ) : open?.kind === "correct" ? (
        <CorrectPanel
          target={serviceTarget(asset)}
          suppliers={setup.suppliers}
          today={asset.today}
          record={open.record}
          onClose={() => setOpen(null)}
          onDone={done}
        />
      ) : open?.kind === "takeBack" ? (
        <TakeBackPanel target={serviceTarget(asset)} record={open.record} onClose={() => setOpen(null)} onDone={done} />
      ) : null}
    </div>
  );
}
