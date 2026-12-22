import type { ReactNode } from "react";
import { AdminFrame } from "@/components/admin/AdminFrame";
import { requireStaff } from "@/lib/auth/staff";

/**
 * One Admin frame for the whole console (ADR-071, owner request 2026-12-21): the top
 * bar and sidebar are drawn once here, so moving between any Admin pages (Kitchen,
 * Location, Devices, Settings…) changes only the content. Signed-in staff only; each
 * page checks its own workspace. Sign-in, MFA, "Choose an app" and the paired kitchen
 * screen (/kds) stay outside this group, without the frame.
 */
export default async function ConsoleLayout({ children }: { children: ReactNode }) {
  const context = await requireStaff({ allowPendingMfa: true });
  return <AdminFrame context={context}>{children}</AdminFrame>;
}
