import type { WorkspaceInstance } from "@makola/config";

/** "Makola Kitchen · West Bellfort", or "All locations" for platform-wide workspaces. */
export function instanceDetail(instance: Pick<WorkspaceInstance, "division_name" | "location_name">): string {
  return [instance.division_name, instance.location_name].filter(Boolean).join(" · ") || "All locations";
}
