"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MapPin, Plus, Tag } from "lucide-react";
import { Badge, Button, Field, Input, Switch } from "@makola/ui";
import { formatMonths, type AssetSetup, type Category, type Place } from "@/lib/admin/assets";
import {
  deleteAssetCategory,
  deletePlace,
  saveAssetCategory,
  savePlace,
  type AssetActionResult,
} from "@/lib/admin/asset-actions";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { EmptyList } from "../EmptyList";
import { PanelSection, SidePanel } from "../SidePanel";
import { DeleteButton, DeleteFooter, DeleteNote } from "./DeleteStep";
import styles from "./assets.module.css";
import { Pager } from "../Pager";
import { usePages } from "../usePages";
import { ViewTiles } from "../ViewTiles";

export type SetupTab = "places" | "categories";

type Open = { tab: "places"; row: Place | null } | { tab: "categories"; row: Category | null } | null;

/**
 * What the register is organised by (ADR-108): the places of the location (rooms and areas) and
 * the categories with their useful life for the estimated value. Each opens in the side panel;
 * nothing is deleted, only switched off, and a place that still holds assets stays in use.
 * Suppliers are the whole business's, under Inventory (ADR-110).
 */
export function AssetSetupView({ setup, tab: first }: { setup: AssetSetup; tab: SetupTab }) {
  const [tab, setTab] = useState<SetupTab>(first);
  const [open, setOpen] = useState<Open>(null);
  const places = usePages(setup.places);
  const categories = usePages(setup.categories);
  const { flash, region } = useAdminFlash();
  const { can } = setup;

  const choose = (key: SetupTab) => {
    setTab(key);
    window.history.replaceState(null, "", key === "places" ? "/assets/setup" : `/assets/setup?tab=${key}`);
  };
  const newLabel = tab === "places" ? "New place" : "New category";
  const done = (message: string) => {
    setOpen(null);
    flash(message, "good");
  };

  return (
    <>
      <header className={adminStyles.productsHead}>
        <h1 className={adminStyles.productsTitle}>Setup</h1>
        {can.edit ? (
          <div className={adminStyles.headActions}>
            <Button variant="primary" onClick={() => setOpen({ tab, row: null } as Open)}>
              <Plus aria-hidden="true" />
              {newLabel}
            </Button>
          </div>
        ) : null}
      </header>

      <ViewTiles
        label="Show"
        tiles={[
          { value: "places", label: "Places", icon: <MapPin />, count: setup.places.length },
          { value: "categories", label: "Categories", icon: <Tag />, count: setup.categories.length },
        ]}
        value={tab}
        onChange={choose}
      />

      <section className={`${adminStyles.productsCard} ${styles.detail}`} aria-label="Setup">
        <div>
          {tab === "places" ? (
            setup.places.length === 0 ? (
              <EmptyList icon={<MapPin />}>No places yet</EmptyList>
            ) : (
              <table className={`${adminStyles.table} ${styles.setupTable}`} aria-label="Places">
                <thead>
                  <tr>
                    <th scope="col">Place</th>
                    <th scope="col">Assets</th>
                    <th scope="col">
                      <span className={styles.srOnly}>Status</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {places.rows.map((p) => (
                    <tr key={p.id} onClick={() => can.edit && setOpen({ tab: "places", row: p })}>
                      <td className={p.isActive ? undefined : styles.off}>
                        <RowName edit={can.edit} onOpen={() => setOpen({ tab: "places", row: p })}>
                          {p.name}
                        </RowName>
                      </td>
                      <td>
                        {p.assets > 0 ? (
                          <Link
                            href={`/assets?place=${p.id}`}
                            className={styles.link}
                            onClick={(e) => e.stopPropagation()}
                          >
                            {p.assets}
                          </Link>
                        ) : (
                          <span className={adminStyles.muted}>0</span>
                        )}
                      </td>
                      <td>
                        <InUse on={p.isActive} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : (
            <table className={`${adminStyles.table} ${styles.setupTable}`} aria-label="Categories">
              <thead>
                <tr>
                  <th scope="col">Category</th>
                  <th scope="col">Useful life</th>
                  <th scope="col" className={styles.narrow}>
                    Value left
                  </th>
                  <th scope="col">Assets</th>
                  <th scope="col">
                    <span className={styles.srOnly}>Status</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {categories.rows.map((c) => (
                  <tr key={c.id} onClick={() => can.edit && setOpen({ tab: "categories", row: c })}>
                    <td className={c.isActive ? undefined : styles.off}>
                      <RowName edit={can.edit} onOpen={() => setOpen({ tab: "categories", row: c })}>
                        {c.name}
                      </RowName>
                    </td>
                    <td className={adminStyles.muted}>
                      {c.usefulLifeMonths ? formatMonths(c.usefulLifeMonths) : null}
                    </td>
                    <td className={`${adminStyles.muted} ${styles.narrow}`}>{c.residualPercent}%</td>
                    <td>
                      {c.assets > 0 ? (
                        <Link
                          href={`/assets?category=${c.id}`}
                          className={styles.link}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {c.assets}
                        </Link>
                      ) : (
                        <span className={adminStyles.muted}>0</span>
                      )}
                    </td>
                    <td>
                      <InUse on={c.isActive} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {tab === "places" ? <Pager {...places.pager} quiet /> : <Pager {...categories.pager} quiet />}
      </section>

      {open?.tab === "places" ? (
        <PlacePanel setup={setup} place={open.row} onClose={() => setOpen(null)} onDone={done} />
      ) : open?.tab === "categories" ? (
        <CategoryPanel setup={setup} category={open.row} onClose={() => setOpen(null)} onDone={done} />
      ) : null}
      {region}
    </>
  );
}

function RowName({ edit, onOpen, children }: { edit: boolean; onOpen: () => void; children: string }) {
  return edit ? (
    <button
      type="button"
      className={styles.rowLink}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
    >
      {children}
    </button>
  ) : (
    <span className={styles.rowLink}>{children}</span>
  );
}

/** Only what is switched off is marked: in use is the normal case. */
function InUse({ on }: { on: boolean }) {
  return on ? null : <Badge tone="neutral">Off</Badge>;
}

type Problems = Partial<Record<string, string>>;

function useSave(onDone: (message: string) => void) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<Problems>({});
  const run = (work: () => Promise<AssetActionResult>, message: string) =>
    start(async () => {
      setError(null);
      const result = await work();
      if (!result.ok) {
        if (result.field) setProblems({ [result.field]: result.error });
        else setError(result.error ?? "Something went wrong.");
        return;
      }
      router.refresh();
      onDone(message);
    });
  return { pending, error, problems, setProblems, run };
}

function Footer({
  pending,
  onClose,
  onSave,
  label,
}: {
  pending: boolean;
  onClose: () => void;
  onSave: () => void;
  label: string;
}) {
  return (
    <>
      <Button onClick={onClose}>Cancel</Button>
      <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={onSave}>
        {label}
      </Button>
    </>
  );
}

function PlacePanel({
  setup,
  place,
  onClose,
  onDone,
}: {
  setup: AssetSetup;
  place: Place | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [name, setName] = useState(place?.name ?? "");
  const [active, setActive] = useState(place?.isActive ?? true);
  const [deleting, setDeleting] = useState(false);
  const { pending, error, problems, setProblems, run } = useSave(onDone);
  const save = () => {
    if (!name.trim()) return setProblems({ name: "Give the place a name" });
    run(
      () => savePlace({ ...(place ? { id: place.id } : {}), locationId: setup.location.id, name, isActive: active }),
      place ? `${name.trim()} saved.` : `${name.trim()} added.`,
    );
  };
  return (
    <SidePanel
      className={styles.detail}
      title={place ? place.name : "New place"}
      onClose={onClose}
      dismissOnBackdrop={name === (place?.name ?? "") && active === (place?.isActive ?? true)}
      error={error}
      footer={
        place && deleting ? (
          <DeleteFooter
            pending={pending}
            label="Delete place"
            onBack={() => setDeleting(false)}
            onDelete={() => run(() => deletePlace(place.id), `${place.name} deleted.`)}
          />
        ) : (
          <>
            {place ? <DeleteButton disabled={pending} onClick={() => setDeleting(true)} /> : null}
            <Footer pending={pending} onClose={onClose} onSave={save} label={place ? "Save place" : "Add place"} />
          </>
        )
      }
    >
      {place && deleting ? (
        <DeleteNote title="Delete place">
          {place.name} goes from the list for good. Only a place that never held an asset and never had a room check can
          be deleted; any other is switched off instead.
        </DeleteNote>
      ) : (
        <PanelSection title="Place" quiet>
          <div className={styles.fields}>
            <Field label="Name" required error={problems.name}>
              <Input
                maxLength={60}
                placeholder="e.g. Walk-in cooler"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            {place ? (
              <Switch
                label="In use"
                hint={place.assets > 0 ? "Move its assets first." : undefined}
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
              />
            ) : null}
          </div>
        </PanelSection>
      )}
    </SidePanel>
  );
}

function CategoryPanel({
  setup,
  category,
  onClose,
  onDone,
}: {
  setup: AssetSetup;
  category: Category | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const costs = setup.can.costs;
  const [name, setName] = useState(category?.name ?? "");
  const [life, setLife] = useState(category?.usefulLifeMonths ? String(category.usefulLifeMonths) : "");
  const [residual, setResidual] = useState(String(category?.residualPercent ?? 0));
  const [active, setActive] = useState(category?.isActive ?? true);
  const [deleting, setDeleting] = useState(false);
  const { pending, error, problems, setProblems, run } = useSave(onDone);
  const save = () => {
    const months = life.trim() ? Number(life.trim()) : null;
    const left = Number(residual.trim() || "0");
    const found: Problems = {};
    if (!name.trim()) found.name = "Give the category a name";
    if (months !== null && (!Number.isInteger(months) || months < 1 || months > 600))
      found.life = "Months, from 1 to 600";
    if (!Number.isInteger(left) || left < 0 || left > 90) found.residual = "From 0 to 90";
    setProblems(found);
    if (Object.keys(found).length) return;
    run(
      () =>
        saveAssetCategory({
          ...(category ? { id: category.id } : {}),
          name,
          ...(costs ? { usefulLifeMonths: months, residualPercent: left } : {}),
          isActive: active,
        }),
      category ? `${name.trim()} saved.` : `${name.trim()} added.`,
    );
  };
  return (
    <SidePanel
      className={styles.detail}
      title={category ? category.name : "New category"}
      onClose={onClose}
      dismissOnBackdrop={false}
      error={error}
      footer={
        category && deleting ? (
          <DeleteFooter
            pending={pending}
            label="Delete category"
            onBack={() => setDeleting(false)}
            onDelete={() => run(() => deleteAssetCategory(category.id), `${category.name} deleted.`)}
          />
        ) : (
          <>
            {category ? <DeleteButton disabled={pending} onClick={() => setDeleting(true)} /> : null}
            <Footer
              pending={pending}
              onClose={onClose}
              onSave={save}
              label={category ? "Save category" : "Add category"}
            />
          </>
        )
      }
    >
      {category && deleting ? (
        <DeleteNote title="Delete category">
          {category.name} goes from the list for good. Only a category no asset has ever been in can be deleted; any
          other is switched off instead.
        </DeleteNote>
      ) : (
        <>
          <PanelSection title="Category" quiet>
            <div className={styles.fields}>
              <Field label="Name" required error={problems.name}>
                <Input
                  maxLength={60}
                  placeholder="e.g. Signage"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </Field>
              {category ? (
                <Switch label="In use" checked={active} onChange={(e) => setActive(e.target.checked)} />
              ) : null}
            </div>
          </PanelSection>
          {costs ? (
            <PanelSection title="Value" quiet>
              <div className={styles.fields}>
                <div className={styles.pair}>
                  <Field label="Useful life, months" error={problems.life}>
                    <Input inputMode="numeric" value={life} onChange={(e) => setLife(e.target.value)} />
                  </Field>
                  <Field label="Value left, %" error={problems.residual}>
                    <Input inputMode="numeric" value={residual} onChange={(e) => setResidual(e.target.value)} />
                  </Field>
                </div>
              </div>
            </PanelSection>
          ) : null}
        </>
      )}
    </SidePanel>
  );
}
