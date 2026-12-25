import type { WorkspaceInstance } from "@makola/config";
import { Construction } from "lucide-react";
import { EmptyState, Panel } from "@makola/ui";
import { instanceDetail } from "./workspace-format";

/**
 * The authorized entry of a workspace whose screens arrive in a later milestone.
 * Reaching it proves the access checks (M1.8); it shows no data.
 */
export function ModulePage({
  title,
  instances,
  arrives,
}: {
  title: string;
  instances: WorkspaceInstance[];
  arrives?: string;
}) {
  return (
    <Panel title={title} description={instances.map(instanceDetail).join(", ")}>
      <EmptyState icon={<Construction aria-hidden="true" />} title="Nothing here yet" headingLevel={2}>
        {arrives}
      </EmptyState>
    </Panel>
  );
}
