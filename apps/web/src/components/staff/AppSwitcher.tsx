"use client";

import { useActionState, useRef } from "react";
import { Check, LayoutGrid } from "lucide-react";
import type { StaffAppId } from "@makola/config";
import { Menu, type MenuEntry } from "@makola/ui";
import { openWorkspace, type StaffFormState } from "@/lib/auth/staff-actions";
import { HandoffSubmit } from "./HandoffSubmit";

export interface AppChoice {
  readonly app: StaffAppId;
  readonly label: string;
  /** workspaceInstanceId of the instance that opens the application. */
  readonly instanceId: string;
}

/**
 * The compact app switcher (ADR-050, SECURITY §12.4): only the applications the
 * caller may open, and nothing at all with just one. Another staff host opens
 * through the handoff, without a second sign-in; the destination checks access.
 */
export function AppSwitcher({
  apps,
  current,
  className,
}: {
  apps: readonly AppChoice[];
  current: StaffAppId;
  className?: string;
}) {
  const [state, action] = useActionState<StaffFormState, FormData>(openWorkspace, {});
  const form = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLInputElement>(null);

  if (apps.length < 2) return null;
  if (state.handoff) return <HandoffSubmit {...state.handoff} />;

  const items: MenuEntry[] = apps.map((choice) =>
    choice.app === current
      ? { label: choice.label, icon: <Check aria-hidden="true" />, disabled: true, onSelect: () => {} }
      : {
          label: choice.label,
          icon: <span style={{ width: 16 }} aria-hidden="true" />,
          onSelect: () => {
            if (!field.current || !form.current) return;
            field.current.value = choice.instanceId;
            form.current.requestSubmit();
          },
        },
  );

  return (
    <form ref={form} action={action} className={className}>
      <input ref={field} type="hidden" name="workspace" />
      <Menu label="Switch app" iconOnly trigger={<LayoutGrid aria-hidden="true" />} items={items} align="end" />
    </form>
  );
}
