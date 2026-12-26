"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BadgePercent, Eye, GalleryHorizontal, Megaphone, MoreVertical, Plus, TicketPercent } from "lucide-react";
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
import { PAGE_LABEL, PLACEMENT_LABEL, STYLE_LABEL, type Advert, type Adverts } from "@/lib/adverts/adverts";
import { archiveAdvert, setAdvertActive } from "@/lib/adverts/advert-actions";
import { EmptyList } from "../EmptyList";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { AdvertPanel } from "./AdvertPanel";
import { BannerPanel, CodePanel, OfferPanel } from "./PromotionPanels";
import styles from "./promotions.module.css";
import { Pager } from "../Pager";
import { ViewTiles } from "../ViewTiles";
import { usePages } from "../usePages";

export type PromotionTab = "offers" | "codes" | "banners" | "adverts";
type Kind = "offer" | "code" | "banner";

const TABS: ReadonlyArray<{ key: PromotionTab; label: string; noun: string; icon: ReactNode }> = [
  { key: "offers", label: "Offers", noun: "offer", icon: <BadgePercent /> },
  { key: "codes", label: "Promo codes", noun: "code", icon: <TicketPercent /> },
  { key: "banners", label: "Banners", noun: "banner", icon: <GalleryHorizontal /> },
  // Pop-ups and flyers on the main site and the Kitchen menu (ADR-136).
  { key: "adverts", label: "Adverts", noun: "advert", icon: <Megaphone /> },
];

/** What the side panel has open; `side` is the division it belongs to, null for a new one. */
type Editing =
  | { kind: "offer"; item: Offer | null; side: PromotionSide | null }
  | { kind: "code"; item: PromoCode | null; side: PromotionSide | null }
  | { kind: "banner"; item: Banner | null; side: PromotionSide | null }
  | { kind: "advert"; item: Advert | null };

/**
 * Promotions (M3.5, ADR-079, owner request: clean and clear). Three lists, chosen with the
 * view tiles above the card (ADR-118; owner, 2026-12-24: "our new design"):
 * offers (automatic, on the menu), promo codes (typed at checkout or the till) and
 * banners (up to three in each division). The Kitchen's and the Store's are one list, the
 * Kitchen's first; whose a new one is, is chosen when it is made (ADR-093). Each row has an on/off switch with its state, and a menu;
 * one side panel creates or edits. The tabs share one set of columns and one smallest
 * height, so switching tabs moves nothing (owner request, 2026-12-22). Staff without promotions.manage see it read-only.
 */
export function PromotionsView({
  sides,
  adverts,
  initialTab,
}: {
  /** Each division whose promotions the person sees; at least one. */
  sides: readonly PromotionSide[];
  /** The business's adverts (ADR-136); null when they could not be read, and the tile is left out. */
  adverts: Adverts | null;
  initialTab: PromotionTab;
}) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const [tab, setTab] = useState<PromotionTab>(initialTab);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [archiving, setArchiving] = useState<
    { kind: Kind; id: string; name: string; side: PromotionSide } | { kind: "advert"; id: string; name: string } | null
  >(null);
  // A switch moves at once; the server's value returns with the refresh.
  const [switched, setSwitched] = useState<Record<string, boolean>>({});
  const [pending, start] = useTransition();
  const both = sides.length > 1;
  const manageable = sides.filter((s) => s.promotions.canManage);
  const canManageAdverts = adverts !== null && (adverts.canManageKitchen || adverts.canManageAll);
  const canManage = tab === "adverts" ? canManageAdverts : manageable.length > 0;
  const tabs = TABS.filter((t) => t.key !== "adverts" || adverts !== null);
  const rows = {
    offers: sides.flatMap((side) => side.promotions.offers.map((item) => ({ side, item }))),
    codes: sides.flatMap((side) => side.promotions.codes.map((item) => ({ side, item }))),
    banners: sides.flatMap((side) => side.promotions.banners.map((item, index) => ({ side, item, index }))),
  };
  const offers = usePages(rows.offers);
  const codes = usePages(rows.codes);
  const banners = usePages(rows.banners);
  const advertRows = usePages(adverts?.adverts ?? []);
  const current = tabs.find((t) => t.key === tab) ?? tabs[0]!;

  const chooseTab = (next: PromotionTab) => {
    setTab(next);
    window.history.replaceState(null, "", next === "offers" ? "?" : `?tab=${next}`);
  };

  const toggle = (kind: Kind | "advert", id: string, on: boolean) => {
    setSwitched((m) => ({ ...m, [id]: on }));
    void (kind === "advert" ? setAdvertActive(id, on) : setPromotionActive(kind, id, on)).then((result) => {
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
      current.key === "offers"
        ? { kind: "offer", item: null, side: null }
        : current.key === "codes"
          ? { kind: "code", item: null, side: null }
          : current.key === "banners"
            ? { kind: "banner", item: null, side: null }
            : { kind: "advert", item: null },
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
    adverts: String(adverts?.adverts.length ?? 0),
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

      <ViewTiles
        label="Show"
        tiles={tabs.map((t) => ({ value: t.key, label: t.label, icon: t.icon, count: counts[t.key] }))}
        value={tab}
        onChange={chooseTab}
      />

      <section className={adminStyles.productsCard} aria-label="Promotions">
        <div id="promo-panel" className={styles.panel}>
          {tab === "offers" ? (
            rows.offers.length === 0 ? (
              <EmptyList icon={<BadgePercent />}>No offers yet</EmptyList>
            ) : (
              <Table both={both} head={["Offer", "For", "When", "Status", ""]}>
                {offers.rows.map(({ side, item: o }) => (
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
              <EmptyList icon={<TicketPercent />}>No promo codes yet</EmptyList>
            ) : (
              <Table both={both} head={["Code", "Limits", "When", "Status", ""]}>
                {codes.rows.map(({ side, item: c }) => (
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
              <EmptyList icon={<GalleryHorizontal />}>No banners yet</EmptyList>
            ) : (
              <Table both={both} head={["Banner", "Button", "When", "Status", ""]}>
                {banners.rows.map(({ side, item: b, index }) => (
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
          {tab === "adverts" && adverts ? (
            adverts.adverts.length === 0 ? (
              <EmptyList icon={<Megaphone />}>No adverts yet</EmptyList>
            ) : (
              <Table both={false} head={["Advert", "Opens", "When", "Status", ""]}>
                {advertRows.rows.map((a) => (
                  <tr key={a.id} onClick={() => setEditing({ kind: "advert", item: a })}>
                    <td>
                      <span className={styles.bannerCell}>
                        <span className={styles.advertThumb}>
                          {a.wide.url ? (
                            // Advert pictures are stored processed (WebP, kept whole).
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={a.wide.url} alt="" width={44} height={44} />
                          ) : (
                            <Megaphone aria-hidden="true" />
                          )}
                        </span>
                        <span className={styles.bannerText}>
                          <span className={styles.name}>{a.name}</span>
                          <span className={styles.sub}>
                            {STYLE_LABEL[a.style]} · {PLACEMENT_LABEL[a.placement]}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className={styles.detail}>{advertLinkText(a, adverts)}</td>
                    <td className={styles.when}>{datesText(a.startsAt, a.endsAt)}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <span className={styles.status}>
                        <input
                          type="checkbox"
                          role="switch"
                          className={adminStyles.toggle}
                          checked={switched[a.id] ?? a.isActive}
                          disabled={!a.canManage}
                          aria-label={`${a.name} on`}
                          onChange={(e) => toggle("advert", a.id, e.target.checked)}
                        />
                        <Badge tone={STATE_TONE[a.state]}>{STATE_LABEL[a.state]}</Badge>
                      </span>
                    </td>
                    <td className={adminStyles.actionsCell} onClick={(e) => e.stopPropagation()}>
                      <Menu
                        label={`Actions for ${a.name}`}
                        iconOnly
                        trigger={<MoreVertical size={16} />}
                        items={[
                          {
                            label: a.canManage ? "Edit" : "Open",
                            onSelect: () => setEditing({ kind: "advert", item: a }),
                          },
                          ...(a.canManage
                            ? [
                                {
                                  label: "Archive…",
                                  tone: "danger" as const,
                                  onSelect: () => setArchiving({ kind: "advert", id: a.id, name: a.name }),
                                },
                              ]
                            : []),
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </Table>
            )
          ) : null}
          <Pager {...{ offers, codes, banners, adverts: advertRows }[tab].pager} quiet />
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

      {editing?.kind === "advert" && adverts ? (
        <AdvertPanel
          key={editing.item?.id ?? "new"}
          advert={editing.item}
          data={adverts}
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
            const result =
              target.kind === "advert"
                ? await archiveAdvert(target.id)
                : await archivePromotion(target.kind, target.id);
            setArchiving(null);
            if (result.ok) {
              flash(`${target.name} was archived.`);
              router.refresh();
            } else flash(result.error ?? "Something went wrong.", "bad");
          });
        }}
        body={
          archiving?.kind === "advert"
            ? "It no longer shows on the main site or the Kitchen menu."
            : archiving?.kind === "banner"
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

/** What an advert opens when tapped, in words. */
function advertLinkText(advert: Advert, data: Adverts): string {
  switch (advert.linkKind) {
    case "dish":
      return data.dishes.find((d) => d.id === advert.linkOfferingId)?.name ?? "A dish";
    case "category":
      return data.categories.find((c) => c.id === advert.linkCategoryId)?.name ?? "A category";
    case "page":
      return advert.linkPage ? PAGE_LABEL[advert.linkPage] : "A page";
    case "url":
      return advert.linkUrl?.replace(/^https:\/\//, "") ?? "A link";
    default:
      return "Nothing";
  }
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
