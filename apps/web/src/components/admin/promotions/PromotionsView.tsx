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
} from "@/lib/admin/promotions";
import { archivePromotion, moveBanner, setPromotionActive } from "@/lib/admin/promotion-actions";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { useDivision } from "../useDivision";
import { BannerPanel, CodePanel, OfferPanel } from "./PromotionPanels";
import styles from "./promotions.module.css";

export type PromotionTab = "offers" | "codes" | "banners";
type Kind = "offer" | "code" | "banner";

const TABS: ReadonlyArray<{ key: PromotionTab; label: string; noun: string; kind: Kind }> = [
  { key: "offers", label: "Offers", noun: "offer", kind: "offer" },
  { key: "codes", label: "Promo codes", noun: "code", kind: "code" },
  { key: "banners", label: "Menu banners", noun: "banner", kind: "banner" },
];

type Editing =
  | { kind: "offer"; item: Offer | null }
  | { kind: "code"; item: PromoCode | null }
  | { kind: "banner"; item: Banner | null };

/**
 * Promotions (M3.5, ADR-079, owner request: clean and clear). Three tabs in one card:
 * offers (automatic, on the menu), promo codes (typed at checkout or the till) and
 * menu banners (up to three). Each row has an on/off switch with its state, and a menu;
 * one side panel creates or edits. The tabs share one set of columns and one smallest
 * height, so switching tabs moves nothing (owner request, 2026-12-22). Staff without promotions.manage see it read-only.
 */
export function PromotionsView({ promotions, initialTab }: { promotions: Promotions; initialTab: PromotionTab }) {
  const router = useRouter();
  const { code, words } = useDivision();
  const store = code === "store";
  const { flash, region } = useAdminFlash();
  const [tab, setTab] = useState<PromotionTab>(initialTab);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [archiving, setArchiving] = useState<{ kind: Kind; id: string; name: string } | null>(null);
  // A switch moves at once; the server's value returns with the refresh.
  const [switched, setSwitched] = useState<Record<string, boolean>>({});
  const [pending, start] = useTransition();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const canManage = promotions.canManage;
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
        ? { kind: "offer", item: null }
        : current.kind === "code"
          ? { kind: "code", item: null }
          : { kind: "banner", item: null },
    );

  const status = (kind: Kind, id: string, name: string, isActive: boolean, state: PromotionState) => (
    <span className={styles.status}>
      <input
        type="checkbox"
        role="switch"
        className={adminStyles.toggle}
        checked={switched[id] ?? isActive}
        disabled={!canManage}
        aria-label={`${name} on`}
        onChange={(e) => toggle(kind, id, e.target.checked)}
      />
      <Badge tone={STATE_TONE[state]}>{STATE_LABEL[state]}</Badge>
    </span>
  );
  const actions = (name: string, open: () => void, kind: Kind, id: string, order: readonly MenuEntry[] = []) => (
    <Menu
      label={`Actions for ${name}`}
      iconOnly
      trigger={<MoreVertical size={16} />}
      items={[
        { label: canManage ? "Edit" : "Open", onSelect: open },
        ...(canManage ? order : []),
        ...(canManage
          ? [{ label: "Archive…", tone: "danger" as const, onSelect: () => setArchiving({ kind, id, name }) }]
          : []),
      ]}
    />
  );

  const liveBanners = promotions.banners.filter((b) => b.state === "live" || b.state === "scheduled").length;
  const counts: Record<PromotionTab, string> = {
    offers: String(promotions.offers.length),
    codes: String(promotions.codes.length),
    banners: `${liveBanners}/3`,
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
                {t.key === "banners" && store ? "Banners" : t.label}
                <span className={styles.tabCount}>{counts[t.key]}</span>
              </button>
            ))}
          </div>
        </div>

        <div id="promo-panel" className={styles.panel} role="tabpanel" aria-labelledby={`promo-tab-${tab}`}>
          {tab === "offers" ? (
            promotions.offers.length === 0 ? (
              <Empty
                icon={<BadgePercent />}
                title="No offers yet"
                body={`Money off ${words.items}, ${store ? "online" : "on the menu"} and at the till.`}
              />
            ) : (
              <Table head={["Offer", "For", "When", "Status", ""]}>
                {promotions.offers.map((o) => (
                  <tr key={o.id} onClick={() => setEditing({ kind: "offer", item: o })}>
                    <td>
                      <span className={styles.name}>{o.label}</span>
                      <span className={styles.sub}>{savingText(o.kind, o.value)}</span>
                    </td>
                    <td className={styles.detail}>{appliesText(o, promotions.categories, words)}</td>
                    <td className={styles.when}>{datesText(o.startsAt, o.endsAt)}</td>
                    <td onClick={(e) => e.stopPropagation()}>{status("offer", o.id, o.label, o.isActive, o.state)}</td>
                    <td className={adminStyles.actionsCell} onClick={(e) => e.stopPropagation()}>
                      {actions(o.label, () => setEditing({ kind: "offer", item: o }), "offer", o.id)}
                    </td>
                  </tr>
                ))}
              </Table>
            )
          ) : null}

          {tab === "codes" ? (
            promotions.codes.length === 0 ? (
              <Empty
                icon={<TicketPercent />}
                title="No promo codes yet"
                body="Money off an order when a customer gives the code."
              />
            ) : (
              <Table head={["Code", "Limits", "When", "Status", ""]}>
                {promotions.codes.map((c) => (
                  <tr key={c.id} onClick={() => setEditing({ kind: "code", item: c })}>
                    <td>
                      <span className={`${styles.name} ${styles.code}`}>{c.code}</span>
                      <span className={styles.sub}>{savingText(c.kind, c.value)}</span>
                    </td>
                    <td className={styles.detail}>{codeLimitsText(c)}</td>
                    <td className={styles.when}>{datesText(c.startsAt, c.endsAt)}</td>
                    <td onClick={(e) => e.stopPropagation()}>{status("code", c.id, c.code, c.isActive, c.state)}</td>
                    <td className={adminStyles.actionsCell} onClick={(e) => e.stopPropagation()}>
                      {actions(c.code, () => setEditing({ kind: "code", item: c }), "code", c.id)}
                    </td>
                  </tr>
                ))}
              </Table>
            )
          ) : null}

          {tab === "banners" ? (
            promotions.banners.length === 0 ? (
              <Empty
                icon={<GalleryHorizontal />}
                title={store ? "No banners yet" : "No menu banners yet"}
                body={`Up to three, above the ${words.items} ${store ? "in the Store" : "on the menu"}.`}
              />
            ) : (
              <Table head={["Banner", "Button", "When", "Status", ""]}>
                {promotions.banners.map((b, index) => (
                  <tr key={b.id} onClick={() => setEditing({ kind: "banner", item: b })}>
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
                          {b.body ? <span className={styles.sub}>{b.body}</span> : null}
                        </span>
                      </span>
                    </td>
                    <td className={styles.detail}>{buttonText(b, promotions, words.item)}</td>
                    <td className={styles.when}>{datesText(b.startsAt, b.endsAt)}</td>
                    <td onClick={(e) => e.stopPropagation()}>{status("banner", b.id, b.title, b.isActive, b.state)}</td>
                    <td className={adminStyles.actionsCell} onClick={(e) => e.stopPropagation()}>
                      {actions(b.title, () => setEditing({ kind: "banner", item: b }), "banner", b.id, [
                        { label: "Move up", disabled: index === 0 || pending, onSelect: () => move(b.id, -1) },
                        {
                          label: "Move down",
                          disabled: index === promotions.banners.length - 1 || pending,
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
          promotions={promotions}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            flash(message);
            router.refresh();
          }}
        />
      ) : null}
      {editing?.kind === "code" ? (
        <CodePanel
          key={editing.item?.id ?? "new"}
          code={editing.item}
          canManage={canManage}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            flash(message);
            router.refresh();
          }}
        />
      ) : null}
      {editing?.kind === "banner" ? (
        <BannerPanel
          key={editing.item?.id ?? "new"}
          banner={editing.item}
          promotions={promotions}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            flash(message);
            router.refresh();
          }}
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
            ? `It leaves the ${store ? "Store" : "menu"}.`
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
function Table({ head, children }: { head: readonly [string, string, string, string, string]; children: ReactNode }) {
  const columns = [styles.nameCol, styles.detail, styles.when, styles.statusCol, adminStyles.actionsHead];
  return (
    <table className={`${adminStyles.table} ${styles.table}`}>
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
