"use server";

import { getMyWorkspaces, getStaffContext } from "@/lib/auth/staff";
import { loadNotifications, type Notifications } from "./dashboard-server";

const NONE: Notifications = { items: [], watching: false, topics: [] };

/**
 * The bell's list (ADR-131), asked for by every Admin page now and then. It never redirects:
 * a session that has ended or is not finished signing in simply gets nothing, and the page's
 * next navigation deals with it. The database decides what each part may read.
 */
export async function readNotifications(): Promise<Notifications> {
  const context = await getStaffContext();
  if (!context || context.session.must_change_password) return NONE;
  if (context.session.mfa_required && !context.session.mfa_verified) return NONE;
  const instances = (await getMyWorkspaces()).filter((i) => i.app === "admin" && i.status === "available");
  if (instances.length === 0) return NONE;
  try {
    return await loadNotifications(context, instances);
  } catch {
    return NONE;
  }
}
