"use client";

import { useEffect, useState } from "react";
import { Field, Input, Notice, OptionGroup, OptionTile, Switch } from "@makola/ui";
import type { KitchenSettingsInput } from "@/lib/admin/device-actions";
import type { KitchenSettings } from "./types";
import styles from "./devices.module.css";

export const SETTINGS_FORM_ID = "kitchen-settings";

/** Kitchen settings (ADR-063): what every Kitchen display uses; the Store's packing displays have the same (ADR-095). */
export function KitchenSettingsForm(props: {
  settings: KitchenSettings;
  /** "Kitchen" or "Store", in the form's notes. */
  place: string;
  pending: boolean;
  onBlocked: (blocked: boolean) => void;
  onSave: (s: KitchenSettingsInput) => void;
}) {
  const s = props.settings;
  const [warning, setWarning] = useState(String(s.warning_minutes));
  const [late, setLate] = useState(String(s.late_minutes));
  const [lead, setLead] = useState(String(s.scheduled_lead_minutes));
  const [alertOn, setAlertOn] = useState(s.alert_minutes !== null);
  const [alertMinutes, setAlertMinutes] = useState(String(s.alert_minutes ?? 5));
  const [recipients, setRecipients] = useState<ReadonlySet<string>>(new Set(s.recipients.map((r) => r.id)));
  const [soundOnNew, setSoundOnNew] = useState(s.sound_on_new);
  const [showUpcoming, setShowUpcoming] = useState(s.show_upcoming);
  const [readyMinutes, setReadyMinutes] = useState(String(s.ready_visible_minutes));
  const edit = s.can_edit;
  const candidates = s.candidates ?? [];
  const noEmail = s.recipients.filter((r) => !r.has_email);
  const toggle = (id: string) =>
    setRecipients((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const blocked = alertOn && recipients.size === 0;
  const { onBlocked } = props;
  useEffect(() => onBlocked(blocked), [blocked, onBlocked]);

  return (
    <form
      id={SETTINGS_FORM_ID}
      className={styles.settings}
      onSubmit={(event) => {
        event.preventDefault();
        if (!edit || blocked || props.pending) return;
        props.onSave({
          warningMinutes: Number(warning),
          lateMinutes: Number(late),
          scheduledLeadMinutes: Number(lead),
          alertMinutes: alertOn ? Number(alertMinutes) : null,
          alertRecipients: alertOn ? [...recipients] : [],
          soundOnNew,
          showUpcoming,
          readyMinutes: Number(readyMinutes),
        });
      }}
    >
      {!edit ? <p className={styles.barNote}>Only the {props.place} manager can change these.</p> : null}

      <div className={styles.block}>
        <h3>Ticket timers</h3>
        <div className={styles.numbers}>
          <Field label="Warning after (minutes)">
            <Input
              type="number"
              min={1}
              max={240}
              value={warning}
              disabled={!edit}
              onChange={(e) => setWarning(e.target.value)}
            />
          </Field>
          <Field label="Late after (minutes)">
            <Input
              type="number"
              min={2}
              max={480}
              value={late}
              disabled={!edit}
              onChange={(e) => setLate(e.target.value)}
            />
          </Field>
        </div>
      </div>

      <div className={styles.block}>
        <h3>On every screen</h3>
        <Switch
          label="Chime for new orders"
          checked={soundOnNew}
          disabled={!edit}
          onChange={(e) => setSoundOnNew(e.target.checked)}
        />
        <Switch
          label="Show scheduled orders"
          checked={showUpcoming}
          disabled={!edit}
          onChange={(e) => setShowUpcoming(e.target.checked)}
        />
        {showUpcoming ? (
          <div className={styles.short}>
            <Field label="How early (minutes)">
              <Input
                type="number"
                min={15}
                max={1440}
                value={lead}
                disabled={!edit}
                onChange={(e) => setLead(e.target.value)}
              />
            </Field>
          </div>
        ) : null}
        <div className={styles.short}>
          <Field label="Keep ready orders on screen (minutes)">
            <Input
              type="number"
              min={1}
              max={120}
              value={readyMinutes}
              disabled={!edit}
              onChange={(e) => setReadyMinutes(e.target.value)}
            />
          </Field>
        </div>
      </div>

      <div className={styles.block}>
        <h3>Missed-order alert</h3>
        <Switch
          label="Email staff when an order is not accepted"
          checked={alertOn}
          disabled={!edit}
          onChange={(e) => setAlertOn(e.target.checked)}
        />
        {alertOn ? (
          <>
            <div className={styles.short}>
              <Field label="Send after (minutes)">
                <Input
                  type="number"
                  min={1}
                  max={120}
                  value={alertMinutes}
                  disabled={!edit}
                  onChange={(e) => setAlertMinutes(e.target.value)}
                />
              </Field>
            </div>
            {edit ? (
              candidates.length ? (
                <OptionGroup
                  legend="Send to"
                  note={recipients.size ? `${recipients.size} chosen` : "Choose at least one"}
                  noteTone={recipients.size ? "neutral" : "bad"}
                >
                  {candidates.map((c) => (
                    <OptionTile
                      key={c.id}
                      type="checkbox"
                      label={c.name}
                      description={c.email ?? "No email address on file"}
                      checked={recipients.has(c.id)}
                      disabled={!c.email && !recipients.has(c.id)}
                      onChange={() => toggle(c.id)}
                    />
                  ))}
                </OptionGroup>
              ) : (
                <p className={styles.hint}>Nobody works in this {props.place} yet.</p>
              )
            ) : (
              <p className={styles.hint}>
                Sent to {s.recipients.length ? s.recipients.map((r) => r.name).join(", ") : "nobody yet"}.
              </p>
            )}
            {noEmail.length ? (
              <Notice tone="warn">
                No email address for {noEmail.map((r) => r.name).join(", ")}. Add one under Staff.
              </Notice>
            ) : null}
          </>
        ) : null}
      </div>
    </form>
  );
}
