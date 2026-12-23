"use client";

import { useRef, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BadgePercent, Eye, GalleryHorizontal, MoreVertical, Plus, TicketPercent } from "lucide-react";
import { Badge, Button, ConfirmDialog, Menu, type MenuEntry } from "@makola/ui";
import {
  appliesText,
  codeLimitsText,
  datesText,
  savingText,
  STATE_LABEL,
  STATE_TONE,
  type Banner,
  type Offer,
  type PromoCode,
  type PromotionState,
  type Promotions,
  type PromotionSide,
} from "@/lib/admin/promotions";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { archivePromotion, moveBanner, setPromotionActive } from "@/lib/admin/promotion-actions";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { BannerPanel, CodePanel, OfferPanel } from "./PromotionPanels";
import styles from "./promotions.module.css";

export type PromotionTab = "offers" | "codes" | "banners";
type Kind = "offer" | "code" | "banner";

const TABS: ReadonlyArray<{ key: PromotionTab; label: string; noun: string; kind: Kind }> = [
  { key: "offers", label: "Offers", noun: "offer", kind: "offer" },
  { key: "codes", label: "Promo codes", noun: "code", kind: "code" },
  { key: "banners", label: "Banners", noun: "banner", kind: "banner" },
];

/** What the side panel has open; `side` is the division it belongs to, null for a new one. */
type Editing =
  | { kind: "offer"; item: Offer | null; side: PromotionSide | null }
  | { kind: "code"; item: PromoCode | null; side: PromotionSide | null }
  | { kind: "banner"; item: Banner | null; side: PromotionSide | null };

/**
 * Promotions (M3.5, ADR-079, owner request: clean and clear). Three tabs in one card:
 * offers (automatic, on the menu), promo codes (typed at checkout or the till) and
 * banners (up to three in each division). The Kitchen's and the Store's are one list, the
 * Kitchen's first; whose a new one is, is chosen when it is made (ADR-093). Each row has an on/off switch with its state, and a menu;
 * one side panel creates or edits. The tabs share one set of columns and one smallest
 * height, so switching tabs moves nothing (owner request, 2026-12-22). Staff without promotions.manage see it read-only.
 */
export function PromotionsView({
  sides,
  initialTab,
}: {
  /** Each division whose promotions the person sees; at least one. */
  sides: readonly PromotionSide[];
  initialTab: PromotionTab;
}) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const [tab, setTab] = useState<PromotionTab>(initialTab);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [archiving, setArchiving] = useState<{ kind: Kind; id: string; name: string; side: PromotionSide } | null>(
    null,
  );
  // A switch moves at once; the server's value returns with the refresh.
  const [switched, setSwitched] = useState<Record<string, boolean>>({});
  const [pending, start] = useTransition();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const both = sides.length > 1;
  const manageable = sides.filter((s) => s.promotions.canManage);
  const canManage = manageable.length > 0;
  const rows = {
    offers: sides.flatMap((side) => side.promotions.offers.map((item) => ({ side, item }))),
    codes: sides.flatMap((side) => side.promotions.codes.map((item) => ({ side, item }))),
    banners: sides.flatMap((side) => side.promotions.banners.map((item, index) => ({ side, item, index }))),
  };
  const current = TABS.find((t) => t.key === tab) ?? TABS[0]!;

  const chooseTab = (next: PromotionTab) => {
    setTab(next);
    window.history.replaceState(null, "", next === "offers" ? "?" : `?tab=${next}`);
  };
  const moveTab = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = TABS.findIndex((t) => t.key === tab);
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + TABS.length) % TABS.length;
    chooseTab(TABS[next]!.key);
    tabRefs.current[next]?.focus();
  };

  const toggle = (kind: Kind, id: string, on: boolean) => {
    setSwitched((m) => ({ ...m, [id]: on }));
    void setPromotionActive(kind, id, on).then((result) => {
      setSwitched((m) => {
        const rest = { ...m };
        delete rest[id];
        return rest;
      });
      if (!result.ok) flash(result.error ?? "Something went wrong.", "bad");
      else router.refresh();
    });
  };

  const move = (id: string, direction: -1 | 1) =>
    start(async () => {
      const result = await moveBanner(id, direction);
      if (!result.ok) flash(result.error ?? "Something went wrong.", "bad");
      else router.refresh();
    });

  const newItem = () =>
    setEditing(
      current.kind === "offer"
        ? { kind: "offer", item: null, side: null }
        : current.kind === "code"
          ? { kind: "code", item: null, side: null }
          : { kind: "banner", item: null, side: null },
    );

  const status = (
    side: PromotionSide,
    kind: Kind,
    id: string,
    name: string,
    isActive: boolean,
    state: PromotionState,
  ) => (
    <span className={styles.status}>
      <input
        type="checkbox"
        role="switch"
        className={adminStyles.toggle}
        checked={switched[id] ?? isActive}
        disabled={!side.promotions.canManage}
        aria-label={`${name} on`}
        onChange={(e) => toggle(kind, id, e.target.checked)}
      />
      <Badge tone={STATE_TONE[state]}>{STATE_LABEL[state]}</Badge>
    </span>
  );
  const actions = (
    side: PromotionSide,
    name: string,
    open: () => void,
    kind: Kind,
    id: string,
    order: readonly MenuEntry[] = [],
  ) => (
    <Menu
      label={`Actions for ${name}`}
      iconOnly
      trigger={<MoreVertical size={16} />}
      items={[
        { label: side.promotions.canManage ? "Edit" : "Open", onSelect: open },
        ...(side.promotions.canManage ? order : []),
        ...(side.promotions.canManage
          ? [{ label: "Archive…", tone: "danger" as const, onSelect: () => setArchiving({ kind, id, name, side }) }]
          : []),
      ]}
    />
  );

  const liveBanners = rows.banners.filter(({ item }) => item.state === "live" || item.state === "scheduled").length;
  const counts: Record<PromotionTab, string> = {
    offers: String(rows.offers.length),
    codes: String(rows.codes.length),
    // Three is each division's own limit, so it only says something about one.
    banners: both ? String(rows.banners.length) : `${liveBanners}/3`,
  };
  /** Whose a row is: a column of its own, and on phones before the line under the name. */
  const whose = (side: PromotionSide) =>
    both ? <td className={styles.whose}>{DIVISION_WORDS[side.code].name}</td> : null;
  const whoseSmall = (side: PromotionSide) =>
    both ? <span className={styles.whoseSmall}>{DIVISION_WORDS[side.code].name} · </span> : null;
  const saved = (message: string) => {
    setEditing(null);
    flash(message);
    router.refresh();
  };

  return (
    <>
      <header className={`${adminStyles.productsHead} ${styles.head}`}>
        <h1 className={adminStyles.productsTitle}>Promotions</h1>
        {canManage ? (
          <Button variant="primary" className={styles.newButton} onClick={newItem}>
            <Plus size={16} aria-hidden="true" /> New {current.noun}
          </Button>
        ) : (
          <span className={adminStyles.viewOnly}>
            <Eye aria-hidden="true" /> View only
          </span>
        )}
      </header>

      <section className={adminStyles.productsCard} aria-label="Promotions">
        <div className={styles.tabBar}>
          <div role="tablist" aria-label="Promotions" className={styles.tabs} onKeyDown={moveTab}>
            {TABS.map((t, i) => (
              <button
                key={t.key}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`promo-tab-${t.key}`}
                aria-selected={t.key === tab}
                aria-controls="promo-panel"
                tabIndex={t.key === tab ? 0 : -1}
                className={styles.tab}
                onClick={() => chooseTab(t.key)}
              >
                {t.label}
                <span className={styles.tabCount}>{counts[t.key]}</span>
              </button>
            ))}
          </div>
        </div>

        <div id="promo-panel" className={styles.panel} role="tabpanel" aria-labelledby={`promo-tab-${tab}`}>
          {tab === "offers" ? (
            rows.offers.length === 0 ? (
              <Empty
                icon={<BadgePercent />}
                title="No offers yet"
                body={`Money off ${both ? "dishes and products" : DIVISION_WORDS[sides[0]!.code].items}, online and at the till.`}
              />
            ) : (
              <Table both={both} head={["Offer", "For", "When", "Status", ""]}>
                {rows.offers.map(({ side, item: o }) => (
                  <tr key={o.id} onClick={() => setEditing({ kind: "offer", item: o, side })}>
                    <td>
                      <span className={styles.name}>{o.label}</span>
                      <span className={styles.sub}>
                        {whoseSmall(side)}
                        {savingText(o.kind, o.value)}
                      </span>
                    </td>
                    {whose(side)}
                    <td className={styles.detail}>
                      {appliesText(o, side.promotions.categories, DIVISION_WORDS[side.code])}
                    </td>
                    <td className={styles.when}>{datesText(o.startsAt, o.endsAt)}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {status(side, "offer", o.id, o.label, o.isActive, o.state)}
                    </td>
                    <td className={adminStyles.actionsCell} onClick={(e) => e.stopPropagation()}>
                      {actions(side, o.label, () => setEditing({ kind: "offer", item: o, side }), "offer", o.id)}
                    </td>
                  </tr>
                ))}
              </Table>
            )
          ) : null}

          {tab === "codes" ? (
            rows.codes.length === 0 ? (
              <Empty
                icon={<TicketPercent />}
                title="No promo codes yet"
                body="Money off an order when a customer gives the code."
              />
            ) : (
              <Table both={both} head={["Code", "Limits", "When", "Status", ""]}>
                {rows.codes.map(({ side, item: c }) => (
                  <tr key={c.id} onClick={() => setEditing({ kind: "code", item: c, side })}>
                    <td>
                      <span className={`${styles.name} ${styles.code}`}>{c.code}</span>
                      <span className={styles.sub}>
                        {whoseSmall(side)}
                        {savingText(c.kind, c.value)}
                      </span>
                    </td>
                    {whose(side)}
                    <td className={styles.detail}>{codeLimitsText(c)}</td>
                    <td className={styles.when}>{datesText(c.startsAt, c.endsAt)}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {status(side, "code", c.id, c.code, c.isActive, c.state)}
                    </td>
                    <td className={adminStyles.actionsCell} onClick={(e) => e.stopPropagation()}>
                      {actions(side, c.code, () => setEditing({ kind: "code", item: c, side }), "code", c.id)}
                    </td>
                  </tr>
                ))}
              </Table>
            )
          ) : null}

          {tab === "banners" ? (
            rows.banners.length === 0 ? (
              <Empty
                icon={<GalleryHorizontal />}
                title="No banners yet"
                body={
                  both
                    ? "Up to three on the Kitchen menu and three in the Store."
                    : `Up to three, above the ${sides[0]!.code === "store" ? "products in the Store" : "dishes on the menu"}.`
                }
              />
            ) : (
              <Table both={both} head={["Banner", "Button", "When", "Status", ""]}>
                {rows.banners.map(({ side, item: b, index }) => (
                  <tr key={b.id} onClick={() => setEditing({ kind: "banner", item: b, side })}>
                    <td>
                      <span className={styles.bannerCell}>
                        <span className={styles.bannerThumb}>
                          {b.imageUrl ? (
                            // Banner photos are stored processed (1600×500 WebP).
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={b.imageUrl} alt="" width={96} height={30} />
                          ) : (
                            <GalleryHorizontal aria-hidden="true" />
                          )}
                        </span>
                        <span className={styles.bannerText}>
                          <span className={styles.name}>{b.title}</span>
                          {b.body || both ? (
                            <span className={styles.sub}>
                              {whoseSmall(side)}
                              {b.body}
                            </span>
                          ) : null}
                        </span>
                      </span>
                    </td>
                    {whose(side)}
                    <td className={styles.detail}>{buttonText(b, side.promotions, DIVISION_WORDS[side.code].item)}</td>
                    <td className={styles.when}>{datesText(b.startsAt, b.endsAt)}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {status(side, "banner", b.id, b.title, b.isActive, b.state)}
                    </td>
                    <td className={adminStyles.actionsCell} onClick={(e) => e.stopPropagation()}>
                      {actions(side, b.title, () => setEditing({ kind: "banner", item: b, side }), "banner", b.id, [
                        { label: "Move up", disabled: index === 0 || pending, onSelect: () => move(b.id, -1) },
                        {
                          label: "Move down",
                          disabled: index === side.promotions.banners.length - 1 || pending,
                          onSelect: () => move(b.id, 1),
                        },
                      ])}
                    </td>
                  </tr>
                ))}
              </Table>
            )
          ) : null}
        </div>
      </section>

      {editing?.kind === "offer" ? (
        <OfferPanel
          key={editing.item?.id ?? "new"}
          offer={editing.item}
          side={editing.side}
          choices={manageable}
          both={both}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      ) : null}
      {editing?.kind === "code" ? (
        <CodePanel
          key={editing.item?.id ?? "new"}
          code={editing.item}
          side={editing.side}
          choices={manageable}
          both={both}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      ) : null}
      {editing?.kind === "banner" ? (
        <BannerPanel
          key={editing.item?.id ?? "new"}
          banner={editing.item}
          side={editing.side}
          choices={manageable}
          both={both}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      ) : null}

      <ConfirmDialog
        open={archiving !== null}
        title={`Archive ${archiving?.name ?? ""}?`}
        confirmLabel="Archive"
        tone="danger"
        pending={pending}
        onCancel={() => setArchiving(null)}
        onConfirm={() => {
          const target = archiving;
          if (!target) return;
          start(async () => {
            const result = await archivePromotion(target.kind, target.id);
            setArchiving(null);
            if (result.ok) {
              flash(`${target.name} was archived.`);
              router.refresh();
            } else flash(result.error ?? "Something went wrong.", "bad");
          });
        }}
        body={
          archiving?.kind === "banner"
            ? `It leaves the ${archiving.side.code === "store" ? "Store" : "menu"}.`
            : archiving?.kind === "code"
              ? "Customers can no longer use it. Orders that used it keep it."
              : "Prices go back to usual. Orders that had it keep it."
        }
      />
      {region}
    </>
  );
}

function buttonText(banner: Banner, promotions: Promotions, item: string): string {
  if (banner.linkKind === "dish") {
    const dish = promotions.dishes.find((d) => d.id === banner.linkOfferingId)?.name ?? `a ${item}`;
    return `${banner.buttonLabel ?? ""} → ${dish}`;
  }
  if (banner.linkKind === "category") {
    const category = promotions.categories.find((c) => c.id === banner.linkCategoryId)?.name ?? "a category";
    return `${banner.buttonLabel ?? ""} → ${category}`;
  }
  return "None";
}

/** Every tab has the same columns at the same widths, so nothing jumps between tabs. */
function Table({
  both,
  head: [name, ...others],
  children,
}: {
  /** The Kitchen's and the Store's together: a column says whose each is. */
  both: boolean;
  head: readonly [string, string, string, string, string];
  children: ReactNode;
}) {
  const head = both ? [name, "Where", ...others] : [name, ...others];
  const columns = [
    styles.nameCol,
    ...(both ? [styles.whose] : []),
    styles.detail,
    styles.when,
    styles.statusCol,
    adminStyles.actionsHead,
  ];
  return (
    <table className={`${adminStyles.table} ${styles.table}`} data-both={both || undefined}>
      <thead>
        <tr>
          {head.map((label, i) => (
            <th key={i} scope="col" className={columns[i]}>
              {label || <span className="sr-only">Actions</span>}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

function Empty({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <div className={adminStyles.empty}>
      <span className={adminStyles.emptyIcon} aria-hidden="true">
        {icon}
      </span>
      <h2 className={adminStyles.emptyTitle}>{title}</h2>
      <p className={styles.emptyBody}>{body}</p>
    </div>
  );
}
